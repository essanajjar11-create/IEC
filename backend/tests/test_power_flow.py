from __future__ import annotations

import pytest

from app.core.networks.ieee9_iec import build_ieee9_iec
from app.core.networks.ieee33_iec import build_ieee33_iec
from app.core.power_flow import (
    compare_algorithms,
    solve_backward_forward_sweep,
    solve_fast_decoupled,
    solve_modified_nr,
    solve_newton_raphson,
)


def test_ieee9_nr_matches_wscc_benchmark() -> None:
    net = build_ieee9_iec()
    res = solve_newton_raphson(net)
    assert res.converged is True
    assert res.iterations <= 10
    bmap = {b.bus_id: b for b in res.buses}
    # Classical WSCC 9-Bus benchmark values
    assert bmap[1].p_gen_mw == pytest.approx(71.64, abs=0.25)
    assert res.total_loss_mw == pytest.approx(4.64, abs=0.15)
    assert bmap[5].v_pu == pytest.approx(0.9956, abs=0.003)
    assert bmap[6].v_pu == pytest.approx(1.0127, abs=0.003)
    assert bmap[8].v_pu == pytest.approx(1.0159, abs=0.003)


def test_ieee9_mnr_and_fdlf_agree_with_nr() -> None:
    net = build_ieee9_iec()
    nr = solve_newton_raphson(net)
    mnr = solve_modified_nr(net, enforce_q_limits=True, oltc_enabled=False)
    fdlf = solve_fast_decoupled(net)
    assert mnr.converged is True
    assert fdlf.converged is True
    nr_v = {b.bus_id: b.v_pu for b in nr.buses}
    for b in mnr.buses:
        assert abs(b.v_pu - nr_v[b.bus_id]) < 1e-3
    for b in fdlf.buses:
        assert abs(b.v_pu - nr_v[b.bus_id]) < 2e-3


def test_ieee9_bfs_rejects_meshed_loop() -> None:
    net = build_ieee9_iec()
    res = solve_backward_forward_sweep(net)
    assert res.converged is False
    assert "radial" in res.message.lower()


def test_ieee33_bfs_and_nr_match_baran_wu_benchmark() -> None:
    net = build_ieee33_iec()
    bfs = solve_backward_forward_sweep(net)
    nr = solve_newton_raphson(net)
    assert bfs.converged is True
    assert nr.converged is True

    assert bfs.total_load_mw == pytest.approx(3.715, abs=0.005)
    assert bfs.total_load_mvar == pytest.approx(2.300, abs=0.005)
    assert bfs.total_loss_mw == pytest.approx(0.2027, abs=0.003)
    assert nr.total_loss_mw == pytest.approx(0.2027, abs=0.003)

    b18_bfs = next(b for b in bfs.buses if b.bus_id == 18)
    b18_nr = next(b for b in nr.buses if b.bus_id == 18)
    assert b18_bfs.v_pu == pytest.approx(0.9131, abs=0.003)
    assert b18_nr.v_pu == pytest.approx(0.9131, abs=0.003)


def test_zip_load_variation_changes_result() -> None:
    net = build_ieee33_iec()
    pq = solve_backward_forward_sweep(net, zip_preset="constant_pq")
    cz = solve_backward_forward_sweep(net, zip_preset="constant_z")
    assert cz.converged is True
    # Constant-Z drops load power when V < 1.0 p.u., raising minimum voltage
    assert cz.total_load_mw < pq.total_load_mw
    assert cz.min_v_pu > pq.min_v_pu


def test_islanded_bus_deenergizes_cleanly() -> None:
    net = build_ieee9_iec()
    # Open both lines connecting Bus 5 -> isolated island
    net.breakers["CB_L45"].status = "OPEN"
    net.breakers["CB_L57"].status = "OPEN"
    res = solve_newton_raphson(net)
    assert res.converged is True
    b5 = next(b for b in res.buses if b.bus_id == 5)
    assert b5.energized is False
    assert b5.v_pu == 0.0


def test_compare_algorithms_returns_all_four() -> None:
    net = build_ieee9_iec()
    comp = compare_algorithms(net)
    algs = {row["algorithm"] for row in comp["summary"]}
    assert algs == {"nr", "mnr", "fdlf", "bfs"}
