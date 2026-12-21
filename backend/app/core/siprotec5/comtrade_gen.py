from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone

from app.core.networks.base import NetworkData

SAMPLE_RATE_HZ = 2000
TOTAL_SAMPLES = 480  # 240 ms at 2000 Hz (40 samples/cycle at 50 Hz)
WINDOW_MS = 240.0
FAULT_INCEPTION_MS = 40.0
BREAKER_OPENING_MS = 30.0


def _format_comtrade_ts(dt: datetime) -> str:
    return dt.strftime("%d/%m/%Y,%H:%M:%S.") + f"{dt.microsecond:06d}"


def _clamp_i16(val: float) -> int:
    return max(-32767, min(32767, int(round(val))))


def generate_comtrade_record(
    fault_entry: dict,
    fault_analysis: dict,
    network: NetworkData,
    trip_time_s: float = 0.025,
) -> dict:
    """Generate IEEE C37.111-1999 / IEC 60255-24 ASCII COMTRADE (.cfg/.dat) fault oscillogram."""
    freq_hz = float(network.frequency_hz or 50.0)
    omega = 2.0 * math.pi * freq_hz

    target_type = str(fault_entry.get("target_type") or fault_analysis.get("target_type") or "branch")
    target_id = str(fault_entry.get("target_id") or fault_analysis.get("target_id") or "L4-5")
    fault_type = str(fault_entry.get("fault_type") or fault_analysis.get("fault_type") or "3PH").upper()

    # Determine nominal system voltage, fault sag voltage, and pre-fault load current
    bus_v_map = fault_analysis.get("bus_voltages_pu") or {}
    if target_type == "branch" and target_id in network.branches:
        br = network.branches[target_id]
        v_base_kv = max(network.buses[br.from_bus].v_base_kv, network.buses[br.to_bus].v_base_kv)
        vf = float(bus_v_map.get(br.from_bus, bus_v_map.get(str(br.from_bus), 0.32)))
        vt = float(bus_v_map.get(br.to_bus, bus_v_map.get(str(br.to_bus), 0.32)))
        v_sag_pu = min(vf, vt)
        i_load_rms_ka = (br.rated_mva * 0.42) / (math.sqrt(3.0) * v_base_kv)
        ct_prim_a = int(round((br.rated_mva * 1000.0) / (math.sqrt(3.0) * v_base_kv) / 100.0) * 100) or 400
    else:
        try:
            bid = int(target_id)
        except ValueError:
            bid = next(iter(network.buses))
        bus = network.buses.get(bid, next(iter(network.buses.values())))
        v_base_kv = bus.v_base_kv
        v_sag_pu = float(bus_v_map.get(bid, bus_v_map.get(str(bid), 0.22)))
        i_load_rms_ka = (network.s_base_mva * 0.45) / (math.sqrt(3.0) * v_base_kv)
        ct_prim_a = 800 if v_base_kv >= 100.0 else 400

    v_sag_pu = max(0.06, min(0.80, v_sag_pu))
    i_fault_rms_ka = max(
        0.25,
        float(fault_analysis.get("fault_current_ka") or fault_entry.get("fault_current_ka") or 3.0),
    )

    v_ln_peak_kv = (v_base_kv / math.sqrt(3.0)) * math.sqrt(2.0)
    i_load_peak_ka = i_load_rms_ka * math.sqrt(2.0)
    i_fault_peak_ka = i_fault_rms_ka * math.sqrt(2.0)

    # Keep trip & breaker-clearing visible inside the 240 ms oscillogram window
    osc_trip_ms = max(15.0, min(140.0, float(trip_time_s) * 1000.0))
    t_inception_ms = FAULT_INCEPTION_MS
    t_trip_ms = t_inception_ms + osc_trip_ms
    t_clear_ms = t_trip_ms + BREAKER_OPENING_MS

    # Inductive phase shift and DC offset decay time constant tau = L/R
    phi_load = math.radians(24.0)
    phi_fault = math.radians(78.0 if v_base_kv >= 100.0 else 64.0)
    tau_s = 0.045 if v_base_kv >= 100.0 else 0.020
    phase_angles = (0.0, -2.0 * math.pi / 3.0, 2.0 * math.pi / 3.0)
    t0_s = t_inception_ms / 1000.0

    # Pre-compute DC offset amplitude per phase at fault inception for smooth current continuity
    def _load_i(p_idx: int, t_s: float) -> float:
        return i_load_peak_ka * math.sin(omega * t_s + phase_angles[p_idx] - phi_load)

    def _ac_fault_i(p_idx: int, t_s: float) -> float:
        if fault_type == "3PH":
            return i_fault_peak_ka * math.sin(omega * t_s + phase_angles[p_idx] - phi_fault)
        if fault_type == "SLG":
            if p_idx == 0:
                return i_fault_peak_ka * math.sin(omega * t_s + phase_angles[0] - phi_fault)
            return _load_i(p_idx, t_s) * 1.08
        if fault_type == "LL":
            if p_idx == 0:
                return _load_i(0, t_s)
            # Phases B & C carry opposite fault currents driven by Vbc = Vb - Vc (angle -90 deg)
            sign = 1.0 if p_idx == 1 else -1.0
            return sign * i_fault_peak_ka * math.sin(omega * t_s - math.pi / 2.0 - phi_fault)
        # LLG: Phases B & C faulted to ground, Phase A healthy
        if p_idx == 0:
            return _load_i(0, t_s)
        angle_shift = -0.18 if p_idx == 1 else 0.18
        return i_fault_peak_ka * math.sin(omega * t_s + phase_angles[p_idx] + angle_shift - phi_fault)

    dc_offsets = [_load_i(p, t0_s) - _ac_fault_i(p, t0_s) for p in range(3)]

    def _fault_v_scale(p_idx: int) -> float:
        if fault_type == "3PH":
            return v_sag_pu
        if fault_type == "SLG":
            return v_sag_pu if p_idx == 0 else 1.05
        if fault_type == "LL":
            return 1.0 if p_idx == 0 else max(0.45, v_sag_pu)
        # LLG
        return 1.04 if p_idx == 0 else v_sag_pu

    full_rows: list[dict] = []
    phase_cleared = [False, False, False]
    prev_i = [0.0, 0.0, 0.0]

    for k in range(TOTAL_SAMPLES):
        t_ms = k * (1000.0 / SAMPLE_RATE_HZ)
        t_s = t_ms / 1000.0
        trip = 1 if t_ms >= t_trip_ms else 0
        cb_closed = 1 if t_ms < t_clear_ms else 0

        currents = [0.0, 0.0, 0.0]
        voltages = [0.0, 0.0, 0.0]

        for p in range(3):
            v_nom_inst = v_ln_peak_kv * math.sin(omega * t_s + phase_angles[p])
            if t_ms < t_inception_ms:
                i_val = _load_i(p, t_s)
                v_val = v_nom_inst
            elif t_ms < t_clear_ms:
                t_f = t_s - t0_s
                i_val = _ac_fault_i(p, t_s) + dc_offsets[p] * math.exp(-t_f / tau_s)
                v_val = _fault_v_scale(p) * v_nom_inst
            else:
                # Circuit breaker opens and interrupts each phase at its next natural zero crossing
                t_since_open = (t_ms - t_clear_ms) / 1000.0
                if phase_cleared[p]:
                    i_val = 0.0
                else:
                    t_f = t_s - t0_s
                    cand_i = _ac_fault_i(p, t_s) + dc_offsets[p] * math.exp(-t_f / tau_s)
                    crossed_zero = (prev_i[p] * cand_i <= 0.0) or (abs(cand_i) < 0.03 * i_fault_peak_ka)
                    if crossed_zero or t_since_open >= 0.015:
                        phase_cleared[p] = True
                        i_val = 0.0
                    else:
                        i_val = cand_i

                # Healthy bus voltage recovers smoothly after arc interruption
                rec = 1.0 - math.exp(-t_since_open / 0.004)
                v_scale = _fault_v_scale(p) + (1.0 - _fault_v_scale(p)) * rec
                v_val = v_scale * v_nom_inst

            prev_i[p] = i_val
            currents[p] = i_val
            voltages[p] = v_val

        full_rows.append({
            "n": k + 1,
            "t_us": k * 500,
            "t_ms": round(t_ms, 2),
            "ia_ka": round(currents[0], 4),
            "ib_ka": round(currents[1], 4),
            "ic_ka": round(currents[2], 4),
            "va_kv": round(voltages[0], 3),
            "vb_kv": round(voltages[1], 3),
            "vc_kv": round(voltages[2], 3),
            "trip": trip,
            "cb_closed": cb_closed,
        })

    # Compute COMTRADE integer scaling factors (a * raw + b = engineering units)
    max_i = max(max(abs(r["ia_ka"]), abs(r["ib_ka"]), abs(r["ic_ka"])) for r in full_rows)
    max_v = max(max(abs(r["va_kv"]), abs(r["vb_kv"]), abs(r["vc_kv"])) for r in full_rows)
    a_i = max(max_i, 0.1) / 32000.0
    a_v = max(max_v, 0.1) / 32000.0

    # Timestamps
    now_utc = datetime.now(timezone.utc)
    start_dt = now_utc - timedelta(milliseconds=t_inception_ms)
    trig_dt = now_utc

    station_name = f"SUB_{network.network_id.upper()}"
    decisions = fault_entry.get("decisions") or []
    device_id = str(decisions[0]["ied_id"]) if decisions else "SIPROTEC5_DFR"
    vt_prim_v = int(round(v_base_kv * 1000.0))

    cfg_lines = [
        f"{station_name},{device_id},1999",
        "8,6A,2D",
        f"1,Ia,A,{target_id},kA,{a_i:.8e},0.0,0.0,-32767,32767,{ct_prim_a},1,P",
        f"2,Ib,B,{target_id},kA,{a_i:.8e},0.0,0.0,-32767,32767,{ct_prim_a},1,P",
        f"3,Ic,C,{target_id},kA,{a_i:.8e},0.0,0.0,-32767,32767,{ct_prim_a},1,P",
        f"4,Va,A,{target_id},kV,{a_v:.8e},0.0,0.0,-32767,32767,{vt_prim_v},100,P",
        f"5,Vb,B,{target_id},kV,{a_v:.8e},0.0,0.0,-32767,32767,{vt_prim_v},100,P",
        f"6,Vc,C,{target_id},kV,{a_v:.8e},0.0,0.0,-32767,32767,{vt_prim_v},100,P",
        "1,PTRC1.Tr,,PROT,0",
        "2,XCBR1.Pos,,CTRL,1",
        f"{freq_hz:.1f}",
        "1",
        f"{SAMPLE_RATE_HZ:.1f},{TOTAL_SAMPLES}",
        _format_comtrade_ts(start_dt),
        _format_comtrade_ts(trig_dt),
        "ASCII",
        "1.0",
    ]
    cfg_text = "\r\n".join(cfg_lines) + "\r\n"

    dat_lines = [
        f"{r['n']},{r['t_us']},"
        f"{_clamp_i16(r['ia_ka'] / a_i)},{_clamp_i16(r['ib_ka'] / a_i)},{_clamp_i16(r['ic_ka'] / a_i)},"
        f"{_clamp_i16(r['va_kv'] / a_v)},{_clamp_i16(r['vb_kv'] / a_v)},{_clamp_i16(r['vc_kv'] / a_v)},"
        f"{r['trip']},{r['cb_closed']}"
        for r in full_rows
    ]
    dat_text = "\r\n".join(dat_lines) + "\r\n"

    # Downsample every 2nd sample -> 240 points for crisp frontend Recharts rendering
    samples = [
        {
            "t_ms": r["t_ms"],
            "ia_ka": r["ia_ka"],
            "ib_ka": r["ib_ka"],
            "ic_ka": r["ic_ka"],
            "va_kv": r["va_kv"],
            "vb_kv": r["vb_kv"],
            "vc_kv": r["vc_kv"],
            "trip": r["trip"],
            "cb_closed": r["cb_closed"],
        }
        for r in full_rows[::2]
    ]

    safe_target = target_id.replace(" ", "_").replace("/", "-")
    return {
        "available": True,
        "record_id": str(fault_entry.get("id", "DFR-01")),
        "station_name": station_name,
        "device_id": device_id,
        "standard": "IEEE C37.111-1999 / IEC 60255-24",
        "network_id": network.network_id,
        "target_type": target_type,
        "target_id": target_id,
        "fault_type": fault_type,
        "fault_current_ka": round(i_fault_rms_ka, 3),
        "v_base_kv": v_base_kv,
        "frequency_hz": freq_hz,
        "sample_rate_hz": SAMPLE_RATE_HZ,
        "total_samples": TOTAL_SAMPLES,
        "window_ms": WINDOW_MS,
        "fault_inception_ms": t_inception_ms,
        "trip_time_ms": round(osc_trip_ms, 1),
        "trip_timestamp_ms": round(t_trip_ms, 1),
        "breaker_clear_ms": round(t_clear_ms, 1),
        "actual_trip_time_s": round(float(trip_time_s), 4),
        "timestamp": fault_entry.get("timestamp", now_utc.strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"),
        "filename_base": f"COMTRADE_{network.network_id}_{safe_target}_{fault_type}",
        "samples": samples,
        "cfg_text": cfg_text,
        "dat_text": dat_text,
    }
