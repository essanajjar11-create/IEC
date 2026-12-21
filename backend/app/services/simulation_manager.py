from __future__ import annotations

import asyncio
import csv
import io
import math
import os
import re
import time
import uuid
from collections import deque
from datetime import datetime, timezone
from typing import Any

from fastapi import WebSocket

from app.core.advanced_analysis import (
    apply_reconfiguration_33bus,
    run_benchmark_validation,
    run_n1_contingency,
    run_optimal_reconfiguration_33bus,
    run_pv_curve_cpf,
    run_qsts_24h,
)
from app.core.iec_design import (
    compute_fault_currents,
    generate_diff_87_characteristic,
    generate_iec_design_report,
    generate_rx_distance_diagram,
    generate_tcc_curves,
)
from app.core.load_models import LOAD_PROFILES_24H, ZIP_PRESETS, get_load_multiplier
from app.core.networks.base import NetworkData
from app.core.networks.ieee9_iec import build_ieee9_iec
from app.core.networks.ieee33_iec import build_ieee33_iec
from app.core.power_flow import AlgorithmType, PowerFlowResult, compare_algorithms, run_power_flow
from app.core.siprotec5.cfc_engine import (
    build_dual_end_pott_events,
    check_cilo_interlock,
    evaluate_synchrocheck_25,
    execute_auto_reclose_79,
    execute_breaker_failure_50bf,
    execute_flisr_33bus,
    get_cfc_logic_snapshot,
    sbo_select_check,
)
from app.core.siprotec5.comtrade_gen import generate_comtrade_record
from app.core.siprotec5.ied_models import (
    SiprotecIED,
    build_ieds_for_network,
    evaluate_protection,
    evaluate_secondary_injection,
)
from app.core.siprotec5.protocol_bus import AsyncModbusTcpServer, ProtocolBus
from app.core.siprotec5.scl_generator import generate_cid_xml, save_scl_files
from app.services.report_generator import generate_engineering_report_html

SBO_TTL_SECONDS = 30.0

DEMO_SCENARIOS: list[dict[str, Any]] = [
    {
        "id": "peak_summer_cap",
        "name": "Peak Summer + Shunt Caps & OLTC",
        "short_label": "Peak Summer + Caps",
        "network_id": "ieee9_iec",
        "category": "Voltage Control",
        "description": "IEEE 9-Bus at hour 18 peak (1.15x) with per-bus ZIP loads, switched shunt capacitor banks (+60 Mvar), and MNR OLTC regulation.",
        "highlights": ["Per-Bus ZIP", "Shunt Caps ON", "MNR OLTC"],
    },
    {
        "id": "n1_line_outage",
        "name": "N-1 Line Outage (L5-7)",
        "short_label": "N-1 Line Outage",
        "network_id": "ieee9_iec",
        "category": "Contingency",
        "description": "Opens CB_L57 on 220 kV transmission corridor L5-7 to demonstrate post-contingency power flow redistribution and voltage sag.",
        "highlights": ["CB_L57 OPEN", "Flow Redistribution", "N-1 Security"],
    },
    {
        "id": "transient_ar79",
        "name": "Transient Fault (79 Auto-Reclose)",
        "short_label": "Transient Fault (79 AR)",
        "network_id": "ieee9_iec",
        "category": "Protection",
        "description": "Injects a transient SLG fault on L7-8 cleared by 7SA87 Zone 1 + POTT teleprotection and automatically restored via ANSI 79 Auto-Reclose.",
        "highlights": ["7SA87 Zone 1", "79 Auto-Reclose", "COMTRADE"],
    },
    {
        "id": "permanent_lockout_cilo",
        "name": "Permanent Fault (86 Lockout + CILO1)",
        "short_label": "Permanent Fault (86 + CILO)",
        "network_id": "ieee9_iec",
        "category": "Interlocking",
        "description": "Permanent 3PH fault on L4-5 (30%) latching ANSI 86 Lockout and demonstrating a CILO1 bay-interlock blocked close attempt.",
        "highlights": ["86 Lockout", "CILO1 Block", "COMTRADE"],
    },
    {
        "id": "stuck_breaker_50bf",
        "name": "Stuck Breaker (50BF GOOSE Back-Trip)",
        "short_label": "Stuck Breaker (50BF GOOSE)",
        "network_id": "ieee9_iec",
        "category": "Breaker Failure",
        "description": "Arms stuck-breaker failure on CB_L45 and injects a 3PH fault on L4-5, triggering IEC 61850 GOOSE RBRF1 (50BF) back-trip on Bus 4.",
        "highlights": ["Stuck CB_L45", "50BF GOOSE", "Bus 4 Isolation"],
    },
    {
        "id": "ieee33_flisr",
        "name": "IEEE 33-Bus FLISR Self-Healing",
        "short_label": "IEEE 33-Bus FLISR",
        "network_id": "ieee33_iec",
        "category": "Distribution Automation",
        "description": "Switches to IEEE 33-Bus (12.66 kV), injects a permanent 3PH fault on B6-7, and executes FLISR tie-switch restoration keeping all 33 buses energized.",
        "highlights": ["7SJ85 Trip", "FLISR Tie Close", "33/33 Energized"],
    },
]


def _utc_ms() -> str:
    return datetime.now(timezone.utc).strftime("%H:%M:%S.%f")[:-3]


def _utc_iso_ms() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _epoch_to_iso_ms(epoch_s: float) -> str:
    return datetime.fromtimestamp(epoch_s, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _wrap_angle_deg(deg: float) -> float:
    return ((deg + 180.0) % 360.0) - 180.0


def _parse_ct_ratio(ct_str: str) -> float:
    """Parse CT ratio string like '800/1 A' or '600/5 A' into primary/secondary ratio."""
    m = re.search(r"([0-9]+(?:\.[0-9]+)?)\s*/\s*([0-9]+(?:\.[0-9]+)?)", ct_str)
    if not m:
        return 800.0
    num, den = float(m.group(1)), float(m.group(2))
    return num / max(den, 1e-6)


def _parse_vt_ratio(vt_str: str) -> float:
    """Parse VT ratio string like '220 kV/100 V' or '12.66 kV/100 V' into primary_V/secondary_V."""
    m = re.search(r"([0-9]+(?:\.[0-9]+)?)\s*(kV|V)?\s*/\s*([0-9]+(?:\.[0-9]+)?)\s*(kV|V)?", vt_str, re.IGNORECASE)
    if not m:
        return 2200.0
    num = float(m.group(1))
    num_unit = (m.group(2) or "kV").lower()
    den = float(m.group(3))
    den_unit = (m.group(4) or "V").lower()
    if num_unit == "kv":
        num *= 1000.0
    if den_unit == "kv":
        den *= 1000.0
    return num / max(den, 1e-6)


class SimulationManager:
    """Central co-simulation orchestrator connecting Power Flow, IEC Design, SIPROTEC 5, IEC 61850, Modbus TCP, and SCADA WebSockets."""

    def __init__(self) -> None:
        self.protocol_bus = ProtocolBus(max_frames=200)
        self.modbus_server = AsyncModbusTcpServer(
            host="127.0.0.1",
            port=int(os.getenv("MODBUS_PORT", "5020")),
            on_coil_write=self._handle_modbus_coil_write,
        )
        self.ws_clients: set[WebSocket] = set()
        self._bg_task: asyncio.Task | None = None

        self.network: NetworkData = build_ieee9_iec()
        self.ieds: list[SiprotecIED] = []
        self.algorithm: AlgorithmType = "nr"
        self.zip_preset: str = "constant_pq"
        self.profile_name: str = "mixed"
        self.hour: int = 12
        self.load_scale: float = 1.0
        self.playing: bool = False
        self.frequency_hz: float = 50.0
        self.sc_mode: str = "max"
        self.tk_s: float = 0.5
        self.tcc_path: str | None = None

        self.pf_result: PowerFlowResult | None = None
        self.iec_design: dict = {}
        self.active_faults: list[dict] = []
        self.alarms: list[dict] = []
        self.soe_log: deque[dict] = deque(maxlen=250)
        self.trends: deque[dict] = deque(maxlen=60)
        self.scl_files: dict[str, str] = {}

        self.sbo_pending: dict[str, Any] | None = None
        self.latest_comtrade: dict[str, Any] | None = None
        self.last_n1: dict[str, Any] | None = None
        self.last_qsts: dict[str, Any] | None = None

        self.load_network("ieee9_iec")

    def _build_network(self, network_id: str) -> NetworkData:
        if network_id == "ieee33_iec":
            return build_ieee33_iec()
        return build_ieee9_iec()

    def load_network(self, network_id: str) -> None:
        self.network = self._build_network(network_id)
        self.ieds = build_ieds_for_network(self.network)
        self.algorithm = "bfs" if network_id == "ieee33_iec" else "nr"
        self.zip_preset = "constant_pq"
        self.profile_name = "mixed"
        self.hour = 12
        self.load_scale = 1.0
        self.playing = False
        self.frequency_hz = 50.0
        self.tk_s = 0.5
        self.tcc_path = None
        self.active_faults = []
        self.alarms = []
        self.soe_log.clear()
        self.trends.clear()
        self.protocol_bus.clear()
        self.sbo_pending = None
        self.latest_comtrade = None
        self.last_n1 = None
        self.last_qsts = None

        self._solve_and_sync(rebuild_iec=True)
        self.scl_files = save_scl_files(self.network, self.ieds)
        self._log_soe("SYSTEM", "INFO", f"Loaded {self.network.name} ({len(self.network.buses)} buses, {len(self.ieds)} SIPROTEC 5 IEDs)")
        self._publish_mms_snapshot()

    def reset_network(self) -> None:
        self.load_network(self.network.network_id)

    def _apply_load_scaling(self) -> None:
        mult = self.load_scale * (get_load_multiplier(self.profile_name, self.hour) if self.playing else 1.0)
        for b in self.network.buses.values():
            b.p_load_mw = round(b.base_p_load_mw * mult, 5)
            b.q_load_mvar = round(b.base_q_load_mvar * mult, 5)

    def _update_frequency(self) -> None:
        if not self.pf_result:
            return
        base_freq = self.network.frequency_hz
        if self.active_faults:
            self.frequency_hz = round(base_freq - 0.18, 2)
        else:
            ratio = self.pf_result.total_load_mw / max(sum(b.base_p_load_mw for b in self.network.buses.values()), 1e-6)
            self.frequency_hz = round(base_freq - (ratio - 1.0) * 0.08, 2)

    def _solve_and_sync(self, rebuild_iec: bool = False, apply_scaling: bool = True) -> None:
        if apply_scaling:
            self._apply_load_scaling()
        self.pf_result = run_power_flow(self.network, algorithm=self.algorithm, zip_preset=self.zip_preset)
        if rebuild_iec or not self.iec_design:
            self.iec_design = generate_iec_design_report(
                self.network,
                self.pf_result,
                sc_mode=self.sc_mode,
                ieds=self.ieds,
                tk_s=self.tk_s,
                tcc_path=self.tcc_path,
            )
        else:
            self.iec_design["iec_60255_tcc"] = generate_tcc_curves(
                self.network, self.ieds, tcc_path=self.tcc_path, sc_rows=self.iec_design.get("iec_60909")
            )

        self._update_frequency()
        self._record_trend()
        self.modbus_server.sync_state(
            self.pf_result.to_dict(),
            [cb.to_dict() for cb in self.network.breakers.values()],
            self.frequency_hz,
        )

    def _record_trend(self) -> None:
        if not self.pf_result:
            return
        sample_buses = (
            [5, 6, 8] if self.network.network_id == "ieee9_iec" else [6, 12, 18, 33]
        )
        bmap = {b.bus_id: b.v_pu for b in self.pf_result.buses}
        point: dict[str, Any] = {
            "time": _utc_ms(),
            "hour": self.hour,
            "total_gen_mw": round(self.pf_result.total_gen_mw, 2),
            "total_load_mw": round(self.pf_result.total_load_mw, 2),
            "total_loss_mw": round(self.pf_result.total_loss_mw, 4),
            "min_v_pu": round(self.pf_result.min_v_pu, 4),
            "frequency_hz": self.frequency_hz,
        }
        for bid in sample_buses:
            point[f"v_b{bid}"] = round(bmap.get(bid, 0.0), 4)
        self.trends.append(point)

    def _log_soe(self, source: str, severity: str, message: str, detail: str = "") -> dict:
        entry = {
            "id": str(uuid.uuid4())[:8],
            "timestamp": _utc_iso_ms(),
            "time_short": _utc_ms(),
            "source": source,
            "severity": severity,
            "message": message,
            "detail": detail,
        }
        self.soe_log.appendleft(entry)
        return entry

    def _raise_alarm(self, source: str, severity: str, message: str) -> dict:
        alarm = {
            "id": str(uuid.uuid4())[:8],
            "timestamp": _utc_iso_ms(),
            "time_short": _utc_ms(),
            "source": source,
            "severity": severity,  # CRITICAL | WARNING | INFO
            "message": message,
            "acked": False,
        }
        self.alarms.insert(0, alarm)
        self.alarms = self.alarms[:100]
        return alarm

    def _publish_mms_snapshot(self) -> None:
        if not self.pf_result:
            return
        bmap = {b.bus_id: b for b in self.pf_result.buses}
        for ied in self.ieds[:4]:
            cb = self.network.breakers.get(ied.breaker_id)
            bid = cb.bus_id if (cb and cb.bus_id) else 1
            bus_r = bmap.get(bid)
            if bus_r:
                self.protocol_bus.publish_mms(ied.ied_id, "MEAS/MMXU1.PhV.phsA.cVal.mag.f", round(bus_r.v_kv, 2), "kV")
            self.protocol_bus.publish_mms(ied.ied_id, "CTRL/XCBR1.Pos.stVal", "ON (closed)" if (cb and cb.is_closed) else "OFF (open)", "")

    def _handle_modbus_coil_write(self, coil_addr: int, closed: bool) -> None:
        breakers = list(self.network.breakers.values())
        if 0 <= coil_addr < len(breakers):
            cb = breakers[coil_addr]
            action = "CLOSE" if closed else "OPEN"
            self.operate_breaker(cb.breaker_id, action)
            self._log_soe("MODBUS-TCP", "INFO", f"External FC05 write coil {coil_addr} -> {cb.breaker_id} {action}")

    def _get_sbo_pending_public(self) -> dict[str, Any] | None:
        if not self.sbo_pending:
            return None
        now = time.time()
        expires_epoch = float(self.sbo_pending.get("expires_epoch", 0.0))
        if now >= expires_epoch:
            self.sbo_pending = None
            return None
        return {
            "breaker_id": self.sbo_pending["breaker_id"],
            "action": self.sbo_pending["action"],
            "bypass_sync": self.sbo_pending["bypass_sync"],
            "selected_at": self.sbo_pending["selected_at"],
            "expires_at": self.sbo_pending["expires_at"],
            "remaining_s": round(max(0.0, expires_epoch - now), 1),
        }

    # --- Power Flow & Advanced Grid Analysis (Batch A) ---

    def run_pf_command(
        self,
        algorithm: AlgorithmType,
        zip_preset: str,
        tol: float = 1e-6,
        max_iter: int = 40,
        enforce_q_limits: bool = True,
        oltc_enabled: bool = True,
    ) -> dict:
        self.algorithm = algorithm
        self.zip_preset = zip_preset
        self._apply_load_scaling()
        res = run_power_flow(
            self.network,
            algorithm=algorithm,
            zip_preset=zip_preset,
            tol=tol,
            max_iter=max_iter,
            enforce_q_limits=enforce_q_limits,
            oltc_enabled=oltc_enabled,
        )
        self.pf_result = res
        self._update_frequency()
        self._record_trend()
        self.modbus_server.sync_state(res.to_dict(), [cb.to_dict() for cb in self.network.breakers.values()], self.frequency_hz)
        self._log_soe(
            "PF-ENGINE",
            "INFO" if res.converged else "WARNING",
            f"{res.algorithm_label}: {'CONVERGED' if res.converged else 'NO CONVERGENCE'} in {res.iterations} iter ({res.solve_time_ms:.2f} ms)",
        )
        return res.to_dict()

    def compare_pf(self, zip_preset: str | None = None) -> dict:
        zp = zip_preset or self.zip_preset
        self._apply_load_scaling()
        return compare_algorithms(self.network, zip_preset=zp)

    def run_n1_analysis(self, zip_preset: str = "constant_pq") -> dict:
        result = run_n1_contingency(self.network, zip_preset=zip_preset)
        self.last_n1 = result
        sev = "WARNING" if result["critical_count"] > 0 else "INFO"
        self._log_soe(
            "PF-ENGINE",
            sev,
            f"N-1 Contingency scan ({result['total_tested']} outages): {result['critical_count']} CRITICAL, {result['warning_count']} WARNING",
        )
        return result

    def run_qsts_analysis(
        self,
        profile_name: str = "mixed",
        zip_preset: str = "per_bus",
        auto_cap_control: bool = False,
    ) -> dict:
        result = run_qsts_24h(
            self.network,
            profile_name=profile_name,
            zip_preset=zip_preset,
            auto_cap_control=auto_cap_control,
        )
        self.last_qsts = result
        self._log_soe(
            "PF-ENGINE",
            "INFO",
            f"24h QSTS ({profile_name}/{zip_preset}): {result['total_energy_mwh']:.2f} MWh served, {result['total_loss_mwh']:.3f} MWh loss ({result['loss_pct']:.2f}%)",
        )
        return result

    def run_pv_curve_analysis(
        self,
        target_bus_id: int | None = None,
        zip_preset: str = "constant_pq",
    ) -> dict:
        result = run_pv_curve_cpf(self.network, target_bus_id=target_bus_id, zip_preset=zip_preset)
        self._log_soe(
            "PF-ENGINE",
            "INFO",
            f"P-V Stability Curve (Bus {result['target_bus_id']}): λ_max={result['lambda_max']:.2f}, Margin={result['stability_margin_mw']:.2f} MW ({result['stability_margin_pct']:.1f}%)",
        )
        return result

    def run_reconfiguration(self, apply: bool = False) -> dict:
        reconfig = run_optimal_reconfiguration_33bus(self.network)
        applied = False
        if apply and reconfig.get("applicable"):
            apply_reconfiguration_33bus(
                self.network,
                reconfig["open_branches"],
                reconfig["close_ties"],
            )
            self._solve_and_sync(rebuild_iec=False, apply_scaling=False)
            applied = True
            self.protocol_bus.publish_goose(
                "IED_FLISR_TIE",
                "01:0C:CD:01:01:20",
                "0x0120",
                f"OPT_RECONFIG(Close:{','.join(reconfig['close_ties'])})",
                True,
                3.0,
            )
            self._log_soe(
                "RECONFIG",
                "INFO",
                f"Applied optimal radial reconfiguration: open {reconfig['open_branches']}, close {reconfig['close_ties']} "
                f"(loss {reconfig['base_loss_mw']*1000:.1f} -> {reconfig['opt_loss_mw']*1000:.1f} kW, -{reconfig['loss_reduction_pct']:.1f}%)",
            )
        return {
            "reconfiguration": reconfig,
            "applied": applied,
            "state": self.get_state(),
        }

    def run_benchmark(self) -> dict:
        return run_benchmark_validation(self.network)

    # --- IEC Engineering Design & Protection Characteristics (Batch B) ---

    def get_iec_design(
        self,
        sc_mode: str | None = None,
        tk_s: float | None = None,
        tcc_path: str | None = None,
    ) -> dict:
        if sc_mode and sc_mode in ("max", "min"):
            self.sc_mode = sc_mode
        if tk_s is not None:
            self.tk_s = float(tk_s)
        if tcc_path is not None:
            self.tcc_path = tcc_path
        assert self.pf_result is not None
        self.iec_design = generate_iec_design_report(
            self.network,
            self.pf_result,
            sc_mode=self.sc_mode,
            ieds=self.ieds,
            tk_s=self.tk_s,
            tcc_path=self.tcc_path,
        )
        return self.iec_design

    def get_rx_diagram(self, ied_id: str) -> dict:
        return generate_rx_distance_diagram(
            self.network,
            self.ieds,
            ied_id,
            active_fault=self.active_faults,
        )

    def get_diff_characteristic(self, ied_id: str) -> dict:
        ied = next((x for x in self.ieds if x.ied_id == ied_id), None)
        if not ied:
            raise ValueError(f"IED {ied_id} not found")
        return generate_diff_87_characteristic(
            ied,
            pf_result=self.pf_result,
            active_fault=self.active_faults,
        )

    # --- Load & Playback Controls ---

    def update_playback(
        self,
        playing: bool | None = None,
        hour: int | None = None,
        profile: str | None = None,
        load_scale: float | None = None,
        zip_preset: str | None = None,
    ) -> dict:
        if playing is not None:
            self.playing = playing
        if hour is not None:
            self.hour = hour % 24
        if profile is not None:
            self.profile_name = profile
        if load_scale is not None:
            self.load_scale = load_scale
        if zip_preset is not None:
            self.zip_preset = zip_preset
        if hour is not None and not self.playing:
            mult = self.load_scale * get_load_multiplier(self.profile_name, self.hour)
            for b in self.network.buses.values():
                b.p_load_mw = round(b.base_p_load_mw * mult, 5)
                b.q_load_mvar = round(b.base_q_load_mvar * mult, 5)
            self._solve_and_sync(rebuild_iec=False, apply_scaling=False)
        else:
            self._solve_and_sync(rebuild_iec=False, apply_scaling=True)
        return self.get_state()

    def update_bus_load(self, bus_id: int, p_load_mw: float, q_load_mvar: float) -> dict:
        if bus_id not in self.network.buses:
            raise ValueError(f"Bus {bus_id} not found")
        b = self.network.buses[bus_id]
        b.base_p_load_mw = p_load_mw / max(self.load_scale, 0.01)
        b.base_q_load_mvar = q_load_mvar / max(self.load_scale, 0.01)
        b.p_load_mw = p_load_mw
        b.q_load_mvar = q_load_mvar
        self._solve_and_sync(rebuild_iec=False, apply_scaling=False)
        self._log_soe("SCADA-OP", "INFO", f"Adjusted load on Bus {bus_id} ({b.name}) to {p_load_mw:.2f} MW / {q_load_mvar:.2f} Mvar")
        return self.get_state()

    def update_bus_config(
        self,
        bus_id: int,
        load_class: str | None = None,
        shunt_enabled: bool | None = None,
        shunt_rated_mvar: float | None = None,
    ) -> dict:
        if bus_id not in self.network.buses:
            raise ValueError(f"Bus {bus_id} not found")
        b = self.network.buses[bus_id]
        changes: list[str] = []
        if load_class is not None:
            b.load_class = load_class
            changes.append(f"class={load_class}")
        if shunt_rated_mvar is not None:
            b.shunt_rated_mvar = round(float(shunt_rated_mvar), 3)
            changes.append(f"Qcap={b.shunt_rated_mvar:.2f} Mvar")
        if shunt_enabled is not None:
            b.shunt_enabled = bool(shunt_enabled)
            changes.append(f"shunt={'ON' if b.shunt_enabled else 'OFF'}")
        self._solve_and_sync(rebuild_iec=False, apply_scaling=False)
        if changes:
            self._log_soe("SCADA-OP", "INFO", f"Updated Bus {bus_id} ({b.name}) config: {', '.join(changes)}")
        return self.get_state()

    # --- SCADA Switching, SBOw & ANSI 25 Synchrocheck (Batch C) ---

    def get_synchrocheck(self, breaker_id: str) -> dict:
        cb = self.network.breakers.get(breaker_id)
        if not cb:
            raise ValueError(f"Breaker {breaker_id} not found")
        return evaluate_synchrocheck_25(cb, self.network, self.pf_result)

    def operate_breaker_sbo(
        self,
        breaker_id: str,
        action: str,
        phase: str,
        bypass_sync: bool = False,
    ) -> dict:
        cb = self.network.breakers.get(breaker_id)
        if not cb:
            raise ValueError(f"Breaker {breaker_id} not found")
        ied = next((x for x in self.ieds if x.breaker_id == breaker_id), None)
        action_u = action.upper()
        phase_u = phase.upper()

        # Purge expired token if any
        _ = self._get_sbo_pending_public()

        if phase_u == "CANCEL":
            self.sbo_pending = None
            if ied:
                self.protocol_bus.publish_mms(ied.ied_id, "CTRL/CSWI1.SBOw.Cancel", f"{breaker_id}:{action_u}", "")
            self._log_soe("SCADA-SBOw", "INFO", f"Cancelled SBOw selection on {cb.name} ({breaker_id})")
            return {
                "ok": True,
                "phase": "CANCEL",
                "message": f"SBOw selection cancelled for {cb.name}",
                "cilo": None,
                "synchrocheck": evaluate_synchrocheck_25(cb, self.network, self.pf_result),
                "sbo_pending": None,
                "state": self.get_state(),
            }

        if phase_u == "SELECT":
            if ied and ied.control_authority == "LOCAL":
                self.sbo_pending = None
                msg = f"IEC 61850 CSWI1 REJECTED: {ied.ied_id} Control Authority is LOCAL (Switch key to REMOTE)"
                self._raise_alarm(ied.ied_id, "WARNING", msg)
                self._log_soe("SCADA-SBOw", "WARNING", msg)
                return {
                    "ok": False,
                    "phase": "SELECT",
                    "message": msg,
                    "cilo": check_cilo_interlock(cb, ied, action_u),
                    "synchrocheck": evaluate_synchrocheck_25(cb, self.network, self.pf_result),
                    "sbo_pending": None,
                    "state": self.get_state(),
                }
            check = sbo_select_check(cb, ied, self.network, self.pf_result, action_u, bypass_sync=bypass_sync)
            if not check["selected_ok"]:
                self.sbo_pending = None
                self._raise_alarm(ied.ied_id if ied else "SBOw", "WARNING", check["reason"])
                self._log_soe("SCADA-SBOw", "WARNING", check["reason"])
                return {
                    "ok": False,
                    "phase": "SELECT",
                    "message": check["reason"],
                    "cilo": check["cilo"],
                    "synchrocheck": check["synchrocheck"],
                    "sbo_pending": None,
                    "state": self.get_state(),
                }

            now_epoch = time.time()
            expires_epoch = now_epoch + SBO_TTL_SECONDS
            self.sbo_pending = {
                "breaker_id": breaker_id,
                "action": action_u,
                "bypass_sync": bool(bypass_sync),
                "selected_at": _utc_iso_ms(),
                "expires_at": _epoch_to_iso_ms(expires_epoch),
                "expires_epoch": expires_epoch,
            }
            if ied:
                self.protocol_bus.publish_mms(ied.ied_id, "CTRL/CSWI1.SBOw.SelVal", f"{action_u} (30s)", "")
            self._log_soe("SCADA-SBOw", "INFO", f"SBOw SELECT accepted for {cb.name} ({action_u}) — 30s window")
            return {
                "ok": True,
                "phase": "SELECT",
                "message": check["reason"],
                "cilo": check["cilo"],
                "synchrocheck": check["synchrocheck"],
                "sbo_pending": self._get_sbo_pending_public(),
                "state": self.get_state(),
            }

        # phase_u == "OPERATE"
        if ied and ied.control_authority == "LOCAL":
            self.sbo_pending = None
            msg = f"IEC 61850 CSWI1 REJECTED: {ied.ied_id} Control Authority is LOCAL (Switch key to REMOTE)"
            self._raise_alarm(ied.ied_id, "WARNING", msg)
            self._log_soe("SCADA-SBOw", "WARNING", msg)
            return {
                "ok": False,
                "phase": "OPERATE",
                "message": msg,
                "cilo": check_cilo_interlock(cb, ied, action_u),
                "synchrocheck": evaluate_synchrocheck_25(cb, self.network, self.pf_result),
                "sbo_pending": None,
                "state": self.get_state(),
            }

        pending = self.sbo_pending
        if (
            not pending
            or pending.get("breaker_id") != breaker_id
            or pending.get("action") != action_u
            or time.time() >= float(pending.get("expires_epoch", 0.0))
        ):
            self.sbo_pending = None
            msg = f"SBOw OPERATE rejected on {cb.name}: valid SELECT token required before OPERATE"
            self._log_soe("SCADA-SBOw", "WARNING", msg)
            return {
                "ok": False,
                "phase": "OPERATE",
                "message": msg,
                "cilo": check_cilo_interlock(cb, ied, action_u),
                "synchrocheck": evaluate_synchrocheck_25(cb, self.network, self.pf_result),
                "sbo_pending": None,
                "state": self.get_state(),
            }

        eff_bypass = bool(bypass_sync or pending.get("bypass_sync", False))
        check = sbo_select_check(cb, ied, self.network, self.pf_result, action_u, bypass_sync=eff_bypass)
        self.sbo_pending = None
        if not check["selected_ok"]:
            self._raise_alarm(ied.ied_id if ied else "SBOw", "WARNING", check["reason"])
            self._log_soe("SCADA-SBOw", "WARNING", check["reason"])
            return {
                "ok": False,
                "phase": "OPERATE",
                "message": check["reason"],
                "cilo": check["cilo"],
                "synchrocheck": check["synchrocheck"],
                "sbo_pending": None,
                "state": self.get_state(),
            }

        cb.status = "CLOSED" if action_u == "CLOSE" else "OPEN"
        if ied:
            ied.leds["trip"] = False
            ied.leds["goose_tx"] = True
            self.protocol_bus.publish_mms(ied.ied_id, "CTRL/CSWI1.Oper.ctlVal", cb.status, "")
            self.protocol_bus.publish_goose(ied.ied_id, ied.goose_mac, ied.goose_appid, f"XCBR1.Pos={cb.status}", True, 2.0)
        self._log_soe("SCADA-SBOw", "INFO", f"SBOw OPERATE executed: {cb.name} ({breaker_id}) -> {cb.status}")
        self._solve_and_sync(rebuild_iec=False, apply_scaling=False)
        return {
            "ok": True,
            "phase": "OPERATE",
            "message": f"SBOw OPERATE: {cb.name} -> {cb.status}",
            "cilo": check["cilo"],
            "synchrocheck": check["synchrocheck"],
            "sbo_pending": None,
            "state": self.get_state(),
        }

    def operate_breaker(self, breaker_id: str, action: str) -> dict:
        cb = self.network.breakers.get(breaker_id)
        if not cb:
            raise ValueError(f"Breaker {breaker_id} not found")
        ied = next((x for x in self.ieds if x.breaker_id == breaker_id), None)

        if action == "TOGGLE_EARTHING":
            if cb.is_closed:
                return {"ok": False, "message": f"Cannot close earthing switch while {cb.name} is CLOSED"}
            cb.earthing_switch_closed = not cb.earthing_switch_closed
            state_txt = "CLOSED" if cb.earthing_switch_closed else "OPEN"
            self._log_soe("BAY-CTRL", "WARNING" if cb.earthing_switch_closed else "INFO", f"Earthing switch on {cb.name} set to {state_txt}")
            return {"ok": True, "message": f"Earthing switch {state_txt}", "state": self.get_state()}

        if action == "TOGGLE_STUCK":
            cb.stuck_breaker = not cb.stuck_breaker
            state_txt = "ENABLED (50BF test)" if cb.stuck_breaker else "DISABLED"
            self._log_soe("TEST-SIM", "WARNING" if cb.stuck_breaker else "INFO", f"Stuck-breaker fault mode on {cb.name}: {state_txt}")
            return {"ok": True, "message": f"Stuck breaker mode {state_txt}", "state": self.get_state()}

        if action == "RESET_LOCKOUT":
            if cb.status == "LOCKOUT":
                cb.status = "OPEN"
            if ied:
                ied.reset_leds()
            self._log_soe(ied.ied_id if ied else "SCADA-OP", "INFO", f"ANSI 86 Lockout reset on {cb.name}")
            return {"ok": True, "message": f"Lockout 86 reset on {cb.name}", "state": self.get_state()}

        # Enforce SIPROTEC 5 Control Authority (LOCAL blocks remote SCADA OPEN/CLOSE)
        if ied and ied.control_authority == "LOCAL":
            msg = f"IEC 61850 CSWI1 REJECTED: {ied.ied_id} Control Authority is LOCAL (Switch key to REMOTE)"
            self._raise_alarm(ied.ied_id, "WARNING", msg)
            self._log_soe("SCADA-OP", "WARNING", msg)
            return {
                "ok": False,
                "message": msg,
                "cilo": check_cilo_interlock(cb, ied, action),
                "state": self.get_state(),
            }

        # OPEN / CLOSE with CILO1 Interlocking Check
        cilo = check_cilo_interlock(cb, ied, action)
        if not cilo["allowed"]:
            self._raise_alarm(ied.ied_id if ied else "CILO1", "WARNING", cilo["reason"])
            self._log_soe("CILO1", "WARNING", cilo["reason"])
            return {"ok": False, "message": cilo["reason"], "cilo": cilo, "state": self.get_state()}

        cb.status = "CLOSED" if action == "CLOSE" else "OPEN"
        if ied:
            ied.leds["trip"] = False
            ied.leds["goose_tx"] = True
            self.protocol_bus.publish_goose(ied.ied_id, ied.goose_mac, ied.goose_appid, f"XCBR1.Pos={cb.status}", True, 2.1)
        self._log_soe("SCADA-OP", "INFO", f"Breaker {cb.name} ({breaker_id}) commanded {action}")
        self._solve_and_sync(rebuild_iec=False, apply_scaling=False)
        return {"ok": True, "message": f"{cb.name} -> {cb.status}", "cilo": cilo, "state": self.get_state()}

    # --- Fault Injection, Dual-End POTT, COMTRADE & Scenarios ---

    def inject_fault(
        self,
        target_type: str,
        target_id: str,
        fault_type: str = "3PH",
        distance_pct: float = 50.0,
        rf_ohm: float = 0.0,
        permanent: bool = False,
        enable_flisr: bool = True,
    ) -> dict:
        fault_res = compute_fault_currents(
            self.network,
            target_type=target_type,
            target_id=target_id,
            fault_type=fault_type,
            distance_pct=distance_pct,
            rf_ohm=rf_ohm,
            mode="max",
        )
        decisions = evaluate_protection(self.ieds, fault_res, self.network)

        fault_entry = {
            "id": str(uuid.uuid4())[:8],
            "timestamp": _utc_iso_ms(),
            "target_type": target_type,
            "target_id": str(target_id),
            "fault_type": fault_type,
            "distance_pct": distance_pct,
            "rf_ohm": rf_ohm,
            "permanent": permanent,
            "fault_current_ka": fault_res["fault_current_ka"],
            "decisions": decisions,
        }
        self.active_faults.append(fault_entry)
        self._raise_alarm(
            "FAULT-SIM",
            "CRITICAL",
            f"{fault_type} Fault on {target_type.upper()} {target_id} ({fault_res['fault_current_ka']:.2f} kA)",
        )
        self._log_soe(
            "FAULT-SIM",
            "CRITICAL",
            f"Injected {fault_type} fault on {target_type} {target_id} (d={distance_pct:.0f}%, Rf={rf_ohm:.1f}Ω, Ik={fault_res['fault_current_ka']:.2f} kA)",
        )

        # Capture IEEE C37.111 COMTRADE fault oscillogram
        trip_time_s = float(decisions[0]["trip_time_s"]) if decisions else 0.025
        self.latest_comtrade = generate_comtrade_record(
            fault_entry,
            fault_res,
            self.network,
            trip_time_s=trip_time_s,
        )
        self._log_soe(
            "COMTRADE",
            "INFO",
            f"Recorded IEEE C37.111 oscillogram {self.latest_comtrade['filename_base']} ({self.latest_comtrade['total_samples']} samples @ {self.latest_comtrade['sample_rate_hz']} Hz)",
        )

        actions_summary: list[str] = []
        bf_result = None
        ar_result = None
        flisr_result = None
        pott_events: list[dict] = []

        if decisions:
            primary = decisions[0]
            p_ied = next((x for x in self.ieds if x.ied_id == primary["ied_id"]), None)
            p_cb = self.network.breakers.get(primary["breaker_id"])
            if p_ied and p_cb:
                p_ied.leds["pickup"] = True
                p_ied.leds["trip"] = True
                p_ied.leds["goose_tx"] = True
                p_ied.last_trip_reason = f"{primary['ansi_function']} ({primary['measured_current_ka']:.2f} kA)"
                p_ied.last_trip_time_s = primary["trip_time_s"]
                p_ied.trip_count += 1
                p_ied.goose_tx_count += 1
                p_ied.append_fault_record({
                    "id": str(uuid.uuid4())[:8],
                    "timestamp": _utc_iso_ms(),
                    "time_short": _utc_ms(),
                    "ansi_function": primary["ansi_function"],
                    "fault_type": fault_type,
                    "fault_current_ka": round(float(primary["measured_current_ka"]), 3),
                    "trip_time_ms": round(float(primary["trip_time_s"]) * 1000.0, 1),
                    "distance_pct": round(float(distance_pct), 1),
                    "mode": "LIVE",
                    "detail": primary["detail"],
                })

                self.protocol_bus.publish_goose(
                    p_ied.ied_id,
                    p_ied.goose_mac,
                    p_ied.goose_appid,
                    f"{primary['logical_node']} ({primary['ansi_function']})",
                    True,
                    latency_ms=1.9 + primary["trip_time_s"] * 10.0,
                )
                self._log_soe(
                    p_ied.ied_id,
                    "CRITICAL",
                    f"{p_ied.model} TRIP {primary['breaker_id']} via {primary['ansi_function']} in {primary['trip_time_s']*1000:.0f} ms",
                    primary["detail"],
                )
                actions_summary.append(f"{p_ied.ied_id} ({p_ied.model}) tripped {p_cb.breaker_id} [{primary['ansi_function']}]")

                # Dual-end POTT / 87L GOOSE teleprotection on 220 kV lines
                pott_events = build_dual_end_pott_events(p_ied, fault_res, self.network)
                for ev in pott_events:
                    self.protocol_bus.publish_goose(
                        ev["source_ied"],
                        ev["goose_mac"],
                        ev["goose_appid"],
                        ev["signal"],
                        True,
                        latency_ms=float(ev["latency_ms"]),
                    )
                    self._log_soe(ev["source_ied"], "INFO", ev["soe_message"], ev["detail"])
                    actions_summary.append(f"Dual-end {ev['scheme']} teleprotection cleared remote end of {ev['branch_id']}")

                if p_cb.stuck_breaker and p_ied.settings.get("bf_enabled", True):
                    bf_result = execute_breaker_failure_50bf(p_ied, p_cb, self.ieds, self.network)
                    self.protocol_bus.publish_goose(
                        p_ied.ied_id,
                        p_ied.goose_mac,
                        p_ied.goose_appid,
                        "RBRF1.OpEx (50BF Back-Trip)",
                        True,
                        2.8,
                    )
                    self._raise_alarm(
                        p_ied.ied_id,
                        "CRITICAL",
                        f"50BF Breaker Failure! Back-tripped: {', '.join(bf_result['backup_breakers_tripped'])}",
                    )
                    self._log_soe(
                        p_ied.ied_id,
                        "CRITICAL",
                        f"ANSI 50BF triggered after {bf_result['bf_delay_s']*1000:.0f} ms -> Tripped {bf_result['backup_breakers_tripped']}",
                    )
                    actions_summary.append(f"50BF Back-Trip isolated bus {bf_result['isolated_bus_id']}")
                else:
                    p_cb.status = "TRIPPED"
                    if not permanent and p_ied.settings.get("ar_enabled", False):
                        ar_result = execute_auto_reclose_79(p_ied, p_cb, is_permanent_fault=False)
                        self._log_soe(
                            p_ied.ied_id,
                            "INFO",
                            f"ANSI 79 Auto-Reclose SUCCESS on {p_cb.breaker_id} after {p_ied.settings['ar_dead_time_s']:.2f} s",
                        )
                        self.protocol_bus.publish_goose(
                            p_ied.ied_id, p_ied.goose_mac, p_ied.goose_appid, "RREC1.OpCls (79 AR OK)", True, 2.2
                        )
                        self.active_faults.pop()  # transient fault cleared automatically
                        actions_summary.append(f"79 AR restored {p_cb.breaker_id}")
                    elif permanent:
                        ar_result = execute_auto_reclose_79(p_ied, p_cb, is_permanent_fault=True)
                        self._raise_alarm(p_ied.ied_id, "WARNING", f"ANSI 86 Lockout latched on {p_cb.breaker_id} (Permanent fault)")
                        self._log_soe(p_ied.ied_id, "WARNING", f"ANSI 86 Lockout latched on {p_cb.breaker_id}")
                        actions_summary.append(f"86 Lockout latched on {p_cb.breaker_id}")

                        # Self-healing FLISR on IEEE 33-Bus for permanent feeder faults
                        if enable_flisr and self.network.network_id == "ieee33_iec":
                            flisr_result = execute_flisr_33bus(self.network, self.ieds)
                            if flisr_result.get("executed"):
                                self.protocol_bus.publish_goose(
                                    "IED_FLISR_TIE",
                                    "01:0C:CD:01:01:20",
                                    "0x0120",
                                    f"FLISR_Close({flisr_result['tie_switch_id']})",
                                    True,
                                    3.1,
                                )
                                self._log_soe(
                                    "IED_FLISR_TIE",
                                    "INFO",
                                    f"FLISR closed {flisr_result['tie_switch_id']} — restored {flisr_result['buses_restored']} buses",
                                )
                                self._raise_alarm(
                                    "IED_FLISR_TIE",
                                    "INFO",
                                    f"FLISR self-healing closed {flisr_result['tie_switch_id']} (+{flisr_result['buses_restored']} buses)",
                                )
                                actions_summary.append(f"FLISR closed {flisr_result['tie_switch_id']}")

        self._solve_and_sync(rebuild_iec=False, apply_scaling=False)
        return {
            "fault": fault_entry,
            "fault_analysis": fault_res,
            "breaker_failure_50bf": bf_result,
            "auto_reclose_79": ar_result,
            "flisr": flisr_result,
            "pott_events": pott_events,
            "comtrade_available": self.latest_comtrade is not None,
            "summary": actions_summary,
            "state": self.get_state(),
        }

    def get_comtrade_latest(self, demo: bool = False) -> dict[str, Any]:
        if self.latest_comtrade is None and demo:
            target_id = "L4-5" if self.network.network_id == "ieee9_iec" else "B6-7"
            fault_res = compute_fault_currents(
                self.network,
                target_type="branch",
                target_id=target_id,
                fault_type="3PH",
                distance_pct=35.0,
                rf_ohm=0.0,
                mode="max",
            )
            demo_entry = {
                "id": "demo-osc",
                "timestamp": _utc_iso_ms(),
                "target_type": "branch",
                "target_id": target_id,
                "fault_type": "3PH",
                "distance_pct": 35.0,
                "rf_ohm": 0.0,
                "permanent": False,
                "fault_current_ka": fault_res["fault_current_ka"],
            }
            self.latest_comtrade = generate_comtrade_record(demo_entry, fault_res, self.network, trip_time_s=0.020)
        if self.latest_comtrade is None:
            return {
                "available": False,
                "message": "No fault oscillogram captured yet. Inject a fault or run a fault demo scenario to record COMTRADE waveforms.",
            }
        return self.latest_comtrade

    def get_cid_xml(self, ied_id: str) -> str:
        ied = next((x for x in self.ieds if x.ied_id == ied_id), None)
        if not ied:
            raise ValueError(f"IED {ied_id} not found")
        return generate_cid_xml(self.network, ied, all_ieds=self.ieds)

    def get_scenarios(self) -> list[dict[str, Any]]:
        return DEMO_SCENARIOS

    def run_scenario(self, scenario_id: str) -> dict[str, Any]:
        meta = next((s for s in DEMO_SCENARIOS if s["id"] == scenario_id), None)
        if not meta:
            raise ValueError(f"Unknown scenario_id: {scenario_id}")

        summary: list[str] = []
        details: dict[str, Any] = {}

        if scenario_id == "peak_summer_cap":
            self.load_network("ieee9_iec")
            self.hour = 18
            self.load_scale = 1.15
            self.zip_preset = "per_bus"
            self.algorithm = "mnr"
            cap_buses: list[str] = []
            for b in self.network.buses.values():
                if b.shunt_rated_mvar > 0:
                    b.shunt_enabled = True
                    cap_buses.append(f"B{b.bus_id} (+{b.shunt_rated_mvar:.0f} Mvar)")
            pf_res = self.run_pf_command(
                algorithm="mnr",
                zip_preset="per_bus",
                enforce_q_limits=True,
                oltc_enabled=True,
            )
            self._log_soe(
                "SCENARIO",
                "INFO",
                f"Scenario Peak Summer + Caps: hour 18 (1.15x), per-bus ZIP, caps ON ({', '.join(cap_buses)}), MNR OLTC Vmin={pf_res['min_v_pu']:.4f} pu",
            )
            summary = [
                f"Loaded IEEE 9-Bus at Hour 18 Peak (1.15x, Per-Bus ZIP)",
                f"Enabled shunt capacitors: {', '.join(cap_buses)}",
                f"MNR OLTC converged in {pf_res['iterations']} iter (Vmin={pf_res['min_v_pu']:.4f} pu, Loss={pf_res['total_loss_mw']:.2f} MW)",
            ]
            details = {"power_flow": pf_res, "capacitors_enabled": cap_buses}

        elif scenario_id == "n1_line_outage":
            self.load_network("ieee9_iec")
            op_res = self.operate_breaker("CB_L57", "OPEN")
            self._raise_alarm("SCENARIO", "WARNING", "N-1 Contingency Active: 220 kV corridor L5-7 out of service (CB_L57 OPEN)")
            self._log_soe("SCENARIO", "WARNING", "Scenario N-1 Line Outage: CB_L57 opened, power redistributed across parallel corridors")
            summary = [
                "Opened CB_L57 (220 kV Line L5-7 out of service)",
                f"Post-contingency Vmin={self.pf_result.min_v_pu:.4f} pu, Losses={self.pf_result.total_loss_mw:.2f} MW" if self.pf_result else "Re-solved",
            ]
            details = {"breaker_result": {"ok": op_res["ok"], "message": op_res["message"]}}

        elif scenario_id == "transient_ar79":
            self.load_network("ieee9_iec")
            flt = self.inject_fault(
                target_type="branch",
                target_id="L7-8",
                fault_type="SLG",
                distance_pct=45.0,
                rf_ohm=2.0,
                permanent=False,
            )
            summary = flt["summary"] or ["Transient SLG fault on L7-8 cleared and restored via ANSI 79 Auto-Reclose"]
            details = {"fault": flt["fault"], "auto_reclose_79": flt["auto_reclose_79"], "pott_events": flt["pott_events"]}

        elif scenario_id == "permanent_lockout_cilo":
            self.load_network("ieee9_iec")
            flt = self.inject_fault(
                target_type="branch",
                target_id="L4-5",
                fault_type="3PH",
                distance_pct=30.0,
                rf_ohm=0.0,
                permanent=True,
            )
            blocked = self.operate_breaker("CB_L45", "CLOSE")
            summary = list(flt["summary"]) + [f"Close attempt on CB_L45 blocked: {blocked['message']}"]
            details = {
                "fault": flt["fault"],
                "auto_reclose_79": flt["auto_reclose_79"],
                "cilo_block": {"ok": blocked["ok"], "message": blocked["message"], "cilo": blocked.get("cilo")},
            }

        elif scenario_id == "stuck_breaker_50bf":
            self.load_network("ieee9_iec")
            self.operate_breaker("CB_L45", "TOGGLE_STUCK")
            flt = self.inject_fault(
                target_type="branch",
                target_id="L4-5",
                fault_type="3PH",
                distance_pct=25.0,
                rf_ohm=0.0,
                permanent=True,
            )
            summary = ["Armed stuck breaker on CB_L45"] + list(flt["summary"])
            details = {"fault": flt["fault"], "breaker_failure_50bf": flt["breaker_failure_50bf"]}

        elif scenario_id == "ieee33_flisr":
            self.load_network("ieee33_iec")
            flt = self.inject_fault(
                target_type="branch",
                target_id="B6-7",
                fault_type="3PH",
                distance_pct=50.0,
                rf_ohm=0.0,
                permanent=True,
                enable_flisr=True,
            )
            energized_cnt = sum(1 for b in self.pf_result.buses if b.energized) if self.pf_result else 0
            summary = list(flt["summary"]) + [f"Post-FLISR energized buses: {energized_cnt}/33"]
            details = {"fault": flt["fault"], "flisr": flt["flisr"], "energized_buses": energized_cnt}

        return {
            "ok": True,
            "scenario_id": scenario_id,
            "scenario": meta,
            "summary": summary,
            "message": f"{meta['name']} executed",
            "details": details,
            "state": self.get_state(),
        }

    def generate_html_report(self) -> str:
        state = self.get_state()
        iec_design = self.get_iec_design()
        benchmark = self.run_benchmark()
        n1 = self.last_n1 or run_n1_contingency(self.network, zip_preset=self.zip_preset)
        qsts = self.last_qsts or run_qsts_24h(
            self.network,
            profile_name=self.profile_name,
            zip_preset=self.zip_preset,
            auto_cap_control=False,
        )
        return generate_engineering_report_html(
            state=state,
            iec_design=iec_design,
            benchmark=benchmark,
            n1=n1,
            qsts=qsts,
        )

    def clear_faults(self) -> dict:
        self.active_faults.clear()
        self.sbo_pending = None
        for br in self.network.branches.values():
            br.in_service = True
        for cb in self.network.breakers.values():
            cb.status = cb.default_status
            cb.earthing_switch_closed = False
            cb.stuck_breaker = False
        for ied in self.ieds:
            ied.reset_leds()
        self._log_soe("SCADA-OP", "INFO", "All active faults cleared and breakers restored to default state")
        self._solve_and_sync(rebuild_iec=False, apply_scaling=True)
        return self.get_state()

    def ack_alarms(self, alarm_id: str | None = None) -> dict:
        for a in self.alarms:
            if alarm_id is None or a["id"] == alarm_id:
                a["acked"] = True
        return {"alarms": self.alarms}

    def update_ied_settings(self, ied_id: str, settings: dict[str, Any]) -> dict:
        ied = next((x for x in self.ieds if x.ied_id == ied_id), None)
        if not ied:
            raise ValueError(f"IED {ied_id} not found")
        allowed_keys = set(ied.settings.keys())
        for k, v in settings.items():
            if k in allowed_keys:
                ied.settings[k] = v
        ied.setting_groups[ied.active_setting_group] = dict(ied.settings)
        self.iec_design["iec_60255_tcc"] = generate_tcc_curves(
            self.network, self.ieds, tcc_path=self.tcc_path, sc_rows=self.iec_design.get("iec_60909")
        )
        self.scl_files = save_scl_files(self.network, self.ieds)
        self._log_soe(ied_id, "INFO", f"Updated protection settings on {ied.model} ({ied.bay_name}) [SG {ied.active_setting_group}]")
        return {"ied": ied.to_dict(), "tcc": self.iec_design["iec_60255_tcc"]}

    # --- Interactive SIPROTEC 5 Hardware Telemetry, Commands & Secondary Injection ---

    def _sync_ied_binary_io(self) -> None:
        for ied in self.ieds:
            cb = self.network.breakers.get(ied.breaker_id)
            is_closed = bool(cb.is_closed) if cb else False
            earth_closed = bool(cb.earthing_switch_closed) if cb else False
            ied.binary_io = {
                "bi_cb_closed": is_closed,
                "bi_cb_open": not is_closed,
                "bi_earth_closed": earth_closed,
                "bi_ext_trip": bool(ied.leds.get("bf_trip", False)),
                "bo_trip_coil": bool(ied.leds.get("trip", False)),
                "bo_close_coil": bool(ied.leds.get("ar_active", False)),
                "bo_alarm": bool(ied.leds.get("lockout_86", False) or ied.leds.get("error", False)),
                "bo_50bf": bool(ied.leds.get("bf_trip", False)),
            }

    def get_ied_telemetry(self, ied_id: str) -> dict[str, Any]:
        ied = next((x for x in self.ieds if x.ied_id == ied_id), None)
        if not ied:
            raise ValueError(f"IED {ied_id} not found")
        self._sync_ied_binary_io()
        cb = self.network.breakers.get(ied.breaker_id)
        ct_ratio = _parse_ct_ratio(ied.ct_ratio)
        vt_ratio = _parse_vt_ratio(ied.vt_ratio)

        bmap = {b.bus_id: b for b in self.pf_result.buses} if self.pf_result else {}
        brmap = {br.branch_id: br for br in self.pf_result.branches} if self.pf_result else {}

        v_ll_kv = 0.0
        ang_a = 0.0
        i_a = 0.0
        p_mw = 0.0
        q_mvar = 0.0
        s_mva = 0.0

        if ied.protected_element_type == "branch" and ied.protected_element_id in self.network.branches:
            br = self.network.branches[ied.protected_element_id]
            bus_r = bmap.get(br.from_bus)
            br_r = brmap.get(ied.protected_element_id)
            if bus_r and bus_r.energized:
                v_ll_kv = float(bus_r.v_kv)
                ang_a = float(bus_r.angle_deg)
            if br_r and br_r.is_closed and br_r.energized:
                i_a = float(br_r.i_from_ka) * 1000.0
                p_mw = float(br_r.p_from_mw)
                q_mvar = float(br_r.q_from_mvar)
                s_mva = float(br_r.s_from_mva)
        else:
            bus_id = int(ied.protected_element_id) if ied.protected_element_id.isdigit() else (cb.bus_id if cb and cb.bus_id is not None else 1)
            bus_r = bmap.get(bus_id)
            if bus_r and bus_r.energized:
                v_ll_kv = float(bus_r.v_kv)
                ang_a = float(bus_r.angle_deg)
                if cb is None or cb.is_closed:
                    p_mw = float(bus_r.p_load_mw)
                    q_mvar = float(bus_r.q_load_mvar)
                    s_mva = math.hypot(p_mw, q_mvar)
                    if v_ll_kv > 0.1 and s_mva > 1e-6:
                        i_a = (s_mva * 1000.0) / (math.sqrt(3.0) * v_ll_kv)

        v_ln_kv = v_ll_kv / math.sqrt(3.0)
        pf = round(abs(p_mw) / s_mva, 4) if s_mva > 1e-6 else 1.0
        pf_angle_deg = math.degrees(math.atan2(q_mvar, p_mw)) if s_mva > 1e-6 else 0.0

        ia_sec = round(i_a / ct_ratio, 4)
        v_ln_sec = round((v_ln_kv * 1000.0) / vt_ratio, 2)
        v_ll_sec = round((v_ll_kv * 1000.0) / vt_ratio, 2)

        if i_a > 1.0:
            z_ohm = round((v_ln_kv * 1000.0) / i_a, 2)
            z_angle_deg = round(pf_angle_deg, 2)
            r_ohm = round(z_ohm * math.cos(math.radians(z_angle_deg)), 2)
            x_ohm = round(z_ohm * math.sin(math.radians(z_angle_deg)), 2)
        else:
            z_ohm = 9999.0
            z_angle_deg = 0.0
            r_ohm = 9999.0
            x_ohm = 0.0

        i_stab_pu = round(i_a / max(float(ied.settings.get("pickup_a", 500.0)), 1.0), 3)
        i_diff_pu = round(0.02 * i_stab_pu, 4)

        cilo = check_cilo_interlock(cb, ied, "CLOSE") if cb else {"allowed": False, "reason": "No breaker mapped"}
        sync = evaluate_synchrocheck_25(cb, self.network, self.pf_result) if cb else None

        return {
            "ied_id": ied.ied_id,
            "model": ied.model,
            "ct_ratio": ied.ct_ratio,
            "vt_ratio": ied.vt_ratio,
            "frequency_hz": self.frequency_hz,
            "primary": {
                "ia_a": round(i_a, 2),
                "ib_a": round(i_a, 2),
                "ic_a": round(i_a, 2),
                "in_a": 0.0,
                "va_kv": round(v_ln_kv, 3),
                "vb_kv": round(v_ln_kv, 3),
                "vc_kv": round(v_ln_kv, 3),
                "vab_kv": round(v_ll_kv, 3),
                "vbc_kv": round(v_ll_kv, 3),
                "vca_kv": round(v_ll_kv, 3),
                "p_mw": round(p_mw, 3),
                "q_mvar": round(q_mvar, 3),
                "s_mva": round(s_mva, 3),
                "pf": pf,
            },
            "secondary": {
                "ia_a": ia_sec,
                "ib_a": ia_sec,
                "ic_a": ia_sec,
                "in_a": 0.0,
                "va_v": v_ln_sec,
                "vb_v": v_ln_sec,
                "vc_v": v_ln_sec,
                "vab_v": v_ll_sec,
                "vbc_v": v_ll_sec,
                "vca_v": v_ll_sec,
            },
            "phasors": {
                "va": {"mag": round(v_ln_kv, 3), "angle_deg": round(_wrap_angle_deg(ang_a), 2)},
                "vb": {"mag": round(v_ln_kv, 3), "angle_deg": round(_wrap_angle_deg(ang_a - 120.0), 2)},
                "vc": {"mag": round(v_ln_kv, 3), "angle_deg": round(_wrap_angle_deg(ang_a + 120.0), 2)},
                "ia": {"mag": round(i_a, 2), "angle_deg": round(_wrap_angle_deg(ang_a - pf_angle_deg), 2)},
                "ib": {"mag": round(i_a, 2), "angle_deg": round(_wrap_angle_deg(ang_a - pf_angle_deg - 120.0), 2)},
                "ic": {"mag": round(i_a, 2), "angle_deg": round(_wrap_angle_deg(ang_a - pf_angle_deg + 120.0), 2)},
            },
            "symmetrical": {
                "v1_kv": round(v_ln_kv, 3),
                "v2_kv": 0.0,
                "v0_kv": 0.0,
                "i1_a": round(i_a, 2),
                "i2_a": 0.0,
                "i0_a": 0.0,
            },
            "protection_meas": {
                "z_ohm": z_ohm,
                "r_ohm": r_ohm,
                "x_ohm": x_ohm,
                "z_angle_deg": z_angle_deg,
                "i_diff_pu": i_diff_pu,
                "i_stab_pu": i_stab_pu,
            },
            "breaker_id": ied.breaker_id,
            "breaker_status": cb.status if cb else "UNKNOWN",
            "earthing_switch_closed": bool(cb.earthing_switch_closed) if cb else False,
            "stuck_breaker": bool(cb.stuck_breaker) if cb else False,
            "cilo_ena_cls": bool(cilo["allowed"]),
            "cilo_reason": str(cilo["reason"]),
            "synchrocheck": sync,
        }

    def execute_ied_command(self, ied_id: str, command: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        ied = next((x for x in self.ieds if x.ied_id == ied_id), None)
        if not ied:
            raise ValueError(f"IED {ied_id} not found")
        p = params or {}
        cb = self.network.breakers.get(ied.breaker_id)
        cmd = command.upper()

        if cmd == "SET_AUTHORITY":
            auth = str(p.get("authority", "")).upper()
            if auth not in ("LOCAL", "REMOTE"):
                return {"ok": False, "message": f"Invalid authority '{auth}' (expected LOCAL or REMOTE)", "ied": ied.to_dict(), "state": self.get_state()}
            ied.control_authority = auth
            self.protocol_bus.publish_mms(ied.ied_id, "CTRL/LLN0.Loc.stVal", "TRUE (LOCAL)" if auth == "LOCAL" else "FALSE (REMOTE)", "")
            self._log_soe(ied.ied_id, "INFO", f"{ied.model} Control Authority switched to {auth}")
            return {"ok": True, "message": f"{ied.ied_id} Control Authority -> {auth}", "ied": ied.to_dict(), "state": self.get_state()}

        if cmd == "SET_MODE":
            mode = str(p.get("mode", "")).upper()
            if mode not in ("ON", "TEST", "BLOCKED"):
                return {"ok": False, "message": f"Invalid operating mode '{mode}' (expected ON, TEST, or BLOCKED)", "ied": ied.to_dict(), "state": self.get_state()}
            ied.operating_mode = mode
            self.protocol_bus.publish_mms(ied.ied_id, "CTRL/LLN0.Mod.stVal", mode, "")
            self._log_soe(ied.ied_id, "WARNING" if mode != "ON" else "INFO", f"{ied.model} Operating Mode set to {mode}")
            return {"ok": True, "message": f"{ied.ied_id} Operating Mode -> {mode}", "ied": ied.to_dict(), "state": self.get_state()}

        if cmd == "SWITCH_GROUP":
            grp = str(p.get("group", "")).upper()
            if grp not in ("A", "B", "C", "D") or grp not in ied.setting_groups:
                return {"ok": False, "message": f"Invalid setting group '{grp}' (expected A, B, C, or D)", "ied": ied.to_dict(), "state": self.get_state()}
            ied.active_setting_group = grp
            ied.settings = dict(ied.setting_groups[grp])
            self.iec_design["iec_60255_tcc"] = generate_tcc_curves(
                self.network, self.ieds, tcc_path=self.tcc_path, sc_rows=self.iec_design.get("iec_60909")
            )
            self.scl_files = save_scl_files(self.network, self.ieds)
            self.protocol_bus.publish_mms(ied.ied_id, "CTRL/LLN0.SGCB.ActSG", f"SG_{grp}", "")
            self._log_soe(ied.ied_id, "INFO", f"{ied.model} Active Setting Group switched to SG {grp}")
            return {"ok": True, "message": f"{ied.ied_id} Active Setting Group -> SG {grp}", "ied": ied.to_dict(), "state": self.get_state()}

        if cmd == "TOGGLE_FUNCTION":
            fn = str(p.get("function", ""))
            if fn not in ied.function_states:
                return {"ok": False, "message": f"Protection function '{fn}' not found on {ied.ied_id}", "ied": ied.to_dict(), "state": self.get_state()}
            ied.function_states[fn] = not ied.function_states[fn]
            state_lbl = "ENABLED" if ied.function_states[fn] else "DISABLED"
            self._log_soe(ied.ied_id, "WARNING" if not ied.function_states[fn] else "INFO", f"{ied.model} Function {fn} {state_lbl}")
            return {"ok": True, "message": f"{ied.ied_id} Function {fn} -> {state_lbl}", "ied": ied.to_dict(), "state": self.get_state()}

        if cmd == "RESET_LEDS":
            ied.reset_leds(clear_lockout=False)
            self._log_soe(ied.ied_id, "INFO", f"{ied.model} Front-panel LEDs acknowledged/reset")
            return {"ok": True, "message": f"{ied.ied_id} LEDs reset (86 lockout preserved if latched)", "ied": ied.to_dict(), "state": self.get_state()}

        if cmd == "RESET_86":
            if cb and cb.status == "LOCKOUT":
                cb.status = "OPEN"
            ied.reset_leds(clear_lockout=True)
            ied.goose_tx_count += 1
            self.protocol_bus.publish_mms(ied.ied_id, "PROT/PTRC1.Tr.Reset86", "CLEARED", "")
            self.protocol_bus.publish_goose(ied.ied_id, ied.goose_mac, ied.goose_appid, "PTRC1.Lockout86=FALSE", False, 2.0)
            self._log_soe(ied.ied_id, "INFO", f"{ied.model} ANSI 86 Lockout & LEDs reset")
            return {"ok": True, "message": f"{ied.ied_id} ANSI 86 Lockout cleared", "ied": ied.to_dict(), "state": self.get_state()}

        if cmd == "LED_TEST":
            self.protocol_bus.publish_mms(ied.ied_id, "CTRL/LLN0.Health.LEDTest", "ACTIVE (16/16 LEDs)", "")
            self._log_soe(ied.ied_id, "INFO", f"{ied.model} Front-panel LED Lamp Test executed")
            return {"ok": True, "led_test_active": True, "message": f"{ied.ied_id} LED Lamp Test triggered", "ied": ied.to_dict(), "state": self.get_state()}

        if cmd == "LOCAL_BREAKER":
            if not cb:
                return {"ok": False, "message": f"No breaker mapped to {ied.ied_id}", "ied": ied.to_dict(), "state": self.get_state()}
            if ied.control_authority != "LOCAL":
                msg = "LOCAL CONTROL REJECTED — Keyswitch is in REMOTE mode"
                self._raise_alarm(ied.ied_id, "WARNING", msg)
                self._log_soe(ied.ied_id, "WARNING", msg)
                return {"ok": False, "message": msg, "ied": ied.to_dict(), "state": self.get_state()}

            action = str(p.get("action", "OPEN")).upper()
            if action not in ("OPEN", "CLOSE"):
                return {"ok": False, "message": f"Invalid breaker action '{action}'", "ied": ied.to_dict(), "state": self.get_state()}
            bypass_sync = bool(p.get("bypass_sync", False))
            cilo = check_cilo_interlock(cb, ied, action)
            sync = evaluate_synchrocheck_25(cb, self.network, self.pf_result)

            if not cilo["allowed"]:
                self._raise_alarm(ied.ied_id, "WARNING", cilo["reason"])
                self._log_soe(ied.ied_id, "WARNING", f"LOCAL {action} blocked: {cilo['reason']}")
                return {"ok": False, "message": cilo["reason"], "cilo": cilo, "synchrocheck": sync, "ied": ied.to_dict(), "state": self.get_state()}

            if action == "CLOSE" and not bypass_sync and not sync["sync_ok"]:
                msg = f"LOCAL CLOSE BLOCKED — {sync['reason']}"
                self._raise_alarm(ied.ied_id, "WARNING", msg)
                self._log_soe(ied.ied_id, "WARNING", msg)
                return {"ok": False, "message": msg, "cilo": cilo, "synchrocheck": sync, "ied": ied.to_dict(), "state": self.get_state()}

            cb.status = "CLOSED" if action == "CLOSE" else "OPEN"
            ied.leds["trip"] = False
            ied.leds["goose_tx"] = True
            ied.goose_tx_count += 1
            self.protocol_bus.publish_mms(ied.ied_id, "CTRL/CSWI1.Oper.ctlVal", f"{cb.status} [LOCAL]", "")
            self.protocol_bus.publish_goose(ied.ied_id, ied.goose_mac, ied.goose_appid, f"XCBR1.Pos={cb.status} [LOCAL]", True, 1.8)
            self._log_soe(ied.ied_id, "INFO", f"{ied.model} LOCAL HMI switched {cb.name} ({cb.breaker_id}) -> {cb.status}")
            self._solve_and_sync(rebuild_iec=False, apply_scaling=False)
            return {
                "ok": True,
                "message": f"LOCAL HMI: {cb.name} -> {cb.status}",
                "cilo": cilo,
                "synchrocheck": sync,
                "ied": ied.to_dict(),
                "state": self.get_state(),
            }

        if cmd == "MANUAL_TRIP_TEST":
            if ied.operating_mode == "BLOCKED":
                msg = f"{ied.ied_id} is BLOCKED — Manual Trip Test inhibited"
                self._log_soe(ied.ied_id, "WARNING", msg)
                return {"ok": False, "message": msg, "ied": ied.to_dict(), "state": self.get_state()}

            if ied.operating_mode == "TEST":
                ied.leds["trip"] = True
                ied.leds["goose_tx"] = True
                ied.goose_tx_count += 1
                rec = ied.append_fault_record({
                    "id": str(uuid.uuid4())[:8],
                    "timestamp": _utc_iso_ms(),
                    "time_short": _utc_ms(),
                    "ansi_function": "PTRC1 (Manual Trip)",
                    "fault_type": "TEST",
                    "fault_current_ka": 0.0,
                    "trip_time_ms": 15.0,
                    "distance_pct": 0.0,
                    "mode": "TEST",
                    "detail": "Manual Trip Test executed in TEST mode (breaker isolated)",
                })
                self.protocol_bus.publish_goose(ied.ied_id, ied.goose_mac, ied.goose_appid, "PTRC1.Tr [TEST=TRUE]", True, 1.7)
                self._log_soe(ied.ied_id, "INFO", f"{ied.model} Manual Trip Test [TEST=TRUE] — grid breaker untouched")
                return {
                    "ok": True,
                    "mode": "TEST",
                    "record": rec,
                    "message": f"{ied.ied_id} Manual Trip Test executed (TEST mode — breaker untouched)",
                    "ied": ied.to_dict(),
                    "state": self.get_state(),
                }

            # operating_mode == "ON"
            if cb:
                cb.status = "TRIPPED"
            ied.leds["trip"] = True
            ied.leds["goose_tx"] = True
            ied.trip_count += 1
            ied.goose_tx_count += 1
            ied.last_trip_reason = "PTRC1 Manual Trip Test"
            ied.last_trip_time_s = 0.015
            rec = ied.append_fault_record({
                "id": str(uuid.uuid4())[:8],
                "timestamp": _utc_iso_ms(),
                "time_short": _utc_ms(),
                "ansi_function": "PTRC1 (Manual Trip)",
                "fault_type": "LIVE",
                "fault_current_ka": 0.0,
                "trip_time_ms": 15.0,
                "distance_pct": 0.0,
                "mode": "LIVE",
                "detail": f"Live Manual Trip Test opened {ied.breaker_id}",
            })
            self.protocol_bus.publish_goose(ied.ied_id, ied.goose_mac, ied.goose_appid, f"PTRC1.Tr ({ied.breaker_id} TRIPPED)", True, 1.8)
            self._log_soe(ied.ied_id, "WARNING", f"{ied.model} Live Manual Trip Test tripped {ied.breaker_id}")
            self._solve_and_sync(rebuild_iec=False, apply_scaling=False)
            return {
                "ok": True,
                "mode": "LIVE",
                "record": rec,
                "message": f"{ied.ied_id} Manual Trip Test tripped {ied.breaker_id} (LIVE mode)",
                "ied": ied.to_dict(),
                "state": self.get_state(),
            }

        if cmd == "TOGGLE_EARTHING":
            if not cb:
                return {"ok": False, "message": f"No breaker mapped to {ied.ied_id}", "ied": ied.to_dict(), "state": self.get_state()}
            if cb.is_closed:
                msg = f"Cannot close earthing switch while {cb.name} is CLOSED"
                self._log_soe(ied.ied_id, "WARNING", msg)
                return {"ok": False, "message": msg, "ied": ied.to_dict(), "state": self.get_state()}
            cb.earthing_switch_closed = not cb.earthing_switch_closed
            self._sync_ied_binary_io()
            state_txt = "CLOSED" if cb.earthing_switch_closed else "OPEN"
            self._log_soe(ied.ied_id, "WARNING" if cb.earthing_switch_closed else "INFO", f"{ied.model} Earthing switch on {cb.name} -> {state_txt}")
            return {"ok": True, "message": f"Earthing switch {state_txt}", "ied": ied.to_dict(), "state": self.get_state()}

        return {"ok": False, "message": f"Unsupported command '{command}'", "ied": ied.to_dict(), "state": self.get_state()}

    def inject_ied_secondary_test(
        self,
        ied_id: str,
        test_current_a: float,
        fault_type: str = "3PH",
        distance_pct: float = 35.0,
        apply_to_grid: bool = False,
    ) -> dict[str, Any]:
        ied = next((x for x in self.ieds if x.ied_id == ied_id), None)
        if not ied:
            raise ValueError(f"IED {ied_id} not found")
        cb = self.network.breakers.get(ied.breaker_id)

        eval_res = evaluate_secondary_injection(
            ied,
            test_current_a=test_current_a,
            fault_type=fault_type,
            distance_pct=distance_pct,
        )

        if ied.operating_mode == "BLOCKED":
            if eval_res["pickup"]:
                ied.leds["pickup"] = True
            msg = f"{ied.ied_id} is BLOCKED — trip inhibited ({test_current_a:.0f} A {fault_type})"
            self._log_soe(ied.ied_id, "WARNING", msg)
            return {
                "ok": True,
                "message": msg,
                "pickup": bool(eval_res["pickup"]),
                "tripped": False,
                "blocked": True,
                "operated_function": eval_res["operated_function"],
                "trip_time_ms": eval_res["trip_time_ms"],
                "fault_current_ka": eval_res["fault_current_ka"],
                "mode": "BLOCKED",
                "record": None,
                "ied": ied.to_dict(),
                "state": self.get_state(),
            }

        if not eval_res["tripped"]:
            if eval_res["pickup"]:
                ied.leds["pickup"] = True
            self._log_soe(ied.ied_id, "INFO", f"{ied.model} Secondary injection {test_current_a:.0f} A ({fault_type}): {eval_res['detail']}")
            return {
                "ok": True,
                "message": eval_res["detail"],
                "pickup": bool(eval_res["pickup"]),
                "tripped": False,
                "blocked": False,
                "operated_function": eval_res["operated_function"],
                "trip_time_ms": eval_res["trip_time_ms"],
                "fault_current_ka": eval_res["fault_current_ka"],
                "mode": ied.operating_mode,
                "record": None,
                "ied": ied.to_dict(),
                "state": self.get_state(),
            }

        live_trip = ied.operating_mode == "ON" and bool(apply_to_grid)
        rec_mode = "LIVE" if live_trip else "TEST"

        ied.leds["pickup"] = True
        ied.leds["trip"] = True
        ied.leds["goose_tx"] = True
        ied.goose_tx_count += 1
        ied.last_trip_reason = f"{eval_res['operated_function']} ({eval_res['fault_current_ka']:.2f} kA) [{rec_mode}]"
        ied.last_trip_time_s = round(float(eval_res["trip_time_ms"]) / 1000.0, 4)

        rec = ied.append_fault_record({
            "id": str(uuid.uuid4())[:8],
            "timestamp": _utc_iso_ms(),
            "time_short": _utc_ms(),
            "ansi_function": eval_res["operated_function"],
            "fault_type": fault_type,
            "fault_current_ka": eval_res["fault_current_ka"],
            "trip_time_ms": eval_res["trip_time_ms"],
            "distance_pct": round(float(distance_pct), 1),
            "mode": rec_mode,
            "detail": eval_res["detail"],
        })

        if live_trip:
            ied.trip_count += 1
            if cb:
                cb.status = "TRIPPED"
            self.protocol_bus.publish_goose(
                ied.ied_id,
                ied.goose_mac,
                ied.goose_appid,
                f"{eval_res['logical_node']} ({eval_res['operated_function']}) [LIVE]",
                True,
                latency_ms=2.0,
            )
            self._log_soe(
                ied.ied_id,
                "CRITICAL",
                f"{ied.model} Secondary Injection LIVE TRIP {ied.breaker_id}: {eval_res['operated_function']} in {eval_res['trip_time_ms']:.1f} ms",
                eval_res["detail"],
            )
            self._solve_and_sync(rebuild_iec=False, apply_scaling=False)
            msg = f"LIVE TRIP: {ied.ied_id} operated {eval_res['operated_function']} in {eval_res['trip_time_ms']:.1f} ms ({ied.breaker_id} TRIPPED)"
        else:
            self.protocol_bus.publish_goose(
                ied.ied_id,
                ied.goose_mac,
                ied.goose_appid,
                f"{eval_res['logical_node']} ({eval_res['operated_function']}) [TEST]",
                True,
                latency_ms=1.9,
            )
            self._log_soe(
                ied.ied_id,
                "INFO",
                f"{ied.model} Secondary Injection TEST TRIP: {eval_res['operated_function']} in {eval_res['trip_time_ms']:.1f} ms (breaker untouched)",
                eval_res["detail"],
            )
            msg = f"TEST TRIP: {ied.ied_id} operated {eval_res['operated_function']} in {eval_res['trip_time_ms']:.1f} ms (breaker untouched)"

        return {
            "ok": True,
            "message": msg,
            "pickup": True,
            "tripped": True,
            "blocked": False,
            "operated_function": eval_res["operated_function"],
            "trip_time_ms": eval_res["trip_time_ms"],
            "fault_current_ka": eval_res["fault_current_ka"],
            "mode": rec_mode,
            "record": rec,
            "ied": ied.to_dict(),
            "state": self.get_state(),
        }

    def export_soe_csv(self) -> str:
        buf = io.StringIO()
        writer = csv.DictWriter(buf, fieldnames=["timestamp", "source", "severity", "message", "detail"])
        writer.writeheader()
        for row in self.soe_log:
            writer.writerow({k: row.get(k, "") for k in writer.fieldnames})
        return buf.getvalue()

    def get_state(self) -> dict:
        self._sync_ied_binary_io()
        active_alarms = sum(1 for a in self.alarms if not a["acked"])
        return {
            "timestamp": _utc_iso_ms(),
            "network": self.network.to_topology_dict(),
            "algorithm": self.algorithm,
            "zip_preset": self.zip_preset,
            "zip_presets": {k: {"name": v.name, "label": v.label, "z": v.z, "i": v.i, "p": v.p} for k, v in ZIP_PRESETS.items()},
            "profile_name": self.profile_name,
            "load_profiles": LOAD_PROFILES_24H,
            "hour": self.hour,
            "load_scale": self.load_scale,
            "playing": self.playing,
            "frequency_hz": self.frequency_hz,
            "power_flow": self.pf_result.to_dict() if self.pf_result else None,
            "ieds": [i.to_dict() for i in self.ieds],
            "cfc": get_cfc_logic_snapshot(self.ieds, self.network.breakers, self.network.network_id),
            "active_faults": self.active_faults,
            "alarms": self.alarms,
            "unacked_alarm_count": active_alarms,
            "soe_log": list(self.soe_log)[:100],
            "trends": list(self.trends),
            "protocol_summary": {
                "goose_count": len(self.protocol_bus.goose_frames),
                "mms_count": len(self.protocol_bus.mms_frames),
                "modbus_running": self.modbus_server.running,
                "modbus_port": self.modbus_server.port,
            },
            "scl_files": list(self.scl_files.keys()),
            "sbo_pending": self._get_sbo_pending_public(),
            "has_comtrade": self.latest_comtrade is not None,
        }

    async def broadcast(self) -> None:
        if not self.ws_clients:
            return
        payload = {"type": "state", "data": self.get_state()}
        dead: list[WebSocket] = []
        for ws in list(self.ws_clients):
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.ws_clients.discard(ws)

    async def _background_loop(self) -> None:
        while True:
            await asyncio.sleep(1.5)
            try:
                if self.playing:
                    self.hour = (self.hour + 1) % 24
                    self._solve_and_sync(rebuild_iec=False)
                self._publish_mms_snapshot()
                await self.broadcast()
            except asyncio.CancelledError:
                break
            except Exception:
                pass

    async def start(self) -> None:
        if os.getenv("ENABLE_MODBUS", "1") != "0":
            await self.modbus_server.start()
        self._bg_task = asyncio.create_task(self._background_loop())

    async def stop(self) -> None:
        if self._bg_task:
            self._bg_task.cancel()
            try:
                await self._bg_task
            except asyncio.CancelledError:
                pass
            self._bg_task = None
        await self.modbus_server.stop()


sim_manager = SimulationManager()
