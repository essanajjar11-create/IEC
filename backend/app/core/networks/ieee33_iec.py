from __future__ import annotations

from app.core.networks.base import Branch, Breaker, Bus, Generator, NetworkData


def build_ieee33_iec() -> NetworkData:
    """Build exact Baran & Wu (1989) IEEE 33-Bus radial distribution system (12.66 kV, 50 Hz).

    Total base load: 3715 kW + j2300 kvar.
    Expected losses (all tie switches open): ~202.68 kW.
    Expected minimum voltage (Bus 18): ~0.9131 p.u.
    """
    s_base_mva = 10.0
    v_base_kv = 12.66
    z_base_ohm = (v_base_kv ** 2) / s_base_mva  # 16.02756 ohm

    # (bus_id, p_load_kw, q_load_kvar, x, y)
    raw_buses = [
        (1, 0, 0, 86, 390),
        (2, 100, 60, 170, 390),
        (3, 90, 40, 244, 390),
        (4, 120, 80, 318, 390),
        (5, 60, 30, 392, 390),
        (6, 60, 20, 466, 390),
        (7, 200, 100, 540, 390),
        (8, 200, 100, 614, 390),
        (9, 60, 20, 688, 390),
        (10, 60, 20, 762, 390),
        (11, 45, 30, 836, 390),
        (12, 60, 35, 910, 390),
        (13, 60, 35, 984, 390),
        (14, 120, 80, 1058, 390),
        (15, 60, 10, 1132, 390),
        (16, 60, 20, 1206, 390),
        (17, 60, 20, 1280, 390),
        (18, 90, 40, 1354, 390),
        # Lateral 19..22 (upper-left from Bus 2)
        (19, 90, 40, 170, 126),
        (20, 90, 40, 296, 126),
        (21, 90, 40, 422, 126),
        (22, 90, 40, 548, 126),
        # Lateral 23..25 (upper-mid from Bus 3, cleanly staggered below 19..22)
        (23, 90, 50, 244, 258),
        (24, 420, 200, 336, 258),
        (25, 420, 200, 429, 258),
        # Lateral 26..33 (lower branch from Bus 6)
        (26, 60, 25, 466, 604),
        (27, 60, 25, 578, 604),
        (28, 60, 20, 690, 604),
        (29, 120, 70, 802, 604),
        (30, 200, 600, 914, 604),
        (31, 150, 70, 1026, 604),
        (32, 210, 100, 1138, 604),
        (33, 60, 40, 1250, 604),
    ]

    industrial_buses = {7, 8, 24, 25, 30, 32}
    commercial_buses = {2, 3, 4, 5, 6, 19, 20, 21, 22, 23}
    shunt_caps_mvar = {18: 0.6, 30: 0.9, 33: 0.45}

    buses: dict[int, Bus] = {}
    for bus_id, p_kw, q_kvar, x, y in raw_buses:
        is_slack = bus_id == 1
        if is_slack:
            load_class = "mixed"
        elif bus_id in industrial_buses:
            load_class = "industrial"
        elif bus_id in commercial_buses:
            load_class = "commercial"
        else:
            load_class = "residential"

        buses[bus_id] = Bus(
            bus_id=bus_id,
            name="SUB-1 Feeder" if is_slack else f"B{bus_id}",
            bus_type="SLACK" if is_slack else "PQ",
            v_base_kv=v_base_kv,
            p_load_mw=p_kw / 1000.0,
            q_load_mvar=q_kvar / 1000.0,
            v_set_pu=1.0,
            v_min_pu=0.90,
            v_max_pu=1.10,
            x=x,
            y=y,
            zone="MV",
            source_skq_mva=250.0 if is_slack else None,
            source_xr_ratio=10.0 if is_slack else None,
            load_class=load_class,
            shunt_rated_mvar=shunt_caps_mvar.get(bus_id, 0.0),
            shunt_enabled=False,
        )

    generators = {
        "G_SUB1": Generator(
            "G_SUB1", 1, "HV/MV Source Substation",
            p_gen_mw=3.92, q_gen_mvar=2.44, q_min_mvar=-20.0, q_max_mvar=20.0,
            v_set_pu=1.0, s_rated_mva=10.0, xd_pp_pu=0.04, r_g_pu=0.004, x2_pu=0.04, x0_pu=0.04, pf=0.85,
        )
    }

    # Baran & Wu (1989) 32 radial lines: (from_bus, to_bus, R_ohm, X_ohm)
    raw_lines = [
        (1, 2, 0.0922, 0.0470),
        (2, 3, 0.4930, 0.2511),
        (3, 4, 0.3660, 0.1864),
        (4, 5, 0.3811, 0.1941),
        (5, 6, 0.8190, 0.7070),
        (6, 7, 0.1872, 0.6188),
        (7, 8, 0.7114, 0.2351),
        (8, 9, 1.0300, 0.7400),
        (9, 10, 1.0440, 0.7400),
        (10, 11, 0.1966, 0.0650),
        (11, 12, 0.3744, 0.1238),
        (12, 13, 1.4680, 1.1550),
        (13, 14, 0.5416, 0.7129),
        (14, 15, 0.5910, 0.5260),
        (15, 16, 0.7463, 0.5450),
        (16, 17, 1.2890, 1.7210),
        (17, 18, 0.7320, 0.5740),
        (2, 19, 0.1640, 0.1565),
        (19, 20, 1.5042, 1.3554),
        (20, 21, 0.4095, 0.4784),
        (21, 22, 0.7089, 0.9373),
        (3, 23, 0.4512, 0.3083),
        (23, 24, 0.8980, 0.7091),
        (24, 25, 0.8960, 0.7011),
        (6, 26, 0.2030, 0.1034),
        (26, 27, 0.2842, 0.1447),
        (27, 28, 1.0590, 0.9337),
        (28, 29, 0.8042, 0.7006),
        (29, 30, 0.5075, 0.2585),
        (30, 31, 0.9744, 0.9630),
        (31, 32, 0.3105, 0.3619),
        (32, 33, 0.3410, 0.5302),
    ]

    branches: dict[str, Branch] = {}
    for f, t, r_ohm, x_ohm in raw_lines:
        br_id = f"B{f}-{t}"
        r_pu = r_ohm / z_base_ohm
        x_pu = x_ohm / z_base_ohm
        branches[br_id] = Branch(
            branch_id=br_id,
            name=f"Line {f}-{t}",
            from_bus=f,
            to_bus=t,
            r_pu=r_pu,
            x_pu=x_pu,
            b_pu=0.0,
            rated_mva=6.0,
            length_km=round((r_ohm / 0.4) * 1.0, 2),
            r0_pu=r_pu * 2.5,
            x0_pu=x_pu * 3.0,
        )

    # 5 normally-open tie switches (Baran & Wu 1989)
    raw_ties = [
        ("TS1", 8, 21, 2.0, 2.0),
        ("TS2", 9, 15, 2.0, 2.0),
        ("TS3", 12, 22, 2.0, 2.0),
        ("TS4", 18, 33, 0.5, 0.5),
        ("TS5", 25, 29, 0.5, 0.5),
    ]
    for ts_id, f, t, r_ohm, x_ohm in raw_ties:
        r_pu = r_ohm / z_base_ohm
        x_pu = x_ohm / z_base_ohm
        branches[ts_id] = Branch(
            branch_id=ts_id,
            name=f"Tie {ts_id} ({f}-{t})",
            from_bus=f,
            to_bus=t,
            r_pu=r_pu,
            x_pu=x_pu,
            b_pu=0.0,
            is_tie_switch=True,
            rated_mva=6.0,
            length_km=0.5,
            r0_pu=r_pu * 2.5,
            x0_pu=x_pu * 3.0,
        )

    breakers = {
        "CB_B1_2": Breaker("CB_B1_2", "Q1 Main Incomer (1-2)", branch_id="B1-2", bus_id=1, rated_kv=12.66, rated_ka=25.0),
        "CB_B2_3": Breaker("CB_B2_3", "Q2 Trunk Sec (2-3)", branch_id="B2-3", bus_id=2, rated_kv=12.66, rated_ka=25.0),
        "CB_B6_7": Breaker("CB_B6_7", "Q3 Recloser (6-7)", branch_id="B6-7", bus_id=6, rated_kv=12.66, rated_ka=25.0),
        "CB_B2_19": Breaker("CB_B2_19", "Q4 Lateral 19 (2-19)", branch_id="B2-19", bus_id=2, rated_kv=12.66, rated_ka=25.0),
        "CB_B3_23": Breaker("CB_B3_23", "Q5 Lateral 23 (3-23)", branch_id="B3-23", bus_id=3, rated_kv=12.66, rated_ka=25.0),
        "CB_B6_26": Breaker("CB_B6_26", "Q6 Lateral 26 (6-26)", branch_id="B6-26", bus_id=6, rated_kv=12.66, rated_ka=25.0),
        "CB_TS1": Breaker("CB_TS1", "Tie-SW TS1 (8-21)", branch_id="TS1", bus_id=8, is_tie_switch=True, status="OPEN", rated_kv=12.66, rated_ka=25.0),
        "CB_TS2": Breaker("CB_TS2", "Tie-SW TS2 (9-15)", branch_id="TS2", bus_id=9, is_tie_switch=True, status="OPEN", rated_kv=12.66, rated_ka=25.0),
        "CB_TS3": Breaker("CB_TS3", "Tie-SW TS3 (12-22)", branch_id="TS3", bus_id=12, is_tie_switch=True, status="OPEN", rated_kv=12.66, rated_ka=25.0),
        "CB_TS4": Breaker("CB_TS4", "Tie-SW TS4 (18-33)", branch_id="TS4", bus_id=18, is_tie_switch=True, status="OPEN", rated_kv=12.66, rated_ka=25.0),
        "CB_TS5": Breaker("CB_TS5", "Tie-SW TS5 (25-29)", branch_id="TS5", bus_id=25, is_tie_switch=True, status="OPEN", rated_kv=12.66, rated_ka=25.0),
    }

    return NetworkData(
        network_id="ieee33_iec",
        name="IEEE 33-Bus (IEC 12.66 kV / 50 Hz)",
        description="Baran & Wu 33-Bus radial distribution network (3.715 MW) with 5 tie switches for FLISR self-healing automation.",
        s_base_mva=s_base_mva,
        frequency_hz=50.0,
        canvas_width=1420,
        canvas_height=760,
        buses=buses,
        generators=generators,
        branches=branches,
        breakers=breakers,
    )
