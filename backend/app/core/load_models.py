from __future__ import annotations

import math
from dataclasses import dataclass


@dataclass(frozen=True)
class ZipCoefficients:
    name: str
    label: str
    z: float
    i: float
    p: float


ZIP_PRESETS: dict[str, ZipCoefficients] = {
    "constant_pq": ZipCoefficients("constant_pq", "Constant Power (PQ)", 0.0, 0.0, 1.0),
    "residential": ZipCoefficients("residential", "Residential Mix", 0.35, 0.30, 0.35),
    "industrial": ZipCoefficients("industrial", "Industrial Heavy", 0.15, 0.15, 0.70),
    "commercial": ZipCoefficients("commercial", "Commercial / HVAC", 0.40, 0.30, 0.30),
    "mixed": ZipCoefficients("mixed", "Mixed Feeder", 0.30, 0.25, 0.45),
    "per_bus": ZipCoefficients("per_bus", "Per-Bus Class", 0.30, 0.25, 0.45),
    "constant_z": ZipCoefficients("constant_z", "Constant Impedance (Z)", 1.0, 0.0, 0.0),
}

# Realistic 24-hour load multipliers (00:00 .. 23:00)
LOAD_PROFILES_24H: dict[str, list[float]] = {
    "mixed": [
        0.62, 0.58, 0.56, 0.55, 0.58, 0.65,
        0.78, 0.88, 0.96, 1.00, 1.02, 1.00,
        0.95, 0.97, 1.01, 1.04, 1.08, 1.12,
        1.10, 1.05, 0.96, 0.86, 0.76, 0.68,
    ],
    "residential": [
        0.55, 0.48, 0.45, 0.44, 0.48, 0.60,
        0.75, 0.82, 0.72, 0.64, 0.62, 0.65,
        0.68, 0.66, 0.70, 0.78, 0.92, 1.10,
        1.18, 1.15, 1.04, 0.88, 0.72, 0.60,
    ],
    "industrial": [
        0.78, 0.76, 0.75, 0.75, 0.78, 0.85,
        0.94, 1.02, 1.08, 1.10, 1.10, 1.06,
        0.96, 1.05, 1.08, 1.06, 1.02, 0.95,
        0.88, 0.84, 0.82, 0.80, 0.79, 0.78,
    ],
    "commercial": [
        0.45, 0.42, 0.40, 0.40, 0.42, 0.48,
        0.62, 0.84, 0.98, 1.05, 1.08, 1.06,
        1.02, 1.06, 1.10, 1.08, 1.02, 0.90,
        0.76, 0.65, 0.58, 0.52, 0.48, 0.46,
    ],
}


def resolve_zip_coefficients(
    zip_preset: str = "constant_pq",
    bus_load_class: str | None = None,
) -> ZipCoefficients:
    """Resolve ZIP coefficients, delegating to each bus's load_class when zip_preset == 'per_bus'."""
    if zip_preset == "per_bus":
        cls_key = bus_load_class if (bus_load_class and bus_load_class != "per_bus") else "mixed"
        return ZIP_PRESETS.get(cls_key, ZIP_PRESETS["mixed"])
    return ZIP_PRESETS.get(zip_preset, ZIP_PRESETS["constant_pq"])


def compute_zip_load(
    p0: float,
    q0: float,
    v_pu: float,
    zip_preset: str = "constant_pq",
    bus_load_class: str | None = None,
) -> tuple[float, float, float, float]:
    """Return (P, Q, dP/dV, dQ/dV) in p.u. for a voltage-dependent ZIP load model."""
    c = resolve_zip_coefficients(zip_preset, bus_load_class)
    v = max(v_pu, 0.0)
    mult = c.z * v * v + c.i * v + c.p
    dmult_dv = 2.0 * c.z * v + c.i
    return p0 * mult, q0 * mult, p0 * dmult_dv, q0 * dmult_dv


def compute_power_factor(p_mw: float, q_mvar: float) -> float:
    """Return power factor cos(phi) in [0.0, 1.0] for active/reactive power (P, Q)."""
    s_mva = math.hypot(p_mw, q_mvar)
    if s_mva < 1e-9:
        return 1.0
    return min(1.0, max(0.0, abs(p_mw) / s_mva))


def get_load_multiplier(profile_name: str, hour: int) -> float:
    profile = LOAD_PROFILES_24H.get(profile_name, LOAD_PROFILES_24H["mixed"])
    return profile[hour % 24]
