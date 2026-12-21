from __future__ import annotations

import math

from app.core.iec_design import (
    generate_iec_design_report,
    iec_60255_idmt_time,
    run_iec60909_short_circuit,
)
from app.core.networks.ieee9_iec import build_ieee9_iec
from app.core.networks.ieee33_iec import build_ieee33_iec
from app.core.power_flow import solve_newton_raphson


def test_iec60909_short_circuit_relations() -> None:
    net = build_ieee9_iec()
    sc = run_iec60909_short_circuit(net, mode="max")
    assert len(sc) == 9
    for row in sc:
        assert row["energized"] is True
        assert row["ik3_ka"] > 0.0
        assert row["ip_ka"] > math.sqrt(2.0) * row["ik3_ka"]
        assert row["ik1_ka"] > 0.0
        # Since Z1 == Z2, Ik2 should be close to sqrt(3)/2 * Ik3
        ratio = row["ik2_ka"] / row["ik3_ka"]
        assert 0.85 <= ratio <= 0.88


def test_iec_design_report_schedules_and_adequacy() -> None:
    net = build_ieee9_iec()
    pf = solve_newton_raphson(net)
    report = generate_iec_design_report(net, pf, sc_mode="max")
    assert len(report["iec_60038"]) == 9
    assert len(report["iec_60076"]) == 3
    assert len(report["iec_62271"]) == len(net.breakers)
    assert all(row["status"] == "PASS" for row in report["iec_62271"])
    assert len(report["iec_61869"]) == len(net.branches)


def test_iec60255_idmt_monotonic_and_formula() -> None:
    t1 = iec_60255_idmt_time(1000.0, 500.0, 0.2, "SI")
    t2 = iec_60255_idmt_time(2500.0, 500.0, 0.2, "SI")
    t3 = iec_60255_idmt_time(5000.0, 500.0, 0.2, "SI")
    assert t1 > t2 > t3 > 0.01
    expected = 0.2 * (0.14 / ((2.0 ** 0.02) - 1.0))
    assert abs(t1 - expected) < 1e-4


def test_ieee33_iec_design_runs_cleanly() -> None:
    net = build_ieee33_iec()
    pf = solve_newton_raphson(net)
    report = generate_iec_design_report(net, pf, sc_mode="max")
    assert len(report["iec_60909"]) == 33
    assert report["iec_60255_tcc"]["cti_seconds"] > 0.0
