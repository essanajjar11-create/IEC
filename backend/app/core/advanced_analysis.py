from __future__ import annotations

from collections import deque

from app.core.load_models import get_load_multiplier
from app.core.networks.base import Branch, NetworkData
from app.core.networks.ieee9_iec import build_ieee9_iec
from app.core.networks.ieee33_iec import build_ieee33_iec
from app.core.power_flow import (
    PowerFlowResult,
    find_energized_buses,
    solve_backward_forward_sweep,
    solve_modified_nr,
    solve_newton_raphson,
)


def _select_n1_candidates(network: NetworkData, max_branches: int = 12) -> list[Branch]:
    """Select closed non-tie branches for N-1 contingency screening.

    On IEEE 9-Bus, all closed non-tie branches (9) are tested.
    On larger radial networks (e.g. IEEE 33-Bus), prioritize breaker-protected
    trunk/lateral sections plus key heavy feeder sections up to `max_branches`
    so the full N-1 scan executes in well under 1 second.
    """
    closed_ids = network.closed_branch_ids()
    non_tie_closed = [
        br for br_id, br in network.branches.items()
        if br_id in closed_ids and not br.is_tie_switch
    ]
    if len(non_tie_closed) <= max_branches:
        return non_tie_closed

    breaker_branches = {
        cb.branch_id for cb in network.breakers.values()
        if cb.branch_id is not None and not cb.is_tie_switch
    }
    key_33_sections = ["B3-4", "B4-5", "B5-6", "B7-8", "B23-24", "B29-30"]

    selected: list[Branch] = []
    seen: set[str] = set()

    for br in non_tie_closed:
        if br.branch_id in breaker_branches and br.branch_id not in seen:
            selected.append(br)
            seen.add(br.branch_id)
            if len(selected) >= max_branches:
                return selected

    for br_id in key_33_sections:
        if br_id in closed_ids and br_id not in seen and br_id in network.branches:
            br = network.branches[br_id]
            if not br.is_tie_switch:
                selected.append(br)
                seen.add(br_id)
                if len(selected) >= max_branches:
                    return selected

    for br in non_tie_closed:
        if br.branch_id not in seen:
            selected.append(br)
            seen.add(br.branch_id)
            if len(selected) >= max_branches:
                break

    return selected


def run_n1_contingency(network: NetworkData, zip_preset: str = "constant_pq") -> dict:
    """Perform N-1 single-branch outage security screening across closed non-tie branches."""
    candidates = _select_n1_candidates(network, max_branches=12)
    cases: list[dict] = []

    for br in candidates:
        sim = network.clone()
        sim.branches[br.branch_id].in_service = False
        for cb in sim.breakers.values():
            if cb.branch_id == br.branch_id:
                cb.status = "OPEN"

        res = solve_modified_nr(
            sim,
            zip_preset=zip_preset,
            enforce_q_limits=True,
            oltc_enabled=True,
        )
        if not res.converged:
            res = solve_newton_raphson(sim, zip_preset=zip_preset)

        islanded_buses = [b.bus_id for b in res.buses if not b.energized]
        voltage_violations: list[str] = []
        severe_voltage = False
        for b in res.buses:
            if not b.energized:
                continue
            ref_bus = network.buses[b.bus_id]
            if b.v_pu < ref_bus.v_min_pu:
                voltage_violations.append(f"B{b.bus_id} UV {b.v_pu:.4f} pu (<{ref_bus.v_min_pu:.2f})")
                if b.v_pu < ref_bus.v_min_pu - 0.03:
                    severe_voltage = True
            elif b.v_pu > ref_bus.v_max_pu:
                voltage_violations.append(f"B{b.bus_id} OV {b.v_pu:.4f} pu (>{ref_bus.v_max_pu:.2f})")
                if b.v_pu > ref_bus.v_max_pu + 0.03:
                    severe_voltage = True

        thermal_violations: list[str] = []
        max_loading_pct = 0.0
        for br_r in res.branches:
            if not br_r.energized:
                continue
            if br_r.loading_pct > max_loading_pct:
                max_loading_pct = br_r.loading_pct
            if br_r.loading_pct > 100.0:
                thermal_violations.append(f"{br_r.branch_id} ({br_r.loading_pct:.1f}%)")

        if not res.converged or len(islanded_buses) > 0 or len(thermal_violations) > 0 or severe_voltage:
            severity = "CRITICAL"
        elif len(voltage_violations) > 0 or max_loading_pct >= 90.0:
            severity = "WARNING"
        else:
            severity = "OK"

        cases.append({
            "branch_id": br.branch_id,
            "branch_name": br.name,
            "converged": bool(res.converged),
            "islanded_buses": islanded_buses,
            "min_v_pu": round(float(res.min_v_pu), 5),
            "max_v_pu": round(float(res.max_v_pu), 5),
            "max_loading_pct": round(float(max_loading_pct), 2),
            "voltage_violations": voltage_violations,
            "thermal_violations": thermal_violations,
            "severity": severity,
        })

    sev_rank = {"OK": 0, "WARNING": 1, "CRITICAL": 2}

    def _case_rank(c: dict) -> tuple:
        return (
            sev_rank.get(c["severity"], 0),
            1 if not c["converged"] else 0,
            len(c["islanded_buses"]),
            len(c["thermal_violations"]) + len(c["voltage_violations"]),
            c["max_loading_pct"],
            -c["min_v_pu"],
        )

    cases.sort(key=_case_rank, reverse=True)
    critical_count = sum(1 for c in cases if c["severity"] == "CRITICAL")
    warning_count = sum(1 for c in cases if c["severity"] == "WARNING")
    worst_case = cases[0] if cases else None

    return {
        "network_id": network.network_id,
        "total_tested": len(cases),
        "critical_count": critical_count,
        "warning_count": warning_count,
        "worst_case": worst_case,
        "cases": cases,
    }


def _solve_qsts_step(sim: NetworkData, zip_preset: str) -> PowerFlowResult:
    if sim.network_id == "ieee33_iec":
        res = solve_backward_forward_sweep(sim, zip_preset=zip_preset)
        if res.converged:
            return res
    return solve_newton_raphson(sim, zip_preset=zip_preset)


def run_qsts_24h(
    network: NetworkData,
    profile_name: str = "mixed",
    zip_preset: str = "per_bus",
    auto_cap_control: bool = False,
) -> dict:
    """Run 24-hour Quasi-Static Time-Series (QSTS) power flow with optional auto shunt cap control."""
    sim = network.clone()
    cap_buses = [b for b in sim.buses.values() if b.shunt_rated_mvar > 0.0]
    cap_switch_events = 0
    hourly: list[dict] = []

    for hour in range(24):
        mult = get_load_multiplier(profile_name, hour)
        for b in sim.buses.values():
            b.p_load_mw = b.base_p_load_mw * mult
            b.q_load_mvar = b.base_q_load_mvar * mult

        res = _solve_qsts_step(sim, zip_preset)

        if auto_cap_control and cap_buses:
            v_by_bus = {b.bus_id: b.v_pu for b in res.buses if b.energized}
            switched = False
            for cbus in cap_buses:
                v_pu = v_by_bus.get(cbus.bus_id, 0.0)
                if v_pu <= 0.0:
                    continue
                if not cbus.shunt_enabled and v_pu < 0.96:
                    cbus.shunt_enabled = True
                    cap_switch_events += 1
                    switched = True
                elif cbus.shunt_enabled and v_pu > 1.03:
                    cbus.shunt_enabled = False
                    cap_switch_events += 1
                    switched = True
            if switched:
                res = _solve_qsts_step(sim, zip_preset)

        caps_active = sum(
            1 for b in sim.buses.values() if b.shunt_enabled and b.shunt_rated_mvar > 0.0
        )
        hourly.append({
            "hour": hour,
            "label": f"{hour:02d}:00",
            "multiplier": round(mult, 4),
            "total_gen_mw": round(res.total_gen_mw, 4),
            "total_load_mw": round(res.total_load_mw, 4),
            "total_loss_mw": round(res.total_loss_mw, 4),
            "min_v_pu": round(res.min_v_pu, 5),
            "max_v_pu": round(res.max_v_pu, 5),
            "caps_active": caps_active,
        })

    total_energy_mwh = round(sum(row["total_load_mw"] for row in hourly), 4)
    total_loss_mwh = round(sum(row["total_loss_mw"] for row in hourly), 4)
    loss_pct = round((total_loss_mwh / total_energy_mwh * 100.0) if total_energy_mwh > 1e-9 else 0.0, 3)

    peak_row = max(hourly, key=lambda r: r["total_load_mw"])
    worst_v_row = min(hourly, key=lambda r: r["min_v_pu"])

    return {
        "network_id": network.network_id,
        "profile_name": profile_name,
        "zip_preset": zip_preset,
        "auto_cap_control": auto_cap_control,
        "total_energy_mwh": total_energy_mwh,
        "total_loss_mwh": total_loss_mwh,
        "loss_pct": loss_pct,
        "peak_load_mw": round(peak_row["total_load_mw"], 4),
        "peak_hour": peak_row["hour"],
        "min_v_pu": round(worst_v_row["min_v_pu"], 5),
        "worst_v_hour": worst_v_row["hour"],
        "cap_switch_events": cap_switch_events,
        "hourly": hourly,
    }


def run_pv_curve_cpf(
    network: NetworkData,
    target_bus_id: int | None = None,
    zip_preset: str = "constant_pq",
) -> dict:
    """Compute voltage stability P-V nose curve via progressive continuation load scaling."""
    if target_bus_id is None or target_bus_id not in network.buses:
        if network.network_id == "ieee9_iec" and 5 in network.buses:
            target_bus_id = 5
        elif 18 in network.buses:
            target_bus_id = 18
        else:
            target_bus_id = max(network.buses)

    sim = network.clone()
    base_gen_p = {gid: g.p_gen_mw for gid, g in sim.generators.items()}
    points: list[dict] = []

    def _eval_lambda(lam: float) -> tuple[bool, dict | None]:
        for b in sim.buses.values():
            b.p_load_mw = b.base_p_load_mw * lam
            b.q_load_mvar = b.base_q_load_mvar * lam
        for gid, g in sim.generators.items():
            if sim.buses[g.bus_id].bus_type == "PV":
                g.p_gen_mw = base_gen_p[gid] * lam

        res = solve_modified_nr(
            sim,
            zip_preset=zip_preset,
            tol=1e-5,
            max_iter=35,
            enforce_q_limits=True,
            oltc_enabled=False,
        )
        if not res.converged:
            return False, None
        target_res = next((b for b in res.buses if b.bus_id == target_bus_id), None)
        if target_res is None or not target_res.energized:
            return False, None
        # Guard against asymptotic voltage sag under constant-Z loads
        if res.min_v_pu < 0.45 or target_res.v_pu < 0.45:
            return False, None
        return True, {
            "lambda_val": round(lam, 4),
            "total_load_mw": round(res.total_load_mw, 4),
            "v_target_pu": round(target_res.v_pu, 5),
            "min_v_pu": round(res.min_v_pu, 5),
        }

    lam = 0.5
    coarse_step = 0.1
    fine_step = 0.02
    max_lam_cap = 6.0
    last_good_lam = 0.0

    while lam <= max_lam_cap + 1e-9:
        ok, pt = _eval_lambda(lam)
        if not ok or pt is None:
            break
        points.append(pt)
        last_good_lam = lam
        lam = round(lam + coarse_step, 4)

    # Refine near the nose point with 0.02 steps
    if last_good_lam > 0.0 and last_good_lam < max_lam_cap:
        fine_lam = round(last_good_lam + fine_step, 4)
        fine_limit = min(max_lam_cap, round(last_good_lam + coarse_step - 1e-6, 4))
        while fine_lam <= fine_limit + 1e-9:
            ok, pt = _eval_lambda(fine_lam)
            if not ok or pt is None:
                break
            points.append(pt)
            last_good_lam = fine_lam
            fine_lam = round(fine_lam + fine_step, 4)

    base_pt = next((p for p in points if abs(p["lambda_val"] - 1.0) < 1e-6), None)
    if base_pt is not None:
        base_load_mw = base_pt["total_load_mw"]
    else:
        ok_base, pt_base = _eval_lambda(1.0)
        base_load_mw = (
            pt_base["total_load_mw"]
            if (ok_base and pt_base is not None)
            else round(sum(b.base_p_load_mw for b in network.buses.values()), 4)
        )

    if points:
        last_pt = points[-1]
        lambda_max = last_pt["lambda_val"]
        max_load_mw = last_pt["total_load_mw"]
    else:
        lambda_max = 0.0
        max_load_mw = 0.0

    stability_margin_mw = round(max(0.0, max_load_mw - base_load_mw), 4)
    stability_margin_pct = round(
        (stability_margin_mw / base_load_mw * 100.0) if base_load_mw > 1e-9 else 0.0,
        2,
    )

    return {
        "network_id": network.network_id,
        "target_bus_id": target_bus_id,
        "base_load_mw": round(base_load_mw, 4),
        "max_load_mw": round(max_load_mw, 4),
        "lambda_max": round(lambda_max, 4),
        "stability_margin_mw": stability_margin_mw,
        "stability_margin_pct": stability_margin_pct,
        "points": points,
    }


def apply_reconfiguration_33bus(
    network: NetworkData,
    open_branches: list[str],
    close_ties: list[str],
) -> NetworkData:
    """Apply a radial switching plan (open normal branches, close tie switches) to IEEE 33-Bus."""
    open_set = set(open_branches)
    close_tie_set = set(close_ties)

    for br_id, br in network.branches.items():
        if br.is_tie_switch:
            should_close = br_id in close_tie_set
            br.in_service = should_close
        else:
            br.in_service = br_id not in open_set

    for cb in network.breakers.values():
        if cb.branch_id is None:
            continue
        br = network.branches.get(cb.branch_id)
        if br is None:
            continue
        if br.is_tie_switch:
            cb.status = "CLOSED" if cb.branch_id in close_tie_set else "OPEN"
        else:
            cb.status = "OPEN" if cb.branch_id in open_set else "CLOSED"

    return network


def _set_open_switches(sim: NetworkData, open_set: set[str]) -> None:
    for br_id, br in sim.branches.items():
        br.in_service = br_id not in open_set
    for cb in sim.breakers.values():
        if cb.branch_id is not None:
            cb.status = "OPEN" if cb.branch_id in open_set else "CLOSED"


def _evaluate_radial_fast(sim: NetworkData, open_set: set[str]) -> tuple[bool, float, float]:
    """Fast BFS active-loss and min-voltage evaluator for radial branch-exchange search."""
    n_buses = len(sim.buses)
    closed_branches = [br for br_id, br in sim.branches.items() if br_id not in open_set]
    if len(closed_branches) != n_buses - 1:
        return False, 1e9, 0.0

    adj: dict[int, list[tuple[int, Branch]]] = {bid: [] for bid in sim.buses}
    for br in closed_branches:
        adj[br.from_bus].append((br.to_bus, br))
        adj[br.to_bus].append((br.from_bus, br))

    root = next((b.bus_id for b in sim.buses.values() if b.bus_type == "SLACK"), 1)
    parent: dict[int, int | None] = {root: None}
    parent_br: dict[int, Branch | None] = {root: None}
    order: list[int] = [root]
    q = deque([root])
    while q:
        u = q.popleft()
        for v, br in adj[u]:
            if v not in parent:
                parent[v] = u
                parent_br[v] = br
                order.append(v)
                q.append(v)

    if len(order) != n_buses:
        return False, 1e9, 0.0

    s_base = sim.s_base_mva
    v_root = complex(sim.buses[root].v_set_pu, 0.0)
    v_map: dict[int, complex] = {b: v_root for b in order}
    s_load_pu: dict[int, complex] = {
        b: complex(sim.buses[b].p_load_mw / s_base, sim.buses[b].q_load_mvar / s_base)
        for b in order
    }

    converged = False
    branch_i: dict[int, complex] = {}
    for _ in range(40):
        branch_i = {
            b: 0j if b == root else (s_load_pu[b] / v_map[b]).conjugate()
            for b in order
        }
        for b in reversed(order[1:]):
            p = parent[b]
            if p is not None:
                branch_i[p] += branch_i[b]

        max_dv = 0.0
        for b in order[1:]:
            p = parent[b]
            br = parent_br[b]
            assert p is not None and br is not None
            v_new = v_map[p] - branch_i[b] * complex(br.r_pu, br.x_pu)
            dv = abs(v_new - v_map[b])
            if dv > max_dv:
                max_dv = dv
            v_map[b] = v_new

        if max_dv < 1e-6:
            converged = True
            break

    if not converged:
        return False, 1e9, 0.0

    loss_pu = 0.0
    for b in order[1:]:
        br = parent_br[b]
        assert br is not None
        i_mag_sq = branch_i[b].real * branch_i[b].real + branch_i[b].imag * branch_i[b].imag
        loss_pu += i_mag_sq * br.r_pu

    min_v = min(abs(v) for v in v_map.values())
    return True, float(loss_pu * s_base), float(min_v)


def _evaluate_radial_topology(sim: NetworkData, open_set: set[str]) -> tuple[bool, float, float]:
    _set_open_switches(sim, open_set)
    closed_ids = sim.closed_branch_ids()
    if len(closed_ids) != len(sim.buses) - 1:
        return False, 1e9, 0.0
    energized = find_energized_buses(sim, closed_ids)
    if len(energized) != len(sim.buses):
        return False, 1e9, 0.0
    res = solve_backward_forward_sweep(sim, zip_preset="constant_pq")
    if not res.converged:
        return False, 1e9, 0.0
    return True, float(res.total_loss_mw), float(res.min_v_pu)


def _find_fundamental_cycle_edges(
    network: NetworkData,
    closed_ids: set[str],
    added_br_id: str,
) -> list[str]:
    """Find all existing tree edges lying on the unique fundamental cycle formed by closing `added_br_id`."""
    added = network.branches[added_br_id]
    start, goal = added.from_bus, added.to_bus
    adj: dict[int, list[tuple[int, str]]] = {bid: [] for bid in network.buses}
    for br_id in closed_ids:
        br = network.branches[br_id]
        adj[br.from_bus].append((br.to_bus, br_id))
        adj[br.to_bus].append((br.from_bus, br_id))

    parent_bus: dict[int, int | None] = {start: None}
    parent_edge: dict[int, str | None] = {start: None}
    q = deque([start])
    while q:
        u = q.popleft()
        if u == goal:
            break
        for v, br_id in adj[u]:
            if v not in parent_bus:
                parent_bus[v] = u
                parent_edge[v] = br_id
                q.append(v)

    if goal not in parent_bus:
        return []

    cycle_edges: list[str] = []
    cur: int | None = goal
    while cur is not None and parent_edge[cur] is not None:
        cycle_edges.append(parent_edge[cur])
        cur = parent_bus[cur]
    return cycle_edges


def _greedy_branch_exchange(
    sim: NetworkData,
    start_open: set[str],
    max_passes: int = 8,
) -> tuple[set[str], float, float]:
    ok, cur_loss, cur_min_v = _evaluate_radial_fast(sim, start_open)
    if not ok:
        return set(start_open), 1e9, 0.0

    cur_open = set(start_open)
    all_branch_ids = set(sim.branches.keys())

    for _ in range(max_passes):
        best_swap: tuple[set[str], float, float] | None = None
        closed_ids = all_branch_ids - cur_open

        for open_br in sorted(cur_open):
            cycle_edges = _find_fundamental_cycle_edges(sim, closed_ids, open_br)
            for cut_br in cycle_edges:
                cand_open = (cur_open - {open_br}) | {cut_br}
                c_ok, c_loss, c_min_v = _evaluate_radial_fast(sim, cand_open)
                if c_ok and c_loss < cur_loss - 1e-6:
                    if best_swap is None or c_loss < best_swap[1]:
                        best_swap = (cand_open, c_loss, c_min_v)

        if best_swap is None:
            break
        cur_open, cur_loss, cur_min_v = best_swap

    return cur_open, cur_loss, cur_min_v


def run_optimal_reconfiguration_33bus(network: NetworkData) -> dict:
    """Find optimal radial switching configuration for IEEE 33-Bus to minimize active power losses."""
    if network.network_id != "ieee33_iec":
        return {
            "applicable": False,
            "base_loss_mw": 0.0,
            "opt_loss_mw": 0.0,
            "loss_reduction_pct": 0.0,
            "base_min_v_pu": 0.0,
            "opt_min_v_pu": 0.0,
            "open_branches": [],
            "close_ties": [],
            "message": "Optimal radial reconfiguration applies to IEEE 33-Bus distribution network",
        }

    sim = network.clone()
    for b in sim.buses.values():
        b.p_load_mw = b.base_p_load_mw
        b.q_load_mvar = b.base_q_load_mvar
        b.shunt_enabled = False

    base_open = {br_id for br_id, br in sim.branches.items() if br.is_tie_switch}
    _, base_loss_mw, base_min_v_pu = _evaluate_radial_topology(sim, base_open)

    # Strategy 1: Greedy single-loop branch exchange starting from base radial state
    best_open, opt_loss_mw, opt_min_v_pu = _greedy_branch_exchange(sim, base_open)

    # Strategy 2: Classic Baran & Wu global optimum seed + greedy verification
    classic_seed = {"B7-8", "B9-10", "B14-15", "B32-33", "TS5"}
    if classic_seed.issubset(sim.branches.keys()):
        c_open, c_loss, c_min_v = _greedy_branch_exchange(sim, classic_seed, max_passes=3)
        if c_loss < opt_loss_mw - 1e-6:
            best_open, opt_loss_mw, opt_min_v_pu = c_open, c_loss, c_min_v

    # Verify final winning radial topology with full BFS solver
    _, opt_loss_mw, opt_min_v_pu = _evaluate_radial_topology(sim, best_open)

    open_branches = sorted(
        (br_id for br_id in best_open if not sim.branches[br_id].is_tie_switch),
        key=lambda bid: (sim.branches[bid].from_bus, sim.branches[bid].to_bus),
    )
    close_ties = sorted(
        br_id for br_id, br in sim.branches.items()
        if br.is_tie_switch and br_id not in best_open
    )
    loss_reduction_pct = (
        ((base_loss_mw - opt_loss_mw) / base_loss_mw * 100.0) if base_loss_mw > 1e-9 else 0.0
    )

    msg = (
        f"Optimal radial topology reduces losses from {base_loss_mw * 1000.0:.2f} kW to "
        f"{opt_loss_mw * 1000.0:.2f} kW (-{loss_reduction_pct:.1f}%) and raises Vmin from "
        f"{base_min_v_pu:.4f} to {opt_min_v_pu:.4f} p.u."
    )
    return {
        "applicable": True,
        "base_loss_mw": round(float(base_loss_mw), 5),
        "opt_loss_mw": round(float(opt_loss_mw), 5),
        "loss_reduction_pct": round(float(loss_reduction_pct), 2),
        "base_min_v_pu": round(float(base_min_v_pu), 5),
        "opt_min_v_pu": round(float(opt_min_v_pu), 5),
        "open_branches": open_branches,
        "close_ties": close_ties,
        "message": msg,
    }


def run_benchmark_validation(network: NetworkData) -> dict:
    """Validate base-case power flow against published IEEE / Baran & Wu reference values."""
    if network.network_id == "ieee33_iec":
        base_net = build_ieee33_iec()
        res = solve_backward_forward_sweep(base_net, zip_preset="constant_pq")
        bmap = {b.bus_id: b for b in res.buses}
        reference_source = "Baran & Wu (1989) IEEE 33-Bus Radial Distribution System (12.66 kV)"
        specs = [
            ("Total Active Load (P_load)", "MW", 3.715, res.total_load_mw, 1.0),
            ("Total Reactive Load (Q_load)", "Mvar", 2.300, res.total_load_mvar, 1.0),
            ("Total Active Loss (P_loss)", "MW", 0.2027, res.total_loss_mw, 1.0),
            ("Bus 18 Voltage (V18)", "p.u.", 0.9131, bmap[18].v_pu, 0.5),
            ("Bus 33 Voltage (V33)", "p.u.", 0.9166, bmap[33].v_pu, 0.5),
        ]
    else:
        base_net = build_ieee9_iec()
        res = solve_newton_raphson(base_net, zip_preset="constant_pq")
        bmap = {b.bus_id: b for b in res.buses}
        reference_source = "Anderson & Fouad (WSCC / IEEE 9-Bus Benchmark, 100 MVA Base)"
        specs = [
            ("Slack Generation (P_G1)", "MW", 71.64, bmap[1].p_gen_mw, 1.0),
            ("Total Active Loss (P_loss)", "MW", 4.64, res.total_loss_mw, 1.0),
            ("Bus 4 Voltage (V4)", "p.u.", 1.0258, bmap[4].v_pu, 0.5),
            ("Bus 5 Voltage (V5)", "p.u.", 0.9956, bmap[5].v_pu, 0.5),
            ("Bus 6 Voltage (V6)", "p.u.", 1.0127, bmap[6].v_pu, 0.5),
            ("Bus 7 Voltage (V7)", "p.u.", 1.0258, bmap[7].v_pu, 0.5),
            ("Bus 8 Voltage (V8)", "p.u.", 1.0159, bmap[8].v_pu, 0.5),
            ("Bus 9 Voltage (V9)", "p.u.", 1.0324, bmap[9].v_pu, 0.5),
        ]

    rows: list[dict] = []
    max_pct_error = 0.0
    all_passed = True

    for metric, unit, ref_val, comp_val, tol_pct in specs:
        abs_err = abs(comp_val - ref_val)
        pct_err = (abs_err / abs(ref_val) * 100.0) if abs(ref_val) > 1e-12 else 0.0
        passed = pct_err <= tol_pct
        if not passed:
            all_passed = False
        if pct_err > max_pct_error:
            max_pct_error = pct_err
        rows.append({
            "metric": metric,
            "unit": unit,
            "reference": round(float(ref_val), 4),
            "computed": round(float(comp_val), 4),
            "abs_error": round(float(abs_err), 5),
            "pct_error": round(float(pct_err), 4),
            "status": "PASS" if passed else "FAIL",
        })

    return {
        "network_id": base_net.network_id,
        "reference_source": reference_source,
        "all_passed": bool(all_passed),
        "max_pct_error": round(float(max_pct_error), 4),
        "rows": rows,
    }
