from __future__ import annotations

from app.core.networks.base import Branch, Breaker, Bus, Generator, NetworkData


def build_ieee9_iec() -> NetworkData:
    """Build WSCC / IEEE 9-Bus benchmark adapted to IEC 60038 (50 Hz, 220 kV HV grid).

    Standard WSCC 9-Bus impedances are preserved on a 100 MVA base so that
    Newton-Raphson power flow matches the classical benchmark:
      P_gen1 ≈ 71.64 MW, P_loss ≈ 4.64 MW,
      V5 ≈ 0.9956 p.u., V6 ≈ 1.0127 p.u., V8 ≈ 1.0159 p.u.
    """
    buses = {
        1: Bus(1, "G1-Slack", "SLACK", 15.75, 0.0, 0.0, v_set_pu=1.04, v_min_pu=0.95, v_max_pu=1.05, x=600, y=624, zone="GEN"),
        2: Bus(2, "G2-PV", "PV", 18.0, 0.0, 0.0, v_set_pu=1.025, v_min_pu=0.95, v_max_pu=1.05, x=1112, y=166, zone="GEN"),
        3: Bus(3, "G3-PV", "PV", 11.0, 0.0, 0.0, v_set_pu=1.025, v_min_pu=0.95, v_max_pu=1.05, x=88, y=166, zone="GEN"),
        4: Bus(4, "SS-4 HV", "PQ", 220.0, 0.0, 0.0, v_set_pu=1.0, v_min_pu=0.95, v_max_pu=1.05, x=600, y=456, zone="HV"),
        5: Bus(5, "SS-5 Load A", "PQ", 220.0, 125.0, 50.0, v_set_pu=1.0, v_min_pu=0.95, v_max_pu=1.05, x=852, y=336, zone="HV",
               load_class="industrial", shunt_rated_mvar=25.0, shunt_enabled=False),
        6: Bus(6, "SS-6 Load B", "PQ", 220.0, 90.0, 30.0, v_set_pu=1.0, v_min_pu=0.95, v_max_pu=1.05, x=348, y=336, zone="HV",
               load_class="residential", shunt_rated_mvar=15.0, shunt_enabled=False),
        7: Bus(7, "SS-7 HV", "PQ", 220.0, 0.0, 0.0, v_set_pu=1.0, v_min_pu=0.95, v_max_pu=1.05, x=852, y=166, zone="HV"),
        8: Bus(8, "SS-8 Load C", "PQ", 220.0, 100.0, 35.0, v_set_pu=1.0, v_min_pu=0.95, v_max_pu=1.05, x=600, y=166, zone="HV",
               load_class="commercial", shunt_rated_mvar=20.0, shunt_enabled=False),
        9: Bus(9, "SS-9 HV", "PQ", 220.0, 0.0, 0.0, v_set_pu=1.0, v_min_pu=0.95, v_max_pu=1.05, x=348, y=166, zone="HV"),
    }

    generators = {
        "G1": Generator("G1", 1, "GT-1 Slack Unit", p_gen_mw=71.64, q_min_mvar=-100.0, q_max_mvar=300.0,
                        v_set_pu=1.04, s_rated_mva=247.5, xd_pp_pu=0.0608, r_g_pu=0.003, x2_pu=0.0608, x0_pu=0.030, pf=0.85),
        "G2": Generator("G2", 2, "ST-2 Thermal Unit", p_gen_mw=163.0, q_min_mvar=-100.0, q_max_mvar=300.0,
                        v_set_pu=1.025, s_rated_mva=192.0, xd_pp_pu=0.1198, r_g_pu=0.005, x2_pu=0.1198, x0_pu=0.050, pf=0.85),
        "G3": Generator("G3", 3, "ST-3 Combined Unit", p_gen_mw=85.0, q_min_mvar=-100.0, q_max_mvar=300.0,
                        v_set_pu=1.025, s_rated_mva=128.0, xd_pp_pu=0.1813, r_g_pu=0.007, x2_pu=0.1813, x0_pu=0.070, pf=0.85),
    }

    branches = {
        "T1": Branch("T1", "TX-1 (15.75/220 kV)", 1, 4, 0.0, 0.0576, 0.0, tap=1.0,
                     is_transformer=True, rated_mva=250.0, uk_pct=14.4, vector_group="YNd11", oltc=True,
                     r0_pu=0.0, x0_pu=0.0576),
        "T2": Branch("T2", "TX-2 (18/220 kV)", 2, 7, 0.0, 0.0625, 0.0, tap=1.0,
                     is_transformer=True, rated_mva=200.0, uk_pct=12.5, vector_group="YNd11", oltc=True,
                     r0_pu=0.0, x0_pu=0.0625),
        "T3": Branch("T3", "TX-3 (11/220 kV)", 3, 9, 0.0, 0.0586, 0.0, tap=1.0,
                     is_transformer=True, rated_mva=150.0, uk_pct=8.79, vector_group="YNd11", oltc=True,
                     r0_pu=0.0, x0_pu=0.0586),
        "L4-5": Branch("L4-5", "OHL 4-5 (220 kV)", 4, 5, 0.0100, 0.0850, 0.1760,
                       rated_mva=250.0, length_km=80.0, r0_pu=0.0250, x0_pu=0.2550, b0_pu=0.1056),
        "L4-6": Branch("L4-6", "OHL 4-6 (220 kV)", 4, 6, 0.0170, 0.0920, 0.1580,
                       rated_mva=250.0, length_km=85.0, r0_pu=0.0425, x0_pu=0.2760, b0_pu=0.0948),
        "L5-7": Branch("L5-7", "OHL 5-7 (220 kV)", 5, 7, 0.0320, 0.1610, 0.3060,
                       rated_mva=250.0, length_km=150.0, r0_pu=0.0800, x0_pu=0.4830, b0_pu=0.1836),
        "L6-9": Branch("L6-9", "OHL 6-9 (220 kV)", 6, 9, 0.0390, 0.1700, 0.3580,
                       rated_mva=250.0, length_km=160.0, r0_pu=0.0975, x0_pu=0.5100, b0_pu=0.2148),
        "L7-8": Branch("L7-8", "OHL 7-8 (220 kV)", 7, 8, 0.0085, 0.0720, 0.1490,
                       rated_mva=250.0, length_km=68.0, r0_pu=0.02125, x0_pu=0.2160, b0_pu=0.0894),
        "L8-9": Branch("L8-9", "OHL 8-9 (220 kV)", 8, 9, 0.0119, 0.1008, 0.2090,
                       rated_mva=250.0, length_km=95.0, r0_pu=0.02975, x0_pu=0.3024, b0_pu=0.1254),
    }

    breakers = {
        "CB_T1": Breaker("CB_T1", "Q1 TX-1 HV", branch_id="T1", bus_id=4, rated_kv=220.0, rated_ka=40.0),
        "CB_T2": Breaker("CB_T2", "Q2 TX-2 HV", branch_id="T2", bus_id=7, rated_kv=220.0, rated_ka=40.0),
        "CB_T3": Breaker("CB_T3", "Q3 TX-3 HV", branch_id="T3", bus_id=9, rated_kv=220.0, rated_ka=40.0),
        "CB_L45": Breaker("CB_L45", "Q45 OHL 4-5", branch_id="L4-5", bus_id=4, rated_kv=220.0, rated_ka=40.0),
        "CB_L46": Breaker("CB_L46", "Q46 OHL 4-6", branch_id="L4-6", bus_id=4, rated_kv=220.0, rated_ka=40.0),
        "CB_L57": Breaker("CB_L57", "Q57 OHL 5-7", branch_id="L5-7", bus_id=5, rated_kv=220.0, rated_ka=40.0),
        "CB_L69": Breaker("CB_L69", "Q69 OHL 6-9", branch_id="L6-9", bus_id=6, rated_kv=220.0, rated_ka=40.0),
        "CB_L78": Breaker("CB_L78", "Q78 OHL 7-8", branch_id="L7-8", bus_id=7, rated_kv=220.0, rated_ka=40.0),
        "CB_L89": Breaker("CB_L89", "Q89 OHL 8-9", branch_id="L8-9", bus_id=8, rated_kv=220.0, rated_ka=40.0),
        "CB_F5": Breaker("CB_F5", "Q5 Feeder A", bus_id=5, is_load_feeder=True, rated_kv=220.0, rated_ka=40.0),
        "CB_F6": Breaker("CB_F6", "Q6 Feeder B", bus_id=6, is_load_feeder=True, rated_kv=220.0, rated_ka=40.0),
        "CB_F8": Breaker("CB_F8", "Q8 Feeder C", bus_id=8, is_load_feeder=True, rated_kv=220.0, rated_ka=40.0),
    }

    return NetworkData(
        network_id="ieee9_iec",
        name="IEEE 9-Bus (IEC 220 kV / 50 Hz)",
        description="WSCC 9-Bus Transmission Benchmark adapted to IEC 60038 220 kV, 50 Hz with SIPROTEC 5 substation automation.",
        s_base_mva=100.0,
        frequency_hz=50.0,
        canvas_width=1200,
        canvas_height=680,
        buses=buses,
        generators=generators,
        branches=branches,
        breakers=breakers,
    )
