from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, WebSocket, WebSocketDisconnect
from fastapi.responses import HTMLResponse, Response

from app.core.siprotec5.cfc_engine import get_cfc_logic_snapshot
from app.core.siprotec5.scl_generator import generate_icd_xml, generate_scd_xml
from app.models.schemas import (
    AlarmAckRequest,
    BreakerCommandRequest,
    BusConfigUpdateRequest,
    BusLoadUpdateRequest,
    FaultInjectionRequest,
    IedCommandRequest,
    IedInjectTestRequest,
    IedSettingsUpdateRequest,
    N1ContingencyRequest,
    NetworkSelectRequest,
    PlaybackControlRequest,
    PowerFlowCompareRequest,
    PowerFlowRequest,
    PvCurveRequest,
    QstsRequest,
    ReconfigureRequest,
    SboBreakerRequest,
    ScenarioRunRequest,
)
from app.services.simulation_manager import sim_manager

router = APIRouter()


@router.get("/api/health")
async def health() -> dict:
    return {
        "status": "ok",
        "network_id": sim_manager.network.network_id,
        "modbus_running": sim_manager.modbus_server.running,
        "modbus_port": sim_manager.modbus_server.port,
    }


@router.get("/api/state")
async def get_state() -> dict:
    return sim_manager.get_state()


@router.post("/api/network/select")
async def select_network(req: NetworkSelectRequest) -> dict:
    sim_manager.load_network(req.network_id)
    await sim_manager.broadcast()
    return sim_manager.get_state()


@router.post("/api/network/reset")
async def reset_network() -> dict:
    sim_manager.reset_network()
    await sim_manager.broadcast()
    return sim_manager.get_state()


@router.post("/api/powerflow/run")
async def run_powerflow(req: PowerFlowRequest) -> dict:
    result = sim_manager.run_pf_command(
        algorithm=req.algorithm,
        zip_preset=req.zip_preset,
        tol=req.tol,
        max_iter=req.max_iter,
        enforce_q_limits=req.enforce_q_limits,
        oltc_enabled=req.oltc_enabled,
    )
    await sim_manager.broadcast()
    return result


@router.post("/api/powerflow/compare")
async def compare_powerflow(req: PowerFlowCompareRequest) -> dict:
    return sim_manager.compare_pf(zip_preset=req.zip_preset)


# --- Batch A: Advanced Grid Analysis Endpoints ---


@router.post("/api/analysis/n1")
async def analysis_n1(req: N1ContingencyRequest) -> dict:
    return sim_manager.run_n1_analysis(zip_preset=req.zip_preset)


@router.post("/api/analysis/qsts")
async def analysis_qsts(req: QstsRequest) -> dict:
    return sim_manager.run_qsts_analysis(
        profile_name=req.profile_name,
        zip_preset=req.zip_preset,
        auto_cap_control=req.auto_cap_control,
    )


@router.post("/api/analysis/pv-curve")
async def analysis_pv_curve(req: PvCurveRequest) -> dict:
    return sim_manager.run_pv_curve_analysis(
        target_bus_id=req.target_bus_id,
        zip_preset=req.zip_preset,
    )


@router.post("/api/analysis/reconfigure")
async def analysis_reconfigure(req: ReconfigureRequest) -> dict:
    res = sim_manager.run_reconfiguration(apply=req.apply)
    if res.get("applied"):
        await sim_manager.broadcast()
    return res


@router.get("/api/analysis/benchmark")
async def analysis_benchmark() -> dict:
    return sim_manager.run_benchmark()


@router.post("/api/simulation/playback")
async def control_playback(req: PlaybackControlRequest) -> dict:
    state = sim_manager.update_playback(
        playing=req.playing,
        hour=req.hour,
        profile=req.profile,
        load_scale=req.load_scale,
        zip_preset=req.zip_preset,
    )
    await sim_manager.broadcast()
    return state


@router.post("/api/load/bus")
async def update_bus_load(req: BusLoadUpdateRequest) -> dict:
    try:
        state = sim_manager.update_bus_load(req.bus_id, req.p_load_mw, req.q_load_mvar)
        await sim_manager.broadcast()
        return state
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/api/load/bus/config")
async def update_bus_config(req: BusConfigUpdateRequest) -> dict:
    try:
        state = sim_manager.update_bus_config(
            bus_id=req.bus_id,
            load_class=req.load_class,
            shunt_enabled=req.shunt_enabled,
            shunt_rated_mvar=req.shunt_rated_mvar,
        )
        await sim_manager.broadcast()
        return state
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


# --- Batch B: IEC Design & Protection Characteristics ---


@router.get("/api/iec/design")
async def get_iec_design(
    mode: str = Query(default="max", pattern="^(max|min)$"),
    tk_s: float = Query(default=0.5, ge=0.05, le=5.0),
    tcc_path: str | None = Query(default=None),
) -> dict:
    return sim_manager.get_iec_design(sc_mode=mode, tk_s=tk_s, tcc_path=tcc_path)


@router.get("/api/protection/rx/{ied_id}")
async def get_protection_rx(ied_id: str) -> dict:
    try:
        return sim_manager.get_rx_diagram(ied_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/api/protection/diff/{ied_id}")
async def get_protection_diff(ied_id: str) -> dict:
    try:
        return sim_manager.get_diff_characteristic(ied_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


# --- Batch C: SCADA SBOw, Synchrocheck, Faults, COMTRADE, Scenarios, Report ---


@router.get("/api/scada/synchrocheck/{breaker_id}")
async def get_synchrocheck(breaker_id: str) -> dict:
    try:
        return sim_manager.get_synchrocheck(breaker_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/api/scada/breaker")
async def command_breaker(req: BreakerCommandRequest) -> dict:
    try:
        res = sim_manager.operate_breaker(req.breaker_id, req.action)
        await sim_manager.broadcast()
        return res
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/api/scada/breaker/sbo")
async def command_breaker_sbo(req: SboBreakerRequest) -> dict:
    try:
        res = sim_manager.operate_breaker_sbo(
            breaker_id=req.breaker_id,
            action=req.action,
            phase=req.phase,
            bypass_sync=req.bypass_sync,
        )
        await sim_manager.broadcast()
        return res
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/api/scada/fault")
async def inject_fault(req: FaultInjectionRequest) -> dict:
    res = sim_manager.inject_fault(
        target_type=req.target_type,
        target_id=req.target_id,
        fault_type=req.fault_type,
        distance_pct=req.distance_pct,
        rf_ohm=req.rf_ohm,
        permanent=req.permanent,
        enable_flisr=req.enable_flisr,
    )
    await sim_manager.broadcast()
    return res


@router.post("/api/scada/fault/clear")
async def clear_faults() -> dict:
    state = sim_manager.clear_faults()
    await sim_manager.broadcast()
    return state


@router.post("/api/scada/alarms/ack")
async def ack_alarms(req: AlarmAckRequest) -> dict:
    res = sim_manager.ack_alarms(req.alarm_id)
    await sim_manager.broadcast()
    return res


@router.get("/api/scada/soe/export")
async def export_soe_csv() -> Response:
    csv_data = sim_manager.export_soe_csv()
    return Response(
        content=csv_data,
        media_type="text/csv",
        headers={"Content-Disposition": 'attachment; filename="soe_log.csv"'},
    )


@router.get("/api/comtrade/latest")
async def get_comtrade_latest(demo: bool = Query(default=False)) -> dict:
    return sim_manager.get_comtrade_latest(demo=demo)


@router.get("/api/comtrade/download/{ext}")
async def download_comtrade(ext: str) -> Response:
    ext_l = ext.lower()
    if ext_l not in ("cfg", "dat"):
        raise HTTPException(status_code=400, detail="ext must be 'cfg' or 'dat'")
    rec = sim_manager.latest_comtrade
    if not rec:
        raise HTTPException(status_code=404, detail="No COMTRADE record available. Trigger a fault first.")
    content = rec["cfg_text"] if ext_l == "cfg" else rec["dat_text"]
    fname = f"{rec.get('filename_base', 'fault_record')}.{ext_l}"
    return Response(
        content=content,
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{fname}"'},
    )


@router.get("/api/siprotec/ieds")
async def get_ieds() -> dict:
    return {"ieds": [i.to_dict() for i in sim_manager.ieds]}


@router.put("/api/siprotec/ieds/{ied_id}/settings")
async def update_ied_settings(ied_id: str, req: IedSettingsUpdateRequest) -> dict:
    try:
        res = sim_manager.update_ied_settings(ied_id, req.settings)
        await sim_manager.broadcast()
        return res
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/api/siprotec/ieds/{ied_id}/telemetry")
async def get_ied_telemetry(ied_id: str) -> dict:
    try:
        return sim_manager.get_ied_telemetry(ied_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/api/siprotec/ieds/{ied_id}/command")
async def execute_ied_command(ied_id: str, req: IedCommandRequest) -> dict:
    try:
        res = sim_manager.execute_ied_command(ied_id, req.command, req.params)
        await sim_manager.broadcast()
        return res
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.post("/api/siprotec/ieds/{ied_id}/inject-test")
async def inject_ied_secondary_test(ied_id: str, req: IedInjectTestRequest) -> dict:
    try:
        res = sim_manager.inject_ied_secondary_test(
            ied_id=ied_id,
            test_current_a=req.test_current_a,
            fault_type=req.fault_type,
            distance_pct=req.distance_pct,
            apply_to_grid=req.apply_to_grid,
        )
        await sim_manager.broadcast()
        return res
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/api/siprotec/cfc")
async def get_cfc() -> dict:
    return get_cfc_logic_snapshot(sim_manager.ieds, sim_manager.network.breakers, sim_manager.network.network_id)


@router.get("/api/iec61850/scd")
async def get_scd(download: bool = Query(default=False)) -> Response:
    xml_str = generate_scd_xml(sim_manager.network, sim_manager.ieds)
    filename = "substation_ieee9.scd" if sim_manager.network.network_id == "ieee9_iec" else "substation_ieee33.scd"
    headers = {"Content-Disposition": f'attachment; filename="{filename}"'} if download else {}
    return Response(content=xml_str, media_type="application/xml", headers=headers)


@router.get("/api/iec61850/icd/{model}")
async def get_icd(model: str, download: bool = Query(default=False)) -> Response:
    try:
        xml_str = generate_icd_xml(model)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    headers = {"Content-Disposition": f'attachment; filename="{model.upper()}.icd"'} if download else {}
    return Response(content=xml_str, media_type="application/xml", headers=headers)


@router.get("/api/iec61850/cid/{ied_id}")
async def get_cid(ied_id: str, download: bool = Query(default=False)) -> Response:
    try:
        xml_str = sim_manager.get_cid_xml(ied_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc
    headers = {"Content-Disposition": f'attachment; filename="{ied_id}.cid"'} if download else {}
    return Response(content=xml_str, media_type="application/xml", headers=headers)


@router.get("/api/iec61850/messages")
async def get_iec61850_messages(limit: int = Query(default=80, ge=1, le=200)) -> dict:
    return sim_manager.protocol_bus.get_messages(limit=limit)


@router.get("/api/modbus/registers")
async def get_modbus_registers() -> dict:
    return sim_manager.modbus_server.get_register_map()


@router.get("/api/scenarios")
async def list_scenarios() -> dict:
    return {"scenarios": sim_manager.get_scenarios()}


@router.post("/api/scenarios/run")
async def run_scenario(req: ScenarioRunRequest) -> dict:
    try:
        res = sim_manager.run_scenario(req.scenario_id)
        await sim_manager.broadcast()
        return res
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.get("/api/report/html")
async def get_engineering_report_html() -> HTMLResponse:
    html_str = sim_manager.generate_html_report()
    return HTMLResponse(content=html_str)


@router.websocket("/ws/scada")
async def websocket_scada(ws: WebSocket) -> None:
    await ws.accept()
    sim_manager.ws_clients.add(ws)
    try:
        await ws.send_json({"type": "state", "data": sim_manager.get_state()})
        while True:
            # Keep socket alive and ignore ping payloads
            await ws.receive_text()
    except WebSocketDisconnect:
        pass
    finally:
        sim_manager.ws_clients.discard(ws)
