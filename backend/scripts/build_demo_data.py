"""Build static demo snapshots for GitHub Pages hosting.

Runs the real simulation engine once and writes JSON/XML artefacts into
frontend/public/demo/. The frontend uses these files as an offline fallback
when the FastAPI backend is not reachable (for example on GitHub Pages).

Usage:
    cd backend
    .\\.venv\\Scripts\\python scripts\\build_demo_data.py
"""
from __future__ import annotations

import json
import os
import shutil
import sys
import time
from pathlib import Path
from typing import Any

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))
os.environ["ENABLE_MODBUS"] = "0"

from app.core.siprotec5.scl_generator import generate_icd_xml  # noqa: E402
from app.services.simulation_manager import SimulationManager  # noqa: E402

OUT_ROOT = BACKEND_DIR.parent / "frontend" / "public" / "demo"
DATA_DIR = OUT_ROOT / "data"
FILES_DIR = OUT_ROOT / "files"

NETWORKS = ("ieee9_iec", "ieee33_iec")
TK_VALUES = (0.1, 0.5, 1.0)
IED_MODELS = ("7SA87", "7SL87", "7UT85", "7SJ85")


def write_json(path: Path, obj: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, separators=(",", ":"), ensure_ascii=False), encoding="utf-8")


def write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def build_network(net: str) -> None:
    t0 = time.time()
    net_dir = DATA_DIR / net
    print(f"[{net}] building snapshots...")

    m = SimulationManager()
    m.load_network(net)
    st = m.get_state()
    zips = list(st["zip_presets"].keys())
    profiles = list(st["load_profiles"].keys())
    default_bus = 5 if net == "ieee9_iec" else 18

    # --- 24-hour playback states (mixed profile, scale 1.0) ---
    m.load_network(net)
    m.profile_name = "mixed"
    m.load_scale = 1.0
    m.playing = False
    hours = []
    for h in range(24):
        hours.append(m.update_playback(hour=h, playing=False))
    write_json(net_dir / "states.json", hours)

    # --- Benchmark, CFC, Modbus ---
    m.load_network(net)
    write_json(net_dir / "benchmark.json", m.run_benchmark())
    write_json(net_dir / "cfc.json", m.get_state()["cfc"])
    write_json(net_dir / "modbus.json", m.modbus_server.get_register_map())

    # --- COMTRADE demo oscillogram ---
    m.load_network(net)
    record = m.get_comtrade_latest(demo=True)
    write_json(net_dir / "comtrade.json", record)
    if isinstance(record, dict) and record.get("available"):
        write_text(FILES_DIR / f"comtrade_{net}.cfg", record["cfg_text"])
        write_text(FILES_DIR / f"comtrade_{net}.dat", record["dat_text"])

    # --- IEC 61850 GOOSE / MMS frames (captured after a fault scenario) ---
    m.load_network(net)
    scenario_id = "transient_ar79" if net == "ieee9_iec" else "ieee33_flisr"
    m.run_scenario(scenario_id)
    write_json(net_dir / "messages.json", m.protocol_bus.get_messages(limit=80))

    # --- Power flow algorithms comparison (all ZIP presets) ---
    m.load_network(net)
    for z in zips:
        write_json(net_dir / "compare" / f"{z}.json", m.compare_pf(z))
    print(f"[{net}]   compare done ({time.time() - t0:.1f}s)")

    # --- N-1 contingency (all ZIP presets) ---
    for z in zips:
        write_json(net_dir / "n1" / f"{z}.json", m.run_n1_analysis(z))
    print(f"[{net}]   n1 done ({time.time() - t0:.1f}s)")

    # --- 24h QSTS (profiles x ZIP presets x auto-cap) ---
    for p in profiles:
        for z in zips:
            for auto in (False, True):
                res = m.run_qsts_analysis(profile_name=p, zip_preset=z, auto_cap_control=auto)
                write_json(net_dir / "qsts" / f"{p}_{z}_{1 if auto else 0}.json", res)
    print(f"[{net}]   qsts done ({time.time() - t0:.1f}s)")

    # --- P-V nose curves ---
    for z in zips:
        write_json(
            net_dir / "pv" / f"{default_bus}_{z}.json",
            m.run_pv_curve_analysis(target_bus_id=default_bus, zip_preset=z),
        )
    buses_raw = st["network"]["buses"]
    bus_list = list(buses_raw.values()) if isinstance(buses_raw, dict) else buses_raw
    pq_buses = [b["bus_id"] for b in bus_list if b.get("bus_type") == "PQ"]
    for bus_id in pq_buses:
        if bus_id == default_bus:
            continue
        for z in ("constant_pq", "per_bus"):
            write_json(
                net_dir / "pv" / f"{bus_id}_{z}.json",
                m.run_pv_curve_analysis(target_bus_id=bus_id, zip_preset=z),
            )
    print(f"[{net}]   pv done ({time.time() - t0:.1f}s)")

    # --- IEC design reports (mode x tk x TCC path) ---
    m.load_network(net)
    base_report = m.get_iec_design(sc_mode="max", tk_s=0.5, tcc_path=None)
    paths: list[str | None] = [None] + [p["id"] for p in base_report["iec_60255_tcc"]["available_paths"]]
    for mode in ("max", "min"):
        for tk in TK_VALUES:
            for path in paths:
                m.tcc_path = path
                report = m.get_iec_design(sc_mode=mode, tk_s=tk, tcc_path=path)
                key = f"{mode}_{tk}_{path or 'all'}"
                write_json(net_dir / "iec" / f"{key}.json", report)
    print(f"[{net}]   iec design done ({time.time() - t0:.1f}s)")

    # --- Protection characteristics, telemetry, synchrocheck ---
    m.load_network(net)
    for ied in m.ieds:
        write_json(net_dir / "rx" / f"{ied.ied_id}.json", m.get_rx_diagram(ied.ied_id))
        write_json(net_dir / "diff" / f"{ied.ied_id}.json", m.get_diff_characteristic(ied.ied_id))
        write_json(net_dir / "telemetry" / f"{ied.ied_id}.json", m.get_ied_telemetry(ied.ied_id))
    for breaker_id in m.network.breakers:
        write_json(net_dir / "synchro" / f"{breaker_id}.json", m.get_synchrocheck(breaker_id))

    # --- Optimal reconfiguration snapshots ---
    m.load_network(net)
    write_json(net_dir / "reconfigure.json", m.run_reconfiguration(apply=False))
    if net == "ieee33_iec":
        m.load_network(net)
        write_json(net_dir / "reconfigure_apply.json", m.run_reconfiguration(apply=True))

    # --- SCL / XML files and downloadable reports ---
    m.load_network(net)
    scd_key = f"substation_{'ieee9' if net == 'ieee9_iec' else 'ieee33'}.scd"
    write_text(FILES_DIR / scd_key, m.scl_files[scd_key])
    for model in IED_MODELS:
        write_text(FILES_DIR / f"{model}.icd", generate_icd_xml(model))
    for ied in m.ieds:
        write_text(FILES_DIR / "cid" / f"{ied.ied_id}.cid", m.get_cid_xml(ied.ied_id))
    write_text(FILES_DIR / f"soe_{net}.csv", m.export_soe_csv())
    write_text(FILES_DIR / f"report_{net}.html", m.generate_html_report())
    print(f"[{net}]   done in {time.time() - t0:.1f}s")


def build_scenarios() -> None:
    print("[scenarios] building snapshots...")
    m = SimulationManager()
    scenarios = m.get_scenarios()
    write_json(DATA_DIR / "scenarios.json", {"scenarios": scenarios})
    for sc in scenarios:
        fresh = SimulationManager()
        res = fresh.run_scenario(sc["id"])
        write_json(DATA_DIR / "scenarios" / f"{sc['id']}.json", res)
        print(f"[scenarios]   {sc['id']} done")


def main() -> None:
    if OUT_ROOT.exists():
        shutil.rmtree(OUT_ROOT)
    OUT_ROOT.mkdir(parents=True)
    for net in NETWORKS:
        build_network(net)
    build_scenarios()
    total = sum(f.stat().st_size for f in OUT_ROOT.rglob("*") if f.is_file())
    count = sum(1 for f in OUT_ROOT.rglob("*") if f.is_file())
    print(f"Wrote {count} files ({total / 1024 / 1024:.2f} MB) into {OUT_ROOT}")


if __name__ == "__main__":
    main()
