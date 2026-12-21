from __future__ import annotations

from lxml import etree

from app.core.iec_design import compute_fault_currents
from app.core.networks.ieee9_iec import build_ieee9_iec
from app.core.networks.ieee33_iec import build_ieee33_iec
from app.core.siprotec5.cfc_engine import (
    check_cilo_interlock,
    execute_auto_reclose_79,
    execute_breaker_failure_50bf,
    execute_flisr_33bus,
)
from app.core.siprotec5.ied_models import build_ieee9_ieds, build_ieee33_ieds, evaluate_protection
from app.core.siprotec5.scl_generator import generate_icd_xml, generate_scd_xml


def test_distance_zone1_trips_on_l45_fault() -> None:
    net = build_ieee9_iec()
    ieds = build_ieee9_ieds(net)
    fault = compute_fault_currents(net, "branch", "L4-5", "3PH", distance_pct=30.0)
    decisions = evaluate_protection(ieds, fault, net)
    assert len(decisions) >= 1
    top = decisions[0]
    assert top["ied_id"] == "IED_L45"
    assert top["model"] == "7SA87"
    assert "Zone 1" in top["ansi_function"]
    assert top["trip_time_s"] == 0.02


def test_cilo_interlock_blocks_earthing_and_lockout() -> None:
    net = build_ieee9_iec()
    ieds = build_ieee9_ieds(net)
    ied = next(i for i in ieds if i.ied_id == "IED_L45")
    cb = net.breakers["CB_L45"]
    cb.status = "OPEN"
    cb.earthing_switch_closed = True
    assert check_cilo_interlock(cb, ied, "CLOSE")["allowed"] is False

    cb.earthing_switch_closed = False
    cb.status = "LOCKOUT"
    ied.leds["lockout_86"] = True
    assert check_cilo_interlock(cb, ied, "CLOSE")["allowed"] is False


def test_auto_reclose_79_transient_vs_permanent() -> None:
    net = build_ieee9_iec()
    ieds = build_ieee9_ieds(net)
    ied = next(i for i in ieds if i.ied_id == "IED_L45")
    cb = net.breakers["CB_L45"]
    cb.status = "TRIPPED"
    r1 = execute_auto_reclose_79(ied, cb, is_permanent_fault=False)
    assert r1["reclosed"] is True
    assert cb.status == "CLOSED"

    cb.status = "TRIPPED"
    r2 = execute_auto_reclose_79(ied, cb, is_permanent_fault=True)
    assert r2["reclosed"] is False
    assert cb.status == "LOCKOUT"
    assert ied.leds["lockout_86"] is True


def test_breaker_failure_50bf_back_trips_adjacent_breakers() -> None:
    net = build_ieee9_iec()
    ieds = build_ieee9_ieds(net)
    ied = next(i for i in ieds if i.ied_id == "IED_L45")
    cb = net.breakers["CB_L45"]
    cb.stuck_breaker = True
    res = execute_breaker_failure_50bf(ied, cb, ieds, net)
    assert res["triggered"] is True
    assert len(res["backup_breakers_tripped"]) >= 1
    assert "CB_T1" in res["backup_breakers_tripped"] or "CB_L46" in res["backup_breakers_tripped"]


def test_flisr_restores_ieee33_downstream_load() -> None:
    net = build_ieee33_iec()
    ieds = build_ieee33_ieds(net)
    # Trip main trunk recloser at B6-7
    net.breakers["CB_B6_7"].status = "LOCKOUT"
    res = execute_flisr_33bus(net, ieds)
    assert res["executed"] is True
    assert res["buses_restored"] > 0
    assert net.breakers[res["tie_switch_id"]].is_closed is True


def test_scl_scd_and_icd_xml_well_formed() -> None:
    net = build_ieee9_iec()
    ieds = build_ieee9_ieds(net)
    scd_xml = generate_scd_xml(net, ieds)
    root = etree.fromstring(scd_xml.encode("utf-8"))
    ns = {"scl": "http://www.iec.ch/61850/2003/SCL"}
    assert root.find("scl:Substation", ns) is not None
    assert root.find("scl:Communication", ns) is not None
    assert len(root.findall("scl:IED", ns)) == 12
    assert root.find("scl:DataTypeTemplates", ns) is not None

    for model in ("7SA87", "7SL87", "7UT85", "7SJ85"):
        icd_xml = generate_icd_xml(model)
        iroot = etree.fromstring(icd_xml.encode("utf-8"))
        assert iroot.find("scl:IED", ns) is not None
