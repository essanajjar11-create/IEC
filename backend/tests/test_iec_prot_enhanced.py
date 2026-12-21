from __future__ import annotations

import math

import pytest
from lxml import etree

from app.core.iec_design import (
    _compute_iec60909_m_factor,
    compute_fault_currents,
    generate_diff_87_characteristic,
    generate_iec_design_report,
    generate_rx_distance_diagram,
    generate_tcc_curves,
    run_iec60909_short_circuit,
)
from app.core.networks.ieee9_iec import build_ieee9_iec
from app.core.networks.ieee33_iec import build_ieee33_iec
from app.core.power_flow import run_power_flow, solve_newton_raphson
from app.core.siprotec5.cfc_engine import (
    build_dual_end_pott_events,
    evaluate_synchrocheck_25,
    sbo_select_check,
)
from app.core.siprotec5.comtrade_gen import generate_comtrade_record
from app.core.siprotec5.ied_models import build_ieee9_ieds, build_ieee33_ieds
from app.core.siprotec5.scl_generator import generate_cid_xml, generate_scd_xml


def test_iec60909_llg_and_true_thermal_ith_m_n() -> None:
    net = build_ieee9_iec()
    sc_fast = run_iec60909_short_circuit(net, mode="max", tk_s=0.1)
    sc_mid = run_iec60909_short_circuit(net, mode="max", tk_s=0.5)
    sc_slow = run_iec60909_short_circuit(net, mode="max", tk_s=1.0)

    assert len(sc_mid) == 9
    for r_fast, r_mid, r_slow in zip(sc_fast, sc_mid, sc_slow):
        assert r_mid["ik2e_ka"] > 0.0
        assert r_mid["tk_s"] == 0.5
        assert 0.0 <= r_mid["m_factor"] <= 1.0
        assert 0.65 <= r_mid["n_factor"] <= 1.0

        # True IEC 60909-0 Eq: Ith = Ik3 * sqrt(m + n)
        expected_ith = r_mid["ik3_ka"] * math.sqrt(r_mid["m_factor"] + r_mid["n_factor"])
        assert abs(r_mid["ith_ka"] - expected_ith) < 0.05

        # Shorter clearing time produces higher DC heat factor m and higher Ith
        assert r_fast["m_factor"] >= r_mid["m_factor"] >= r_slow["m_factor"]
        assert r_fast["ith_ka"] >= r_mid["ith_ka"] >= r_slow["ith_ka"]

    # Edge-case safety for m-factor when kappa <= 1.03 or kappa >= 1.999
    assert _compute_iec60909_m_factor(1.02, 0.5) == 0.0
    assert _compute_iec60909_m_factor(1.03, 0.5) == 0.0
    assert _compute_iec60909_m_factor(2.0, 0.5) == 1.0

    # External grid feeder (IEEE 33-Bus) has no synchronous AC decay (n == 1.0)
    net33 = build_ieee33_iec()
    sc33 = run_iec60909_short_circuit(net33, mode="max", tk_s=0.5)
    assert all(r["n_factor"] == 1.0 and r["ik2e_ka"] > 0.0 for r in sc33)

    # LLG fault current computation on bus and branch
    f_llg_bus = compute_fault_currents(net, "bus", "5", "LLG")
    f_ll_bus = compute_fault_currents(net, "bus", "5", "LL")
    f_llg_br = compute_fault_currents(net, "branch", "L4-5", "LLG", distance_pct=40.0)
    f_llg_rf = compute_fault_currents(net, "branch", "L4-5", "LLG", distance_pct=40.0, rf_ohm=10.0)

    assert f_llg_bus["fault_type"] == "LLG"
    assert f_llg_bus["fault_current_ka"] > 0.0
    assert f_llg_bus["ik2e_earth_ka"] > 0.0
    assert f_llg_bus["fault_current_ka"] >= f_ll_bus["fault_current_ka"]
    assert f_llg_br["fault_current_ka"] > f_llg_rf["fault_current_ka"] > 0.0
    assert f_llg_br["branch_currents_ka"]["L4-5"] > 0.0


def test_iec60287_conductor_sizing_both_networks() -> None:
    net9 = build_ieee9_iec()
    pf9 = solve_newton_raphson(net9)
    ieds9 = build_ieee9_ieds(net9)
    rep9 = generate_iec_design_report(net9, pf9, sc_mode="max", ieds=ieds9, tk_s=0.5)

    cond9 = rep9["iec_60287"]
    assert len(cond9) == 6  # 6 overhead lines (3 transformers excluded)
    for row in cond9:
        assert "ACSR" in row["conductor_spec"]
        assert row["k_factor"] == 94.0
        assert row["iz_a"] >= row["i_load_a"]
        expected_smin = (row["ith_ka"] * 1000.0 * math.sqrt(0.5)) / 94.0
        assert abs(row["s_min_mm2"] - expected_smin) < 0.2
        assert row["selected_s_mm2"] >= row["s_min_mm2"]
        assert row["voltage_drop_pct"] >= 0.0
        assert row["status"] == "PASS"

    net33 = build_ieee33_iec()
    pf33 = run_power_flow(net33, algorithm="bfs")
    ieds33 = build_ieee33_ieds(net33)
    rep33 = generate_iec_design_report(net33, pf33, sc_mode="max", ieds=ieds33, tk_s=0.5)

    cond33 = rep33["iec_60287"]
    assert len(cond33) == 32  # 32 radial lines (5 tie switches excluded)
    by_id = {r["branch_id"]: r for r in cond33}
    assert "XLPE" in by_id["B1-2"]["conductor_spec"]
    assert by_id["B1-2"]["selected_s_mm2"] >= by_id["B17-18"]["selected_s_mm2"]
    assert all(r["status"] == "PASS" for r in cond33)


def test_iec60255_tcc_selectable_paths() -> None:
    net9 = build_ieee9_iec()
    ieds9 = build_ieee9_ieds(net9)
    for pid, first_ied in [("path_a", "IED_F5"), ("path_b", "IED_F6"), ("path_c", "IED_F8")]:
        tcc = generate_tcc_curves(net9, ieds9, tcc_path=pid)
        assert tcc["active_path"] == pid
        assert len(tcc["available_paths"]) == 3
        assert tcc["series"][0]["ied_id"] == first_ied
        assert tcc["ik_max_a"] > tcc["ik_min_a"] > 0.0
        assert tcc["cti_seconds"] > 0.0
        assert all(pt["current_a"] > 0.0 for pt in tcc["points"])

    net33 = build_ieee33_iec()
    ieds33 = build_ieee33_ieds(net33)
    for pid, first_ied in [("main_trunk", "IED_M6_7"), ("lat_26", "IED_LAT26"), ("lat_23", "IED_LAT23")]:
        tcc = generate_tcc_curves(net33, ieds33, tcc_path=pid)
        assert tcc["active_path"] == pid
        assert len(tcc["available_paths"]) == 3
        assert tcc["series"][0]["ied_id"] == first_ied
        assert tcc["ik_max_a"] > tcc["ik_min_a"] > 0.0
        assert tcc["cti_seconds"] > 0.0


def test_rx_distance_diagram_zones_and_fault_point() -> None:
    net9 = build_ieee9_iec()
    ieds9 = build_ieee9_ieds(net9)

    fault_z1 = {"target_type": "branch", "target_id": "L4-5", "distance_pct": 30.0, "rf_ohm": 0.0, "fault_type": "3PH", "fault_current_ka": 4.2}
    rx1 = generate_rx_distance_diagram(net9, ieds9, "IED_L45", active_fault=fault_z1)
    assert rx1["applicable"] is True
    assert rx1["branch_id"] == "L4-5"
    assert abs(rx1["z_base_ohm"] - 484.0) < 0.1
    assert abs(rx1["line_impedance"]["r_ohm"] - 4.84) < 0.05
    assert abs(rx1["line_impedance"]["x_ohm"] - 41.14) < 0.05
    assert len(rx1["zones"]) == 3
    for z in rx1["zones"]:
        assert len(z["polygon"]) == 36
        # Mho circle passes through origin: center distance == radius
        assert abs(math.hypot(z["center_r"], z["center_x"]) - z["radius_ohm"]) < 0.05
    assert rx1["fault_point"] is not None
    assert rx1["fault_point"]["zone_hit"] == "Zone 1"

    fault_z2 = {"target_type": "branch", "target_id": "L4-5", "distance_pct": 95.0, "rf_ohm": 0.0, "fault_type": "3PH", "fault_current_ka": 3.1}
    rx2 = generate_rx_distance_diagram(net9, ieds9, "IED_L45", active_fault=fault_z2)
    assert rx2["fault_point"]["zone_hit"] == "Zone 2"

    # Non-distance IED returns applicable=False; unknown IED raises ValueError
    rx_non = generate_rx_distance_diagram(net9, ieds9, "IED_F5")
    assert rx_non["applicable"] is False
    with pytest.raises(ValueError):
        generate_rx_distance_diagram(net9, ieds9, "IED_DOES_NOT_EXIST")


def test_diff_87_characteristic_normal_external_and_internal_fault() -> None:
    net9 = build_ieee9_iec()
    pf9 = solve_newton_raphson(net9)
    ieds9 = build_ieee9_ieds(net9)
    ied_t1 = next(i for i in ieds9 if i.ied_id == "IED_T1")
    ied_l57 = next(i for i in ieds9 if i.ied_id == "IED_L57")

    # Normal load -> restrained
    d_norm = generate_diff_87_characteristic(ied_t1, pf_result=pf9, active_fault=None)
    assert d_norm["applicable"] is True
    assert d_norm["pickup_pu"] == 0.30
    assert d_norm["slope1"] == 0.30
    assert d_norm["slope2"] == 0.70
    assert d_norm["unrestrained_pu"] == 6.0
    assert len(d_norm["curve"]) >= 10
    assert d_norm["operating_point"]["tripped"] is False
    assert d_norm["operating_point"]["condition"] == "NORMAL"

    # External fault -> restrained (through-fault stability)
    ext_fault = {"target_type": "branch", "target_id": "L4-5", "fault_current_ka": 4.5}
    d_ext = generate_diff_87_characteristic(ied_t1, pf_result=pf9, active_fault=ext_fault)
    assert d_ext["operating_point"]["tripped"] is False
    assert d_ext["operating_point"]["condition"] == "EXTERNAL_FAULT"

    # Internal fault -> tripped
    int_fault = {"target_type": "branch", "target_id": "L5-7", "fault_current_ka": 4.8}
    d_int = generate_diff_87_characteristic(ied_l57, pf_result=pf9, active_fault=int_fault)
    assert d_int["operating_point"]["tripped"] is True
    assert d_int["operating_point"]["condition"] == "INTERNAL_FAULT"


def test_synchrocheck_25_sbow_and_dual_end_pott() -> None:
    net9 = build_ieee9_iec()
    pf9 = solve_newton_raphson(net9)
    ieds9 = build_ieee9_ieds(net9)
    cb_l45 = net9.breakers["CB_L45"]
    ied_l45 = next(i for i in ieds9 if i.ied_id == "IED_L45")
    ied_l57 = next(i for i in ieds9 if i.ied_id == "IED_L57")
    ied_t1 = next(i for i in ieds9 if i.ied_id == "IED_T1")

    # Closed healthy line -> LIVE_SYNC OK
    sync_closed = evaluate_synchrocheck_25(cb_l45, net9, pf9)
    assert sync_closed["sync_ok"] is True
    assert sync_closed["mode"] == "LIVE_SYNC"
    assert sync_closed["delta_f_hz"] == 0.0

    # Open load feeder -> DEAD_LINE_LIVE_BUS permitted
    cb_f5 = net9.breakers["CB_F5"]
    cb_f5.status = "OPEN"
    sync_dead = evaluate_synchrocheck_25(cb_f5, net9, pf9)
    assert sync_dead["sync_ok"] is True
    assert sync_dead["mode"] == "DEAD_LINE_LIVE_BUS"

    # Simulate large phase angle split (> 20 deg) across CB_L45 -> ANSI 25 blocks SBOw SELECT
    cb_l45.status = "OPEN"
    for b in pf9.buses:
        if b.bus_id == 5:
            b.angle_deg = -35.0
    sbo_blocked = sbo_select_check(cb_l45, ied_l45, net9, pf9, "CLOSE", bypass_sync=False)
    assert sbo_blocked["selected_ok"] is False
    assert sbo_blocked["synchrocheck"]["sync_ok"] is False

    # Bypass sync 25 allows SELECT when CILO1 is healthy
    sbo_bypass = sbo_select_check(cb_l45, ied_l45, net9, pf9, "CLOSE", bypass_sync=True)
    assert sbo_bypass["selected_ok"] is True

    # CILO1 earthing switch STILL blocks even with bypass_sync=True
    cb_l45.earthing_switch_closed = True
    sbo_cilo_block = sbo_select_check(cb_l45, ied_l45, net9, pf9, "CLOSE", bypass_sync=True)
    assert sbo_cilo_block["selected_ok"] is False
    assert sbo_cilo_block["cilo"]["allowed"] is False

    # Dual-end POTT / 87L events on 220 kV lines only
    fault_res = {"fault_current_ka": 4.2, "distance_pct": 35.0}
    pott_events = build_dual_end_pott_events(ied_l45, fault_res, net9)
    assert len(pott_events) == 1
    assert pott_events[0]["scheme"] == "POTT"
    assert pott_events[0]["remote_bus_id"] == 5

    diff_events = build_dual_end_pott_events(ied_l57, fault_res, net9)
    assert len(diff_events) == 1
    assert diff_events[0]["scheme"] == "87L"

    assert build_dual_end_pott_events(ied_t1, fault_res, net9) == []

    net33 = build_ieee33_iec()
    ieds33 = build_ieee33_ieds(net33)
    assert build_dual_end_pott_events(ieds33[0], fault_res, net33) == []


@pytest.mark.parametrize("fault_type", ["3PH", "SLG", "LL", "LLG"])
def test_comtrade_oscillography_all_fault_types(fault_type: str) -> None:
    net9 = build_ieee9_iec()
    fa = compute_fault_currents(net9, "branch", "L4-5", fault_type, distance_pct=30.0)
    fe = {
        "id": f"F_{fault_type}",
        "target_type": "branch",
        "target_id": "L4-5",
        "fault_type": fault_type,
        "fault_current_ka": fa["fault_current_ka"],
        "decisions": [{"ied_id": "IED_L45"}],
    }
    rec = generate_comtrade_record(fe, fa, net9, trip_time_s=0.025)

    assert rec["available"] is True
    assert rec["sample_rate_hz"] == 2000
    assert rec["total_samples"] == 480
    assert len(rec["samples"]) == 240

    # Validate .cfg header & .dat line count
    cfg_lines = [ln for ln in rec["cfg_text"].strip().splitlines()]
    dat_lines = [ln for ln in rec["dat_text"].strip().splitlines()]
    assert len(cfg_lines) == 17
    assert cfg_lines[1] == "8,6A,2D"
    assert cfg_lines[10] == "50.0"
    assert cfg_lines[12] == "2000.0,480"
    assert cfg_lines[15] == "ASCII"
    assert len(dat_lines) == 480

    # Verify digital channel transitions & fault current clearing
    pre = [s for s in rec["samples"] if s["t_ms"] < 40.0]
    fault_win = [s for s in rec["samples"] if 45.0 <= s["t_ms"] <= 90.0]
    post = [s for s in rec["samples"] if s["t_ms"] >= 140.0]

    assert all(s["trip"] == 0 and s["cb_closed"] == 1 for s in pre)
    assert any(s["trip"] == 1 for s in fault_win)
    assert all(s["trip"] == 1 and s["cb_closed"] == 0 for s in post)

    # Fault current peaks significantly higher than pre-fault load current, and clears to 0 post-interruption
    pre_peak = max(max(abs(s["ia_ka"]), abs(s["ib_ka"]), abs(s["ic_ka"])) for s in pre)
    fault_peak = max(max(abs(s["ia_ka"]), abs(s["ib_ka"]), abs(s["ic_ka"])) for s in fault_win)
    post_peak = max(max(abs(s["ia_ka"]), abs(s["ib_ka"]), abs(s["ic_ka"])) for s in post)
    assert fault_peak > pre_peak * 2.5
    assert post_peak == 0.0


def test_scl_extref_goose_subscriptions_and_cid_generation() -> None:
    ns = {"scl": "http://www.iec.ch/61850/2003/SCL"}

    # IEEE 9-Bus SCD ExtRef & CID
    net9 = build_ieee9_iec()
    ieds9 = build_ieee9_ieds(net9)
    scd9 = generate_scd_xml(net9, ieds9)
    root9 = etree.fromstring(scd9.encode("utf-8"))
    ext_refs9 = root9.findall(".//scl:IED//scl:LDevice[@inst='CTRL']/scl:LN0/scl:Inputs/scl:ExtRef", ns)
    assert len(ext_refs9) >= 24
    assert all(er.get("serviceType") == "GOOSE" for er in ext_refs9)
    assert any(er.get("lnClass") == "RBRF" and er.get("doName") == "OpEx" for er in ext_refs9)
    assert any(er.get("lnClass") == "PTRC" and er.get("doName") == "Tr" for er in ext_refs9)

    ied_l45 = next(i for i in ieds9 if i.ied_id == "IED_L45")
    cid_xml = generate_cid_xml(net9, ied_l45)
    croot = etree.fromstring(cid_xml.encode("utf-8"))
    assert len(croot.findall("scl:IED", ns)) == 1
    assert croot.find("scl:IED", ns).get("name") == "IED_L45"
    assert croot.find("scl:Communication", ns) is not None
    assert croot.find("scl:Substation", ns) is not None
    assert croot.find("scl:DataTypeTemplates", ns) is not None
    assert len(croot.findall(".//scl:Inputs/scl:ExtRef", ns)) >= 2
    assert croot.find(".//scl:Private[@type='SIEMENS-SIPROTEC5-SETTINGS']", ns) is not None

    # IEEE 33-Bus SCD FLISR ExtRef
    net33 = build_ieee33_iec()
    ieds33 = build_ieee33_ieds(net33)
    scd33 = generate_scd_xml(net33, ieds33)
    root33 = etree.fromstring(scd33.encode("utf-8"))
    flisr_refs = root33.findall(".//scl:IED[@name='IED_FLISR_TIE']//scl:Inputs/scl:ExtRef", ns)
    assert len(flisr_refs) >= 6
    assert any("FLISR" in (er.get("intAddr") or "") for er in flisr_refs)
