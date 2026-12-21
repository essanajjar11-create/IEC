from __future__ import annotations

import os

os.environ["ENABLE_MODBUS"] = "0"

import pytest
from fastapi.testclient import TestClient

from app.core.iec_design import compute_fault_currents
from app.core.networks.ieee9_iec import build_ieee9_iec
from app.core.siprotec5.ied_models import (
    MODEL_ORDER_CODES,
    build_ieee9_ieds,
    evaluate_protection,
    evaluate_secondary_injection,
)
from app.main import app


def test_ied_model_extensions_and_setting_groups() -> None:
    net = build_ieee9_iec()
    ieds = build_ieee9_ieds(net)

    seen_models = set()
    for ied in ieds:
        seen_models.add(ied.model)
        assert ied.order_code == MODEL_ORDER_CODES[ied.model]
        assert ied.firmware == "V09.60"
        assert ied.control_authority == "REMOTE"
        assert ied.operating_mode == "ON"
        assert ied.active_setting_group == "A"
        assert set(ied.setting_groups.keys()) == {"A", "B", "C", "D"}
        assert all(ied.function_states[fn] is True for fn in ied.functions)

        base_pickup = ied.settings["pickup_a"]
        assert ied.setting_groups["A"]["pickup_a"] == base_pickup
        assert ied.setting_groups["B"]["pickup_a"] == pytest.approx(round(base_pickup * 0.80, 1))
        assert ied.setting_groups["C"]["pickup_a"] == pytest.approx(round(base_pickup * 1.25, 1))
        assert ied.setting_groups["D"]["pickup_a"] == pytest.approx(round(base_pickup * 1.40, 1))
        assert ied.setting_groups["D"]["ar_enabled"] is False

    assert seen_models == {"7SA87", "7SL87", "7UT85", "7SJ85"}


def test_reset_leds_preserve_vs_clear_lockout_and_fault_record_cap() -> None:
    net = build_ieee9_iec()
    ied = next(i for i in build_ieee9_ieds(net) if i.ied_id == "IED_L45")
    ied.leds["pickup"] = True
    ied.leds["trip"] = True
    ied.leds["lockout_86"] = True
    ied.leds["goose_tx"] = True

    ied.reset_leds(clear_lockout=False)
    assert ied.leds["pickup"] is False
    assert ied.leds["trip"] is False
    assert ied.leds["goose_tx"] is False
    assert ied.leds["lockout_86"] is True
    assert ied.leds["run"] is True

    ied.reset_leds(clear_lockout=True)
    assert ied.leds["lockout_86"] is False

    for idx in range(35):
        ied.append_fault_record({"id": f"r{idx}", "ansi_function": "21"})
    assert len(ied.fault_records) == 30
    assert ied.fault_records[0]["record_no"] == 35


def test_evaluate_protection_respects_blocked_mode_and_function_states() -> None:
    net = build_ieee9_iec()
    ieds = build_ieee9_ieds(net)
    fault = compute_fault_currents(net, "branch", "L4-5", "3PH", distance_pct=30.0)
    ied_l45 = next(i for i in ieds if i.ied_id == "IED_L45")

    # BLOCKED mode skips tripping
    ied_l45.operating_mode = "BLOCKED"
    assert evaluate_protection(ieds, fault, net) == []

    # Re-enable ON, disable Distance 21 -> should fall back to 50/51 OC
    ied_l45.operating_mode = "ON"
    ied_l45.function_states["21"] = False
    decisions = evaluate_protection(ieds, fault, net)
    assert len(decisions) == 1
    assert decisions[0]["ied_id"] == "IED_L45"
    assert "50" in decisions[0]["ansi_function"] or "51" in decisions[0]["ansi_function"]


def test_evaluate_secondary_injection_unit() -> None:
    net = build_ieee9_iec()
    ieds = build_ieee9_ieds(net)
    ied_l45 = next(i for i in ieds if i.ied_id == "IED_L45")
    ied_t1 = next(i for i in ieds if i.ied_id == "IED_T1")
    ied_f5 = next(i for i in ieds if i.ied_id == "IED_F5")

    # 7SA87 Distance Zone 1
    r1 = evaluate_secondary_injection(ied_l45, test_current_a=3500.0, fault_type="3PH", distance_pct=35.0)
    assert r1["tripped"] is True
    assert r1["operated_function"] == "21 (Zone 1)"
    assert r1["trip_time_ms"] == 20.0

    # 7UT85 Differential 87T
    r2 = evaluate_secondary_injection(ied_t1, test_current_a=2000.0, fault_type="3PH", distance_pct=10.0)
    assert r2["tripped"] is True
    assert r2["operated_function"] == "87T"
    assert r2["trip_time_ms"] == 20.0

    # 7SJ85 Feeder IDMT 51 vs Inst 50 vs No pickup
    r3 = evaluate_secondary_injection(ied_f5, test_current_a=1200.0, fault_type="SLG", distance_pct=50.0)
    assert r3["tripped"] is True
    assert "51" in r3["operated_function"]
    assert r3["trip_time_ms"] > 50.0

    r4 = evaluate_secondary_injection(ied_f5, test_current_a=4500.0, fault_type="3PH", distance_pct=20.0)
    assert r4["tripped"] is True
    assert r4["operated_function"] == "50 (Inst OC)"
    assert r4["trip_time_ms"] == 30.0

    r5 = evaluate_secondary_injection(ied_f5, test_current_a=100.0, fault_type="3PH", distance_pct=50.0)
    assert r5["pickup"] is False
    assert r5["tripped"] is False


def test_api_telemetry_branch_and_feeder() -> None:
    with TestClient(app) as client:
        client.post("/api/network/select", json={"network_id": "ieee9_iec"})

        r = client.get("/api/siprotec/ieds/IED_L45/telemetry")
        assert r.status_code == 200
        tel = r.json()
        assert tel["ied_id"] == "IED_L45"
        assert tel["breaker_id"] == "CB_L45"
        assert tel["breaker_status"] == "CLOSED"
        assert tel["primary"]["vab_kv"] > 200.0
        assert tel["primary"]["ia_a"] > 0.0
        # CT 800/1 A and VT 220 kV / 100 V
        assert tel["secondary"]["ia_a"] == pytest.approx(tel["primary"]["ia_a"] / 800.0, abs=0.01)
        assert tel["secondary"]["vab_v"] == pytest.approx(tel["primary"]["vab_kv"] * 1000.0 / 2200.0, abs=0.2)
        assert set(tel["phasors"].keys()) == {"va", "vb", "vc", "ia", "ib", "ic"}
        assert set(tel["symmetrical"].keys()) == {"v1_kv", "v2_kv", "v0_kv", "i1_a", "i2_a", "i0_a"}
        assert set(tel["protection_meas"].keys()) == {"z_ohm", "r_ohm", "x_ohm", "z_angle_deg", "i_diff_pu", "i_stab_pu"}
        assert tel["cilo_ena_cls"] is True
        assert tel["synchrocheck"] is not None

        # Feeder bus IED telemetry
        rf = client.get("/api/siprotec/ieds/IED_F5/telemetry")
        assert rf.status_code == 200
        tf = rf.json()
        assert tf["primary"]["p_mw"] > 50.0
        assert tf["primary"]["ia_a"] > 100.0

        # Unknown IED -> 404
        assert client.get("/api/siprotec/ieds/IED_UNKNOWN/telemetry").status_code == 404


def test_api_control_authority_local_vs_remote_and_earthing() -> None:
    with TestClient(app) as client:
        client.post("/api/network/select", json={"network_id": "ieee9_iec"})

        # Default authority is REMOTE -> LOCAL_BREAKER must be rejected
        r_loc_rej = client.post(
            "/api/siprotec/ieds/IED_L45/command",
            json={"command": "LOCAL_BREAKER", "params": {"action": "OPEN"}},
        )
        assert r_loc_rej.status_code == 200
        assert r_loc_rej.json()["ok"] is False
        assert "REMOTE" in r_loc_rej.json()["message"]

        # Switch IED_L45 to LOCAL
        r_auth = client.post(
            "/api/siprotec/ieds/IED_L45/command",
            json={"command": "SET_AUTHORITY", "params": {"authority": "LOCAL"}},
        )
        assert r_auth.json()["ok"] is True
        assert r_auth.json()["ied"]["control_authority"] == "LOCAL"

        # Remote SCADA breaker command must be REJECTED
        r_scada = client.post("/api/scada/breaker", json={"breaker_id": "CB_L45", "action": "OPEN"})
        assert r_scada.json()["ok"] is False
        assert "CSWI1 REJECTED" in r_scada.json()["message"]

        # Remote SCADA SBOw SELECT must also be REJECTED
        r_sbo = client.post(
            "/api/scada/breaker/sbo",
            json={"breaker_id": "CB_L45", "action": "OPEN", "phase": "SELECT"},
        )
        assert r_sbo.json()["ok"] is False
        assert "CSWI1 REJECTED" in r_sbo.json()["message"]

        # Earthing switch rejected while CB_L45 is CLOSED
        r_es_fail = client.post("/api/siprotec/ieds/IED_L45/command", json={"command": "TOGGLE_EARTHING"})
        assert r_es_fail.json()["ok"] is False

        # LOCAL_BREAKER OPEN succeeds
        r_open = client.post(
            "/api/siprotec/ieds/IED_L45/command",
            json={"command": "LOCAL_BREAKER", "params": {"action": "OPEN"}},
        )
        assert r_open.json()["ok"] is True
        cb_map = {b["breaker_id"]: b for b in r_open.json()["state"]["network"]["breakers"]}
        assert cb_map["CB_L45"]["status"] == "OPEN"
        ied_l45 = next(i for i in r_open.json()["state"]["ieds"] if i["ied_id"] == "IED_L45")
        assert ied_l45["binary_io"]["bi_cb_open"] is True
        assert ied_l45["binary_io"]["bi_cb_closed"] is False

        # Close earthing switch while OPEN -> succeeds and blocks LOCAL CLOSE via CILO1
        r_es_on = client.post("/api/siprotec/ieds/IED_L45/command", json={"command": "TOGGLE_EARTHING"})
        assert r_es_on.json()["ok"] is True
        ied_l45 = next(i for i in r_es_on.json()["state"]["ieds"] if i["ied_id"] == "IED_L45")
        assert ied_l45["binary_io"]["bi_earth_closed"] is True

        r_cls_blk = client.post(
            "/api/siprotec/ieds/IED_L45/command",
            json={"command": "LOCAL_BREAKER", "params": {"action": "CLOSE"}},
        )
        assert r_cls_blk.json()["ok"] is False
        assert "CILO1" in r_cls_blk.json()["message"]

        # Open earthing switch and close breaker locally
        client.post("/api/siprotec/ieds/IED_L45/command", json={"command": "TOGGLE_EARTHING"})
        r_cls = client.post(
            "/api/siprotec/ieds/IED_L45/command",
            json={"command": "LOCAL_BREAKER", "params": {"action": "CLOSE", "bypass_sync": True}},
        )
        assert r_cls.json()["ok"] is True

        # Return authority to REMOTE
        client.post("/api/siprotec/ieds/IED_L45/command", json={"command": "SET_AUTHORITY", "params": {"authority": "REMOTE"}})


def test_api_setting_groups_functions_secondary_injection_and_resets() -> None:
    with TestClient(app) as client:
        client.post("/api/network/select", json={"network_id": "ieee9_iec"})

        # Switch setting group A -> B -> verify pickup decreased by 20%
        r_sg = client.post(
            "/api/siprotec/ieds/IED_L45/command",
            json={"command": "SWITCH_GROUP", "params": {"group": "B"}},
        )
        assert r_sg.json()["ok"] is True
        assert r_sg.json()["ied"]["active_setting_group"] == "B"
        assert r_sg.json()["ied"]["settings"]["pickup_a"] == pytest.approx(600.0)

        # Updating settings also syncs active setting group B
        r_upd = client.put("/api/siprotec/ieds/IED_L45/settings", json={"settings": {"pickup_a": 625.0}})
        assert r_upd.status_code == 200
        assert r_upd.json()["ied"]["setting_groups"]["B"]["pickup_a"] == 625.0

        # Toggle function 21 OFF and back ON
        r_fn = client.post(
            "/api/siprotec/ieds/IED_L45/command",
            json={"command": "TOGGLE_FUNCTION", "params": {"function": "21"}},
        )
        assert r_fn.json()["ok"] is True
        assert r_fn.json()["ied"]["function_states"]["21"] is False
        client.post(
            "/api/siprotec/ieds/IED_L45/command",
            json={"command": "TOGGLE_FUNCTION", "params": {"function": "21"}},
        )

        # LED Test
        r_led = client.post("/api/siprotec/ieds/IED_L45/command", json={"command": "LED_TEST"})
        assert r_led.json()["ok"] is True
        assert r_led.json()["led_test_active"] is True

        # TEST mode secondary injection: trips relay, logs TEST record, breaker stays CLOSED
        client.post("/api/siprotec/ieds/IED_L45/command", json={"command": "SET_MODE", "params": {"mode": "TEST"}})
        r_inj_test = client.post(
            "/api/siprotec/ieds/IED_L45/inject-test",
            json={"test_current_a": 3500.0, "fault_type": "3PH", "distance_pct": 35.0, "apply_to_grid": True},
        )
        assert r_inj_test.status_code == 200
        d_test = r_inj_test.json()
        assert d_test["tripped"] is True
        assert d_test["blocked"] is False
        assert d_test["mode"] == "TEST"
        assert d_test["operated_function"] == "21 (Zone 1)"
        assert d_test["record"]["mode"] == "TEST"
        cb_map = {b["breaker_id"]: b for b in d_test["state"]["network"]["breakers"]}
        assert cb_map["CB_L45"]["status"] == "CLOSED"

        # Manual trip test in TEST mode leaves breaker CLOSED
        r_mtt = client.post("/api/siprotec/ieds/IED_L45/command", json={"command": "MANUAL_TRIP_TEST"})
        assert r_mtt.json()["ok"] is True
        assert r_mtt.json()["mode"] == "TEST"
        cb_map = {b["breaker_id"]: b for b in r_mtt.json()["state"]["network"]["breakers"]}
        assert cb_map["CB_L45"]["status"] == "CLOSED"

        # BLOCKED mode inhibits both secondary injection and manual trip test
        client.post("/api/siprotec/ieds/IED_L45/command", json={"command": "SET_MODE", "params": {"mode": "BLOCKED"}})
        r_inj_blk = client.post(
            "/api/siprotec/ieds/IED_L45/inject-test",
            json={"test_current_a": 3500.0, "fault_type": "3PH", "distance_pct": 35.0, "apply_to_grid": True},
        )
        assert r_inj_blk.json()["tripped"] is False
        assert r_inj_blk.json()["blocked"] is True
        assert r_inj_blk.json()["pickup"] is True

        r_mtt_blk = client.post("/api/siprotec/ieds/IED_L45/command", json={"command": "MANUAL_TRIP_TEST"})
        assert r_mtt_blk.json()["ok"] is False

        # ON mode + apply_to_grid=True trips the live breaker
        client.post("/api/siprotec/ieds/IED_L45/command", json={"command": "SET_MODE", "params": {"mode": "ON"}})
        r_inj_live = client.post(
            "/api/siprotec/ieds/IED_L45/inject-test",
            json={"test_current_a": 3500.0, "fault_type": "3PH", "distance_pct": 35.0, "apply_to_grid": True},
        )
        assert r_inj_live.json()["tripped"] is True
        assert r_inj_live.json()["mode"] == "LIVE"
        cb_map = {b["breaker_id"]: b for b in r_inj_live.json()["state"]["network"]["breakers"]}
        assert cb_map["CB_L45"]["status"] == "TRIPPED"

        # Permanent live fault latches 86 lockout, appends LIVE fault record, increments goose_tx_count
        client.post("/api/scada/fault/clear")
        r_flt = client.post(
            "/api/scada/fault",
            json={"target_type": "branch", "target_id": "L4-5", "fault_type": "3PH", "distance_pct": 30.0, "permanent": True},
        )
        assert r_flt.status_code == 200
        ied_l45 = next(i for i in r_flt.json()["state"]["ieds"] if i["ied_id"] == "IED_L45")
        assert ied_l45["leds"]["lockout_86"] is True
        assert ied_l45["goose_tx_count"] >= 1
        assert len(ied_l45["fault_records"]) >= 1
        assert ied_l45["fault_records"][0]["mode"] == "LIVE"

        # RESET_LEDS preserves lockout_86
        r_rst_led = client.post("/api/siprotec/ieds/IED_L45/command", json={"command": "RESET_LEDS"})
        assert r_rst_led.json()["ok"] is True
        assert r_rst_led.json()["ied"]["leds"]["trip"] is False
        assert r_rst_led.json()["ied"]["leds"]["lockout_86"] is True

        # RESET_86 clears lockout_86 and transitions CB_L45 from LOCKOUT -> OPEN
        r_rst_86 = client.post("/api/siprotec/ieds/IED_L45/command", json={"command": "RESET_86"})
        assert r_rst_86.json()["ok"] is True
        assert r_rst_86.json()["ied"]["leds"]["lockout_86"] is False
        cb_map = {b["breaker_id"]: b for b in r_rst_86.json()["state"]["network"]["breakers"]}
        assert cb_map["CB_L45"]["status"] == "OPEN"

        # Restore nominal state
        client.post("/api/network/reset")
