from __future__ import annotations

import os

os.environ["ENABLE_MODBUS"] = "0"

from fastapi.testclient import TestClient

from app.main import app


def test_batch_a_analysis_and_bus_config_endpoints() -> None:
    with TestClient(app) as client:
        # Ensure clean IEEE 9-Bus start
        st = client.post("/api/network/select", json={"network_id": "ieee9_iec"}).json()
        assert st["network"]["network_id"] == "ieee9_iec"
        assert st["sbo_pending"] is None
        assert st["has_comtrade"] is False

        # Benchmark validation (IEEE 9-Bus)
        bm = client.get("/api/analysis/benchmark")
        assert bm.status_code == 200
        bm_data = bm.json()
        assert bm_data["network_id"] == "ieee9_iec"
        assert bm_data["all_passed"] is True
        assert bm_data["max_pct_error"] < 0.5
        assert len(bm_data["rows"]) >= 6

        # N-1 Contingency
        n1 = client.post("/api/analysis/n1", json={"zip_preset": "constant_pq"})
        assert n1.status_code == 200
        n1_data = n1.json()
        assert n1_data["total_tested"] == 9
        assert len(n1_data["cases"]) == 9
        assert n1_data["worst_case"] is not None

        # 24h QSTS with per_bus ZIP and auto cap control
        qsts = client.post(
            "/api/analysis/qsts",
            json={"profile_name": "mixed", "zip_preset": "per_bus", "auto_cap_control": True},
        )
        assert qsts.status_code == 200
        qsts_data = qsts.json()
        assert len(qsts_data["hourly"]) == 24
        assert qsts_data["total_energy_mwh"] > 0.0
        assert qsts_data["total_loss_mwh"] > 0.0

        # P-V Stability Nose Curve
        pv = client.post("/api/analysis/pv-curve", json={"target_bus_id": 5, "zip_preset": "constant_pq"})
        assert pv.status_code == 200
        pv_data = pv.json()
        assert pv_data["target_bus_id"] == 5
        assert pv_data["lambda_max"] > 1.0
        assert pv_data["stability_margin_mw"] > 0.0
        assert len(pv_data["points"]) >= 5

        # Reconfigure on 9-Bus -> not applicable
        rec9 = client.post("/api/analysis/reconfigure", json={"apply": False})
        assert rec9.status_code == 200
        assert rec9.json()["reconfiguration"]["applicable"] is False
        assert rec9.json()["applied"] is False

        # Bus config update: load_class + enable shunt capacitor on Bus 5
        v5_before = next(b["v_pu"] for b in st["power_flow"]["buses"] if b["bus_id"] == 5)
        cfg = client.post(
            "/api/load/bus/config",
            json={"bus_id": 5, "load_class": "industrial", "shunt_enabled": True, "shunt_rated_mvar": 25.0},
        )
        assert cfg.status_code == 200
        cfg_state = cfg.json()
        v5_after = next(b["v_pu"] for b in cfg_state["power_flow"]["buses"] if b["bus_id"] == 5)
        assert v5_after > v5_before  # Shunt capacitor boosts Bus 5 voltage
        b5_pf = next(b for b in cfg_state["power_flow"]["buses"] if b["bus_id"] == 5)
        assert b5_pf["shunt_q_mvar"] > 20.0
        assert b5_pf["load_class"] == "industrial"
        assert 0.0 < b5_pf["power_factor"] <= 1.0

        # Missing bus returns 404
        assert client.post("/api/load/bus/config", json={"bus_id": 999, "shunt_enabled": True}).status_code == 404

        # Switch to IEEE 33-Bus and verify optimal reconfiguration preview & apply
        client.post("/api/network/select", json={"network_id": "ieee33_iec"})
        bm33 = client.get("/api/analysis/benchmark").json()
        assert bm33["network_id"] == "ieee33_iec"
        assert bm33["all_passed"] is True

        rec_preview = client.post("/api/analysis/reconfigure", json={"apply": False})
        assert rec_preview.status_code == 200
        rec_data = rec_preview.json()
        assert rec_data["applied"] is False
        assert rec_data["reconfiguration"]["applicable"] is True
        assert rec_data["reconfiguration"]["opt_loss_mw"] < 0.145
        assert rec_data["reconfiguration"]["loss_reduction_pct"] > 25.0

        rec_apply = client.post("/api/analysis/reconfigure", json={"apply": True})
        assert rec_apply.status_code == 200
        rec_app_data = rec_apply.json()
        assert rec_app_data["applied"] is True
        assert rec_app_data["state"]["power_flow"]["total_loss_mw"] < 0.145
        assert rec_app_data["state"]["power_flow"]["min_v_pu"] > 0.935

        # Restore 9-Bus
        client.post("/api/network/select", json={"network_id": "ieee9_iec"})


def test_batch_b_iec_design_rx_and_diff_endpoints() -> None:
    with TestClient(app) as client:
        client.post("/api/network/select", json={"network_id": "ieee9_iec"})

        # IEC design with tk_s=1.0 and tcc_path=path_b
        r1 = client.get("/api/iec/design?mode=max&tk_s=0.1&tcc_path=path_b")
        r2 = client.get("/api/iec/design?mode=max&tk_s=1.0&tcc_path=path_b")
        assert r1.status_code == 200 and r2.status_code == 200
        d1, d2 = r1.json(), r2.json()
        assert d1["tk_s"] == 0.1 and d2["tk_s"] == 1.0
        assert d1["iec_60255_tcc"]["active_path"] == "path_b"
        assert len(d1["iec_60255_tcc"]["available_paths"]) == 3
        assert "ik2e_ka" in d1["iec_60909"][0]
        assert "m_factor" in d1["iec_60909"][0]
        assert len(d1["iec_60287"]) == 6  # 6 overhead lines on IEEE 9-Bus
        assert d1["iec_60909"][3]["ith_ka"] >= d2["iec_60909"][3]["ith_ka"]

        # 21 Distance R-X diagram for 7SA87
        rx = client.get("/api/protection/rx/IED_L45")
        assert rx.status_code == 200
        rx_data = rx.json()
        assert rx_data["applicable"] is True
        assert rx_data["ied_id"] == "IED_L45"
        assert len(rx_data["zones"]) == 3
        assert len(rx_data["zones"][0]["polygon"]) == 36
        assert client.get("/api/protection/rx/UNKNOWN_IED").status_code == 404

        # 87 Differential characteristic for 7UT85
        diff = client.get("/api/protection/diff/IED_T1")
        assert diff.status_code == 200
        diff_data = diff.json()
        assert diff_data["applicable"] is True
        assert diff_data["ied_id"] == "IED_T1"
        assert len(diff_data["curve"]) >= 4
        assert diff_data["operating_point"]["tripped"] is False
        assert client.get("/api/protection/diff/UNKNOWN_IED").status_code == 404


def test_batch_c_sbo_synchrocheck_llg_comtrade_cid_and_report() -> None:
    with TestClient(app) as client:
        client.post("/api/network/select", json={"network_id": "ieee9_iec"})

        # Synchrocheck on CB_L45
        sync = client.get("/api/scada/synchrocheck/CB_L45")
        assert sync.status_code == 200
        sync_data = sync.json()
        assert sync_data["breaker_id"] == "CB_L45"
        assert sync_data["sync_ok"] is True
        assert client.get("/api/scada/synchrocheck/NO_SUCH_CB").status_code == 404

        # SBOw: OPERATE without SELECT must be rejected
        rej = client.post(
            "/api/scada/breaker/sbo",
            json={"breaker_id": "CB_L45", "action": "OPEN", "phase": "OPERATE"},
        )
        assert rej.status_code == 200
        assert rej.json()["ok"] is False

        # SBOw: SELECT -> CANCEL clears pending token
        sel1 = client.post(
            "/api/scada/breaker/sbo",
            json={"breaker_id": "CB_L45", "action": "OPEN", "phase": "SELECT"},
        )
        assert sel1.status_code == 200
        assert sel1.json()["ok"] is True
        assert sel1.json()["sbo_pending"]["breaker_id"] == "CB_L45"
        assert sel1.json()["state"]["sbo_pending"]["action"] == "OPEN"

        canc = client.post(
            "/api/scada/breaker/sbo",
            json={"breaker_id": "CB_L45", "action": "OPEN", "phase": "CANCEL"},
        )
        assert canc.status_code == 200
        assert canc.json()["ok"] is True
        assert canc.json()["sbo_pending"] is None

        # SBOw: SELECT -> OPERATE opens CB_L45, then SELECT -> OPERATE closes it back
        assert client.post(
            "/api/scada/breaker/sbo",
            json={"breaker_id": "CB_L45", "action": "OPEN", "phase": "SELECT"},
        ).json()["ok"] is True
        op_open = client.post(
            "/api/scada/breaker/sbo",
            json={"breaker_id": "CB_L45", "action": "OPEN", "phase": "OPERATE"},
        )
        assert op_open.status_code == 200
        assert op_open.json()["ok"] is True
        cb_l45 = next(c for c in op_open.json()["state"]["network"]["breakers"] if c["breaker_id"] == "CB_L45")
        assert cb_l45["status"] == "OPEN"

        # SBOw: With CB_L45 open, Bus 5 sags (|dV| > 5%) so ANSI 25 blocks CLOSE without bypass_sync
        blocked_sync = client.post(
            "/api/scada/breaker/sbo",
            json={"breaker_id": "CB_L45", "action": "CLOSE", "phase": "SELECT", "bypass_sync": False},
        ).json()
        assert blocked_sync["ok"] is False
        assert blocked_sync["synchrocheck"]["sync_ok"] is False
        assert "RSYN1" in blocked_sync["message"]

        # SBOw: With bypass_sync=True, SELECT -> OPERATE closes CB_L45
        sel_bypass = client.post(
            "/api/scada/breaker/sbo",
            json={"breaker_id": "CB_L45", "action": "CLOSE", "phase": "SELECT", "bypass_sync": True},
        ).json()
        assert sel_bypass["ok"] is True
        op_close = client.post(
            "/api/scada/breaker/sbo",
            json={"breaker_id": "CB_L45", "action": "CLOSE", "phase": "OPERATE"},
        )
        assert op_close.status_code == 200
        assert op_close.json()["ok"] is True
        cb_l45_2 = next(c for c in op_close.json()["state"]["network"]["breakers"] if c["breaker_id"] == "CB_L45")
        assert cb_l45_2["status"] == "CLOSED"

        # SBOw: Dead-line/live-bus feeder breaker CB_F5 closes without bypass_sync
        assert client.post(
            "/api/scada/breaker/sbo",
            json={"breaker_id": "CB_F5", "action": "OPEN", "phase": "SELECT"},
        ).json()["ok"] is True
        assert client.post(
            "/api/scada/breaker/sbo",
            json={"breaker_id": "CB_F5", "action": "OPEN", "phase": "OPERATE"},
        ).json()["ok"] is True
        sel_f5 = client.post(
            "/api/scada/breaker/sbo",
            json={"breaker_id": "CB_F5", "action": "CLOSE", "phase": "SELECT", "bypass_sync": False},
        ).json()
        assert sel_f5["ok"] is True
        assert sel_f5["synchrocheck"]["mode"] == "DEAD_LINE_LIVE_BUS"
        assert client.post(
            "/api/scada/breaker/sbo",
            json={"breaker_id": "CB_F5", "action": "CLOSE", "phase": "OPERATE"},
        ).json()["ok"] is True

        # Before fault, COMTRADE latest returns available: false
        no_ct = client.get("/api/comtrade/latest").json()
        assert no_ct["available"] is False
        assert client.get("/api/comtrade/download/cfg").status_code == 404

        # LLG fault triggers dual-end POTT GOOSE + generates COMTRADE
        flt = client.post(
            "/api/scada/fault",
            json={
                "target_type": "branch",
                "target_id": "L4-5",
                "fault_type": "LLG",
                "distance_pct": 40.0,
                "permanent": True,
            },
        )
        assert flt.status_code == 200
        flt_data = flt.json()
        assert flt_data["comtrade_available"] is True
        assert len(flt_data["pott_events"]) >= 1
        assert flt_data["state"]["has_comtrade"] is True

        # Active fault reflected on R-X diagram
        rx_fault = client.get("/api/protection/rx/IED_L45").json()
        assert rx_fault["fault_point"] is not None
        assert rx_fault["fault_point"]["zone_hit"] == "Zone 1"

        # COMTRADE latest & downloadable .cfg/.dat
        ct = client.get("/api/comtrade/latest").json()
        assert ct["available"] is True
        assert ct["fault_type"] == "LLG"
        assert len(ct["samples"]) == 240
        cfg_dl = client.get("/api/comtrade/download/cfg")
        dat_dl = client.get("/api/comtrade/download/dat")
        assert cfg_dl.status_code == 200
        assert "attachment" in cfg_dl.headers.get("content-disposition", "")
        assert "ASCII" in cfg_dl.text
        assert dat_dl.status_code == 200
        assert len(dat_dl.text.strip().splitlines()) == 480
        assert client.get("/api/comtrade/download/invalid").status_code == 400

        # Per-IED .cid XML endpoint
        cid = client.get("/api/iec61850/cid/IED_L45?download=true")
        assert cid.status_code == 200
        assert "IED_L45" in cid.text
        assert "ExtRef" in cid.text
        assert 'filename="IED_L45.cid"' in cid.headers.get("content-disposition", "")
        assert client.get("/api/iec61850/cid/NO_SUCH_IED").status_code == 404

        # Print-ready HTML Engineering Report
        rep = client.get("/api/report/html")
        assert rep.status_code == 200
        assert "text/html" in rep.headers.get("content-type", "")
        assert "Print / Save as PDF" in rep.text
        assert "IEC 60909" in rep.text
        assert "IEC 60287" in rep.text
        assert "SIPROTEC 5 IED Settings Schedule" in rep.text

        # Clear faults & check ?demo=true COMTRADE fallback on clean network
        client.post("/api/network/reset")
        demo_ct = client.get("/api/comtrade/latest?demo=true").json()
        assert demo_ct["available"] is True
        assert len(demo_ct["samples"]) == 240


def test_all_six_turnkey_demo_scenarios() -> None:
    with TestClient(app) as client:
        sc_list = client.get("/api/scenarios")
        assert sc_list.status_code == 200
        scenarios = sc_list.json()["scenarios"]
        ids = [s["id"] for s in scenarios]
        assert ids == [
            "peak_summer_cap",
            "n1_line_outage",
            "transient_ar79",
            "permanent_lockout_cilo",
            "stuck_breaker_50bf",
            "ieee33_flisr",
        ]

        # 1. peak_summer_cap
        r1 = client.post("/api/scenarios/run", json={"scenario_id": "peak_summer_cap"}).json()
        assert r1["ok"] is True
        assert r1["state"]["hour"] == 18
        assert r1["state"]["zip_preset"] == "per_bus"
        assert r1["state"]["algorithm"] == "mnr"
        assert any(b["shunt_enabled"] for b in r1["state"]["network"]["buses"])

        # 2. n1_line_outage
        r2 = client.post("/api/scenarios/run", json={"scenario_id": "n1_line_outage"}).json()
        assert r2["ok"] is True
        cb57 = next(c for c in r2["state"]["network"]["breakers"] if c["breaker_id"] == "CB_L57")
        assert cb57["status"] == "OPEN"

        # 3. transient_ar79
        r3 = client.post("/api/scenarios/run", json={"scenario_id": "transient_ar79"}).json()
        assert r3["ok"] is True
        assert r3["details"]["auto_reclose_79"]["reclosed"] is True
        assert r3["state"]["has_comtrade"] is True
        cb78 = next(c for c in r3["state"]["network"]["breakers"] if c["breaker_id"] == "CB_L78")
        assert cb78["status"] == "CLOSED"

        # 4. permanent_lockout_cilo
        r4 = client.post("/api/scenarios/run", json={"scenario_id": "permanent_lockout_cilo"}).json()
        assert r4["ok"] is True
        assert r4["details"]["cilo_block"]["ok"] is False
        cb45 = next(c for c in r4["state"]["network"]["breakers"] if c["breaker_id"] == "CB_L45")
        assert cb45["status"] == "LOCKOUT"
        assert any("CILO1" in a["message"] for a in r4["state"]["alarms"])

        # 5. stuck_breaker_50bf
        r5 = client.post("/api/scenarios/run", json={"scenario_id": "stuck_breaker_50bf"}).json()
        assert r5["ok"] is True
        assert r5["details"]["breaker_failure_50bf"] is not None
        assert r5["details"]["breaker_failure_50bf"]["isolated_bus_id"] == 4
        assert len(r5["details"]["breaker_failure_50bf"]["backup_breakers_tripped"]) >= 1

        # 6. ieee33_flisr
        r6 = client.post("/api/scenarios/run", json={"scenario_id": "ieee33_flisr"}).json()
        assert r6["ok"] is True
        assert r6["state"]["network"]["network_id"] == "ieee33_iec"
        assert r6["details"]["flisr"]["executed"] is True
        assert r6["details"]["energized_buses"] == 33

        # Unknown scenario returns 404
        assert client.post("/api/scenarios/run", json={"scenario_id": "does_not_exist"}).status_code == 404

        # Restore nominal IEEE 9-Bus at end of test
        client.post("/api/network/select", json={"network_id": "ieee9_iec"})
