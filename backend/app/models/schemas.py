from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field

ZipPresetType = Literal[
    "constant_pq",
    "residential",
    "industrial",
    "commercial",
    "constant_z",
    "mixed",
    "per_bus",
]
LoadProfileType = Literal["mixed", "residential", "industrial", "commercial"]
LoadClassType = Literal["mixed", "industrial", "residential", "commercial"]
FaultType = Literal["3PH", "SLG", "LL", "LLG"]


class NetworkSelectRequest(BaseModel):
    network_id: Literal["ieee9_iec", "ieee33_iec"]


class PowerFlowRequest(BaseModel):
    algorithm: Literal["nr", "mnr", "fdlf", "bfs"] = "nr"
    zip_preset: ZipPresetType = "constant_pq"
    tol: float = Field(default=1e-6, ge=1e-10, le=1e-2)
    max_iter: int = Field(default=40, ge=5, le=200)
    enforce_q_limits: bool = True
    oltc_enabled: bool = True


class PowerFlowCompareRequest(BaseModel):
    zip_preset: ZipPresetType = "constant_pq"


class PlaybackControlRequest(BaseModel):
    playing: bool | None = None
    hour: int | None = Field(default=None, ge=0, le=23)
    profile: LoadProfileType | None = None
    load_scale: float | None = Field(default=None, ge=0.2, le=2.0)
    zip_preset: ZipPresetType | None = None


class BusLoadUpdateRequest(BaseModel):
    bus_id: int
    p_load_mw: float = Field(ge=0.0, le=500.0)
    q_load_mvar: float = Field(ge=-200.0, le=300.0)


class BusConfigUpdateRequest(BaseModel):
    bus_id: int
    load_class: LoadClassType | None = None
    shunt_enabled: bool | None = None
    shunt_rated_mvar: float | None = Field(default=None, ge=0.0, le=200.0)


class BreakerCommandRequest(BaseModel):
    breaker_id: str
    action: Literal["OPEN", "CLOSE", "RESET_LOCKOUT", "TOGGLE_EARTHING", "TOGGLE_STUCK"]


class SboBreakerRequest(BaseModel):
    breaker_id: str
    action: Literal["OPEN", "CLOSE"]
    phase: Literal["SELECT", "OPERATE", "CANCEL"]
    bypass_sync: bool = False


class FaultInjectionRequest(BaseModel):
    target_type: Literal["bus", "branch"] = "branch"
    target_id: str
    fault_type: FaultType = "3PH"
    distance_pct: float = Field(default=50.0, ge=5.0, le=95.0)
    rf_ohm: float = Field(default=0.0, ge=0.0, le=100.0)
    permanent: bool = False
    enable_flisr: bool = True


class AlarmAckRequest(BaseModel):
    alarm_id: str | None = None  # None => acknowledge all


class IedSettingsUpdateRequest(BaseModel):
    settings: dict[str, Any]


class IedCommandRequest(BaseModel):
    command: Literal[
        "SET_AUTHORITY",
        "SET_MODE",
        "SWITCH_GROUP",
        "TOGGLE_FUNCTION",
        "RESET_LEDS",
        "RESET_86",
        "LED_TEST",
        "LOCAL_BREAKER",
        "MANUAL_TRIP_TEST",
        "TOGGLE_EARTHING",
    ]
    params: dict[str, Any] = Field(default_factory=dict)


class IedInjectTestRequest(BaseModel):
    test_current_a: float = Field(ge=0.0, le=50000.0)
    fault_type: FaultType = "3PH"
    distance_pct: float = Field(default=35.0, ge=5.0, le=180.0)
    apply_to_grid: bool = False


class N1ContingencyRequest(BaseModel):
    zip_preset: ZipPresetType = "constant_pq"


class QstsRequest(BaseModel):
    profile_name: LoadProfileType = "mixed"
    zip_preset: ZipPresetType = "per_bus"
    auto_cap_control: bool = False


class PvCurveRequest(BaseModel):
    target_bus_id: int | None = None
    zip_preset: ZipPresetType = "constant_pq"


class ReconfigureRequest(BaseModel):
    apply: bool = False


class ScenarioRunRequest(BaseModel):
    scenario_id: str
