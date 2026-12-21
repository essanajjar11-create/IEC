from __future__ import annotations

import math
from typing import Any, Literal

import numpy as np

from app.core.networks.base import Branch, NetworkData
from app.core.power_flow import PowerFlowResult, find_energized_buses

FaultType = Literal["3PH", "SLG", "LL", "LLG"]

STANDARD_IEC_BREAKING_KA = [16.0, 20.0, 25.0, 31.5, 40.0, 50.0, 63.0, 80.0]
STANDARD_IEC_CT_PRIMARY_A = [50, 75, 100, 150, 200, 300, 400, 600, 800, 1000, 1200, 1600, 2000, 2500, 3000, 4000, 5000]

IEC_60255_CURVES: dict[str, tuple[float, float, str]] = {
    "SI": (0.14, 0.02, "IEC Standard Inverse"),
    "VI": (13.5, 1.0, "IEC Very Inverse"),
    "EI": (80.0, 2.0, "IEC Extremely Inverse"),
    "LTI": (120.0, 1.0, "IEC Long-Time Inverse"),
}

# Standard IEC 60287 / EN 50182 HV overhead conductor catalog (220 kV twin ACSR, k=94 A*s^0.5/mm^2)
HV_ACSR_CATALOG: list[dict[str, Any]] = [
    {"spec": "2x240 mm² ACSR (Twin)", "material": "ACSR", "s_mm2": 480.0, "iz_a": 1290.0, "k_factor": 94.0},
    {"spec": "2x300 mm² ACSR (Twin)", "material": "ACSR", "s_mm2": 600.0, "iz_a": 1480.0, "k_factor": 94.0},
    {"spec": "2x400 mm² ACSR (Twin)", "material": "ACSR", "s_mm2": 800.0, "iz_a": 1760.0, "k_factor": 94.0},
]

# Standard IEC 60287 / 60364 MV cable catalog (12.66 kV XLPE: Al k=94, Cu k=143)
MV_XLPE_CATALOG: list[dict[str, Any]] = [
    {"spec": "95 mm² Al XLPE", "material": "Al XLPE", "s_mm2": 95.0, "iz_a": 235.0, "k_factor": 94.0},
    {"spec": "150 mm² Al XLPE", "material": "Al XLPE", "s_mm2": 150.0, "iz_a": 300.0, "k_factor": 94.0},
    {"spec": "185 mm² Al XLPE", "material": "Al XLPE", "s_mm2": 185.0, "iz_a": 340.0, "k_factor": 94.0},
    {"spec": "240 mm² Al XLPE", "material": "Al XLPE", "s_mm2": 240.0, "iz_a": 400.0, "k_factor": 94.0},
    {"spec": "300 mm² Al XLPE", "material": "Al XLPE", "s_mm2": 300.0, "iz_a": 455.0, "k_factor": 94.0},
    {"spec": "240 mm² Cu XLPE", "material": "Cu XLPE", "s_mm2": 240.0, "iz_a": 515.0, "k_factor": 143.0},
    {"spec": "300 mm² Cu XLPE", "material": "Cu XLPE", "s_mm2": 300.0, "iz_a": 585.0, "k_factor": 143.0},
]

TCC_PATH_CONFIGS: dict[str, dict[str, dict[str, Any]]] = {
    "ieee9_iec": {
        "path_a": {
            "label": "Path A: SS-5 Feeder (IED_F5 → IED_L45 → IED_T1)",
            "ied_ids": ["IED_F5", "IED_L45", "IED_T1"],
            "fault_bus": 5,
            "remote_bus": 5,
            "defaults": [
                {"label": "Primary: 7SJ85 Feeder (IED_F5)", "pickup_a": 450.0, "tms": 0.12, "curve": "SI", "color": "#38BDF8"},
                {"label": "Backup: 7SA87 Line (IED_L45)", "pickup_a": 750.0, "tms": 0.25, "curve": "SI", "color": "#F59E0B"},
                {"label": "Upstream: 7UT85 TX-1 (IED_T1)", "pickup_a": 800.0, "tms": 0.42, "curve": "VI", "color": "#22C55E"},
            ],
        },
        "path_b": {
            "label": "Path B: SS-6 Feeder (IED_F6 → IED_L46 → IED_T1)",
            "ied_ids": ["IED_F6", "IED_L46", "IED_T1"],
            "fault_bus": 6,
            "remote_bus": 6,
            "defaults": [
                {"label": "Primary: 7SJ85 Feeder (IED_F6)", "pickup_a": 360.0, "tms": 0.12, "curve": "SI", "color": "#38BDF8"},
                {"label": "Backup: 7SA87 Line (IED_L46)", "pickup_a": 750.0, "tms": 0.25, "curve": "SI", "color": "#F59E0B"},
                {"label": "Upstream: 7UT85 TX-1 (IED_T1)", "pickup_a": 800.0, "tms": 0.42, "curve": "VI", "color": "#22C55E"},
            ],
        },
        "path_c": {
            "label": "Path C: SS-8 Feeder (IED_F8 → IED_L78 → IED_T2)",
            "ied_ids": ["IED_F8", "IED_L78", "IED_T2"],
            "fault_bus": 8,
            "remote_bus": 8,
            "defaults": [
                {"label": "Primary: 7SJ85 Feeder (IED_F8)", "pickup_a": 380.0, "tms": 0.12, "curve": "SI", "color": "#38BDF8"},
                {"label": "Backup: 7SA87 Line (IED_L78)", "pickup_a": 750.0, "tms": 0.25, "curve": "SI", "color": "#F59E0B"},
                {"label": "Upstream: 7UT85 TX-2 (IED_T2)", "pickup_a": 700.0, "tms": 0.40, "curve": "VI", "color": "#22C55E"},
            ],
        },
    },
    "ieee33_iec": {
        "main_trunk": {
            "label": "Main Trunk (IED_M6_7 → IED_M2_3 → IED_M1_2)",
            "ied_ids": ["IED_M6_7", "IED_M2_3", "IED_M1_2"],
            "fault_bus": 7,
            "remote_bus": 18,
            "defaults": [
                {"label": "Primary: 7SJ85 Recloser (IED_M6_7)", "pickup_a": 160.0, "tms": 0.10, "curve": "SI", "color": "#38BDF8"},
                {"label": "Backup: 7SJ85 Section (IED_M2_3)", "pickup_a": 240.0, "tms": 0.22, "curve": "SI", "color": "#F59E0B"},
                {"label": "Incomer: 7SJ85 Main (IED_M1_2)", "pickup_a": 320.0, "tms": 0.36, "curve": "VI", "color": "#22C55E"},
            ],
        },
        "lat_26": {
            "label": "Lateral 26–33 (IED_LAT26 → IED_M2_3 → IED_M1_2)",
            "ied_ids": ["IED_LAT26", "IED_M2_3", "IED_M1_2"],
            "fault_bus": 26,
            "remote_bus": 33,
            "defaults": [
                {"label": "Primary: 7SJ85 Lateral (IED_LAT26)", "pickup_a": 150.0, "tms": 0.10, "curve": "SI", "color": "#38BDF8"},
                {"label": "Backup: 7SJ85 Section (IED_M2_3)", "pickup_a": 240.0, "tms": 0.22, "curve": "SI", "color": "#F59E0B"},
                {"label": "Incomer: 7SJ85 Main (IED_M1_2)", "pickup_a": 320.0, "tms": 0.36, "curve": "VI", "color": "#22C55E"},
            ],
        },
        "lat_23": {
            "label": "Lateral 23–25 (IED_LAT23 → IED_M2_3 → IED_M1_2)",
            "ied_ids": ["IED_LAT23", "IED_M2_3", "IED_M1_2"],
            "fault_bus": 23,
            "remote_bus": 25,
            "defaults": [
                {"label": "Primary: 7SJ85 Lateral (IED_LAT23)", "pickup_a": 130.0, "tms": 0.10, "curve": "SI", "color": "#38BDF8"},
                {"label": "Backup: 7SJ85 Section (IED_M2_3)", "pickup_a": 240.0, "tms": 0.22, "curve": "SI", "color": "#F59E0B"},
                {"label": "Incomer: 7SJ85 Main (IED_M1_2)", "pickup_a": 320.0, "tms": 0.36, "curve": "VI", "color": "#22C55E"},
            ],
        },
    },
}


def _next_standard(value: float, table: list[float] | list[int]) -> float:
    for item in table:
        if item >= value:
            return float(item)
    return float(table[-1])


def iec_60255_idmt_time(current_a: float, pickup_a: float, tms: float, curve: str = "SI") -> float:
    """Calculate IEC 60255-151 IDMT operating time in seconds."""
    if pickup_a <= 0 or current_a <= pickup_a * 1.02:
        return 999.0
    k, alpha, _ = IEC_60255_CURVES.get(curve, IEC_60255_CURVES["SI"])
    m = current_a / pickup_a
    denom = (m ** alpha) - 1.0
    if denom <= 1e-6:
        return 999.0
    t = tms * (k / denom)
    return max(0.01, min(t, 100.0))


def _compute_iec60909_m_factor(kappa: float, tk_s: float, freq_hz: float = 50.0) -> float:
    """Compute IEC 60909-0 Eq. (108) DC heat-effect factor m clamped to [0.0, 1.0]."""
    tk = max(0.02, float(tk_s))
    if kappa <= 1.03:
        return 0.0
    if kappa >= 1.999:
        return 1.0
    ln_km1 = math.log(kappa - 1.0)
    if abs(ln_km1) < 1e-9:
        return 1.0
    denom = 2.0 * freq_hz * tk * ln_km1
    exp_arg = max(-700.0, min(700.0, 4.0 * freq_hz * tk * ln_km1))
    m_val = (math.exp(exp_arg) - 1.0) / denom
    return max(0.0, min(1.0, m_val))


def _compute_iec60909_n_factor(
    network: NetworkData,
    bus_id: int,
    ik3_ka: float,
    v_base_kv: float,
    tk_s: float,
) -> float:
    """Compute IEC 60909-0 Fig. 22 AC decay factor n in [0.65, 1.0] based on Ik3 / IrG ratio."""
    tk = max(0.02, float(tk_s))
    # Identify synchronous generators (not external grid feeders with source_skq_mva)
    sync_gens = [
        g for g in network.generators.values()
        if network.buses[g.bus_id].source_skq_mva is None
    ]
    if not sync_gens:
        # Far-from-generator / external grid feeder: no AC decay
        return 1.0

    local_gens = [g for g in sync_gens if g.bus_id == bus_id]
    s_rg_mva = sum(g.s_rated_mva for g in local_gens) if local_gens else sum(g.s_rated_mva for g in sync_gens)
    i_rg_ka = s_rg_mva / max(math.sqrt(3.0) * v_base_kv, 1e-6)
    ratio = ik3_ka / max(i_rg_ka, 1e-6)

    # IEC 60909-0 Clause 4.5.1: far-from-generator if Ik3 / IrG <= 2.0
    if ratio <= 2.0:
        return 1.0

    decay = 0.18 * math.log(ratio / 2.0 + 1.0) * (1.0 - math.exp(-tk / 0.35))
    return max(0.65, min(1.0, 1.0 - decay))


def _build_sequence_matrices(
    network: NetworkData,
    active_bus_ids: list[int],
    active_branches: list[Branch],
    mode: str = "max",
) -> tuple[np.ndarray, np.ndarray, np.ndarray, dict[int, int], float]:
    """Build positive (Y1), negative (Y2), and zero (Y0) sequence admittance matrices per IEC 60909."""
    idx_map = {bid: i for i, bid in enumerate(active_bus_ids)}
    n = len(active_bus_ids)
    y1 = np.zeros((n, n), dtype=np.complex128)
    y2 = np.zeros((n, n), dtype=np.complex128)
    y0 = np.zeros((n, n), dtype=np.complex128)
    s_base = network.s_base_mva
    c_factor = 1.10 if mode == "max" else 1.00

    # Add generator / external grid source impedances
    for g in network.generators.values():
        if g.bus_id not in idx_map:
            continue
        i = idx_map[g.bus_id]
        b = network.buses[g.bus_id]
        if b.source_skq_mva is not None and b.source_skq_mva > 0:
            # External grid feeder impedance ZQ = c * Un^2 / SkQ (in p.u. = c * S_base / SkQ)
            z_mag = c_factor * s_base / b.source_skq_mva
            xr = b.source_xr_ratio or 10.0
            r_q = z_mag / math.sqrt(1.0 + xr * xr)
            x_q = r_q * xr
            zq = complex(r_q, x_q)
            y1[i, i] += 1.0 / zq
            y2[i, i] += 1.0 / zq
            y0[i, i] += 1.0 / (zq * 1.2)
        else:
            # IEC 60909-0 Eq. (17): generator impedance correction factor KG
            sin_phi = math.sqrt(max(0.0, 1.0 - g.pf * g.pf))
            xd_pp_g = g.xd_pp_pu * (g.s_rated_mva / s_base)
            k_g = (1.0 / (1.0 + xd_pp_g * sin_phi)) if mode == "max" else 1.0
            z1 = complex(g.r_g_pu, g.xd_pp_pu) * k_g
            z2 = complex(g.r_g_pu, g.x2_pu) * k_g
            z0 = complex(g.r_g_pu, g.x0_pu)
            y1[i, i] += 1.0 / z1
            y2[i, i] += 1.0 / z2
            if abs(z0) > 1e-9:
                y0[i, i] += 1.0 / z0

    # Add branches (lines and transformers with IEC 60909 KT correction)
    for br in active_branches:
        if br.from_bus not in idx_map or br.to_bus not in idx_map:
            continue
        i = idx_map[br.from_bus]
        j = idx_map[br.to_bus]
        k_t = 1.0
        if br.is_transformer and br.rated_mva > 0:
            # IEC 60909-0 KT = 0.95 * c_max / (1 + 0.6 * x_T_rated)
            x_t_rated = br.uk_pct / 100.0 if br.uk_pct > 0 else br.x_pu * (br.rated_mva / s_base)
            k_t = 0.95 * 1.10 / (1.0 + 0.6 * x_t_rated) if mode == "max" else 1.0
        z1 = complex(br.r_pu, br.x_pu) * k_t
        if abs(z1) < 1e-12:
            z1 = complex(0.0, 1e-6)
        yb1 = 1.0 / z1
        y1[i, i] += yb1
        y1[j, j] += yb1
        y1[i, j] -= yb1
        y1[j, i] -= yb1

        y2[i, i] += yb1
        y2[j, j] += yb1
        y2[i, j] -= yb1
        y2[j, i] -= yb1

        # Zero sequence: YNd11 transformer blocks zero-sequence transfer from delta side
        r0 = br.r0_pu if br.r0_pu > 0 else br.r_pu * 2.5
        x0 = br.x0_pu if br.x0_pu > 0 else br.x_pu * 3.0
        z0 = complex(r0, x0) * k_t
        if abs(z0) < 1e-12:
            z0 = complex(0.0, 1e-6)
        yb0 = 1.0 / z0
        if br.is_transformer and "d" in br.vector_group.lower():
            # Grounded Y side (HV bus) sees zero-sequence path to ground
            hv_idx = j if network.buses[br.to_bus].v_base_kv >= network.buses[br.from_bus].v_base_kv else i
            y0[hv_idx, hv_idx] += yb0
        else:
            y0[i, i] += yb0
            y0[j, j] += yb0
            y0[i, j] -= yb0
            y0[j, i] -= yb0

    # Small shunt regularization for numerical safety on isolated zero-seq islands
    eps = 1e-9
    y0 += np.eye(n) * eps
    y1 += np.eye(n) * eps
    y2 += np.eye(n) * eps
    return y1, y2, y0, idx_map, c_factor


def run_iec60909_short_circuit(
    network: NetworkData,
    mode: str = "max",
    tk_s: float = 0.5,
) -> list[dict]:
    """Compute IEC 60909-0 short-circuit quantities (3PH, SLG, LL, LLG & true Ith(m,n)) for all buses."""
    tk_eff = max(0.02, float(tk_s))
    closed_ids = network.closed_branch_ids()
    energized = find_energized_buses(network, closed_ids)
    active_bus_ids = sorted(energized)
    active_branches = [
        br for br_id, br in network.branches.items()
        if br_id in closed_ids and br.from_bus in energized and br.to_bus in energized
    ]
    if not active_bus_ids:
        return []

    y1, y2, y0, idx_map, c_factor = _build_sequence_matrices(network, active_bus_ids, active_branches, mode)
    z1_mat = np.linalg.inv(y1)
    z2_mat = np.linalg.inv(y2)
    z0_mat = np.linalg.inv(y0)
    s_base = network.s_base_mva
    freq_hz = network.frequency_hz or 50.0

    results = []
    for bid in sorted(network.buses):
        b = network.buses[bid]
        if bid not in idx_map:
            results.append({
                "bus_id": bid, "name": b.name, "v_base_kv": b.v_base_kv, "energized": False,
                "ik3_ka": 0.0, "ip_ka": 0.0, "ib_ka": 0.0, "ith_ka": 0.0, "sk_mva": 0.0,
                "ik1_ka": 0.0, "ik2_ka": 0.0, "ik2e_ka": 0.0, "rx_ratio": 0.0, "kappa": 1.0,
                "m_factor": 0.0, "n_factor": 1.0, "tk_s": round(tk_eff, 3), "z1_pu": 0.0,
            })
            continue

        i = idx_map[bid]
        z1 = z1_mat[i, i]
        z2 = z2_mat[i, i]
        z0 = z0_mat[i, i]
        i_base_ka = s_base / (math.sqrt(3.0) * b.v_base_kv)

        ik3_pu = float(c_factor / abs(z1))
        ik3_ka = float(ik3_pu * i_base_ka)
        sk_mva = float(math.sqrt(3.0) * b.v_base_kv * ik3_ka)

        rx = float(max(0.0, float(z1.real) / max(float(z1.imag), 1e-9)))
        kappa = float(1.02 + 0.98 * math.exp(-3.0 * rx))
        ip_ka = float(kappa * math.sqrt(2.0) * ik3_ka)
        ib_ka = float(0.92 * ik3_ka)  # typical 0.1s breaking factor

        m_factor = _compute_iec60909_m_factor(kappa, tk_eff, freq_hz=freq_hz)
        n_factor = _compute_iec60909_n_factor(network, bid, ik3_ka, b.v_base_kv, tk_eff)
        ith_ka = float(ik3_ka * math.sqrt(m_factor + n_factor))

        ik1_pu = float(3.0 * c_factor / max(float(abs(z1 + z2 + z0)), 1e-9))
        ik1_ka = float(ik1_pu * i_base_ka)
        ik2_pu = float(math.sqrt(3.0) * c_factor / max(float(abs(z1 + z2)), 1e-9))
        ik2_ka = float(ik2_pu * i_base_ka)

        # IEC 60909-0 Eq. (44): Double line-to-earth fault current I''k2E
        denom_2e = float(abs(z1 * z2 + z2 * z0 + z0 * z1))
        ik2e_pu = float((3.0 * c_factor * float(abs(z2))) / max(denom_2e, 1e-9))
        ik2e_ka = float(ik2e_pu * i_base_ka)

        results.append({
            "bus_id": bid,
            "name": b.name,
            "v_base_kv": b.v_base_kv,
            "energized": True,
            "ik3_ka": round(ik3_ka, 3),
            "ip_ka": round(ip_ka, 3),
            "ib_ka": round(ib_ka, 3),
            "ith_ka": round(ith_ka, 3),
            "sk_mva": round(sk_mva, 2),
            "ik1_ka": round(ik1_ka, 3),
            "ik2_ka": round(ik2_ka, 3),
            "ik2e_ka": round(ik2e_ka, 3),
            "rx_ratio": round(rx, 4),
            "kappa": round(kappa, 3),
            "m_factor": round(m_factor, 4),
            "n_factor": round(n_factor, 4),
            "tk_s": round(tk_eff, 3),
            "z1_pu": round(float(abs(z1)), 5),
        })
    return results


def compute_fault_currents(
    network: NetworkData,
    target_type: Literal["bus", "branch"],
    target_id: str,
    fault_type: FaultType = "3PH",
    distance_pct: float = 50.0,
    rf_ohm: float = 0.0,
    mode: str = "max",
) -> dict:
    """Compute fault current (3PH/SLG/LL/LLG), depressed bus voltages, and branch contributions."""
    closed_ids = network.closed_branch_ids()
    energized = find_energized_buses(network, closed_ids)
    active_bus_ids = sorted(energized)
    active_branches = [
        br for br_id, br in network.branches.items()
        if br_id in closed_ids and br.from_bus in energized and br.to_bus in energized
    ]
    s_base = network.s_base_mva

    # Clone branch list and optionally split a line at distance_pct
    temp_network = network.clone()
    fault_bus_id: int
    d_frac = max(0.05, min(0.95, distance_pct / 100.0))

    if target_type == "branch" and target_id in temp_network.branches:
        br = temp_network.branches[target_id]
        fault_bus_id = 999
        v_base_kv = max(temp_network.buses[br.from_bus].v_base_kv, temp_network.buses[br.to_bus].v_base_kv)
        from app.core.networks.base import Bus
        temp_network.buses[fault_bus_id] = Bus(fault_bus_id, f"FAULT_{target_id}", "PQ", v_base_kv)
        # Split line
        b1 = Branch(
            f"{target_id}_A", f"{br.name} (A)", br.from_bus, fault_bus_id,
            br.r_pu * d_frac, br.x_pu * d_frac, br.b_pu * d_frac, tap=br.tap,
            is_transformer=br.is_transformer, r0_pu=br.r0_pu * d_frac, x0_pu=br.x0_pu * d_frac,
        )
        b2 = Branch(
            f"{target_id}_B", f"{br.name} (B)", fault_bus_id, br.to_bus,
            br.r_pu * (1.0 - d_frac), br.x_pu * (1.0 - d_frac), br.b_pu * (1.0 - d_frac),
            r0_pu=br.r0_pu * (1.0 - d_frac), x0_pu=br.x0_pu * (1.0 - d_frac),
        )
        active_bus_ids = sorted(set(active_bus_ids) | {fault_bus_id})
        active_branches = [b for b in active_branches if b.branch_id != target_id] + [b1, b2]
    else:
        fault_bus_id = int(target_id)
        if fault_bus_id not in active_bus_ids:
            return {
                "target_type": target_type, "target_id": str(target_id), "fault_type": fault_type,
                "fault_current_ka": 0.0, "ik2e_earth_ka": 0.0, "bus_voltages_pu": {},
                "branch_currents_ka": {}, "apparent_z_pct": {}, "distance_pct": distance_pct,
                "rf_ohm": rf_ohm,
            }
        v_base_kv = temp_network.buses[fault_bus_id].v_base_kv

    y1, y2, y0, idx_map, c_factor = _build_sequence_matrices(temp_network, active_bus_ids, active_branches, mode)
    z1_mat = np.linalg.inv(y1)
    z2_mat = np.linalg.inv(y2)
    z0_mat = np.linalg.inv(y0)
    f_idx = idx_map[fault_bus_id]
    z_base_ohm = (v_base_kv ** 2) / s_base
    zf_pu = complex(rf_ohm / max(z_base_ohm, 1e-9), 0.0)
    i_base_ka = s_base / (math.sqrt(3.0) * v_base_kv)

    z1_ff = z1_mat[f_idx, f_idx]
    z2_ff = z2_mat[f_idx, f_idx]
    z0_ff = z0_mat[f_idx, f_idx]

    earth_current_pu = 0.0
    if fault_type == "3PH":
        if1 = c_factor / (z1_ff + zf_pu)
        if2 = 0j
        if0 = 0j
        i_fault_pu = float(abs(if1))
    elif fault_type == "SLG":
        if1 = c_factor / (z1_ff + z2_ff + z0_ff + 3.0 * zf_pu)
        if2 = if1
        if0 = if1
        i_fault_pu = float(abs(3.0 * if1))
        earth_current_pu = i_fault_pu
    elif fault_type == "LLG":
        z1_eff = z1_ff + zf_pu
        z2_eff = z2_ff + zf_pu
        z0_eff = z0_ff + zf_pu
        z_par = (z2_eff * z0_eff) / (z2_eff + z0_eff)
        if1 = c_factor / (z1_eff + z_par)
        if2 = -if1 * (z0_eff / (z2_eff + z0_eff))
        if0 = -if1 * (z2_eff / (z2_eff + z0_eff))
        a_op = complex(-0.5, math.sqrt(3.0) / 2.0)
        a2_op = complex(-0.5, -math.sqrt(3.0) / 2.0)
        i_b = if0 + a2_op * if1 + a_op * if2
        i_c = if0 + a_op * if1 + a2_op * if2
        i_fault_pu = float(max(abs(i_b), abs(i_c)))
        earth_current_pu = float(abs(3.0 * if0))
    else:  # LL
        if1 = c_factor / (z1_ff + z2_ff + zf_pu)
        if2 = -if1
        if0 = 0j
        i_fault_pu = float(abs(math.sqrt(3.0) * if1))

    fault_current_ka = float(i_fault_pu * i_base_ka)
    ik2e_earth_ka = float(earth_current_pu * i_base_ka)

    # Post-fault positive-sequence bus voltages (approximation for relay evaluation)
    bus_voltages_pu: dict[int, float] = {}
    v1_map: dict[int, complex] = {}
    for bid in active_bus_ids:
        i = idx_map[bid]
        v1 = c_factor - z1_mat[i, f_idx] * if1
        v1_map[bid] = v1
        if bid != 999:
            bus_voltages_pu[bid] = round(float(abs(v1)), 4)

    # Branch fault current contributions (kA)
    branch_currents_ka: dict[str, float] = {}
    apparent_z_pct: dict[str, float] = {}
    for br in network.branches.values():
        if br.branch_id not in closed_ids or br.from_bus not in energized or br.to_bus not in energized:
            branch_currents_ka[br.branch_id] = 0.0
            continue
        vb = max(network.buses[br.from_bus].v_base_kv, network.buses[br.to_bus].v_base_kv)
        ib_ka = s_base / (math.sqrt(3.0) * vb)
        if target_type == "branch" and br.branch_id == target_id:
            # Split branch carries fault current from both ends
            z_a = complex(br.r_pu * d_frac, br.x_pu * d_frac)
            z_b = complex(br.r_pu * (1.0 - d_frac), br.x_pu * (1.0 - d_frac))
            i_a = (v1_map[br.from_bus] - v1_map[fault_bus_id]) / max(abs(z_a), 1e-6)
            i_b = (v1_map[br.to_bus] - v1_map[fault_bus_id]) / max(abs(z_b), 1e-6)
            i_total_pu = float(max(abs(i_a), abs(i_b), abs(if1) * 0.5))
            # Scale for SLG/LL/LLG
            scale = i_fault_pu / max(float(abs(if1)), 1e-9)
            branch_currents_ka[br.branch_id] = round(float(i_total_pu * scale * ib_ka), 3)
            apparent_z_pct[br.branch_id] = round(float(distance_pct), 1)
        else:
            z_br = complex(br.r_pu, br.x_pu)
            i_br_pu = float(abs((v1_map[br.from_bus] - v1_map[br.to_bus]) / (z_br if abs(z_br) > 1e-6 else 1e-6)))
            branch_currents_ka[br.branch_id] = round(float(i_br_pu * ib_ka), 3)
            apparent_z_pct[br.branch_id] = round(float(100.0 + (100.0 * abs(v1_map[br.from_bus]) / max(i_br_pu * abs(z_br), 1e-4))), 1)

    return {
        "target_type": target_type,
        "target_id": str(target_id),
        "fault_type": fault_type,
        "distance_pct": distance_pct,
        "rf_ohm": rf_ohm,
        "fault_current_ka": round(fault_current_ka, 3),
        "ik2e_earth_ka": round(ik2e_earth_ka, 3),
        "bus_voltages_pu": bus_voltages_pu,
        "branch_currents_ka": branch_currents_ka,
        "apparent_z_pct": apparent_z_pct,
    }


def compute_iec60287_conductors(
    network: NetworkData,
    pf_result: PowerFlowResult,
    sc_rows: list[dict],
    tk_s: float = 0.5,
) -> list[dict]:
    """Size conductors/cables per IEC 60287 & IEC 60364 adiabatic SC thermal check for all lines."""
    tk_eff = max(0.02, float(tk_s))
    sc_by_bus = {r["bus_id"]: r for r in sc_rows}
    pf_bus_map = {b.bus_id: b for b in pf_result.buses}
    pf_br_map = {br.branch_id: br for br in pf_result.branches}

    rows: list[dict] = []
    for br in network.branches.values():
        if br.is_transformer or br.is_tie_switch:
            continue

        b_res = pf_br_map.get(br.branch_id)
        v_hv = max(network.buses[br.from_bus].v_base_kv, network.buses[br.to_bus].v_base_kv)
        i_load_a = (b_res.i_from_ka * 1000.0) if b_res else 0.0

        sc_f = sc_by_bus.get(br.from_bus, {"ith_ka": 0.0})
        sc_t = sc_by_bus.get(br.to_bus, {"ith_ka": 0.0})
        br_ith_ka = max(float(sc_f.get("ith_ka", 0.0)), float(sc_t.get("ith_ka", 0.0)))

        catalog = HV_ACSR_CATALOG if v_hv >= 100.0 else MV_XLPE_CATALOG

        # Select smallest standard conductor meeting continuous ampacity and adiabatic SC cross-section
        chosen = catalog[-1]
        for cand in catalog:
            s_min_cand = (br_ith_ka * 1000.0 * math.sqrt(tk_eff)) / cand["k_factor"]
            if cand["iz_a"] >= i_load_a and cand["s_mm2"] >= s_min_cand:
                chosen = cand
                break

        s_min_mm2 = (br_ith_ka * 1000.0 * math.sqrt(tk_eff)) / chosen["k_factor"]
        ampacity_ok = chosen["iz_a"] >= i_load_a
        thermal_sc_ok = chosen["s_mm2"] >= s_min_mm2

        bf = pf_bus_map.get(br.from_bus)
        bt = pf_bus_map.get(br.to_bus)
        if bf and bt and bf.energized and bt.energized:
            v_drop_pct = round(abs(bf.v_pu - bt.v_pu) * 100.0, 2)
        else:
            v_drop_pct = 0.0

        rows.append({
            "branch_id": br.branch_id,
            "name": br.name,
            "nominal_kv": v_hv,
            "length_km": br.length_km,
            "conductor_spec": chosen["spec"],
            "material": chosen["material"],
            "k_factor": chosen["k_factor"],
            "selected_s_mm2": chosen["s_mm2"],
            "s_min_mm2": round(s_min_mm2, 1),
            "iz_a": chosen["iz_a"],
            "i_load_a": round(i_load_a, 1),
            "loading_pct": round((i_load_a / chosen["iz_a"]) * 100.0, 1) if chosen["iz_a"] > 0 else 0.0,
            "ith_ka": round(br_ith_ka, 3),
            "tk_s": round(tk_eff, 3),
            "voltage_drop_pct": v_drop_pct,
            "ampacity_ok": ampacity_ok,
            "thermal_sc_ok": thermal_sc_ok,
            "status": "PASS" if (ampacity_ok and thermal_sc_ok) else "FAIL",
        })
    return rows


def generate_tcc_curves(
    network: NetworkData,
    ieds: list | None = None,
    tcc_path: str | None = None,
    sc_rows: list[dict] | None = None,
) -> dict:
    """Generate log-spaced IEC 60255-151 IDMT Time-Current Characteristic curves for selectable paths."""
    net_key = "ieee9_iec" if network.network_id == "ieee9_iec" else "ieee33_iec"
    path_map = TCC_PATH_CONFIGS[net_key]
    default_path = "path_a" if net_key == "ieee9_iec" else "main_trunk"
    active_path = tcc_path if (tcc_path and tcc_path in path_map) else default_path
    cfg = path_map[active_path]

    pairs = [dict(p) for p in cfg["defaults"]]
    sync_ids: list[str] = list(cfg["ied_ids"])

    if ieds:
        # Sync curve settings if user modified any matching IED
        ied_map = {ied.ied_id: ied for ied in ieds}
        for idx, iid in enumerate(sync_ids):
            if iid in ied_map:
                s = ied_map[iid].settings
                pairs[idx]["pickup_a"] = float(s["pickup_a"])
                pairs[idx]["tms"] = float(s["tms"])
                pairs[idx]["curve"] = str(s["iec_curve"])

    # Compute Ik_max and Ik_min (strictly positive for log-scale x-axis)
    sc_data = sc_rows if sc_rows is not None else run_iec60909_short_circuit(network, mode="max")
    sc_by_bus = {r["bus_id"]: r for r in sc_data}
    fault_bus = cfg["fault_bus"]
    remote_bus = cfg["remote_bus"]

    f_sc = sc_by_bus.get(fault_bus, {})
    r_sc = sc_by_bus.get(remote_bus, f_sc)
    min_pickup = min(p["pickup_a"] for p in pairs)

    raw_ik_max_a = float(f_sc.get("ik3_ka", 0.0)) * 1000.0
    if raw_ik_max_a <= 0.0:
        raw_ik_max_a = 6000.0 if net_key == "ieee9_iec" else 2500.0

    rem_candidates = [
        float(r_sc.get("ik1_ka", 0.0)) * 1000.0 / 1.1,
        float(r_sc.get("ik2_ka", 0.0)) * 1000.0 / 1.1,
    ]
    pos_candidates = [v for v in rem_candidates if v > 0.0]
    raw_ik_min_a = min(pos_candidates) if pos_candidates else raw_ik_max_a * 0.55

    ik_min_a = round(max(raw_ik_min_a, min_pickup * 1.3), 1)
    ik_max_a = round(max(raw_ik_max_a, ik_min_a * 1.15), 1)

    # Build log-spaced current sweep spanning below min pickup up to above Ik_max
    i_start = max(50.0, min_pickup * 1.05)
    i_end = max(ik_max_a * 1.6, 20000.0 if net_key == "ieee9_iec" else 8000.0)
    n_pts = 44
    log_min = math.log10(i_start)
    log_max = math.log10(i_end)
    currents = [round(10.0 ** (log_min + (log_max - log_min) * i / (n_pts - 1)), 1) for i in range(n_pts)]

    points = []
    for curr in currents:
        row: dict[str, float | None] = {"current_a": curr}
        for idx, p in enumerate(pairs):
            t = iec_60255_idmt_time(curr, p["pickup_a"], p["tms"], p["curve"])
            row[f"curve_{idx}"] = round(t, 4) if t < 90.0 else None
        points.append(row)

    # Compute CTI at the path's Ik_max
    test_i = round(ik_max_a, 1)
    t_prim = iec_60255_idmt_time(test_i, pairs[0]["pickup_a"], pairs[0]["tms"], pairs[0]["curve"])
    t_back = iec_60255_idmt_time(test_i, pairs[1]["pickup_a"], pairs[1]["tms"], pairs[1]["curve"])
    cti = round(t_back - t_prim, 3)

    available_paths = [
        {"id": pid, "label": pcfg["label"], "ied_ids": list(pcfg["ied_ids"])}
        for pid, pcfg in path_map.items()
    ]

    return {
        "active_path": active_path,
        "active_path_label": cfg["label"],
        "available_paths": available_paths,
        "ik_max_a": ik_max_a,
        "ik_min_a": ik_min_a,
        "series": [{"key": f"curve_{i}", "ied_id": sync_ids[i], **p} for i, p in enumerate(pairs)],
        "points": points,
        "cti_test_current_a": test_i,
        "cti_seconds": cti,
        "cti_status": "PASS" if cti >= 0.2 else "MARGINAL",
    }


def _extract_matching_fault(active_fault: dict | list[dict] | None, target_type: str, target_id: str) -> dict | None:
    if not active_fault:
        return None
    items = active_fault if isinstance(active_fault, list) else [active_fault]
    for f in reversed(items):
        if isinstance(f, dict) and f.get("target_type") == target_type and str(f.get("target_id")) == str(target_id):
            return f
    return None


def generate_rx_distance_diagram(
    network: NetworkData,
    ieds: list,
    ied_id: str,
    active_fault: dict | list[dict] | None = None,
) -> dict:
    """Generate ANSI 21 Mho R-X distance impedance diagram for a 7SA87/7SL87 line protection IED."""
    ied = next((x for x in ieds if x.ied_id == ied_id), None)
    if ied is None:
        raise ValueError(f"IED {ied_id} not found")

    available_distance_ieds = [
        {
            "ied_id": x.ied_id,
            "model": x.model,
            "branch_id": x.protected_element_id,
            "bay_name": x.bay_name,
        }
        for x in ieds
        if "21" in x.functions or x.model in ("7SA87", "7SL87")
    ]

    is_dist = ("21" in ied.functions or ied.model in ("7SA87", "7SL87")) and ied.protected_element_id in network.branches
    if not is_dist:
        return {
            "applicable": False,
            "ied_id": ied.ied_id,
            "model": ied.model,
            "bay_name": ied.bay_name,
            "message": f"{ied.ied_id} ({ied.model}) does not implement ANSI 21 distance protection",
            "zones": [],
            "fault_point": None,
            "available_distance_ieds": available_distance_ieds,
        }

    br = network.branches[ied.protected_element_id]
    v_base_kv = max(network.buses[br.from_bus].v_base_kv, network.buses[br.to_bus].v_base_kv)
    z_base_ohm = (v_base_kv ** 2) / network.s_base_mva
    r_ohm = br.r_pu * z_base_ohm
    x_ohm = br.x_pu * z_base_ohm
    z_mag_ohm = math.hypot(r_ohm, x_ohm)
    line_angle_rad = math.atan2(x_ohm, r_ohm)
    line_angle_deg = math.degrees(line_angle_rad)

    s = ied.settings
    zone_specs = [
        ("Zone 1", float(s.get("zone1_pct", 80.0)), float(s.get("zone1_t_s", 0.02)), "#38BDF8"),
        ("Zone 2", float(s.get("zone2_pct", 120.0)), float(s.get("zone2_t_s", 0.35)), "#F59E0B"),
        ("Zone 3", float(s.get("zone3_pct", 160.0)), float(s.get("zone3_t_s", 0.90)), "#94A3B8"),
    ]

    zones: list[dict[str, Any]] = []
    n_pts = 36
    for z_name, pct, t_s, color in zone_specs:
        reach_ohm = z_mag_ohm * (pct / 100.0)
        radius = reach_ohm / 2.0
        center_r = radius * math.cos(line_angle_rad)
        center_x = radius * math.sin(line_angle_rad)
        polygon = [
            {
                "r": round(center_r + radius * math.cos(2.0 * math.pi * k / n_pts), 3),
                "x": round(center_x + radius * math.sin(2.0 * math.pi * k / n_pts), 3),
            }
            for k in range(n_pts)
        ]
        zones.append({
            "zone": z_name,
            "reach_pct": pct,
            "reach_ohm": round(reach_ohm, 3),
            "time_s": t_s,
            "center_r": round(center_r, 3),
            "center_x": round(center_x, 3),
            "radius_ohm": round(radius, 3),
            "color": color,
            "polygon": polygon,
        })

    # Live fault impedance point if active fault is on this protected line
    fault_point = None
    matched = _extract_matching_fault(active_fault, "branch", br.branch_id)
    if matched is not None:
        dist_pct = float(matched.get("distance_pct", 50.0))
        rf_ohm = float(matched.get("rf_ohm", 0.0))
        d_frac = max(0.0, dist_pct / 100.0)
        r_fault = r_ohm * d_frac + rf_ohm
        x_fault = x_ohm * d_frac

        zone_hit = "Outside Zones"
        for z in zones:
            dr = r_fault - z["center_r"]
            dx = x_fault - z["center_x"]
            if (dr * dr + dx * dx) <= (z["radius_ohm"] ** 2) + 1e-4:
                zone_hit = z["zone"]
                break

        fault_point = {
            "r_ohm": round(r_fault, 3),
            "x_ohm": round(x_fault, 3),
            "z_mag_ohm": round(math.hypot(r_fault, x_fault), 3),
            "distance_pct": dist_pct,
            "rf_ohm": rf_ohm,
            "fault_type": matched.get("fault_type", "3PH"),
            "fault_current_ka": matched.get("fault_current_ka", 0.0),
            "zone_hit": zone_hit,
        }

    return {
        "applicable": True,
        "ied_id": ied.ied_id,
        "model": ied.model,
        "bay_name": ied.bay_name,
        "branch_id": br.branch_id,
        "branch_name": br.name,
        "v_base_kv": v_base_kv,
        "z_base_ohm": round(z_base_ohm, 2),
        "line_impedance": {
            "r_ohm": round(r_ohm, 3),
            "x_ohm": round(x_ohm, 3),
            "z_mag_ohm": round(z_mag_ohm, 3),
            "angle_deg": round(line_angle_deg, 2),
        },
        "zones": zones,
        "fault_point": fault_point,
        "available_distance_ieds": available_distance_ieds,
    }


def generate_diff_87_characteristic(
    ied: Any,
    pf_result: PowerFlowResult | None = None,
    active_fault: dict | list[dict] | None = None,
) -> dict:
    """Generate ANSI 87T/87L dual-slope percentage differential characteristic for 7UT85/7SL87."""
    is_diff = ("87T" in ied.functions or "87L" in ied.functions or ied.model in ("7UT85", "7SL87"))
    if not is_diff:
        return {
            "applicable": False,
            "ied_id": ied.ied_id,
            "model": ied.model,
            "bay_name": ied.bay_name,
            "message": f"{ied.ied_id} ({ied.model}) does not implement ANSI 87 differential protection",
            "curve": [],
            "operating_point": None,
        }

    raw_pickup = float(ied.settings.get("diff_pickup_pu", 0.30))
    pickup_pu = raw_pickup if raw_pickup > 0.0 else (0.25 if ied.model == "7SL87" else 0.30)
    slope1 = 0.30
    slope2 = 0.70
    knee1_pu = 0.50
    knee2_pu = 2.00
    unrestrained_pu = 6.00

    def _trip_boundary(i_stab: float) -> float:
        if i_stab <= knee1_pu:
            val = pickup_pu
        elif i_stab <= knee2_pu:
            val = pickup_pu + slope1 * (i_stab - knee1_pu)
        else:
            y_k2 = pickup_pu + slope1 * (knee2_pu - knee1_pu)
            val = y_k2 + slope2 * (i_stab - knee2_pu)
        return min(unrestrained_pu, val)

    # Parse CT primary current (kA) as nominal reference
    try:
        ct_prim_a = float(str(ied.ct_ratio).split("/")[0].strip())
        i_nom_ka = ct_prim_a / 1000.0
    except Exception:
        i_nom_ka = 0.8

    # Determine live operating point
    internal_fault = _extract_matching_fault(active_fault, "branch", ied.protected_element_id)
    any_faults = (
        active_fault if isinstance(active_fault, list)
        else ([active_fault] if isinstance(active_fault, dict) else [])
    )

    if internal_fault is not None:
        i_f_ka = float(internal_fault.get("fault_current_ka", 0.0))
        i_pu = max(1.2, i_f_ka / max(i_nom_ka, 1e-6))
        # Internal fault lies on 1:1 (single-end) to 2:1 (dual-end) operate trajectory well above restraint slope
        i_stab_pu = round(min(i_pu * 0.85, 10.5), 3)
        i_diff_pu = round(min(i_pu, 10.5), 3)
        condition = "INTERNAL_FAULT"
    elif any_faults:
        # External through-fault: high stabilizing current, small CT error differential current
        ext = any_faults[-1]
        i_ext_ka = float(ext.get("fault_current_ka", 0.0)) * 0.45
        i_stab_pu = round(max(1.5, min(i_ext_ka / max(i_nom_ka, 1e-6), 8.0)), 3)
        i_diff_pu = round(min(pickup_pu * 0.6 + 0.06 * i_stab_pu, _trip_boundary(i_stab_pu) * 0.35), 4)
        condition = "EXTERNAL_FAULT"
    else:
        i_load_ka = 0.30 * i_nom_ka
        if pf_result is not None:
            br_res = next((b for b in pf_result.branches if b.branch_id == ied.protected_element_id), None)
            if br_res is not None:
                i_load_ka = br_res.i_from_ka
        i_stab_pu = round(max(0.0, i_load_ka / max(i_nom_ka, 1e-6)), 3)
        i_diff_pu = round(min(pickup_pu * 0.25, 0.015 + 0.025 * i_stab_pu), 4)
        condition = "NORMAL"

    threshold_pu = _trip_boundary(i_stab_pu)
    tripped = bool(i_diff_pu >= threshold_pu)

    # Generate smooth curve points covering breakpoints + up to max(10.0, i_stab_pu + 1.5)
    x_max = max(10.0, math.ceil(i_stab_pu + 1.5))
    y_k2 = pickup_pu + slope1 * (knee2_pu - knee1_pu)
    x_unrest = knee2_pu + (unrestrained_pu - y_k2) / slope2
    raw_xs = sorted({
        round(x, 3)
        for x in (
            [0.0, 0.25, knee1_pu, 1.0, 1.5, knee2_pu, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 9.0, x_unrest, x_max]
        )
        if 0.0 <= x <= x_max
    })
    curve = [
        {"i_stab_pu": x, "i_diff_trip_pu": round(_trip_boundary(x), 4)}
        for x in raw_xs
    ]

    return {
        "applicable": True,
        "ied_id": ied.ied_id,
        "model": ied.model,
        "bay_name": ied.bay_name,
        "protected_element_id": ied.protected_element_id,
        "function": "87T" if "87T" in ied.functions else "87L",
        "pickup_pu": pickup_pu,
        "slope1": slope1,
        "slope2": slope2,
        "knee1_pu": knee1_pu,
        "knee2_pu": knee2_pu,
        "unrestrained_pu": unrestrained_pu,
        "curve": curve,
        "operating_point": {
            "i_stab_pu": i_stab_pu,
            "i_diff_pu": i_diff_pu,
            "trip_threshold_pu": round(threshold_pu, 4),
            "tripped": tripped,
            "condition": condition,
        },
    }


def generate_iec_design_report(
    network: NetworkData,
    pf_result: PowerFlowResult,
    sc_mode: str = "max",
    ieds: list | None = None,
    tk_s: float = 0.5,
    tcc_path: str | None = None,
) -> dict:
    """Generate complete IEC 60038 / 60909 / 60076 / 62271 / 61869 / 60287 / 60255 engineering schedules."""
    tk_eff = max(0.02, float(tk_s))
    sc_rows = run_iec60909_short_circuit(network, mode=sc_mode, tk_s=tk_eff)
    sc_by_bus = {r["bus_id"]: r for r in sc_rows}
    pf_bus_map = {b.bus_id: b for b in pf_result.buses}
    pf_br_map = {br.branch_id: br for br in pf_result.branches}

    # IEC 60038 voltage compliance
    iec_60038 = []
    for bid in sorted(network.buses):
        b = network.buses[bid]
        br = pf_bus_map.get(bid)
        v_pu = br.v_pu if br else 0.0
        en = br.energized if br else False
        if not en:
            status = "DE-ENERGIZED"
        elif b.v_min_pu <= v_pu <= b.v_max_pu:
            status = "PASS"
        else:
            status = "VIOLATION"
        iec_60038.append({
            "bus_id": bid, "name": b.name, "v_base_kv": b.v_base_kv,
            "v_pu": round(v_pu, 4), "v_kv": round(v_pu * b.v_base_kv, 2),
            "min_limit_pu": b.v_min_pu, "max_limit_pu": b.v_max_pu,
            "deviation_pct": round((v_pu - 1.0) * 100.0, 2) if en else 0.0,
            "status": status,
        })

    # IEC 60076 transformer schedule
    iec_60076 = []
    for br in network.branches.values():
        if not br.is_transformer:
            continue
        b_res = pf_br_map.get(br.branch_id)
        v_lv = min(network.buses[br.from_bus].v_base_kv, network.buses[br.to_bus].v_base_kv)
        v_hv = max(network.buses[br.from_bus].v_base_kv, network.buses[br.to_bus].v_base_kv)
        iec_60076.append({
            "transformer_id": br.branch_id, "name": br.name,
            "rated_mva": br.rated_mva, "lv_kv": v_lv, "hv_kv": v_hv,
            "uk_pct": br.uk_pct, "vector_group": br.vector_group or "YNd11",
            "cooling": "ONAN/ONAF", "tap": b_res.tap if b_res else br.tap,
            "oltc": br.oltc,
            "loading_mva": round(b_res.s_from_mva, 2) if b_res else 0.0,
            "loading_pct": round(b_res.loading_pct, 1) if b_res else 0.0,
            "status": "PASS" if (not b_res or b_res.loading_pct <= 100.0) else "OVERLOAD",
        })

    # IEC 62271-100 circuit breaker adequacy
    iec_62271 = []
    for cb in network.breakers.values():
        bus_id = cb.bus_id if cb.bus_id is not None else (network.branches[cb.branch_id].from_bus if cb.branch_id else 1)
        sc = sc_by_bus.get(bus_id, {"ik3_ka": 0.0, "ip_ka": 0.0})
        rec_ka = _next_standard(sc["ik3_ka"] * 1.15, STANDARD_IEC_BREAKING_KA)
        rated_ka = max(cb.rated_ka, rec_ka) if network.network_id == "ieee9_iec" else cb.rated_ka
        rated_making_ka = round(2.5 * rated_ka, 1)
        margin_pct = round(((rated_ka - sc["ik3_ka"]) / rated_ka) * 100.0, 1) if rated_ka > 0 else 0.0
        ok = rated_ka >= sc["ik3_ka"] and rated_making_ka >= sc["ip_ka"]
        iec_62271.append({
            "breaker_id": cb.breaker_id, "name": cb.name, "bus_id": bus_id,
            "rated_kv": cb.rated_kv, "ik3_ka": sc["ik3_ka"], "ip_ka": sc["ip_ka"],
            "recommended_isc_ka": rec_ka, "selected_isc_ka": rated_ka,
            "rated_making_ka": rated_making_ka, "margin_pct": margin_pct,
            "status": "PASS" if ok else "FAIL",
        })

    # IEC 61869 CT/VT schedule
    iec_61869 = []
    for br in network.branches.values():
        if br.is_tie_switch:
            continue
        b_res = pf_br_map.get(br.branch_id)
        v_hv = max(network.buses[br.from_bus].v_base_kv, network.buses[br.to_bus].v_base_kv)
        i_rated_a = (br.rated_mva * 1000.0) / (math.sqrt(3.0) * v_hv)
        i_load_a = (b_res.i_from_ka * 1000.0) if b_res else 0.0
        ct_prim = int(_next_standard(max(i_rated_a, i_load_a) * 1.25, STANDARD_IEC_CT_PRIMARY_A))
        iec_61869.append({
            "element_id": br.branch_id, "name": br.name,
            "nominal_kv": v_hv, "i_nominal_a": round(i_rated_a, 1),
            "i_load_a": round(i_load_a, 1), "ct_ratio": f"{ct_prim}/1 A",
            "ct_class_prot": "5P20 (15 VA)", "ct_class_meas": "0.2S (10 VA)",
            "vt_ratio": f"{v_hv:g} kV/√3 : 100 V/√3", "vt_class": "3P / 0.2",
        })

    # IEC 60287 / 60364 conductor & cable sizing
    iec_60287 = compute_iec60287_conductors(network, pf_result, sc_rows, tk_s=tk_eff)

    return {
        "network_id": network.network_id,
        "sc_mode": sc_mode,
        "tk_s": round(tk_eff, 3),
        "c_factor": 1.10 if sc_mode == "max" else 1.00,
        "iec_60038": iec_60038,
        "iec_60909": sc_rows,
        "iec_60076": iec_60076,
        "iec_62271": iec_62271,
        "iec_61869": iec_61869,
        "iec_60287": iec_60287,
        "iec_60255_tcc": generate_tcc_curves(network, ieds, tcc_path=tcc_path, sc_rows=sc_rows),
    }
