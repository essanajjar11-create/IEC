from __future__ import annotations

import os

os.environ["ENABLE_MODBUS"] = "0"

from fastapi.testclient import TestClient

from app.main import app


def test_api_end_to_end_flows() -> None:
    with TestClient(app) as client:
        r = client.get("/api/health")
        assert r.status_code == 200
        assert r.json()["status"] == "ok"

        # Initial IEEE 9-Bus state
        st = client.get("/api/state").json()
        assert st["network"]["network_id"] == "ieee9_iec"
        assert st["power_flow"]["converged"] is True

        # Compare algorithms
        cmp_res = client.post("/api/powerflow/compare", json={"zip_preset": "constant_pq"})
        assert cmp_res.status_code == 200
        assert len(cmp_res.json()["summary"]) == 4

        # IEC design report
        iec_res = client.get("/api/iec/design?mode=max")
        assert iec_res.status_code == 200
        assert len(iec_res.json()["iec_60909"]) == 9

        # Inject permanent fault on L4-5 -> 86 lockout
        flt = client.post("/api/scada/fault", json={
            "target_type": "branch",
            "target_id": "L4-5",
            "fault_type": "3PH",
            "distance_pct": 35.0,
            "permanent": True,
        })
        assert flt.status_code == 200
        assert len(flt.json()["summary"]) >= 1

        # Reset and verify breaker closes
        client.post("/api/scada/fault/clear")
        cb_res = client.post("/api/scada/breaker", json={"breaker_id": "CB_L45", "action": "OPEN"})
        assert cb_res.status_code == 200
        assert cb_res.json()["ok"] is True

        # Switch to IEEE 33-Bus and inject permanent fault on B6-7 -> FLISR
        sw = client.post("/api/network/select", json={"network_id": "ieee33_iec"})
        assert sw.status_code == 200
        assert sw.json()["network"]["network_id"] == "ieee33_iec"

        flt33 = client.post("/api/scada/fault", json={
            "target_type": "branch",
            "target_id": "B6-7",
            "fault_type": "3PH",
            "permanent": True,
            "enable_flisr": True,
        })
        assert flt33.status_code == 200
        assert flt33.json()["flisr"]["executed"] is True

        # SCD XML endpoint
        scd = client.get("/api/iec61850/scd")
        assert scd.status_code == 200
        assert "IEC61850_StationBus" in scd.text

        # WebSocket initial snapshot push
        with client.websocket_connect("/ws/scada") as ws:
            msg = ws.receive_json()
            assert msg["type"] == "state"
            assert msg["data"]["network"]["network_id"] == "ieee33_iec"

        # Restore IEEE 9-Bus default
        client.post("/api/network/select", json={"network_id": "ieee9_iec"})
