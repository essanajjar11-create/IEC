from __future__ import annotations

from dataclasses import asdict, dataclass, field
from typing import Any

from app.core.iec_design import iec_60255_idmt_time
from app.core.networks.base import NetworkData

MODEL_ORDER_CODES: dict[str, str] = {
    "7SA87": "7SA87-JAAA-AA0-0AAAA0-AAAA",
    "7SL87": "7SL87-JAAA-AA0-0AAAA0-AAAA",
    "7UT85": "7UT85-JAAA-AA0-0AAAA0-AAAA",
    "7SJ85": "7SJ85-JAAA-AA0-0AAAA0-AAAA",
}


def _build_setting_groups(base_settings: dict[str, Any]) -> dict[str, dict[str, Any]]:
    """Build Siemens SIPROTEC 5 Setting Groups A-D from nominal settings."""
    grp_a = dict(base_settings)

    grp_b = dict(base_settings)
    grp_b["pickup_a"] = round(float(base_settings.get("pickup_a", 500.0)) * 0.80, 1)
    grp_b["tms"] = round(float(base_settings.get("tms", 0.25)) * 0.80, 3)
    grp_b["inst_pickup_a"] = round(float(base_settings.get("inst_pickup_a", 4000.0)) * 0.85, 1)
    grp_b["zone1_pct"] = min(85.0, float(base_settings.get("zone1_pct", 0.0)))

    grp_c = dict(base_settings)
    grp_c["pickup_a"] = round(float(base_settings.get("pickup_a", 500.0)) * 1.25, 1)
    grp_c["tms"] = round(float(base_settings.get("tms", 0.25)) * 1.15, 3)
    grp_c["inst_pickup_a"] = round(float(base_settings.get("inst_pickup_a", 4000.0)) * 1.20, 1)

    grp_d = dict(base_settings)
    grp_d["pickup_a"] = round(float(base_settings.get("pickup_a", 500.0)) * 1.40, 1)
    grp_d["tms"] = round(float(base_settings.get("tms", 0.25)) * 1.25, 3)
    grp_d["ar_enabled"] = False

    return {"A": grp_a, "B": grp_b, "C": grp_c, "D": grp_d}


@dataclass
class SiprotecIED:
    ied_id: str
    model: str  # 7SA87, 7SL87, 7UT85, 7SJ85
    role: str
    bay_name: str
    protected_element_id: str
    protected_element_type: str  # "branch" | "bus"
    breaker_id: str
    ip_address: str
    goose_mac: str
    goose_appid: str
    ct_ratio: str
    vt_ratio: str
    functions: list[str]
    logical_nodes: list[str]
    settings: dict[str, Any]
    leds: dict[str, bool] = field(default_factory=lambda: {
        "run": True,
        "error": False,
        "pickup": False,
        "trip": False,
        "goose_tx": False,
        "ar_active": False,
        "bf_trip": False,
        "lockout_86": False,
    })
    last_trip_reason: str = ""
    last_trip_time_s: float = 0.0
    trip_count: int = 0
    order_code: str = ""
    firmware: str = "V09.60"
    control_authority: str = "REMOTE"  # "REMOTE" | "LOCAL"
    operating_mode: str = "ON"  # "ON" | "TEST" | "BLOCKED"
    active_setting_group: str = "A"  # "A" | "B" | "C" | "D"
    setting_groups: dict[str, dict[str, Any]] = field(default_factory=dict)
    function_states: dict[str, bool] = field(default_factory=dict)
    fault_records: list[dict[str, Any]] = field(default_factory=list)
    binary_io: dict[str, bool] = field(default_factory=lambda: {
        "bi_cb_closed": True,
        "bi_cb_open": False,
        "bi_earth_closed": False,
        "bi_ext_trip": False,
        "bo_trip_coil": False,
        "bo_close_coil": False,
        "bo_alarm": False,
        "bo_50bf": False,
    })
    goose_tx_count: int = 0
    goose_rx_count: int = 0

    def __post_init__(self) -> None:
        if not self.order_code:
            self.order_code = MODEL_ORDER_CODES.get(
                self.model,
                f"{self.model}-JAAA-AA0-0AAAA0-AAAA",
            )
        if not self.setting_groups:
            self.setting_groups = _build_setting_groups(self.settings)
        if not self.function_states:
            self.function_states = {fn: True for fn in self.functions}

    def append_fault_record(self, record: dict[str, Any]) -> dict[str, Any]:
        next_no = (int(self.fault_records[0].get("record_no", 0)) + 1) if self.fault_records else 1
        rec = dict(record)
        rec.setdefault("record_no", next_no)
        self.fault_records.insert(0, rec)
        if len(self.fault_records) > 30:
            self.fault_records = self.fault_records[:30]
        return rec

    def reset_leds(self, clear_lockout: bool = True) -> None:
        keep_lockout = False if clear_lockout else bool(self.leds.get("lockout_86", False))
        self.leds = {
            "run": True,
            "error": False,
            "pickup": False,
            "trip": False,
            "goose_tx": False,
            "ar_active": False,
            "bf_trip": False,
            "lockout_86": keep_lockout,
        }
        if not keep_lockout:
            self.last_trip_reason = ""
            self.last_trip_time_s = 0.0

    def to_dict(self) -> dict:
        return asdict(self)


def build_ieee9_ieds(network: NetworkData) -> list[SiprotecIED]:
    """Create 12 Siemens SIPROTEC 5 IEDs covering all IEEE 9-Bus transformers, lines, and load feeders."""
    common_lns = ["LLN0", "LPHD1", "MMXU1", "XCBR1", "CSWI1", "CILO1", "PTRC1", "RBRF1"]
    defs = [
        ("IED_T1", "7UT85", "Transformer Diff", "Bay T1 (15.75/220 kV)", "T1", "branch", "CB_T1", "10.16.1.11", "01:0C:CD:01:00:11", "0x0011", "800/1 A", "220 kV/100 V", ["87T", "50/51", "50BF", "86"], ["PDIF1", "PTOC1"], {"pickup_a": 800.0, "tms": 0.42, "iec_curve": "VI", "inst_pickup_a": 6500.0, "diff_pickup_pu": 0.30, "zone1_pct": 85.0, "zone2_pct": 120.0, "zone3_pct": 150.0, "zone1_t_s": 0.02, "zone2_t_s": 0.30, "zone3_t_s": 0.80, "ar_enabled": False, "ar_dead_time_s": 0.8, "bf_enabled": True, "bf_delay_s": 0.15, "interlock_enabled": True}),
        ("IED_T2", "7UT85", "Transformer Diff", "Bay T2 (18/220 kV)", "T2", "branch", "CB_T2", "10.16.1.12", "01:0C:CD:01:00:12", "0x0012", "800/1 A", "220 kV/100 V", ["87T", "50/51", "50BF", "86"], ["PDIF1", "PTOC1"], {"pickup_a": 700.0, "tms": 0.40, "iec_curve": "VI", "inst_pickup_a": 5500.0, "diff_pickup_pu": 0.30, "zone1_pct": 85.0, "zone2_pct": 120.0, "zone3_pct": 150.0, "zone1_t_s": 0.02, "zone2_t_s": 0.30, "zone3_t_s": 0.80, "ar_enabled": False, "ar_dead_time_s": 0.8, "bf_enabled": True, "bf_delay_s": 0.15, "interlock_enabled": True}),
        ("IED_T3", "7UT85", "Transformer Diff", "Bay T3 (11/220 kV)", "T3", "branch", "CB_T3", "10.16.1.13", "01:0C:CD:01:00:13", "0x0013", "600/1 A", "220 kV/100 V", ["87T", "50/51", "50BF", "86"], ["PDIF1", "PTOC1"], {"pickup_a": 550.0, "tms": 0.38, "iec_curve": "VI", "inst_pickup_a": 4500.0, "diff_pickup_pu": 0.30, "zone1_pct": 85.0, "zone2_pct": 120.0, "zone3_pct": 150.0, "zone1_t_s": 0.02, "zone2_t_s": 0.30, "zone3_t_s": 0.80, "ar_enabled": False, "ar_dead_time_s": 0.8, "bf_enabled": True, "bf_delay_s": 0.15, "interlock_enabled": True}),
        ("IED_L45", "7SA87", "Distance Line", "Bay L4-5 (220 kV)", "L4-5", "branch", "CB_L45", "10.16.1.21", "01:0C:CD:01:00:21", "0x0021", "800/1 A", "220 kV/100 V", ["21", "67/50/51", "79", "50BF", "86"], ["PDIS1", "PTOC1", "PIOC1", "RREC1"], {"pickup_a": 750.0, "tms": 0.25, "iec_curve": "SI", "inst_pickup_a": 6000.0, "diff_pickup_pu": 0.0, "zone1_pct": 80.0, "zone2_pct": 120.0, "zone3_pct": 160.0, "zone1_t_s": 0.02, "zone2_t_s": 0.35, "zone3_t_s": 0.90, "ar_enabled": True, "ar_dead_time_s": 0.8, "bf_enabled": True, "bf_delay_s": 0.15, "interlock_enabled": True}),
        ("IED_L46", "7SA87", "Distance Line", "Bay L4-6 (220 kV)", "L4-6", "branch", "CB_L46", "10.16.1.22", "01:0C:CD:01:00:22", "0x0022", "800/1 A", "220 kV/100 V", ["21", "67/50/51", "79", "50BF", "86"], ["PDIS1", "PTOC1", "PIOC1", "RREC1"], {"pickup_a": 750.0, "tms": 0.25, "iec_curve": "SI", "inst_pickup_a": 6000.0, "diff_pickup_pu": 0.0, "zone1_pct": 80.0, "zone2_pct": 120.0, "zone3_pct": 160.0, "zone1_t_s": 0.02, "zone2_t_s": 0.35, "zone3_t_s": 0.90, "ar_enabled": True, "ar_dead_time_s": 0.8, "bf_enabled": True, "bf_delay_s": 0.15, "interlock_enabled": True}),
        ("IED_L57", "7SL87", "Line Diff + Dist", "Bay L5-7 (220 kV)", "L5-7", "branch", "CB_L57", "10.16.1.23", "01:0C:CD:01:00:23", "0x0023", "800/1 A", "220 kV/100 V", ["87L", "21", "50/51", "79", "50BF"], ["PDIF1", "PDIS1", "PTOC1", "RREC1"], {"pickup_a": 750.0, "tms": 0.25, "iec_curve": "SI", "inst_pickup_a": 6000.0, "diff_pickup_pu": 0.25, "zone1_pct": 80.0, "zone2_pct": 120.0, "zone3_pct": 160.0, "zone1_t_s": 0.018, "zone2_t_s": 0.35, "zone3_t_s": 0.90, "ar_enabled": True, "ar_dead_time_s": 0.8, "bf_enabled": True, "bf_delay_s": 0.15, "interlock_enabled": True}),
        ("IED_L69", "7SL87", "Line Diff + Dist", "Bay L6-9 (220 kV)", "L6-9", "branch", "CB_L69", "10.16.1.24", "01:0C:CD:01:00:24", "0x0024", "800/1 A", "220 kV/100 V", ["87L", "21", "50/51", "79", "50BF"], ["PDIF1", "PDIS1", "PTOC1", "RREC1"], {"pickup_a": 750.0, "tms": 0.25, "iec_curve": "SI", "inst_pickup_a": 6000.0, "diff_pickup_pu": 0.25, "zone1_pct": 80.0, "zone2_pct": 120.0, "zone3_pct": 160.0, "zone1_t_s": 0.018, "zone2_t_s": 0.35, "zone3_t_s": 0.90, "ar_enabled": True, "ar_dead_time_s": 0.8, "bf_enabled": True, "bf_delay_s": 0.15, "interlock_enabled": True}),
        ("IED_L78", "7SA87", "Distance Line", "Bay L7-8 (220 kV)", "L7-8", "branch", "CB_L78", "10.16.1.25", "01:0C:CD:01:00:25", "0x0025", "800/1 A", "220 kV/100 V", ["21", "67/50/51", "79", "50BF", "86"], ["PDIS1", "PTOC1", "PIOC1", "RREC1"], {"pickup_a": 750.0, "tms": 0.25, "iec_curve": "SI", "inst_pickup_a": 6000.0, "diff_pickup_pu": 0.0, "zone1_pct": 80.0, "zone2_pct": 120.0, "zone3_pct": 160.0, "zone1_t_s": 0.02, "zone2_t_s": 0.35, "zone3_t_s": 0.90, "ar_enabled": True, "ar_dead_time_s": 0.8, "bf_enabled": True, "bf_delay_s": 0.15, "interlock_enabled": True}),
        ("IED_L89", "7SA87", "Distance Line", "Bay L8-9 (220 kV)", "L8-9", "branch", "CB_L89", "10.16.1.26", "01:0C:CD:01:00:26", "0x0026", "800/1 A", "220 kV/100 V", ["21", "67/50/51", "79", "50BF", "86"], ["PDIS1", "PTOC1", "PIOC1", "RREC1"], {"pickup_a": 750.0, "tms": 0.25, "iec_curve": "SI", "inst_pickup_a": 6000.0, "diff_pickup_pu": 0.0, "zone1_pct": 80.0, "zone2_pct": 120.0, "zone3_pct": 160.0, "zone1_t_s": 0.02, "zone2_t_s": 0.35, "zone3_t_s": 0.90, "ar_enabled": True, "ar_dead_time_s": 0.8, "bf_enabled": True, "bf_delay_s": 0.15, "interlock_enabled": True}),
        ("IED_F5", "7SJ85", "Feeder Overcurrent", "SS-5 Feeder A", "5", "bus", "CB_F5", "10.16.1.31", "01:0C:CD:01:00:31", "0x0031", "600/1 A", "220 kV/100 V", ["50/51", "50N/51N", "79", "50BF"], ["PTOC1", "PIOC1", "RREC1"], {"pickup_a": 450.0, "tms": 0.12, "iec_curve": "SI", "inst_pickup_a": 3500.0, "diff_pickup_pu": 0.0, "zone1_pct": 0.0, "zone2_pct": 0.0, "zone3_pct": 0.0, "zone1_t_s": 0.0, "zone2_t_s": 0.0, "zone3_t_s": 0.0, "ar_enabled": True, "ar_dead_time_s": 0.6, "bf_enabled": True, "bf_delay_s": 0.15, "interlock_enabled": True}),
        ("IED_F6", "7SJ85", "Feeder Overcurrent", "SS-6 Feeder B", "6", "bus", "CB_F6", "10.16.1.32", "01:0C:CD:01:00:32", "0x0032", "400/1 A", "220 kV/100 V", ["50/51", "50N/51N", "79", "50BF"], ["PTOC1", "PIOC1", "RREC1"], {"pickup_a": 360.0, "tms": 0.12, "iec_curve": "SI", "inst_pickup_a": 3000.0, "diff_pickup_pu": 0.0, "zone1_pct": 0.0, "zone2_pct": 0.0, "zone3_pct": 0.0, "zone1_t_s": 0.0, "zone2_t_s": 0.0, "zone3_t_s": 0.0, "ar_enabled": True, "ar_dead_time_s": 0.6, "bf_enabled": True, "bf_delay_s": 0.15, "interlock_enabled": True}),
        ("IED_F8", "7SJ85", "Feeder Overcurrent", "SS-8 Feeder C", "8", "bus", "CB_F8", "10.16.1.33", "01:0C:CD:01:00:33", "0x0033", "400/1 A", "220 kV/100 V", ["50/51", "50N/51N", "79", "50BF"], ["PTOC1", "PIOC1", "RREC1"], {"pickup_a": 380.0, "tms": 0.12, "iec_curve": "SI", "inst_pickup_a": 3200.0, "diff_pickup_pu": 0.0, "zone1_pct": 0.0, "zone2_pct": 0.0, "zone3_pct": 0.0, "zone1_t_s": 0.0, "zone2_t_s": 0.0, "zone3_t_s": 0.0, "ar_enabled": True, "ar_dead_time_s": 0.6, "bf_enabled": True, "bf_delay_s": 0.15, "interlock_enabled": True}),
    ]
    return [
        SiprotecIED(
            ied_id=d[0], model=d[1], role=d[2], bay_name=d[3],
            protected_element_id=d[4], protected_element_type=d[5], breaker_id=d[6],
            ip_address=d[7], goose_mac=d[8], goose_appid=d[9], ct_ratio=d[10], vt_ratio=d[11],
            functions=d[12], logical_nodes=common_lns + d[13], settings=d[14],
        )
        for d in defs
    ]


def build_ieee33_ieds(network: NetworkData) -> list[SiprotecIED]:
    """Create 7 SIPROTEC 5 7SJ85 IEDs for IEEE 33-Bus feeder protection and FLISR automation."""
    base_lns = ["LLN0", "LPHD1", "MMXU1", "XCBR1", "CSWI1", "CILO1", "PTOC1", "PIOC1", "RREC1", "PTRC1", "RBRF1"]
    defs = [
        ("IED_M1_2", "7SJ85", "Main Incomer", "SUB-1 Incomer (B1-2)", "B1-2", "branch", "CB_B1_2", "10.33.1.11", "01:0C:CD:01:01:11", "0x0111", "400/1 A", "12.66 kV/100 V", ["50/51", "50N/51N", "79", "50BF"], {"pickup_a": 320.0, "tms": 0.36, "iec_curve": "VI", "inst_pickup_a": 2800.0, "diff_pickup_pu": 0.0, "zone1_pct": 0.0, "zone2_pct": 0.0, "zone3_pct": 0.0, "zone1_t_s": 0.0, "zone2_t_s": 0.0, "zone3_t_s": 0.0, "ar_enabled": True, "ar_dead_time_s": 0.6, "bf_enabled": True, "bf_delay_s": 0.18, "interlock_enabled": True}),
        ("IED_M2_3", "7SJ85", "Trunk Section", "Trunk Bay (B2-3)", "B2-3", "branch", "CB_B2_3", "10.33.1.12", "01:0C:CD:01:01:12", "0x0112", "300/1 A", "12.66 kV/100 V", ["50/51", "79", "50BF"], {"pickup_a": 240.0, "tms": 0.22, "iec_curve": "SI", "inst_pickup_a": 2200.0, "diff_pickup_pu": 0.0, "zone1_pct": 0.0, "zone2_pct": 0.0, "zone3_pct": 0.0, "zone1_t_s": 0.0, "zone2_t_s": 0.0, "zone3_t_s": 0.0, "ar_enabled": True, "ar_dead_time_s": 0.6, "bf_enabled": True, "bf_delay_s": 0.18, "interlock_enabled": True}),
        ("IED_M6_7", "7SJ85", "Feeder Recloser", "Recloser Bay (B6-7)", "B6-7", "branch", "CB_B6_7", "10.33.1.13", "01:0C:CD:01:01:13", "0x0113", "200/1 A", "12.66 kV/100 V", ["50/51", "79", "FLISR"], {"pickup_a": 160.0, "tms": 0.10, "iec_curve": "SI", "inst_pickup_a": 1400.0, "diff_pickup_pu": 0.0, "zone1_pct": 0.0, "zone2_pct": 0.0, "zone3_pct": 0.0, "zone1_t_s": 0.0, "zone2_t_s": 0.0, "zone3_t_s": 0.0, "ar_enabled": True, "ar_dead_time_s": 0.5, "bf_enabled": True, "bf_delay_s": 0.18, "interlock_enabled": True}),
        ("IED_LAT19", "7SJ85", "Lateral Feeder", "Lateral 19 (B2-19)", "B2-19", "branch", "CB_B2_19", "10.33.1.14", "01:0C:CD:01:01:14", "0x0114", "150/1 A", "12.66 kV/100 V", ["50/51", "79"], {"pickup_a": 120.0, "tms": 0.10, "iec_curve": "SI", "inst_pickup_a": 1200.0, "diff_pickup_pu": 0.0, "zone1_pct": 0.0, "zone2_pct": 0.0, "zone3_pct": 0.0, "zone1_t_s": 0.0, "zone2_t_s": 0.0, "zone3_t_s": 0.0, "ar_enabled": True, "ar_dead_time_s": 0.5, "bf_enabled": True, "bf_delay_s": 0.18, "interlock_enabled": True}),
        ("IED_LAT23", "7SJ85", "Lateral Feeder", "Lateral 23 (B3-23)", "B3-23", "branch", "CB_B3_23", "10.33.1.15", "01:0C:CD:01:01:15", "0x0115", "150/1 A", "12.66 kV/100 V", ["50/51", "79"], {"pickup_a": 130.0, "tms": 0.10, "iec_curve": "SI", "inst_pickup_a": 1200.0, "diff_pickup_pu": 0.0, "zone1_pct": 0.0, "zone2_pct": 0.0, "zone3_pct": 0.0, "zone1_t_s": 0.0, "zone2_t_s": 0.0, "zone3_t_s": 0.0, "ar_enabled": True, "ar_dead_time_s": 0.5, "bf_enabled": True, "bf_delay_s": 0.18, "interlock_enabled": True}),
        ("IED_LAT26", "7SJ85", "Lateral Feeder", "Lateral 26 (B6-26)", "B6-26", "branch", "CB_B6_26", "10.33.1.16", "01:0C:CD:01:01:16", "0x0116", "200/1 A", "12.66 kV/100 V", ["50/51", "79"], {"pickup_a": 150.0, "tms": 0.10, "iec_curve": "SI", "inst_pickup_a": 1300.0, "diff_pickup_pu": 0.0, "zone1_pct": 0.0, "zone2_pct": 0.0, "zone3_pct": 0.0, "zone1_t_s": 0.0, "zone2_t_s": 0.0, "zone3_t_s": 0.0, "ar_enabled": True, "ar_dead_time_s": 0.5, "bf_enabled": True, "bf_delay_s": 0.18, "interlock_enabled": True}),
        ("IED_FLISR_TIE", "7SJ85", "FLISR Controller", "Tie-Switch Group TS1-TS5", "TS1", "branch", "CB_TS1", "10.33.1.20", "01:0C:CD:01:01:20", "0x0120", "200/1 A", "12.66 kV/100 V", ["FLISR", "25", "CILO", "GOOSE"], {"pickup_a": 200.0, "tms": 0.25, "iec_curve": "SI", "inst_pickup_a": 1600.0, "diff_pickup_pu": 0.0, "zone1_pct": 0.0, "zone2_pct": 0.0, "zone3_pct": 0.0, "zone1_t_s": 0.0, "zone2_t_s": 0.0, "zone3_t_s": 0.0, "ar_enabled": False, "ar_dead_time_s": 1.0, "bf_enabled": False, "bf_delay_s": 0.2, "interlock_enabled": True}),
    ]
    return [
        SiprotecIED(
            ied_id=d[0], model=d[1], role=d[2], bay_name=d[3],
            protected_element_id=d[4], protected_element_type=d[5], breaker_id=d[6],
            ip_address=d[7], goose_mac=d[8], goose_appid=d[9], ct_ratio=d[10], vt_ratio=d[11],
            functions=d[12], logical_nodes=base_lns, settings=d[13],
        )
        for d in defs
    ]


def build_ieds_for_network(network: NetworkData) -> list[SiprotecIED]:
    if network.network_id == "ieee9_iec":
        return build_ieee9_ieds(network)
    return build_ieee33_ieds(network)


def _is_fn_enabled(ied: SiprotecIED, fn: str) -> bool:
    return fn in ied.functions and bool(ied.function_states.get(fn, True))


def _is_oc_enabled(ied: SiprotecIED) -> bool:
    oc_fns = [f for f in ied.functions if "50/51" in f or "50N/51N" in f]
    if not oc_fns:
        return True
    return any(bool(ied.function_states.get(f, True)) for f in oc_fns)


def evaluate_secondary_injection(
    ied: SiprotecIED,
    test_current_a: float,
    fault_type: str = "3PH",
    distance_pct: float = 35.0,
) -> dict[str, Any]:
    """Evaluate a SIPROTEC 5 relay against a secondary-injection test bench fault."""
    s = ied.settings
    i_a = max(0.0, float(test_current_a))
    i_ka = round(i_a / 1000.0, 3)
    pickup_a = float(s.get("pickup_a", 500.0))
    inst_pickup_a = float(s.get("inst_pickup_a", 0.0))
    tms = float(s.get("tms", 0.25))
    curve = str(s.get("iec_curve", "SI"))
    diff_pickup_pu = float(s.get("diff_pickup_pu", 0.0))

    candidates: list[dict[str, Any]] = []
    any_pickup = False

    # 1. Differential protection (87T / 87L)
    has_87l = _is_fn_enabled(ied, "87L")
    has_87t = _is_fn_enabled(ied, "87T")
    if (has_87l or has_87t) and diff_pickup_pu > 0.0:
        diff_thresh_a = max(1.0, pickup_a * diff_pickup_pu)
        if i_a >= diff_thresh_a:
            any_pickup = True
            fn_label = "87L" if has_87l else "87T"
            t_ms = 18.0 if has_87l else 20.0
            i_diff_pu = i_a / max(pickup_a, 1.0)
            candidates.append({
                "operated_function": fn_label,
                "logical_node": "PDIF1.Op",
                "trip_time_ms": t_ms,
                "detail": f"{fn_label} Differential trip ({fault_type}, Idiff={i_diff_pu:.2f} pu >= {diff_pickup_pu:.2f} pu)",
            })

    # 2. Distance protection (21 - Zones 1 / 2 / 3)
    if _is_fn_enabled(ied, "21") and float(s.get("zone1_pct", 0.0)) > 0.0:
        if i_a >= pickup_a:
            any_pickup = True
            if distance_pct <= float(s.get("zone1_pct", 80.0)):
                candidates.append({
                    "operated_function": "21 (Zone 1)",
                    "logical_node": "PDIS1.Op",
                    "trip_time_ms": round(float(s.get("zone1_t_s", 0.02)) * 1000.0, 1),
                    "detail": f"Distance Zone 1 ({fault_type}, d={distance_pct:.1f}% <= {s['zone1_pct']:.0f}%)",
                })
            elif distance_pct <= float(s.get("zone2_pct", 120.0)):
                candidates.append({
                    "operated_function": "21 (Zone 2)",
                    "logical_node": "PDIS1.Op",
                    "trip_time_ms": round(float(s.get("zone2_t_s", 0.35)) * 1000.0, 1),
                    "detail": f"Distance Zone 2 ({fault_type}, d={distance_pct:.1f}% <= {s['zone2_pct']:.0f}%)",
                })
            elif distance_pct <= float(s.get("zone3_pct", 160.0)):
                candidates.append({
                    "operated_function": "21 (Zone 3)",
                    "logical_node": "PDIS1.Op",
                    "trip_time_ms": round(float(s.get("zone3_t_s", 0.90)) * 1000.0, 1),
                    "detail": f"Distance Zone 3 backup ({fault_type}, d={distance_pct:.1f}% <= {s['zone3_pct']:.0f}%)",
                })

    # 3. Overcurrent protection (50 / 51)
    oc_fns = [f for f in ied.functions if "50/51" in f or "50N/51N" in f]
    oc_enabled = any(bool(ied.function_states.get(f, True)) for f in oc_fns)
    if oc_enabled:
        if inst_pickup_a > 0.0 and i_a >= inst_pickup_a:
            any_pickup = True
            candidates.append({
                "operated_function": "50 (Inst OC)",
                "logical_node": "PIOC1.Op",
                "trip_time_ms": 30.0,
                "detail": f"Instantaneous OC 50 ({fault_type}, {i_a:.0f} A >= {inst_pickup_a:.0f} A)",
            })
        elif i_a > pickup_a * 1.02:
            any_pickup = True
            t_op = iec_60255_idmt_time(i_a, pickup_a, tms, curve)
            if t_op < 900.0:
                candidates.append({
                    "operated_function": f"51 ({curve})",
                    "logical_node": "PTOC1.Op",
                    "trip_time_ms": round(t_op * 1000.0, 1),
                    "detail": f"IDMT 51 {curve} (TMS={tms}, {i_a:.0f} A / I>={pickup_a:.0f} A -> {t_op*1000:.1f} ms)",
                })
        elif i_a >= pickup_a:
            any_pickup = True

    if candidates:
        candidates.sort(key=lambda c: c["trip_time_ms"])
        best = candidates[0]
        return {
            "pickup": True,
            "tripped": True,
            "operated_function": best["operated_function"],
            "logical_node": best["logical_node"],
            "trip_time_ms": best["trip_time_ms"],
            "fault_current_ka": i_ka,
            "detail": best["detail"],
        }

    return {
        "pickup": any_pickup,
        "tripped": False,
        "operated_function": "NONE",
        "logical_node": "NONE",
        "trip_time_ms": 0.0,
        "fault_current_ka": i_ka,
        "detail": (
            f"Pickup active at {i_a:.0f} A (no trip element operated)"
            if any_pickup
            else f"No pickup ({i_a:.0f} A below enabled protection thresholds)"
        ),
    }


def evaluate_protection(
    ieds: list[SiprotecIED],
    fault_result: dict,
    network: NetworkData,
) -> list[dict]:
    """Evaluate all SIPROTEC 5 IEDs against a computed fault and return sorted trip decisions."""
    target_type = fault_result["target_type"]
    target_id = str(fault_result["target_id"])
    branch_i = fault_result.get("branch_currents_ka", {})
    app_z = fault_result.get("apparent_z_pct", {})
    decisions: list[dict] = []

    for ied in ieds:
        if ied.operating_mode == "BLOCKED":
            continue
        cb = network.breakers.get(ied.breaker_id)
        if not cb or not cb.is_closed:
            continue
        s = ied.settings

        # Direct element match
        is_direct_match = (ied.protected_element_type == target_type and ied.protected_element_id == target_id)

        if target_type == "branch" and ied.protected_element_type == "branch":
            i_ka = branch_i.get(ied.protected_element_id, 0.0)
            i_a = i_ka * 1000.0
            dist_pct = app_z.get(ied.protected_element_id, 999.0)

            # Differential protection (87T / 87L)
            has_87l = _is_fn_enabled(ied, "87L")
            has_87t = _is_fn_enabled(ied, "87T")
            if is_direct_match and (has_87t or has_87l):
                decisions.append({
                    "ied_id": ied.ied_id, "model": ied.model, "breaker_id": ied.breaker_id,
                    "trip_time_s": 0.018 if has_87l else 0.020,
                    "ansi_function": "87L" if has_87l else "87T",
                    "logical_node": "PDIF1.Op",
                    "measured_current_ka": round(i_ka, 3),
                    "detail": f"Differential fault detected inside {ied.protected_element_id}",
                })
                continue

            # Distance protection (21 - Zones 1 / 2 / 3)
            if _is_fn_enabled(ied, "21") and is_direct_match:
                if dist_pct <= s["zone1_pct"]:
                    decisions.append({
                        "ied_id": ied.ied_id, "model": ied.model, "breaker_id": ied.breaker_id,
                        "trip_time_s": s["zone1_t_s"], "ansi_function": "21 (Zone 1)",
                        "logical_node": "PDIS1.Op", "measured_current_ka": round(i_ka, 3),
                        "detail": f"Distance Zone 1 ({dist_pct:.1f}% <= {s['zone1_pct']:.0f}%)",
                    })
                elif dist_pct <= s["zone2_pct"]:
                    decisions.append({
                        "ied_id": ied.ied_id, "model": ied.model, "breaker_id": ied.breaker_id,
                        "trip_time_s": s["zone2_t_s"], "ansi_function": "21 (Zone 2)",
                        "logical_node": "PDIS1.Op", "measured_current_ka": round(i_ka, 3),
                        "detail": f"Distance Zone 2 ({dist_pct:.1f}% <= {s['zone2_pct']:.0f}%)",
                    })
                else:
                    decisions.append({
                        "ied_id": ied.ied_id, "model": ied.model, "breaker_id": ied.breaker_id,
                        "trip_time_s": s["zone3_t_s"], "ansi_function": "21 (Zone 3)",
                        "logical_node": "PDIS1.Op", "measured_current_ka": round(i_ka, 3),
                        "detail": f"Distance Zone 3 backup ({dist_pct:.1f}%)",
                    })
                continue

            # Overcurrent protection (50 / 51)
            if _is_oc_enabled(ied) and (is_direct_match or (i_a > s["pickup_a"] and network.network_id == "ieee33_iec")):
                if i_a >= s["inst_pickup_a"] and s["inst_pickup_a"] > 0:
                    decisions.append({
                        "ied_id": ied.ied_id, "model": ied.model, "breaker_id": ied.breaker_id,
                        "trip_time_s": 0.03, "ansi_function": "50 (Inst OC)",
                        "logical_node": "PIOC1.Op", "measured_current_ka": round(i_ka, 3),
                        "detail": f"Instantaneous OC {i_a:.0f} A >= {s['inst_pickup_a']:.0f} A",
                    })
                elif i_a > s["pickup_a"]:
                    t_op = iec_60255_idmt_time(i_a, s["pickup_a"], s["tms"], s["iec_curve"])
                    decisions.append({
                        "ied_id": ied.ied_id, "model": ied.model, "breaker_id": ied.breaker_id,
                        "trip_time_s": round(t_op, 3), "ansi_function": f"51 ({s['iec_curve']})",
                        "logical_node": "PTOC1.Op", "measured_current_ka": round(i_ka, 3),
                        "detail": f"IDMT {s['iec_curve']} TMS={s['tms']} at {i_a:.0f} A",
                    })

        elif target_type == "bus" and is_direct_match and _is_oc_enabled(ied):
            i_ka = fault_result.get("fault_current_ka", 0.0)
            i_a = i_ka * 1000.0
            if i_a >= s["inst_pickup_a"] and s["inst_pickup_a"] > 0:
                decisions.append({
                    "ied_id": ied.ied_id, "model": ied.model, "breaker_id": ied.breaker_id,
                    "trip_time_s": 0.03, "ansi_function": "50 (Inst OC)",
                    "logical_node": "PIOC1.Op", "measured_current_ka": round(i_ka, 3),
                    "detail": f"Bus feeder fault {i_a:.0f} A >= {s['inst_pickup_a']:.0f} A",
                })
            else:
                t_op = iec_60255_idmt_time(i_a, s["pickup_a"], s["tms"], s["iec_curve"])
                decisions.append({
                    "ied_id": ied.ied_id, "model": ied.model, "breaker_id": ied.breaker_id,
                    "trip_time_s": round(t_op, 3), "ansi_function": f"51 ({s['iec_curve']})",
                    "logical_node": "PTOC1.Op", "measured_current_ka": round(i_ka, 3),
                    "detail": f"Bus feeder IDMT {s['iec_curve']} at {i_a:.0f} A",
                })

    # Fallback for IEEE 33-Bus lateral/downstream branch without dedicated IED: nearest upstream recloser/section
    if not decisions and target_type == "branch" and network.network_id == "ieee33_iec":
        i_ka = fault_result.get("fault_current_ka", 0.0)
        br = network.branches.get(target_id)
        target_from = br.from_bus if br else 1
        # Choose deepest upstream closed breaker IED
        preferred = "IED_M6_7" if (7 <= target_from <= 18) else ("IED_LAT26" if target_from >= 26 else ("IED_LAT23" if 23 <= target_from <= 25 else ("IED_LAT19" if 19 <= target_from <= 22 else "IED_M2_3")))
        chosen = next((x for x in ieds if x.ied_id == preferred and x.operating_mode != "BLOCKED" and network.breakers[x.breaker_id].is_closed), None)
        if chosen is None:
            chosen = next((x for x in ieds if x.ied_id == "IED_M1_2" and x.operating_mode != "BLOCKED" and network.breakers[x.breaker_id].is_closed), None)
        if chosen:
            t_op = iec_60255_idmt_time(i_ka * 1000.0, chosen.settings["pickup_a"], chosen.settings["tms"], chosen.settings["iec_curve"])
            decisions.append({
                "ied_id": chosen.ied_id, "model": chosen.model, "breaker_id": chosen.breaker_id,
                "trip_time_s": round(max(0.04, t_op), 3), "ansi_function": f"51 ({chosen.settings['iec_curve']})",
                "logical_node": "PTOC1.Op", "measured_current_ka": round(i_ka, 3),
                "detail": f"Upstream section protection for {target_id}",
            })

    # Fallback for unmonitored bus fault: trip connected incoming breaker(s)
    if not decisions and target_type == "bus":
        target_bus = int(target_id)
        i_ka = fault_result.get("fault_current_ka", 0.0)
        for ied in ieds:
            if ied.operating_mode == "BLOCKED":
                continue
            cb = network.breakers.get(ied.breaker_id)
            if not cb or not cb.is_closed:
                continue
            br = network.branches.get(cb.branch_id) if cb.branch_id else None
            if br and target_bus in (br.from_bus, br.to_bus):
                decisions.append({
                    "ied_id": ied.ied_id, "model": ied.model, "breaker_id": ied.breaker_id,
                    "trip_time_s": 0.12, "ansi_function": "21/50B (Bus Backup)",
                    "logical_node": "PTOC1.Op", "measured_current_ka": round(i_ka, 3),
                    "detail": f"Busbar fault clearance at Bus {target_bus}",
                })

    decisions.sort(key=lambda x: x["trip_time_s"])
    return decisions
