from __future__ import annotations

from app.core.networks.base import Breaker, NetworkData
from app.core.power_flow import PowerFlowResult, find_energized_buses
from app.core.siprotec5.ied_models import SiprotecIED

SYNC25_MAX_DV_PCT = 5.0
SYNC25_MAX_ANGLE_DEG = 20.0
SYNC25_MAX_DF_HZ = 0.20


def check_cilo_interlock(
    breaker: Breaker,
    ied: SiprotecIED | None,
    action: str,
) -> dict:
    """Evaluate SIPROTEC 5 CFC CILO1 bay interlocking logic before breaker operation."""
    action_u = action.upper()
    interlock_enabled = ied.settings.get("interlock_enabled", True) if ied else True

    earth_ok = not breaker.earthing_switch_closed
    lockout_ok = breaker.status != "LOCKOUT" and not (ied and ied.leds.get("lockout_86", False))

    trace = [
        {"gate": "CILO_EN", "signal": "Interlock Active", "value": interlock_enabled},
        {"gate": "ES_OPEN", "signal": "Earthing Switch Open", "value": earth_ok},
        {"gate": "NO_86", "signal": "Lockout Relay 86 Reset", "value": lockout_ok},
    ]

    if action_u == "OPEN":
        return {"allowed": True, "reason": "OPEN permitted unconditionally (fail-safe)", "logic_trace": trace}

    if not interlock_enabled:
        return {"allowed": True, "reason": "CILO bypassed by operator", "logic_trace": trace}

    if not earth_ok:
        return {
            "allowed": False,
            "reason": f"CILO1 INTERLOCK BLOCK: Earthing switch closed on {breaker.name}",
            "logic_trace": trace,
        }
    if not lockout_ok:
        return {
            "allowed": False,
            "reason": f"CILO1 INTERLOCK BLOCK: ANSI 86 Lockout active on {breaker.name} (Reset required)",
            "logic_trace": trace,
        }
    return {"allowed": True, "reason": "CILO1 permit satisfied (EnaCls = TRUE)", "logic_trace": trace}


def evaluate_synchrocheck_25(
    breaker: Breaker,
    network: NetworkData,
    pf_result: PowerFlowResult | None,
) -> dict:
    """Evaluate ANSI 25 / IEC 61850 RSYN1 synchrocheck across breaker terminals."""
    pf_bus_map = {b.bus_id: b for b in pf_result.buses} if pf_result is not None else {}

    v_from_pu = 0.0
    v_to_pu = 0.0
    ang_from = 0.0
    ang_to = 0.0
    en_from = False
    en_to = False

    if breaker.branch_id and breaker.branch_id in network.branches:
        br = network.branches[breaker.branch_id]
        bf = pf_bus_map.get(br.from_bus)
        bt = pf_bus_map.get(br.to_bus)
        if bf and bf.energized:
            v_from_pu = float(bf.v_pu)
            ang_from = float(bf.angle_deg)
            en_from = v_from_pu > 0.2
        if bt and bt.energized:
            v_to_pu = float(bt.v_pu)
            ang_to = float(bt.angle_deg)
            en_to = v_to_pu > 0.2
    else:
        # Load feeder breaker: bus side vs load feeder side
        bus_id = breaker.bus_id
        bf = pf_bus_map.get(bus_id) if bus_id is not None else None
        if bf and bf.energized:
            v_from_pu = float(bf.v_pu)
            ang_from = float(bf.angle_deg)
            en_from = v_from_pu > 0.2
        if breaker.is_closed and en_from:
            v_to_pu = v_from_pu
            ang_to = ang_from
            en_to = True
        else:
            v_to_pu = 0.0
            ang_to = 0.0
            en_to = False

    limits = {
        "max_dv_pct": SYNC25_MAX_DV_PCT,
        "max_angle_deg": SYNC25_MAX_ANGLE_DEG,
        "max_df_hz": SYNC25_MAX_DF_HZ,
    }

    if not en_from and not en_to:
        return {
            "breaker_id": breaker.breaker_id,
            "sync_ok": True,
            "mode": "DEAD_BUS_DEAD_LINE",
            "delta_v_pct": 0.0,
            "delta_angle_deg": 0.0,
            "delta_f_hz": 0.0,
            "v_from_pu": 0.0,
            "v_to_pu": 0.0,
            "angle_from_deg": 0.0,
            "angle_to_deg": 0.0,
            "limits": limits,
            "reason": "RSYN1: Dead-Bus / Dead-Line close permitted",
        }

    if en_from != en_to:
        delta_v_pct = round(abs(v_from_pu - v_to_pu) * 100.0, 2)
        return {
            "breaker_id": breaker.breaker_id,
            "sync_ok": True,
            "mode": "DEAD_LINE_LIVE_BUS",
            "delta_v_pct": delta_v_pct,
            "delta_angle_deg": 0.0,
            "delta_f_hz": 0.0,
            "v_from_pu": round(v_from_pu, 4),
            "v_to_pu": round(v_to_pu, 4),
            "angle_from_deg": round(ang_from, 2),
            "angle_to_deg": round(ang_to, 2),
            "limits": limits,
            "reason": "RSYN1: Dead-Line / Live-Bus mode — closing permitted",
        }

    # Both sides live: full ANSI 25 synchronism check
    delta_v_pct = round(abs(v_from_pu - v_to_pu) * 100.0, 2)
    raw_angle = ((ang_from - ang_to + 180.0) % 360.0) - 180.0
    delta_angle_deg = round(raw_angle, 2)
    delta_f_hz = 0.0 if breaker.is_closed else round(min(0.12, abs(raw_angle) * 0.0025), 3)

    failures: list[str] = []
    if delta_v_pct > SYNC25_MAX_DV_PCT:
        failures.append(f"|ΔV|={delta_v_pct:.2f}% > {SYNC25_MAX_DV_PCT:.1f}%")
    if abs(delta_angle_deg) > SYNC25_MAX_ANGLE_DEG:
        failures.append(f"|Δθ|={abs(delta_angle_deg):.2f}° > {SYNC25_MAX_ANGLE_DEG:.1f}°")
    if abs(delta_f_hz) > SYNC25_MAX_DF_HZ:
        failures.append(f"|Δf|={abs(delta_f_hz):.3f} Hz > {SYNC25_MAX_DF_HZ:.2f} Hz")

    sync_ok = len(failures) == 0
    reason = (
        f"RSYN1 SYNC OK: ΔV={delta_v_pct:.2f}%, Δθ={delta_angle_deg:+.2f}°, Δf={delta_f_hz:.3f} Hz"
        if sync_ok
        else f"RSYN1 OUT OF SYNC: {'; '.join(failures)}"
    )

    return {
        "breaker_id": breaker.breaker_id,
        "sync_ok": sync_ok,
        "mode": "LIVE_SYNC",
        "delta_v_pct": delta_v_pct,
        "delta_angle_deg": delta_angle_deg,
        "delta_f_hz": delta_f_hz,
        "v_from_pu": round(v_from_pu, 4),
        "v_to_pu": round(v_to_pu, 4),
        "angle_from_deg": round(ang_from, 2),
        "angle_to_deg": round(ang_to, 2),
        "limits": limits,
        "reason": reason,
    }


def sbo_select_check(
    breaker: Breaker,
    ied: SiprotecIED | None,
    network: NetworkData,
    pf_result: PowerFlowResult | None,
    action: str,
    bypass_sync: bool = False,
) -> dict:
    """Perform IEC 61850 SBOw (Select-Before-Operate with enhanced security) pre-command check."""
    action_u = action.upper()
    cilo = check_cilo_interlock(breaker, ied, action_u)
    synchrocheck = evaluate_synchrocheck_25(breaker, network, pf_result)

    if not cilo["allowed"]:
        return {
            "selected_ok": False,
            "cilo": cilo,
            "synchrocheck": synchrocheck,
            "reason": cilo["reason"],
        }

    if action_u == "CLOSE" and not bypass_sync and not synchrocheck["sync_ok"]:
        return {
            "selected_ok": False,
            "cilo": cilo,
            "synchrocheck": synchrocheck,
            "reason": f"SBOw SELECT BLOCKED — {synchrocheck['reason']}",
        }

    if action_u == "CLOSE" and bypass_sync and not synchrocheck["sync_ok"]:
        return {
            "selected_ok": True,
            "cilo": cilo,
            "synchrocheck": synchrocheck,
            "reason": "SBOw SELECT OK: CILO1 passed (ANSI 25 synchrocheck bypassed by operator)",
        }

    return {
        "selected_ok": True,
        "cilo": cilo,
        "synchrocheck": synchrocheck,
        "reason": f"SBOw SELECT OK ({action_u}): CILO1 & ANSI 25 RSYN1 verified",
    }


def build_dual_end_pott_events(
    primary_ied: SiprotecIED,
    fault_result: dict,
    network: NetworkData,
) -> list[dict]:
    """Generate remote-end GOOSE teleprotection (POTT / 87L) transfer-trip events on 220 kV lines."""
    if network.network_id != "ieee9_iec":
        return []
    if primary_ied.protected_element_type != "branch":
        return []

    br = network.branches.get(primary_ied.protected_element_id)
    if br is None or br.is_transformer or br.is_tie_switch:
        return []

    v_kv = max(network.buses[br.from_bus].v_base_kv, network.buses[br.to_bus].v_base_kv)
    if v_kv < 100.0:
        return []

    scheme = "87L" if ("87L" in primary_ied.functions or primary_ied.model == "7SL87") else "POTT"
    cb = network.breakers.get(primary_ied.breaker_id)
    local_bus = cb.bus_id if (cb and cb.bus_id in (br.from_bus, br.to_bus)) else br.from_bus
    remote_bus = br.to_bus if local_bus == br.from_bus else br.from_bus
    remote_bus_name = network.buses[remote_bus].name
    remote_ied_id = f"{primary_ied.ied_id}_REM"
    i_fault_ka = float(fault_result.get("fault_current_ka", 0.0))
    dist_pct = float(fault_result.get("distance_pct", 50.0))

    signal = (
        f"PDIF1.Op ({scheme} Transfer-Trip -> {remote_ied_id})"
        if scheme == "87L"
        else f"PSCH1.TxPrm ({scheme} Permissive Trip -> {remote_ied_id})"
    )

    return [
        {
            "scheme": scheme,
            "source_ied": primary_ied.ied_id,
            "remote_ied": remote_ied_id,
            "branch_id": br.branch_id,
            "local_bus_id": local_bus,
            "remote_bus_id": remote_bus,
            "goose_mac": primary_ied.goose_mac,
            "goose_appid": primary_ied.goose_appid,
            "signal": signal,
            "latency_ms": 3.4 if scheme == "87L" else 4.2,
            "soe_message": (
                f"Dual-end {scheme} teleprotection: {primary_ied.ied_id} -> {remote_ied_id} "
                f"cleared remote end of {br.branch_id} at {remote_bus_name} (Bus {remote_bus})"
            ),
            "detail": (
                f"Remote-end breaker confirmed OPEN via IEC 61850 GOOSE ({scheme} carrier, "
                f"Ik={i_fault_ka:.2f} kA, d={dist_pct:.0f}%)"
            ),
        }
    ]


def execute_auto_reclose_79(
    ied: SiprotecIED,
    breaker: Breaker,
    is_permanent_fault: bool,
) -> dict:
    """Execute ANSI 79 Auto-Reclose CFC sequence."""
    ar_enabled = bool(ied.settings.get("ar_enabled", False))
    dead_time = float(ied.settings.get("ar_dead_time_s", 0.8))

    steps = []
    if not ar_enabled:
        breaker.status = "LOCKOUT"
        ied.leds["lockout_86"] = True
        ied.leds["ar_active"] = False
        steps.append({"event": "86 Lockout engaged (79 AR disabled)", "signal": "PTRC1.TrLockout", "offset_s": 0.02})
        return {"reclosed": False, "final_status": "LOCKOUT", "steps": steps}

    ied.leds["ar_active"] = True
    steps.append({"event": f"79 AR dead-time started ({dead_time:.2f} s)", "signal": "RREC1.St", "offset_s": 0.02})

    if not is_permanent_fault:
        breaker.status = "CLOSED"
        ied.leds["trip"] = False
        ied.leds["ar_active"] = False
        ied.leds["lockout_86"] = False
        steps.append({"event": "79 AR close command issued — fault cleared, line restored", "signal": "RREC1.OpCls", "offset_s": dead_time})
        return {"reclosed": True, "final_status": "CLOSED", "steps": steps}

    # Permanent fault: re-trip and lock out (ANSI 86)
    breaker.status = "LOCKOUT"
    ied.leds["trip"] = True
    ied.leds["ar_active"] = False
    ied.leds["lockout_86"] = True
    steps.append({"event": "79 AR reclose onto permanent fault — Re-Trip", "signal": "RREC1.OpCls", "offset_s": dead_time})
    steps.append({"event": "ANSI 86 Lockout latched — manual reset required", "signal": "PTRC1.TrLockout", "offset_s": round(dead_time + 0.05, 3)})
    return {"reclosed": False, "final_status": "LOCKOUT", "steps": steps}


def execute_breaker_failure_50bf(
    primary_ied: SiprotecIED,
    primary_breaker: Breaker,
    all_ieds: list[SiprotecIED],
    network: NetworkData,
) -> dict:
    """Execute ANSI 50BF Breaker Failure GOOSE back-trip onto adjacent busbar breakers."""
    bf_delay = float(primary_ied.settings.get("bf_delay_s", 0.15))
    primary_ied.leds["bf_trip"] = True
    primary_ied.leds["goose_tx"] = True
    primary_ied.leds["lockout_86"] = True

    fault_bus = primary_breaker.bus_id
    if fault_bus is None and primary_breaker.branch_id:
        fault_bus = network.branches[primary_breaker.branch_id].from_bus

    tripped_backups: list[str] = []
    if fault_bus is not None:
        for cb in network.breakers.values():
            if cb.breaker_id == primary_breaker.breaker_id or not cb.is_closed:
                continue
            connected = cb.bus_id == fault_bus
            if not connected and cb.branch_id and cb.branch_id in network.branches:
                br = network.branches[cb.branch_id]
                connected = fault_bus in (br.from_bus, br.to_bus)
            if connected:
                cb.status = "TRIPPED"
                tripped_backups.append(cb.breaker_id)
                for other_ied in all_ieds:
                    if other_ied.breaker_id == cb.breaker_id:
                        other_ied.leds["trip"] = True
                        other_ied.leds["bf_trip"] = True
                        other_ied.last_trip_reason = f"50BF GOOSE back-trip from {primary_ied.ied_id}"

    return {
        "triggered": True,
        "bf_delay_s": bf_delay,
        "source_ied": primary_ied.ied_id,
        "stuck_breaker_id": primary_breaker.breaker_id,
        "isolated_bus_id": fault_bus,
        "backup_breakers_tripped": tripped_backups,
    }


def execute_flisr_33bus(
    network: NetworkData,
    ieds: list[SiprotecIED],
) -> dict:
    """Self-healing FLISR automation for IEEE 33-Bus radial distribution.

    Evaluates normally-open tie switches TS1..TS5 and closes the single switch
    that restores the highest number of de-energized buses without creating a loop.
    """
    if network.network_id != "ieee33_iec":
        return {"executed": False, "reason": "FLISR applies only to IEEE 33-Bus radial grid"}

    closed_now = network.closed_branch_ids()
    en_before = find_energized_buses(network, closed_now)
    deenergized_count = len(network.buses) - len(en_before)
    if deenergized_count == 0:
        return {"executed": False, "reason": "No de-energized buses to restore"}

    best_cb: Breaker | None = None
    best_restored = 0
    for cb in network.breakers.values():
        if not cb.is_tie_switch or cb.is_closed or not cb.branch_id:
            continue
        br = network.branches[cb.branch_id]
        # Valid radial restoration: exactly one endpoint energized, one de-energized
        f_en = br.from_bus in en_before
        t_en = br.to_bus in en_before
        if f_en == t_en:
            continue
        trial_closed = set(closed_now) | {cb.branch_id}
        en_after = find_energized_buses(network, trial_closed)
        restored = len(en_after) - len(en_before)
        if restored > best_restored:
            best_restored = restored
            best_cb = cb

    if best_cb is None or best_restored == 0:
        return {"executed": False, "reason": "No open tie switch bridges energized and isolated sections"}

    best_cb.status = "CLOSED"
    flisr_ied = next((x for x in ieds if x.ied_id == "IED_FLISR_TIE"), None)
    if flisr_ied:
        flisr_ied.leds["goose_tx"] = True
        flisr_ied.last_trip_reason = f"FLISR closed {best_cb.breaker_id} (+{best_restored} buses)"

    return {
        "executed": True,
        "tie_switch_id": best_cb.breaker_id,
        "branch_id": best_cb.branch_id,
        "buses_restored": best_restored,
        "deenergized_before": deenergized_count,
    }


def get_cfc_logic_snapshot(
    ieds: list[SiprotecIED],
    breakers: dict[str, Breaker],
    network_id: str,
) -> dict:
    """Return live CFC logic block states for visualization in the SCADA Automation view."""
    any_trip = any(i.leds.get("trip") for i in ieds)
    any_lockout = any(i.leds.get("lockout_86") or cb.status == "LOCKOUT" for i in ieds for cb in breakers.values())
    any_earth = any(cb.earthing_switch_closed for cb in breakers.values())
    any_stuck = any(cb.stuck_breaker for cb in breakers.values())
    any_bf = any(i.leds.get("bf_trip") for i in ieds)
    any_ar = any(i.leds.get("ar_active") for i in ieds)
    tie_closed = [cb.breaker_id for cb in breakers.values() if cb.is_tie_switch and cb.is_closed]

    return {
        "network_id": network_id,
        "blocks": [
            {
                "id": "CILO",
                "title": "CILO1 Bay Interlocking",
                "standard": "IEC 61850 / CFC AND-Gate",
                "output_name": "EnaCls",
                "output_value": not any_earth and not any_lockout,
                "inputs": [
                    {"label": "Earthing Switch Open", "value": not any_earth},
                    {"label": "ANSI 86 Lockout Clear", "value": not any_lockout},
                    {"label": "Interlock Enabled", "value": True},
                ],
                "formula": "EnaCls = (NOT ES_Closed) AND (NOT Lockout_86) AND CILO_En",
            },
            {
                "id": "AR79",
                "title": "ANSI 79 Auto-Reclose",
                "standard": "RREC1 Sequence Timer",
                "output_name": "AR_Active",
                "output_value": any_ar,
                "inputs": [
                    {"label": "Protection Trip (PTRC1)", "value": any_trip},
                    {"label": "79 Enabled", "value": any(i.settings.get("ar_enabled") for i in ieds)},
                    {"label": "No 86 Lockout", "value": not any_lockout},
                ],
                "formula": "IF PTRC1.Tr AND AR_En AND NOT 86 THEN Start Dead-Time → OpCls",
            },
            {
                "id": "BF50",
                "title": "ANSI 50BF Breaker Failure",
                "standard": "RBRF1 GOOSE Back-Trip",
                "output_name": "GOOSE_50BF_OpEx",
                "output_value": any_bf,
                "inputs": [
                    {"label": "Trip Active", "value": any_trip},
                    {"label": "Breaker Stuck / I > Iset", "value": any_stuck},
                    {"label": "BF Timer Expired", "value": any_bf},
                ],
                "formula": "IF PTRC1.Tr AND CB_Stuck AND Timer(0.15s) THEN GOOSE Back-Trip",
            },
            {
                "id": "FLISR",
                "title": "FLISR Self-Healing" if network_id == "ieee33_iec" else "ANSI 86 Lockout Latch",
                "standard": "IEC 61850 GOOSE Transfer" if network_id == "ieee33_iec" else "PTRC1 / RS-Latch",
                "output_name": "Tie_Closed" if network_id == "ieee33_iec" else "Lockout_86",
                "output_value": bool(tie_closed) if network_id == "ieee33_iec" else any_lockout,
                "inputs": [
                    {"label": "Fault Isolated", "value": any_trip},
                    {"label": "Tie Ready" if network_id == "ieee33_iec" else "Permanent Fault / 50BF", "value": True if network_id == "ieee33_iec" else any_lockout},
                    {"label": f"Closed Ties: {', '.join(tie_closed) or 'None'}" if network_id == "ieee33_iec" else "Manual Reset Cleared", "value": bool(tie_closed) if network_id == "ieee33_iec" else not any_lockout},
                ],
                "formula": "IF Isolated AND Dead_Bus THEN Close Optimal Tie Switch (Radial)" if network_id == "ieee33_iec" else "SET(PermFault OR 50BF) / RESET(OperatorCmd)",
            },
        ],
    }
