from __future__ import annotations

import json
import time

import pytest

from app.core.advanced_analysis import (
    apply_reconfiguration_33bus,
    run_benchmark_validation,
    run_n1_contingency,
    run_optimal_reconfiguration_33bus,
    run_pv_curve_cpf,
    run_qsts_24h,
)
from app.core.load_models import compute_power_factor, compute_zip_load
from app.core.networks.ieee9_iec import build_ieee9_iec
from app.core.networks.ieee33_iec import build_ieee33_iec
from app.core.power_flow import (
    solve_backward_forward_sweep,
    solve_fast_decoupled,
    solve_modified_nr,
    solve_newton_raphson,
)


def test_load_class_and_shunt_defaults_preserve_benchmarks() -> None:
    net9 = build_ieee9_iec()
    assert net9.buses[5].load_class == "industrial"
    assert net9.buses[5].shunt_rated_mvar == 25.0
    assert net9.buses[5].shunt_enabled is False
    assert net9.buses[6].load_class == "residential"
    assert net9.buses[6].shunt_rated_mvar == 15.0
    assert net9.buses[6].shunt_enabled is False
    assert net9.buses[8].load_class == "commercial"
    assert net9.buses[8].shunt_rated_mvar == 20.0
    assert net9.buses[8].shunt_enabled is False

    net33 = build_ieee33_iec()
    for bid in (7, 8, 24, 25, 30, 32):
        assert net33.buses[bid].load_class == "industrial"
    for bid in (2, 3, 4, 5, 6, 19, 20, 21, 22, 23):
        assert net33.buses[bid].load_class == "commercial"
    for bid in (9, 10, 18, 26, 33):
        assert net33.buses[bid].load_class == "residential"
    assert net33.buses[18].shunt_rated_mvar == pytest.approx(0.6)
    assert net33.buses[30].shunt_rated_mvar == pytest.approx(0.9)
    assert net33.buses[33].shunt_rated_mvar == pytest.approx(0.45)
    assert all(not b.shunt_enabled for b in net33.buses.values())


def test_compute_power_factor_and_per_bus_zip() -> None:
    assert compute_power_factor(80.0, 60.0) == pytest.approx(0.8, abs=1e-6)
    assert compute_power_factor(80.0, -60.0) == pytest.approx(0.8, abs=1e-6)
    assert compute_power_factor(0.0, 0.0) == pytest.approx(1.0, abs=1e-6)
    assert compute_power_factor(0.0, 25.0) == pytest.approx(0.0, abs=1e-6)

    p_ind, q_ind, _, _ = compute_zip_load(1.0, 0.5, 0.9, "per_bus", bus_load_class="industrial")
    p_ref, q_ref, _, _ = compute_zip_load(1.0, 0.5, 0.9, "industrial")
    assert p_ind == pytest.approx(p_ref, abs=1e-9)
    assert q_ind == pytest.approx(q_ref, abs=1e-9)

    net33 = build_ieee33_iec()
    res_pq = solve_backward_forward_sweep(net33, zip_preset="constant_pq")
    res_pb = solve_backward_forward_sweep(net33, zip_preset="per_bus")
    res_cz = solve_backward_forward_sweep(net33, zip_preset="constant_z")
    assert res_pb.converged is True
    # per_bus mixes industrial/commercial/residential -> strictly between PQ and constant-Z
    assert res_cz.total_load_mw < res_pb.total_load_mw < res_pq.total_load_mw
    assert res_pq.min_v_pu < res_pb.min_v_pu < res_cz.min_v_pu

    b30 = next(b for b in res_pb.buses if b.bus_id == 30)
    assert b30.load_class == "industrial"
    assert 0.0 < b30.power_factor < 1.0
    assert b30.shunt_q_mvar == 0.0


def test_shunt_capacitors_raise_voltage_and_match_across_solvers() -> None:
    # IEEE 9-Bus shunt capacitor test
    net9 = build_ieee9_iec()
    base9 = solve_newton_raphson(net9)
    base_b5 = next(b for b in base9.buses if b.bus_id == 5)

    net9.buses[5].shunt_enabled = True
    net9.buses[6].shunt_enabled = True
    net9.buses[8].shunt_enabled = True

    nr9 = solve_newton_raphson(net9)
    mnr9 = solve_modified_nr(net9, enforce_q_limits=True, oltc_enabled=False)
    fdlf9 = solve_fast_decoupled(net9)
    assert nr9.converged is True
    assert nr9.iterations <= 8
    assert mnr9.converged is True
    assert fdlf9.converged is True

    cap_b5 = next(b for b in nr9.buses if b.bus_id == 5)
    assert cap_b5.v_pu > base_b5.v_pu
    assert cap_b5.shunt_q_mvar == pytest.approx(25.0 * cap_b5.v_pu ** 2, abs=0.01)
    assert cap_b5.power_factor > base_b5.power_factor

    for b_nr, b_mnr, b_fd in zip(nr9.buses, mnr9.buses, fdlf9.buses):
        assert abs(b_nr.v_pu - b_mnr.v_pu) < 1e-4
        assert abs(b_nr.v_pu - b_fd.v_pu) < 2e-3

    # IEEE 33-Bus shunt capacitor test: NR and BFS must agree tightly
    net33 = build_ieee33_iec()
    base33 = solve_backward_forward_sweep(net33)
    for bid in (18, 30, 33):
        net33.buses[bid].shunt_enabled = True
    bfs33 = solve_backward_forward_sweep(net33)
    nr33 = solve_newton_raphson(net33)
    assert bfs33.converged is True
    assert nr33.converged is True
    assert bfs33.min_v_pu > base33.min_v_pu + 0.01
    assert bfs33.total_loss_mw < base33.total_loss_mw
    for b_bfs, b_nr in zip(bfs33.buses, nr33.buses):
        assert abs(b_bfs.v_pu - b_nr.v_pu) < 2e-4


def test_n1_contingency_ieee9_and_ieee33() -> None:
    net9 = build_ieee9_iec()
    t0 = time.perf_counter()
    res9 = run_n1_contingency(net9, zip_preset="constant_pq")
    dt9 = time.perf_counter() - t0
    assert dt9 < 2.0
    assert res9["network_id"] == "ieee9_iec"
    assert res9["total_tested"] == 9
    assert len(res9["cases"]) == 9
    assert res9["critical_count"] >= 1
    assert res9["worst_case"] is not None
    t1_case = next(c for c in res9["cases"] if c["branch_id"] == "T1")
    assert t1_case["severity"] == "CRITICAL"
    assert len(t1_case["islanded_buses"]) == 8
    severities9 = {c["severity"] for c in res9["cases"]}
    assert {"CRITICAL", "WARNING", "OK"}.issubset(severities9)
    assert json.dumps(res9)

    net33 = build_ieee33_iec()
    t1 = time.perf_counter()
    res33 = run_n1_contingency(net33, zip_preset="constant_pq")
    dt33 = time.perf_counter() - t1
    assert dt33 < 2.0
    assert res33["network_id"] == "ieee33_iec"
    assert res33["total_tested"] == 12
    assert res33["critical_count"] == 12  # radial feeder outage always islands downstream buses


def test_qsts_24h_and_auto_cap_control() -> None:
    net9 = build_ieee9_iec()
    q9 = run_qsts_24h(net9, profile_name="mixed", zip_preset="per_bus", auto_cap_control=False)
    assert q9["network_id"] == "ieee9_iec"
    assert len(q9["hourly"]) == 24
    assert q9["total_energy_mwh"] > 5000.0
    assert q9["total_loss_mwh"] > 50.0
    assert 0.0 < q9["loss_pct"] < 5.0
    assert q9["peak_hour"] == 17
    assert q9["cap_switch_events"] == 0

    net33 = build_ieee33_iec()
    q33_off = run_qsts_24h(net33, profile_name="mixed", zip_preset="per_bus", auto_cap_control=False)
    q33_on = run_qsts_24h(net33, profile_name="mixed", zip_preset="per_bus", auto_cap_control=True)
    assert len(q33_on["hourly"]) == 24
    assert q33_on["cap_switch_events"] >= 1
    assert q33_on["min_v_pu"] > q33_off["min_v_pu"] + 0.01
    assert q33_on["total_loss_mwh"] < q33_off["total_loss_mwh"]
    assert json.dumps(q9) and json.dumps(q33_on)


def test_pv_curve_cpf_ieee9_ieee33_and_constant_z() -> None:
    net9 = build_ieee9_iec()
    pv9 = run_pv_curve_cpf(net9, zip_preset="constant_pq")
    assert pv9["network_id"] == "ieee9_iec"
    assert pv9["target_bus_id"] == 5
    assert len(pv9["points"]) >= 10
    assert pv9["lambda_max"] > 1.5
    assert pv9["stability_margin_mw"] > 150.0
    assert pv9["stability_margin_pct"] > 50.0
    assert pv9["points"][0]["v_target_pu"] > pv9["points"][-1]["v_target_pu"]

    net33 = build_ieee33_iec()
    pv33 = run_pv_curve_cpf(net33, zip_preset="constant_pq")
    assert pv33["target_bus_id"] == 18
    assert pv33["lambda_max"] > 2.0
    assert pv33["stability_margin_mw"] > 3.5

    # Ensure constant_z terminates cleanly due to voltage-collapse / cap guard
    pv33_cz = run_pv_curve_cpf(net33, zip_preset="constant_z")
    assert len(pv33_cz["points"]) >= 5
    assert pv33_cz["lambda_max"] <= 6.0


def test_optimal_reconfiguration_33bus_and_9bus() -> None:
    net9 = build_ieee9_iec()
    rec9 = run_optimal_reconfiguration_33bus(net9)
    assert rec9["applicable"] is False
    assert "33-bus" in rec9["message"].lower()

    net33 = build_ieee33_iec()
    t0 = time.perf_counter()
    rec33 = run_optimal_reconfiguration_33bus(net33)
    assert time.perf_counter() - t0 < 0.8
    assert rec33["applicable"] is True
    assert rec33["base_loss_mw"] == pytest.approx(0.2027, abs=0.002)
    assert rec33["opt_loss_mw"] < 0.145
    assert rec33["loss_reduction_pct"] > 28.0
    assert rec33["opt_min_v_pu"] > 0.935
    assert rec33["open_branches"] == ["B7-8", "B9-10", "B14-15", "B32-33"]
    assert rec33["close_ties"] == ["TS1", "TS2", "TS3", "TS4"]
    assert json.dumps(rec33)

    # Applying optimal switches to live network reproduces verified radial result
    apply_reconfiguration_33bus(net33, rec33["open_branches"], rec33["close_ties"])
    pf_opt = solve_backward_forward_sweep(net33, zip_preset="constant_pq")
    assert pf_opt.converged is True
    assert pf_opt.energized_bus_count == 33
    assert pf_opt.total_loss_mw == pytest.approx(rec33["opt_loss_mw"], abs=1e-4)
    assert pf_opt.min_v_pu == pytest.approx(rec33["opt_min_v_pu"], abs=1e-4)


def test_benchmark_validation_passes_both_networks() -> None:
    b9 = run_benchmark_validation(build_ieee9_iec())
    assert b9["network_id"] == "ieee9_iec"
    assert b9["all_passed"] is True
    assert len(b9["rows"]) == 8
    assert b9["max_pct_error"] < 0.5
    assert all(r["status"] == "PASS" for r in b9["rows"])

    b33 = run_benchmark_validation(build_ieee33_iec())
    assert b33["network_id"] == "ieee33_iec"
    assert b33["all_passed"] is True
    assert len(b33["rows"]) == 5
    assert b33["max_pct_error"] < 0.5
    assert all(r["status"] == "PASS" for r in b33["rows"])
    assert json.dumps(b9) and json.dumps(b33)
    assert json.dumps(solve_newton_raphson(build_ieee9_iec()).to_dict())
