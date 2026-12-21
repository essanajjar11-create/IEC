from __future__ import annotations

import math
import time
from collections import deque
from dataclasses import asdict, dataclass, field
from typing import Literal

import numpy as np

from app.core.load_models import compute_power_factor, compute_zip_load
from app.core.networks.base import Branch, Bus, NetworkData

AlgorithmType = Literal["nr", "mnr", "fdlf", "bfs"]


@dataclass
class BusResult:
    bus_id: int
    name: str
    bus_type: str
    v_base_kv: float
    energized: bool
    v_pu: float
    v_kv: float
    angle_deg: float
    p_gen_mw: float
    q_gen_mvar: float
    p_load_mw: float
    q_load_mvar: float
    q_limit_hit: str = ""
    power_factor: float = 1.0
    shunt_q_mvar: float = 0.0
    load_class: str = "mixed"

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class BranchResult:
    branch_id: str
    name: str
    from_bus: int
    to_bus: int
    is_closed: bool
    energized: bool
    is_transformer: bool
    is_tie_switch: bool
    tap: float
    p_from_mw: float
    q_from_mvar: float
    p_to_mw: float
    q_to_mvar: float
    p_loss_mw: float
    q_loss_mvar: float
    i_from_ka: float
    s_from_mva: float
    loading_pct: float

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class PowerFlowResult:
    algorithm: str
    algorithm_label: str
    converged: bool
    iterations: int
    solve_time_ms: float
    max_mismatch: float
    zip_preset: str
    iteration_history: list[dict]
    buses: list[BusResult]
    branches: list[BranchResult]
    total_gen_mw: float
    total_gen_mvar: float
    total_load_mw: float
    total_load_mvar: float
    total_loss_mw: float
    total_loss_mvar: float
    min_v_pu: float
    max_v_pu: float
    energized_bus_count: int
    total_bus_count: int
    message: str = ""
    oltc_taps: dict[str, float] = field(default_factory=dict)

    def to_dict(self) -> dict:
        return {
            "algorithm": self.algorithm,
            "algorithm_label": self.algorithm_label,
            "converged": self.converged,
            "iterations": self.iterations,
            "solve_time_ms": round(self.solve_time_ms, 3),
            "max_mismatch": float(self.max_mismatch) if math.isfinite(self.max_mismatch) else 1e9,
            "zip_preset": self.zip_preset,
            "iteration_history": self.iteration_history,
            "buses": [b.to_dict() for b in self.buses],
            "branches": [br.to_dict() for br in self.branches],
            "total_gen_mw": round(self.total_gen_mw, 4),
            "total_gen_mvar": round(self.total_gen_mvar, 4),
            "total_load_mw": round(self.total_load_mw, 4),
            "total_load_mvar": round(self.total_load_mvar, 4),
            "total_loss_mw": round(self.total_loss_mw, 4),
            "total_loss_mvar": round(self.total_loss_mvar, 4),
            "min_v_pu": round(self.min_v_pu, 5),
            "max_v_pu": round(self.max_v_pu, 5),
            "energized_bus_count": self.energized_bus_count,
            "total_bus_count": self.total_bus_count,
            "message": self.message,
            "oltc_taps": self.oltc_taps,
        }


ALGORITHM_LABELS = {
    "nr": "Newton-Raphson (Full Polar)",
    "mnr": "Modified NR (Iwamoto + OLTC + Q-Lim)",
    "fdlf": "Fast Decoupled (Stott-Alsac XB)",
    "bfs": "Backward/Forward Sweep (Radial)",
}


def find_energized_buses(network: NetworkData, closed_branch_ids: set[str]) -> set[int]:
    """BFS graph traversal from Slack bus(es) over closed branches."""
    adj: dict[int, list[int]] = {bid: [] for bid in network.buses}
    for br_id in closed_branch_ids:
        br = network.branches[br_id]
        adj[br.from_bus].append(br.to_bus)
        adj[br.to_bus].append(br.from_bus)

    slack_buses = [b.bus_id for b in network.buses.values() if b.bus_type == "SLACK"]
    visited: set[int] = set(slack_buses)
    q = deque(slack_buses)
    while q:
        u = q.popleft()
        for v in adj.get(u, []):
            if v not in visited:
                visited.add(v)
                q.append(v)
    return visited


def _is_radial(active_buses: list[int], active_branches: list[Branch]) -> bool:
    if not active_buses:
        return True
    if len(active_branches) != len(active_buses) - 1:
        return False
    bus_set = set(active_buses)
    adj: dict[int, list[int]] = {b: [] for b in active_buses}
    for br in active_branches:
        if br.from_bus in bus_set and br.to_bus in bus_set:
            adj[br.from_bus].append(br.to_bus)
            adj[br.to_bus].append(br.from_bus)
    seen = {active_buses[0]}
    q = deque([active_buses[0]])
    while q:
        u = q.popleft()
        for v in adj[u]:
            if v not in seen:
                seen.add(v)
                q.append(v)
    return len(seen) == len(active_buses)


def build_ybus(
    network: NetworkData,
    active_bus_ids: list[int],
    active_branches: list[Branch],
    tap_overrides: dict[str, float] | None = None,
) -> tuple[np.ndarray, dict[int, int]]:
    """Build complex Y-bus matrix handling pi-model line charging (B/2) and transformer taps."""
    idx_map = {bid: i for i, bid in enumerate(active_bus_ids)}
    n = len(active_bus_ids)
    ybus = np.zeros((n, n), dtype=np.complex128)
    for br in active_branches:
        if br.from_bus not in idx_map or br.to_bus not in idx_map:
            continue
        i = idx_map[br.from_bus]
        j = idx_map[br.to_bus]
        z = complex(br.r_pu, br.x_pu)
        if abs(z) < 1e-12:
            z = complex(0.0, 1e-6)
        y = 1.0 / z
        b_sh = 1j * (br.b_pu / 2.0)
        a = (tap_overrides.get(br.branch_id, br.tap) if tap_overrides else br.tap) or 1.0
        ybus[i, i] += (y + b_sh) / (a * a)
        ybus[j, j] += y + b_sh
        ybus[i, j] -= y / a
        ybus[j, i] -= y / a
    return ybus, idx_map


def _bus_shunt_cap_pu(bus: Bus, v_pu: float, s_base: float) -> tuple[float, float]:
    """Return (Q_cap_pu, dQ_cap/dV_pu) for an active bus shunt capacitor bank."""
    if not bus.shunt_enabled or bus.shunt_rated_mvar <= 0.0:
        return 0.0, 0.0
    q_cap0 = bus.shunt_rated_mvar / s_base
    v = max(v_pu, 0.0)
    return q_cap0 * v * v, 2.0 * q_cap0 * v


def _gen_maps(network: NetworkData, active_set: set[int]) -> tuple[dict[int, float], dict[int, float], dict[int, float], dict[int, float]]:
    p_gen: dict[int, float] = {b: 0.0 for b in active_set}
    q_min: dict[int, float] = {b: -9999.0 for b in active_set}
    q_max: dict[int, float] = {b: 9999.0 for b in active_set}
    v_set: dict[int, float] = {b: network.buses[b].v_set_pu for b in active_set}
    gen_seen: set[int] = set()
    for g in network.generators.values():
        if g.bus_id not in active_set:
            continue
        p_gen[g.bus_id] += g.p_gen_mw / network.s_base_mva
        if g.bus_id not in gen_seen:
            q_min[g.bus_id] = g.q_min_mvar / network.s_base_mva
            q_max[g.bus_id] = g.q_max_mvar / network.s_base_mva
            gen_seen.add(g.bus_id)
        else:
            q_min[g.bus_id] += g.q_min_mvar / network.s_base_mva
            q_max[g.bus_id] += g.q_max_mvar / network.s_base_mva
        v_set[g.bus_id] = g.v_set_pu
    return p_gen, q_min, q_max, v_set


def _assemble_results(
    network: NetworkData,
    algorithm: str,
    converged: bool,
    iterations: int,
    solve_time_ms: float,
    max_mismatch: float,
    zip_preset: str,
    iteration_history: list[dict],
    closed_branch_ids: set[str],
    energized_set: set[int],
    v_complex_map: dict[int, complex],
    q_limit_hits: dict[int, str],
    tap_map: dict[str, float],
    message: str = "",
) -> PowerFlowResult:
    s_base = network.s_base_mva
    open_loads = network.open_load_buses()
    active_branches = [
        br for br_id, br in network.branches.items()
        if br_id in closed_branch_ids and br.from_bus in energized_set and br.to_bus in energized_set
    ]
    ybus, idx_map = build_ybus(network, sorted(energized_set), active_branches, tap_map)
    v_vec = np.array([v_complex_map[b] for b in sorted(energized_set)], dtype=np.complex128)
    s_inj_pu = v_vec * np.conj(ybus @ v_vec) if len(v_vec) else np.array([], dtype=np.complex128)

    bus_results: list[BusResult] = []
    total_gen_mw = 0.0
    total_gen_mvar = 0.0
    total_load_mw = 0.0
    total_load_mvar = 0.0
    energized_vs: list[float] = []

    for bid in sorted(network.buses):
        b = network.buses[bid]
        if bid not in energized_set:
            bus_results.append(BusResult(
                bus_id=bid, name=b.name, bus_type=b.bus_type, v_base_kv=b.v_base_kv,
                energized=False, v_pu=0.0, v_kv=0.0, angle_deg=0.0,
                p_gen_mw=0.0, q_gen_mvar=0.0, p_load_mw=0.0, q_load_mvar=0.0,
                power_factor=1.0, shunt_q_mvar=0.0, load_class=b.load_class,
            ))
            continue

        vc = v_complex_map[bid]
        v_pu = abs(vc)
        ang_deg = math.degrees(math.atan2(vc.imag, vc.real))
        energized_vs.append(v_pu)

        if bid in open_loads:
            p_ld_pu, q_ld_pu = 0.0, 0.0
        else:
            p_ld_pu, q_ld_pu, _, _ = compute_zip_load(
                b.p_load_mw / s_base,
                b.q_load_mvar / s_base,
                v_pu,
                zip_preset,
                bus_load_class=b.load_class,
            )
        p_ld_mw = p_ld_pu * s_base
        q_ld_mvar = q_ld_pu * s_base
        q_cap_pu, _ = _bus_shunt_cap_pu(b, v_pu, s_base)
        shunt_q_mvar = q_cap_pu * s_base
        total_load_mw += p_ld_mw
        total_load_mvar += q_ld_mvar

        s_net = s_inj_pu[idx_map[bid]]
        if b.bus_type in ("SLACK", "PV"):
            p_g = s_net.real * s_base + p_ld_mw
            q_g = s_net.imag * s_base + q_ld_mvar - shunt_q_mvar
        else:
            p_g = 0.0
            q_g = 0.0
        total_gen_mw += p_g
        total_gen_mvar += q_g

        if abs(p_ld_mw) > 1e-9 or abs(q_ld_mvar - shunt_q_mvar) > 1e-9:
            pf_val = compute_power_factor(p_ld_mw, q_ld_mvar - shunt_q_mvar)
        elif b.bus_type in ("SLACK", "PV") and (abs(p_g) > 1e-9 or abs(q_g) > 1e-9):
            pf_val = compute_power_factor(p_g, q_g)
        else:
            pf_val = 1.0

        bus_results.append(BusResult(
            bus_id=bid, name=b.name, bus_type=b.bus_type, v_base_kv=float(b.v_base_kv),
            energized=True, v_pu=round(float(v_pu), 6), v_kv=round(float(v_pu * b.v_base_kv), 3),
            angle_deg=round(float(ang_deg), 4), p_gen_mw=round(float(p_g), 4), q_gen_mvar=round(float(q_g), 4),
            p_load_mw=round(float(p_ld_mw), 4), q_load_mvar=round(float(q_ld_mvar), 4),
            q_limit_hit=q_limit_hits.get(bid, ""),
            power_factor=round(float(pf_val), 4),
            shunt_q_mvar=round(float(shunt_q_mvar), 4),
            load_class=b.load_class,
        ))

    branch_results: list[BranchResult] = []
    total_loss_mw = 0.0
    total_loss_mvar = 0.0

    for br_id, br in network.branches.items():
        is_closed = br_id in closed_branch_ids
        is_en = is_closed and br.from_bus in energized_set and br.to_bus in energized_set
        a = tap_map.get(br_id, br.tap) or 1.0
        if not is_en:
            branch_results.append(BranchResult(
                branch_id=br_id, name=br.name, from_bus=br.from_bus, to_bus=br.to_bus,
                is_closed=is_closed, energized=False, is_transformer=br.is_transformer,
                is_tie_switch=br.is_tie_switch, tap=round(a, 4),
                p_from_mw=0.0, q_from_mvar=0.0, p_to_mw=0.0, q_to_mvar=0.0,
                p_loss_mw=0.0, q_loss_mvar=0.0, i_from_ka=0.0, s_from_mva=0.0, loading_pct=0.0,
            ))
            continue

        vi = v_complex_map[br.from_bus]
        vj = v_complex_map[br.to_bus]
        z = complex(br.r_pu, br.x_pu)
        if abs(z) < 1e-12:
            z = complex(0.0, 1e-6)
        y = 1.0 / z
        b_sh = 1j * (br.b_pu / 2.0)

        i_ij = vi * (y + b_sh) / (a * a) - vj * y / a
        i_ji = vj * (y + b_sh) - vi * y / a
        s_ij = vi * np.conj(i_ij) * s_base
        s_ji = vj * np.conj(i_ji) * s_base
        s_loss = s_ij + s_ji
        total_loss_mw += s_loss.real
        total_loss_mvar += s_loss.imag

        s_mag = max(abs(s_ij), abs(s_ji))
        v_base_from = network.buses[br.from_bus].v_base_kv
        i_base_ka = s_base / (math.sqrt(3.0) * v_base_from)
        i_ka = abs(i_ij) * i_base_ka
        loading = (s_mag / br.rated_mva * 100.0) if br.rated_mva > 0 else 0.0

        branch_results.append(BranchResult(
            branch_id=br_id, name=br.name, from_bus=br.from_bus, to_bus=br.to_bus,
            is_closed=True, energized=True, is_transformer=br.is_transformer,
            is_tie_switch=br.is_tie_switch, tap=round(float(a), 4),
            p_from_mw=round(float(s_ij.real), 4), q_from_mvar=round(float(s_ij.imag), 4),
            p_to_mw=round(float(s_ji.real), 4), q_to_mvar=round(float(s_ji.imag), 4),
            p_loss_mw=round(float(s_loss.real), 4), q_loss_mvar=round(float(s_loss.imag), 4),
            i_from_ka=round(float(i_ka), 4), s_from_mva=round(float(s_mag), 4),
            loading_pct=round(float(loading), 2),
        ))

    return PowerFlowResult(
        algorithm=algorithm,
        algorithm_label=ALGORITHM_LABELS.get(algorithm, algorithm),
        converged=converged,
        iterations=iterations,
        solve_time_ms=float(solve_time_ms),
        max_mismatch=float(max_mismatch),
        zip_preset=zip_preset,
        iteration_history=iteration_history,
        buses=bus_results,
        branches=branch_results,
        total_gen_mw=float(total_gen_mw),
        total_gen_mvar=float(total_gen_mvar),
        total_load_mw=float(total_load_mw),
        total_load_mvar=float(total_load_mvar),
        total_loss_mw=float(total_loss_mw),
        total_loss_mvar=float(total_loss_mvar),
        min_v_pu=float(min(energized_vs)) if energized_vs else 0.0,
        max_v_pu=float(max(energized_vs)) if energized_vs else 0.0,
        energized_bus_count=len(energized_set),
        total_bus_count=len(network.buses),
        message=message,
        oltc_taps={k: round(float(v), 4) for k, v in tap_map.items() if network.branches[k].is_transformer},
    )


def _solve_nr_core(
    network: NetworkData,
    active_bus_ids: list[int],
    active_branches: list[Branch],
    zip_preset: str,
    tol: float,
    max_iter: int,
    use_iwamoto: bool = False,
    enforce_q_limits: bool = False,
    tap_map: dict[str, float] | None = None,
) -> tuple[bool, int, float, list[dict], np.ndarray, np.ndarray, dict[int, str]]:
    s_base = network.s_base_mva
    active_set = set(active_bus_ids)
    open_loads = network.open_load_buses()
    ybus, idx_map = build_ybus(network, active_bus_ids, active_branches, tap_map)
    G = ybus.real
    B = ybus.imag
    n = len(active_bus_ids)

    p_gen, q_min, q_max, v_set = _gen_maps(network, active_set)
    bus_types = {b: network.buses[b].bus_type for b in active_bus_ids}
    q_fixed: dict[int, float] = {}
    q_limit_hits: dict[int, str] = {}

    V = np.ones(n, dtype=np.float64)
    theta = np.zeros(n, dtype=np.float64)
    for b in active_bus_ids:
        if bus_types[b] in ("SLACK", "PV"):
            V[idx_map[b]] = v_set[b]

    history: list[dict] = []
    total_iters = 0
    converged = False
    max_mm = 1e9

    def calc_mismatch(v_arr: np.ndarray, t_arr: np.ndarray, non_slack: list[int], pq_list: list[int]):
        P_calc = np.zeros(n)
        Q_calc = np.zeros(n)
        P_spec = np.zeros(n)
        Q_spec = np.zeros(n)
        dP_dV_load = np.zeros(n)
        dQ_dV_load = np.zeros(n)

        for i in range(n):
            dt = t_arr[i] - t_arr
            P_calc[i] = v_arr[i] * np.sum(v_arr * (G[i] * np.cos(dt) + B[i] * np.sin(dt)))
            Q_calc[i] = v_arr[i] * np.sum(v_arr * (G[i] * np.sin(dt) - B[i] * np.cos(dt)))
            bid = active_bus_ids[i]
            bobj = network.buses[bid]
            if bid in open_loads:
                p_ld, q_ld, dp_dv, dq_dv = 0.0, 0.0, 0.0, 0.0
            else:
                p_ld, q_ld, dp_dv, dq_dv = compute_zip_load(
                    bobj.p_load_mw / s_base,
                    bobj.q_load_mvar / s_base,
                    v_arr[i],
                    zip_preset,
                    bus_load_class=bobj.load_class,
                )
            q_cap, dq_cap_dv = _bus_shunt_cap_pu(bobj, v_arr[i], s_base)
            P_spec[i] = p_gen[bid] - p_ld
            Q_spec[i] = q_fixed.get(bid, 0.0) - (q_ld - q_cap)
            dP_dV_load[i] = dp_dv
            dQ_dV_load[i] = dq_dv - dq_cap_dv

        dP = np.array([P_spec[idx_map[b]] - P_calc[idx_map[b]] for b in non_slack])
        dQ = np.array([Q_spec[idx_map[b]] - Q_calc[idx_map[b]] for b in pq_list])
        return np.concatenate([dP, dQ]), P_calc, Q_calc, dP_dV_load, dQ_dV_load

    for _outer in range(4 if enforce_q_limits else 1):
        non_slack = [b for b in active_bus_ids if bus_types[b] != "SLACK"]
        pq_list = [b for b in active_bus_ids if bus_types[b] == "PQ"]
        n_ns = len(non_slack)
        n_pq = len(pq_list)
        if n_ns == 0:
            converged = True
            max_mm = 0.0
            break

        for it in range(1, max_iter + 1):
            total_iters += 1
            mm, P_calc, Q_calc, dP_dV_ld, dQ_dV_ld = calc_mismatch(V, theta, non_slack, pq_list)
            max_mm = float(np.max(np.abs(mm))) if len(mm) else 0.0
            history.append({"iter": total_iters, "max_mismatch": max_mm})
            if not math.isfinite(max_mm) or max_mm > 1e8:
                converged = False
                break
            if max_mm < tol:
                converged = True
                break

            # Build Polar Jacobian [J1 J2; J3 J4]
            J1 = np.zeros((n_ns, n_ns))
            J2 = np.zeros((n_ns, n_pq))
            J3 = np.zeros((n_pq, n_ns))
            J4 = np.zeros((n_pq, n_pq))

            for r, br_id in enumerate(non_slack):
                i = idx_map[br_id]
                for c, bc_id in enumerate(non_slack):
                    j = idx_map[bc_id]
                    if i == j:
                        J1[r, c] = -Q_calc[i] - B[i, i] * V[i] * V[i]
                    else:
                        dt = theta[i] - theta[j]
                        J1[r, c] = V[i] * V[j] * (G[i, j] * math.sin(dt) - B[i, j] * math.cos(dt))

            for r, br_id in enumerate(non_slack):
                i = idx_map[br_id]
                for c, bc_id in enumerate(pq_list):
                    j = idx_map[bc_id]
                    if i == j:
                        J2[r, c] = P_calc[i] / V[i] + G[i, i] * V[i] + dP_dV_ld[i]
                    else:
                        dt = theta[i] - theta[j]
                        J2[r, c] = V[i] * (G[i, j] * math.cos(dt) + B[i, j] * math.sin(dt))

            for r, br_id in enumerate(pq_list):
                i = idx_map[br_id]
                for c, bc_id in enumerate(non_slack):
                    j = idx_map[bc_id]
                    if i == j:
                        J3[r, c] = P_calc[i] - G[i, i] * V[i] * V[i]
                    else:
                        dt = theta[i] - theta[j]
                        J3[r, c] = -V[i] * V[j] * (G[i, j] * math.cos(dt) + B[i, j] * math.sin(dt))

            for r, br_id in enumerate(pq_list):
                i = idx_map[br_id]
                for c, bc_id in enumerate(pq_list):
                    j = idx_map[bc_id]
                    if i == j:
                        J4[r, c] = Q_calc[i] / V[i] - B[i, i] * V[i] + dQ_dV_ld[i]
                    else:
                        dt = theta[i] - theta[j]
                        J4[r, c] = V[i] * (G[i, j] * math.sin(dt) - B[i, j] * math.cos(dt))

            J = np.block([[J1, J2], [J3, J4]])
            try:
                dx = np.linalg.solve(J, mm)
            except np.linalg.LinAlgError:
                dx, *_ = np.linalg.lstsq(J, mm, rcond=None)

            dtheta = dx[:n_ns]
            dV = dx[n_ns:]

            mu = 1.0
            if use_iwamoto:
                # Line search optimal damping multiplier mu in (0.1, 1.0]
                base_norm = float(np.dot(mm, mm))
                best_mu = 1.0
                best_norm = base_norm
                for cand in (1.0, 0.85, 0.7, 0.5, 0.35, 0.2, 0.1):
                    t_try = theta.copy()
                    v_try = V.copy()
                    for r, bid in enumerate(non_slack):
                        t_try[idx_map[bid]] += cand * dtheta[r]
                    for r, bid in enumerate(pq_list):
                        v_try[idx_map[bid]] = max(0.2, min(1.8, v_try[idx_map[bid]] + cand * dV[r]))
                    mm_try, *_ = calc_mismatch(v_try, t_try, non_slack, pq_list)
                    nrm = float(np.dot(mm_try, mm_try))
                    if nrm < best_norm:
                        best_norm = nrm
                        best_mu = cand
                        if cand == 1.0:
                            break
                mu = best_mu
                history[-1]["damping_mu"] = mu

            for r, bid in enumerate(non_slack):
                theta[idx_map[bid]] += mu * dtheta[r]
            for r, bid in enumerate(pq_list):
                V[idx_map[bid]] = max(0.2, min(1.8, V[idx_map[bid]] + mu * dV[r]))

        if not (converged and enforce_q_limits):
            break

        # Enforce PV reactive power limits
        _, _, Q_calc_now, _, _ = calc_mismatch(V, theta, non_slack, pq_list)
        switched = False
        for bid in active_bus_ids:
            if bus_types[bid] != "PV":
                continue
            i = idx_map[bid]
            bobj = network.buses[bid]
            if bid in open_loads:
                q_ld = 0.0
            else:
                _, q_ld, _, _ = compute_zip_load(
                    bobj.p_load_mw / s_base,
                    bobj.q_load_mvar / s_base,
                    V[i],
                    zip_preset,
                    bus_load_class=bobj.load_class,
                )
            q_cap, _ = _bus_shunt_cap_pu(bobj, V[i], s_base)
            q_gen_now = Q_calc_now[i] + q_ld - q_cap
            if q_gen_now > q_max[bid]:
                bus_types[bid] = "PQ"
                q_fixed[bid] = q_max[bid]
                q_limit_hits[bid] = "Qmax"
                switched = True
            elif q_gen_now < q_min[bid]:
                bus_types[bid] = "PQ"
                q_fixed[bid] = q_min[bid]
                q_limit_hits[bid] = "Qmin"
                switched = True
        if not switched:
            break
        converged = False

    return converged, total_iters, max_mm, history, V, theta, q_limit_hits


def solve_newton_raphson(
    network: NetworkData,
    zip_preset: str = "constant_pq",
    tol: float = 1e-6,
    max_iter: int = 30,
    enforce_q_limits: bool = False,
) -> PowerFlowResult:
    t0 = time.perf_counter()
    closed_ids = network.closed_branch_ids()
    energized = find_energized_buses(network, closed_ids)
    active_bus_ids = sorted(energized)
    active_branches = [
        br for br_id, br in network.branches.items()
        if br_id in closed_ids and br.from_bus in energized and br.to_bus in energized
    ]
    tap_map = {br_id: br.tap for br_id, br in network.branches.items()}

    converged, iters, max_mm, hist, V, theta, q_hits = _solve_nr_core(
        network, active_bus_ids, active_branches, zip_preset, tol, max_iter,
        use_iwamoto=False, enforce_q_limits=enforce_q_limits, tap_map=tap_map,
    )
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    v_map = {bid: V[i] * complex(math.cos(theta[i]), math.sin(theta[i])) for i, bid in enumerate(active_bus_ids)}
    msg = "Converged cleanly" if converged else f"Did not converge within {max_iter} iterations"
    return _assemble_results(
        network, "nr", converged, iters, elapsed_ms, max_mm, zip_preset, hist,
        closed_ids, energized, v_map, q_hits, tap_map, msg,
    )


def solve_modified_nr(
    network: NetworkData,
    zip_preset: str = "constant_pq",
    tol: float = 1e-6,
    max_iter: int = 35,
    enforce_q_limits: bool = True,
    oltc_enabled: bool = True,
) -> PowerFlowResult:
    t0 = time.perf_counter()
    closed_ids = network.closed_branch_ids()
    energized = find_energized_buses(network, closed_ids)
    active_bus_ids = sorted(energized)
    active_branches = [
        br for br_id, br in network.branches.items()
        if br_id in closed_ids and br.from_bus in energized and br.to_bus in energized
    ]
    tap_map = {br_id: br.tap for br_id, br in network.branches.items()}

    all_hist: list[dict] = []
    total_iters = 0
    converged = False
    max_mm = 1e9
    V = np.ones(len(active_bus_ids))
    theta = np.zeros(len(active_bus_ids))
    q_hits: dict[int, str] = {}
    oltc_adjustments = 0

    for outer in range(4 if oltc_enabled else 1):
        converged, iters, max_mm, hist, V, theta, q_hits = _solve_nr_core(
            network, active_bus_ids, active_branches, zip_preset, tol, max_iter,
            use_iwamoto=True, enforce_q_limits=enforce_q_limits, tap_map=tap_map,
        )
        for h in hist:
            all_hist.append({"iter": total_iters + h["iter"], "max_mismatch": h["max_mismatch"],
                             "damping_mu": h.get("damping_mu", 1.0)})
        total_iters += iters
        if not (converged and oltc_enabled):
            break

        idx_map = {b: i for i, b in enumerate(active_bus_ids)}
        changed = False
        for br in active_branches:
            if not (br.is_transformer and br.oltc):
                continue
            hv_bus = br.to_bus if network.buses[br.to_bus].v_base_kv >= network.buses[br.from_bus].v_base_kv else br.from_bus
            v_hv = V[idx_map[hv_bus]]
            cur_tap = tap_map[br.branch_id]
            if v_hv > 1.03 and cur_tap < 1.10:
                tap_map[br.branch_id] = round(min(1.10, cur_tap + 0.0125), 4)
                changed = True
                oltc_adjustments += 1
            elif v_hv < 0.97 and cur_tap > 0.90:
                tap_map[br.branch_id] = round(max(0.90, cur_tap - 0.0125), 4)
                changed = True
                oltc_adjustments += 1
        if not changed:
            break

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    v_map = {bid: V[i] * complex(math.cos(theta[i]), math.sin(theta[i])) for i, bid in enumerate(active_bus_ids)}
    msg = f"Iwamoto MNR converged ({oltc_adjustments} OLTC step(s))" if converged else "Did not converge"
    return _assemble_results(
        network, "mnr", converged, total_iters, elapsed_ms, max_mm, zip_preset, all_hist,
        closed_ids, energized, v_map, q_hits, tap_map, msg,
    )


def solve_fast_decoupled(
    network: NetworkData,
    zip_preset: str = "constant_pq",
    tol: float = 1e-5,
    max_iter: int = 50,
) -> PowerFlowResult:
    """Stott-Alsac Fast Decoupled Load Flow (XB variant)."""
    t0 = time.perf_counter()
    closed_ids = network.closed_branch_ids()
    energized = find_energized_buses(network, closed_ids)
    active_bus_ids = sorted(energized)
    active_branches = [
        br for br_id, br in network.branches.items()
        if br_id in closed_ids and br.from_bus in energized and br.to_bus in energized
    ]
    tap_map = {br_id: br.tap for br_id, br in network.branches.items()}
    s_base = network.s_base_mva
    active_set = set(active_bus_ids)
    open_loads = network.open_load_buses()
    idx_map = {b: i for i, b in enumerate(active_bus_ids)}
    n = len(active_bus_ids)

    ybus, _ = build_ybus(network, active_bus_ids, active_branches, tap_map)
    G, B = ybus.real, ybus.imag
    p_gen, _, _, v_set = _gen_maps(network, active_set)
    non_slack = [b for b in active_bus_ids if network.buses[b].bus_type != "SLACK"]
    pq_list = [b for b in active_bus_ids if network.buses[b].bus_type == "PQ"]
    ns_idx = [idx_map[b] for b in non_slack]
    pq_idx = [idx_map[b] for b in pq_list]

    # B' matrix (neglect R and shunt charging)
    Bp = np.zeros((n, n), dtype=np.float64)
    for br in active_branches:
        i, j = idx_map[br.from_bus], idx_map[br.to_bus]
        x = br.x_pu if abs(br.x_pu) > 1e-8 else 1e-6
        bij = -1.0 / x
        Bp[i, i] -= bij
        Bp[j, j] -= bij
        Bp[i, j] += bij
        Bp[j, i] += bij
    Bp_red = Bp[np.ix_(ns_idx, ns_idx)]
    Bpp_full = -B.copy()
    for i, bid in enumerate(active_bus_ids):
        bobj = network.buses[bid]
        if bobj.shunt_enabled and bobj.shunt_rated_mvar > 0.0:
            Bpp_full[i, i] -= bobj.shunt_rated_mvar / s_base
    Bpp_red = Bpp_full[np.ix_(pq_idx, pq_idx)]

    V = np.ones(n, dtype=np.float64)
    theta = np.zeros(n, dtype=np.float64)
    for b in active_bus_ids:
        if network.buses[b].bus_type in ("SLACK", "PV"):
            V[idx_map[b]] = v_set[b]

    history: list[dict] = []
    converged = False
    max_mm = 1e9
    iters = 0

    try:
        Bp_inv = np.linalg.inv(Bp_red) if len(ns_idx) else np.zeros((0, 0))
        Bpp_inv = np.linalg.inv(Bpp_red) if len(pq_idx) else np.zeros((0, 0))
    except np.linalg.LinAlgError:
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        v_map = {bid: complex(V[i], 0.0) for i, bid in enumerate(active_bus_ids)}
        return _assemble_results(
            network, "fdlf", False, 0, elapsed_ms, 1e9, zip_preset, [],
            closed_ids, energized, v_map, {}, tap_map, "Singular B'/B'' matrix",
        )

    for it in range(1, max_iter + 1):
        iters = it
        P_calc = np.zeros(n)
        Q_calc = np.zeros(n)
        P_spec = np.zeros(n)
        Q_spec = np.zeros(n)
        for i in range(n):
            dt = theta[i] - theta
            P_calc[i] = V[i] * np.sum(V * (G[i] * np.cos(dt) + B[i] * np.sin(dt)))
            Q_calc[i] = V[i] * np.sum(V * (G[i] * np.sin(dt) - B[i] * np.cos(dt)))
            bid = active_bus_ids[i]
            bobj = network.buses[bid]
            if bid in open_loads:
                p_ld, q_ld = 0.0, 0.0
            else:
                p_ld, q_ld, _, _ = compute_zip_load(
                    bobj.p_load_mw / s_base,
                    bobj.q_load_mvar / s_base,
                    V[i],
                    zip_preset,
                    bus_load_class=bobj.load_class,
                )
            q_cap, _ = _bus_shunt_cap_pu(bobj, V[i], s_base)
            P_spec[i] = p_gen[bid] - p_ld
            Q_spec[i] = -(q_ld - q_cap)

        dP = (P_spec - P_calc)[ns_idx]
        dQ = (Q_spec - Q_calc)[pq_idx]
        max_mm = float(max(np.max(np.abs(dP)) if len(dP) else 0.0, np.max(np.abs(dQ)) if len(dQ) else 0.0))
        history.append({"iter": it, "max_mismatch": max_mm if math.isfinite(max_mm) else 1e9})

        if not math.isfinite(max_mm) or max_mm > 1e6:
            converged = False
            break
        if max_mm < tol:
            converged = True
            break

        if len(ns_idx):
            dtheta = Bp_inv @ (dP / np.maximum(V[ns_idx], 0.1))
            theta[ns_idx] += dtheta
        # Recompute Q mismatch with updated theta (XB sequence)
        if len(pq_idx):
            Q_calc2 = np.zeros(n)
            Q_spec2 = np.zeros(n)
            for i in pq_idx:
                dt = theta[i] - theta
                Q_calc2[i] = V[i] * np.sum(V * (G[i] * np.sin(dt) - B[i] * np.cos(dt)))
                bid = active_bus_ids[i]
                bobj = network.buses[bid]
                if bid in open_loads:
                    q_ld = 0.0
                else:
                    _, q_ld, _, _ = compute_zip_load(
                        bobj.p_load_mw / s_base,
                        bobj.q_load_mvar / s_base,
                        V[i],
                        zip_preset,
                        bus_load_class=bobj.load_class,
                    )
                q_cap, _ = _bus_shunt_cap_pu(bobj, V[i], s_base)
                Q_spec2[i] = -(q_ld - q_cap)
            dQ2 = (Q_spec2 - Q_calc2)[pq_idx]
            dV = Bpp_inv @ (dQ2 / np.maximum(V[pq_idx], 0.1))
            V[pq_idx] = np.clip(V[pq_idx] + dV, 0.2, 1.8)

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    v_map = {bid: V[i] * complex(math.cos(theta[i]), math.sin(theta[i])) for i, bid in enumerate(active_bus_ids)}
    if converged:
        msg = f"FDLF converged in {iters} iterations"
    else:
        msg = "FDLF failed to converge (high R/X ratio degrades decoupling; use NR, MNR, or BFS)"
    return _assemble_results(
        network, "fdlf", converged, iters, elapsed_ms, max_mm, zip_preset, history,
        closed_ids, energized, v_map, {}, tap_map, msg,
    )


def solve_backward_forward_sweep(
    network: NetworkData,
    zip_preset: str = "constant_pq",
    tol: float = 1e-6,
    max_iter: int = 100,
) -> PowerFlowResult:
    """Iterative Backward/Forward Sweep (BFS) solver for radial distribution networks."""
    t0 = time.perf_counter()
    closed_ids = network.closed_branch_ids()
    energized = find_energized_buses(network, closed_ids)
    active_bus_ids = sorted(energized)
    active_branches = [
        br for br_id, br in network.branches.items()
        if br_id in closed_ids and br.from_bus in energized and br.to_bus in energized
    ]
    tap_map = {br_id: br.tap for br_id, br in network.branches.items()}

    if not _is_radial(active_bus_ids, active_branches):
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        v_map = {bid: complex(network.buses[bid].v_set_pu, 0.0) for bid in active_bus_ids}
        return _assemble_results(
            network, "bfs", False, 0, elapsed_ms, 1.0, zip_preset, [],
            closed_ids, energized, v_map, {}, tap_map,
            "Network contains closed loop(s); BFS requires radial topology (use NR or MNR)",
        )

    slack_candidates = [b for b in active_bus_ids if network.buses[b].bus_type == "SLACK"]
    root = slack_candidates[0] if slack_candidates else active_bus_ids[0]
    s_base = network.s_base_mva
    open_loads = network.open_load_buses()

    adj: dict[int, list[tuple[int, Branch]]] = {b: [] for b in active_bus_ids}
    for br in active_branches:
        adj[br.from_bus].append((br.to_bus, br))
        adj[br.to_bus].append((br.from_bus, br))

    # Build BFS parent/child ordering from root
    parent: dict[int, int | None] = {root: None}
    parent_branch: dict[int, Branch | None] = {root: None}
    order: list[int] = [root]
    q = deque([root])
    while q:
        u = q.popleft()
        for v, br in adj[u]:
            if v not in parent:
                parent[v] = u
                parent_branch[v] = br
                order.append(v)
                q.append(v)

    v_map: dict[int, complex] = {b: complex(network.buses[root].v_set_pu, 0.0) for b in active_bus_ids}
    history: list[dict] = []
    converged = False
    max_dv = 1e9
    iters = 0

    for it in range(1, max_iter + 1):
        iters = it
        v_prev = dict(v_map)

        # Backward sweep: sum nodal load currents toward root
        node_i: dict[int, complex] = {}
        for b in active_bus_ids:
            if b == root:
                node_i[b] = 0j
            else:
                bobj = network.buses[b]
                v_mag = abs(v_map[b])
                if b in open_loads:
                    p_ld, q_ld = 0.0, 0.0
                else:
                    p_ld, q_ld, _, _ = compute_zip_load(
                        bobj.p_load_mw / s_base,
                        bobj.q_load_mvar / s_base,
                        v_mag,
                        zip_preset,
                        bus_load_class=bobj.load_class,
                    )
                q_cap, _ = _bus_shunt_cap_pu(bobj, v_mag, s_base)
                vb = v_map[b] if v_mag > 0.1 else complex(1.0, 0.0)
                node_i[b] = np.conj(complex(p_ld, q_ld - q_cap) / vb)

        branch_i: dict[int, complex] = {b: node_i[b] for b in active_bus_ids}
        for b in reversed(order[1:]):
            p = parent[b]
            if p is not None:
                branch_i[p] += branch_i[b]

        # Forward sweep: update voltages from root to leaves
        v_map[root] = complex(network.buses[root].v_set_pu, 0.0)
        for b in order[1:]:
            p = parent[b]
            br = parent_branch[b]
            assert p is not None and br is not None
            z = complex(br.r_pu, br.x_pu)
            v_map[b] = v_map[p] - branch_i[b] * z

        max_dv = max(abs(v_map[b] - v_prev[b]) for b in active_bus_ids)
        history.append({"iter": it, "max_mismatch": float(max_dv)})
        if max_dv < tol:
            converged = True
            break

    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    msg = f"BFS converged in {iters} sweep(s)" if converged else "BFS reached max iterations"
    return _assemble_results(
        network, "bfs", converged, iters, elapsed_ms, max_dv, zip_preset, history,
        closed_ids, energized, v_map, {}, tap_map, msg,
    )


def run_power_flow(
    network: NetworkData,
    algorithm: AlgorithmType = "nr",
    zip_preset: str = "constant_pq",
    tol: float = 1e-6,
    max_iter: int = 40,
    enforce_q_limits: bool = True,
    oltc_enabled: bool = True,
) -> PowerFlowResult:
    if algorithm == "nr":
        return solve_newton_raphson(network, zip_preset=zip_preset, tol=tol, max_iter=min(max_iter, 40), enforce_q_limits=False)
    if algorithm == "mnr":
        return solve_modified_nr(network, zip_preset=zip_preset, tol=tol, max_iter=max_iter, enforce_q_limits=enforce_q_limits, oltc_enabled=oltc_enabled)
    if algorithm == "fdlf":
        return solve_fast_decoupled(network, zip_preset=zip_preset, tol=max(tol, 1e-5), max_iter=max(max_iter, 50))
    if algorithm == "bfs":
        return solve_backward_forward_sweep(network, zip_preset=zip_preset, tol=tol, max_iter=max(max_iter, 100))
    raise ValueError(f"Unsupported power flow algorithm: {algorithm}")


def compare_algorithms(network: NetworkData, zip_preset: str = "constant_pq") -> dict:
    results = {}
    summary = []
    for alg in ("nr", "mnr", "fdlf", "bfs"):
        res = run_power_flow(network, algorithm=alg, zip_preset=zip_preset)
        results[alg] = res.to_dict()
        summary.append({
            "algorithm": alg,
            "label": res.algorithm_label,
            "converged": res.converged,
            "iterations": res.iterations,
            "solve_time_ms": round(res.solve_time_ms, 3),
            "max_mismatch": float(res.max_mismatch) if math.isfinite(res.max_mismatch) else 1e9,
            "total_loss_mw": round(res.total_loss_mw, 4),
            "min_v_pu": round(res.min_v_pu, 5),
            "max_v_pu": round(res.max_v_pu, 5),
            "message": res.message,
        })
    return {"network_id": network.network_id, "zip_preset": zip_preset, "summary": summary, "details": results}
