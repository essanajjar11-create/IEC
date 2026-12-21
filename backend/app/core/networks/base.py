from __future__ import annotations

from copy import deepcopy
from dataclasses import asdict, dataclass, field
from typing import Literal

BusType = Literal["SLACK", "PV", "PQ"]
BreakerStatus = Literal["CLOSED", "OPEN", "TRIPPED", "LOCKOUT"]


@dataclass
class Bus:
    bus_id: int
    name: str
    bus_type: BusType
    v_base_kv: float
    p_load_mw: float = 0.0
    q_load_mvar: float = 0.0
    v_set_pu: float = 1.0
    v_min_pu: float = 0.95
    v_max_pu: float = 1.05
    x: float = 0.0
    y: float = 0.0
    zone: str = "HV"
    source_skq_mva: float | None = None
    source_xr_ratio: float | None = None
    load_class: str = "mixed"
    shunt_rated_mvar: float = 0.0
    shunt_enabled: bool = False
    base_p_load_mw: float = field(init=False)
    base_q_load_mvar: float = field(init=False)

    def __post_init__(self) -> None:
        self.base_p_load_mw = self.p_load_mw
        self.base_q_load_mvar = self.q_load_mvar

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class Generator:
    gen_id: str
    bus_id: int
    name: str
    p_gen_mw: float = 0.0
    q_gen_mvar: float = 0.0
    q_min_mvar: float = -100.0
    q_max_mvar: float = 300.0
    v_set_pu: float = 1.0
    s_rated_mva: float = 200.0
    xd_pp_pu: float = 0.1
    r_g_pu: float = 0.005
    x2_pu: float = 0.1
    x0_pu: float = 0.05
    pf: float = 0.85

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class Branch:
    branch_id: str
    name: str
    from_bus: int
    to_bus: int
    r_pu: float
    x_pu: float
    b_pu: float = 0.0
    tap: float = 1.0
    is_transformer: bool = False
    is_tie_switch: bool = False
    rated_mva: float = 250.0
    uk_pct: float = 0.0
    vector_group: str = ""
    oltc: bool = False
    length_km: float = 0.0
    r0_pu: float = 0.0
    x0_pu: float = 0.0
    b0_pu: float = 0.0
    in_service: bool = True

    def __post_init__(self) -> None:
        if self.r0_pu == 0.0 and self.r_pu > 0.0:
            self.r0_pu = self.r_pu * (1.0 if self.is_transformer else 2.5)
        if self.x0_pu == 0.0 and self.x_pu > 0.0:
            self.x0_pu = self.x_pu * (1.0 if self.is_transformer else 3.0)

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class Breaker:
    breaker_id: str
    name: str
    branch_id: str | None = None
    bus_id: int | None = None
    is_load_feeder: bool = False
    is_tie_switch: bool = False
    status: BreakerStatus = "CLOSED"
    earthing_switch_closed: bool = False
    stuck_breaker: bool = False
    rated_kv: float = 220.0
    rated_ka: float = 40.0
    default_status: BreakerStatus = field(init=False)

    def __post_init__(self) -> None:
        self.default_status = self.status

    @property
    def is_closed(self) -> bool:
        return self.status == "CLOSED"

    def to_dict(self) -> dict:
        d = asdict(self)
        d["is_closed"] = self.is_closed
        return d


@dataclass
class NetworkData:
    network_id: str
    name: str
    description: str
    s_base_mva: float
    frequency_hz: float
    canvas_width: int
    canvas_height: int
    buses: dict[int, Bus]
    generators: dict[str, Generator]
    branches: dict[str, Branch]
    breakers: dict[str, Breaker]

    def clone(self) -> NetworkData:
        return deepcopy(self)

    def closed_branch_ids(self) -> set[str]:
        branch_open: set[str] = set()
        for cb in self.breakers.values():
            if cb.branch_id is not None and not cb.is_closed:
                branch_open.add(cb.branch_id)
        closed: set[str] = set()
        for br_id, br in self.branches.items():
            if not br.in_service:
                continue
            if br_id in branch_open:
                continue
            # Tie switches without an explicit breaker default to open
            if br.is_tie_switch and not any(cb.branch_id == br_id for cb in self.breakers.values()):
                continue
            closed.add(br_id)
        return closed

    def open_load_buses(self) -> set[int]:
        out: set[int] = set()
        for cb in self.breakers.values():
            if cb.is_load_feeder and cb.bus_id is not None and not cb.is_closed:
                out.add(cb.bus_id)
        return out

    def bus_nominal_kv(self, bus_id: int) -> float:
        return self.buses[bus_id].v_base_kv

    def to_topology_dict(self) -> dict:
        return {
            "network_id": self.network_id,
            "name": self.name,
            "description": self.description,
            "s_base_mva": self.s_base_mva,
            "frequency_hz": self.frequency_hz,
            "canvas_width": self.canvas_width,
            "canvas_height": self.canvas_height,
            "buses": [b.to_dict() for b in sorted(self.buses.values(), key=lambda x: x.bus_id)],
            "generators": [g.to_dict() for g in sorted(self.generators.values(), key=lambda x: x.bus_id)],
            "branches": [br.to_dict() for br in self.branches.values()],
            "breakers": [cb.to_dict() for cb in self.breakers.values()],
        }
