from __future__ import annotations

from datetime import datetime, timezone
from html import escape
from typing import Any


def _esc(val: Any) -> str:
    if val is None:
        return "—"
    return escape(str(val))


def _fmt(val: Any, decimals: int = 2, suffix: str = "") -> str:
    if val is None or val == "":
        return "—"
    try:
        num = float(val)
        return f"{num:.{decimals}f}{suffix}"
    except (TypeError, ValueError):
        return _esc(val)


def _status_badge(status: str) -> str:
    s = (status or "INFO").upper()
    if s in ("PASS", "OK", "CLOSED", "NORMAL", "CONVERGED", "SYNC_OK"):
        cls = "badge-ok"
    elif s in ("WARNING", "MARGINAL", "OVERLOAD", "OPEN", "TRIPPED"):
        cls = "badge-warn"
    elif s in ("FAIL", "CRITICAL", "VIOLATION", "LOCKOUT", "DE-ENERGIZED"):
        cls = "badge-crit"
    else:
        cls = "badge-info"
    return f'<span class="badge {cls}">{_esc(s)}</span>'


def _build_qsts_svg(hourly: list[dict[str, Any]]) -> str:
    """Render a compact, zero-dependency inline SVG chart for 24h Load (MW) and Min Voltage (p.u.)."""
    if not hourly:
        return ""
    w, h = 760, 210
    pad_l, pad_r, pad_t, pad_b = 54, 54, 20, 32
    plot_w = w - pad_l - pad_r
    plot_h = h - pad_t - pad_b

    loads = [float(p.get("total_load_mw", 0.0)) for p in hourly]
    volts = [float(p.get("min_v_pu", 1.0)) for p in hourly]
    n = len(hourly)
    p_min = min(loads) * 0.9 if loads else 0.0
    p_max = max(loads) * 1.08 if loads else 1.0
    if p_max <= p_min:
        p_max = p_min + 1.0

    v_min = min(0.88, min(volts) - 0.01) if volts else 0.90
    v_max = max(1.06, max(volts) + 0.01) if volts else 1.05

    def x_pos(idx: int) -> float:
        return pad_l + (idx / max(n - 1, 1)) * plot_w

    def y_load(val: float) -> float:
        return pad_t + plot_h - ((val - p_min) / (p_max - p_min)) * plot_h

    def y_volt(val: float) -> float:
        return pad_t + plot_h - ((val - v_min) / (v_max - v_min)) * plot_h

    load_pts = " ".join(f"{x_pos(i):.1f},{y_load(v):.1f}" for i, v in enumerate(loads))
    area_pts = (
        f"{x_pos(0):.1f},{pad_t + plot_h:.1f} "
        + load_pts
        + f" {x_pos(n - 1):.1f},{pad_t + plot_h:.1f}"
    )
    volt_pts = " ".join(f"{x_pos(i):.1f},{y_volt(v):.1f}" for i, v in enumerate(volts))
    y_095 = y_volt(0.95)

    x_ticks = []
    for hr in (0, 4, 8, 12, 16, 20, 23):
        if hr < n:
            xp = x_pos(hr)
            x_ticks.append(
                f'<line x1="{xp:.1f}" y1="{pad_t}" x2="{xp:.1f}" y2="{pad_t + plot_h}" stroke="#e2e8f0" stroke-width="1"/>'
                f'<text x="{xp:.1f}" y="{h - 10}" text-anchor="middle" font-size="10" fill="#475569">{hr:02d}:00</text>'
            )

    return f"""
    <div class="chart-box">
      <div class="chart-title">24-Hour QSTS Load Demand (MW, Left Axis) &amp; Minimum Bus Voltage (p.u., Right Axis)</div>
      <svg viewBox="0 0 {w} {h}" width="100%" height="210" xmlns="http://www.w3.org/2000/svg">
        <rect x="{pad_l}" y="{pad_t}" width="{plot_w}" height="{plot_h}" fill="#f8fafc" stroke="#cbd5e1" stroke-width="1"/>
        {''.join(x_ticks)}
        <line x1="{pad_l}" y1="{y_095:.1f}" x2="{pad_l + plot_w}" y2="{y_095:.1f}" stroke="#dc2626" stroke-width="1" stroke-dasharray="4 3"/>
        <text x="{pad_l + plot_w - 4}" y="{y_095 - 4:.1f}" text-anchor="end" font-size="9" fill="#dc2626">0.95 p.u. Limit</text>
        <polygon points="{area_pts}" fill="#0284c7" fill-opacity="0.14"/>
        <polyline points="{load_pts}" fill="none" stroke="#0284c7" stroke-width="2.2"/>
        <polyline points="{volt_pts}" fill="none" stroke="#d97706" stroke-width="2.0"/>
        <text x="{pad_l - 6}" y="{pad_t + 8}" text-anchor="end" font-size="9.5" fill="#0369a1">{p_max:.1f} MW</text>
        <text x="{pad_l - 6}" y="{pad_t + plot_h}" text-anchor="end" font-size="9.5" fill="#0369a1">{p_min:.1f} MW</text>
        <text x="{pad_l + plot_w + 6}" y="{pad_t + 8}" text-anchor="start" font-size="9.5" fill="#b45309">{v_max:.2f} pu</text>
        <text x="{pad_l + plot_w + 6}" y="{pad_t + plot_h}" text-anchor="start" font-size="9.5" fill="#b45309">{v_min:.2f} pu</text>
      </svg>
    </div>
    """


def generate_engineering_report_html(
    state: dict[str, Any],
    iec_design: dict[str, Any],
    benchmark: dict[str, Any] | None,
    n1: dict[str, Any] | None = None,
    qsts: dict[str, Any] | None = None,
) -> str:
    """Generate a self-contained, print-ready HTML engineering dossier with zero external CDN dependencies."""
    net = state.get("network", {}) or {}
    pf = state.get("power_flow", {}) or {}
    ieds = state.get("ieds", []) or []
    soe_log = state.get("soe_log", []) or []
    active_faults = state.get("active_faults", []) or []
    alarms = state.get("alarms", []) or []

    generated_utc = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC")
    net_name = net.get("name", "IEC Grid Network")
    net_id = net.get("network_id", "unknown")
    s_base = net.get("s_base_mva", 100.0)
    freq_nom = net.get("frequency_hz", 50.0)
    freq_live = state.get("frequency_hz", freq_nom)

    total_gen_mw = float(pf.get("total_gen_mw", 0.0) or 0.0)
    total_gen_mvar = float(pf.get("total_gen_mvar", 0.0) or 0.0)
    total_load_mw = float(pf.get("total_load_mw", 0.0) or 0.0)
    total_load_mvar = float(pf.get("total_load_mvar", 0.0) or 0.0)
    total_loss_mw = float(pf.get("total_loss_mw", 0.0) or 0.0)
    loss_pct = (total_loss_mw / total_gen_mw * 100.0) if total_gen_mw > 1e-6 else 0.0
    min_v = float(pf.get("min_v_pu", 0.0) or 0.0)
    max_v = float(pf.get("max_v_pu", 0.0) or 0.0)

    iec_60038 = iec_design.get("iec_60038", []) or []
    iec_60909 = iec_design.get("iec_60909", []) or []
    iec_60076 = iec_design.get("iec_60076", []) or []
    iec_62271 = iec_design.get("iec_62271", []) or []
    iec_61869 = iec_design.get("iec_61869", []) or []
    iec_60287 = iec_design.get("iec_60287", []) or []
    tcc = iec_design.get("iec_60255_tcc", {}) or {}

    v_pass = sum(1 for r in iec_60038 if r.get("status") == "PASS")
    cb_pass = sum(1 for r in iec_62271 if r.get("status") == "PASS")
    cond_pass = sum(1 for r in iec_60287 if r.get("status") == "PASS")

    # Map live PF bus & branch results by ID
    pf_bus_map = {b.get("bus_id"): b for b in (pf.get("buses") or [])}
    pf_branch_map = {br.get("branch_id"): br for br in (pf.get("branches") or [])}

    # --- Section 2: Network Buses & Branches ---
    bus_rows_html = []
    for b in net.get("buses", []):
        bid = b.get("bus_id")
        pfb = pf_bus_map.get(bid, {})
        shunt_rated = float(b.get("shunt_rated_mvar", 0.0) or 0.0)
        shunt_en = bool(b.get("shunt_enabled", False))
        shunt_txt = (
            f"{shunt_rated:.2f} ({'ON' if shunt_en else 'OFF'})"
            if shunt_rated > 0
            else "—"
        )
        en = pfb.get("energized", True)
        pf_val = pfb.get("power_factor", 1.0)
        bus_rows_html.append(
            f"<tr>"
            f"<td><strong>B{_esc(bid)}</strong></td>"
            f"<td>{_esc(b.get('name'))}</td>"
            f"<td>{_esc(b.get('bus_type'))}</td>"
            f"<td class='num'>{_fmt(b.get('v_base_kv'), 2)}</td>"
            f"<td>{_esc(b.get('load_class', pfb.get('load_class', 'mixed')))}</td>"
            f"<td class='num'>{_fmt(pfb.get('p_load_mw', b.get('p_load_mw')), 3)}</td>"
            f"<td class='num'>{_fmt(pfb.get('q_load_mvar', b.get('q_load_mvar')), 3)}</td>"
            f"<td class='num'>{_fmt(pf_val, 3)}</td>"
            f"<td>{_esc(shunt_txt)}</td>"
            f"<td class='num'>{_fmt(pfb.get('v_pu'), 4)}</td>"
            f"<td class='num'>{_fmt(pfb.get('angle_deg'), 2)}°</td>"
            f"<td>{_status_badge('OK' if en else 'DE-ENERGIZED')}</td>"
            f"</tr>"
        )

    branch_rows_html = []
    for br in net.get("branches", []):
        br_id = br.get("branch_id")
        pfbr = pf_branch_map.get(br_id, {})
        kind = "TX (OLTC)" if br.get("is_transformer") else ("Tie-SW" if br.get("is_tie_switch") else "Line/Cable")
        branch_rows_html.append(
            f"<tr>"
            f"<td><strong>{_esc(br_id)}</strong></td>"
            f"<td>{_esc(br.get('name'))}</td>"
            f"<td>B{_esc(br.get('from_bus'))} → B{_esc(br.get('to_bus'))}</td>"
            f"<td>{kind}</td>"
            f"<td class='num'>{_fmt(br.get('r_pu'), 4)}</td>"
            f"<td class='num'>{_fmt(br.get('x_pu'), 4)}</td>"
            f"<td class='num'>{_fmt(br.get('rated_mva'), 1)}</td>"
            f"<td class='num'>{_fmt(pfbr.get('p_from_mw'), 3)}</td>"
            f"<td class='num'>{_fmt(pfbr.get('q_from_mvar'), 3)}</td>"
            f"<td class='num'>{_fmt(pfbr.get('p_loss_mw'), 4)}</td>"
            f"<td class='num'>{_fmt(pfbr.get('loading_pct'), 1, '%')}</td>"
            f"<td>{_status_badge('CLOSED' if pfbr.get('closed', True) else 'OPEN')}</td>"
            f"</tr>"
        )

    # --- Section 3: QSTS 24h Summary ---
    if qsts and qsts.get("hourly"):
        qsts_svg = _build_qsts_svg(qsts["hourly"])
        qsts_hourly_rows = []
        for hrow in qsts["hourly"]:
            hr_label = hrow.get("label") or f"{int(hrow.get('hour', 0)):02d}:00"
            qsts_hourly_rows.append(
                f"<tr>"
                f"<td>{_esc(hr_label)}</td>"
                f"<td class='num'>{_fmt(hrow.get('multiplier'), 2)}×</td>"
                f"<td class='num'>{_fmt(hrow.get('total_gen_mw'), 3)}</td>"
                f"<td class='num'>{_fmt(hrow.get('total_load_mw'), 3)}</td>"
                f"<td class='num'>{_fmt(hrow.get('total_loss_mw'), 4)}</td>"
                f"<td class='num'>{_fmt(hrow.get('min_v_pu'), 4)}</td>"
                f"<td class='num'>{_fmt(hrow.get('max_v_pu'), 4)}</td>"
                f"<td class='num'>{_esc(hrow.get('caps_active', 0))}</td>"
                f"</tr>"
            )
        qsts_section_html = f"""
        <div class="kpi-grid">
          <div class="kpi"><div class="kpi-label">Daily Energy Served</div><div class="kpi-val">{_fmt(qsts.get('total_energy_mwh'), 2)} MWh</div></div>
          <div class="kpi"><div class="kpi-label">Daily Network Losses</div><div class="kpi-val">{_fmt(qsts.get('total_loss_mwh'), 3)} MWh ({_fmt(qsts.get('loss_pct'), 2)}%)</div></div>
          <div class="kpi"><div class="kpi-label">Peak Demand / Hour</div><div class="kpi-val">{_fmt(qsts.get('peak_load_mw'), 2)} MW @ {int(qsts.get('peak_hour', 0)):02d}:00</div></div>
          <div class="kpi"><div class="kpi-label">Min Voltage / Hour</div><div class="kpi-val">{_fmt(qsts.get('min_v_pu'), 4)} p.u. @ {int(qsts.get('worst_v_hour', 0)):02d}:00</div></div>
        </div>
        <p class="meta-note">Profile: <strong>{_esc(qsts.get('profile_name'))}</strong> &nbsp;|&nbsp; ZIP Model: <strong>{_esc(qsts.get('zip_preset'))}</strong> &nbsp;|&nbsp; Auto Shunt Cap Control: <strong>{'ENABLED' if qsts.get('auto_cap_control') else 'DISABLED'}</strong> &nbsp;|&nbsp; Cap Switching Events: <strong>{_esc(qsts.get('cap_switch_events', 0))}</strong></p>
        {qsts_svg}
        <details class="compact-details" open>
          <summary>24-Hour Quasi-Static Time-Series (QSTS) Schedule</summary>
          <table>
            <thead><tr><th>Hour</th><th class="num">Mult</th><th class="num">Gen (MW)</th><th class="num">Load (MW)</th><th class="num">Loss (MW)</th><th class="num">V min (pu)</th><th class="num">V max (pu)</th><th class="num">Caps ON</th></tr></thead>
            <tbody>{''.join(qsts_hourly_rows)}</tbody>
          </table>
        </details>
        """
    else:
        qsts_section_html = f"""
        <p class="meta-note">Active Load Profile: <strong>{_esc(state.get('profile_name', 'mixed'))}</strong> &nbsp;|&nbsp; Hour: <strong>{int(state.get('hour', 12)):02d}:00</strong> &nbsp;|&nbsp; Load Scale: <strong>{_fmt(state.get('load_scale', 1.0), 2)}×</strong> &nbsp;|&nbsp; ZIP Model: <strong>{_esc(state.get('zip_preset', 'constant_pq'))}</strong>. (24-hour QSTS study not attached.)</p>
        """

    # --- Section 4: Benchmark Validation ---
    if benchmark and benchmark.get("rows"):
        bench_rows = []
        for r in benchmark["rows"]:
            bench_rows.append(
                f"<tr>"
                f"<td><strong>{_esc(r.get('metric'))}</strong></td>"
                f"<td>{_esc(r.get('unit'))}</td>"
                f"<td class='num'>{_fmt(r.get('reference'), 4)}</td>"
                f"<td class='num'>{_fmt(r.get('computed'), 4)}</td>"
                f"<td class='num'>{_fmt(r.get('abs_error'), 4)}</td>"
                f"<td class='num'>{_fmt(r.get('pct_error'), 3, '%')}</td>"
                f"<td>{_status_badge(str(r.get('status', 'PASS')))}</td>"
                f"</tr>"
            )
        bench_html = f"""
        <p class="meta-note">Reference Source: <strong>{_esc(benchmark.get('reference_source'))}</strong> &nbsp;|&nbsp; Max Relative Error: <strong>{_fmt(benchmark.get('max_pct_error'), 3, '%')}</strong> &nbsp;|&nbsp; Overall: {_status_badge('PASS' if benchmark.get('all_passed') else 'FAIL')}</p>
        <table>
          <thead><tr><th>Metric</th><th>Unit</th><th class="num">Published Reference</th><th class="num">Computed</th><th class="num">Abs Error</th><th class="num">% Error</th><th>Status</th></tr></thead>
          <tbody>{''.join(bench_rows)}</tbody>
        </table>
        """
    else:
        bench_html = '<p class="meta-note">Benchmark comparison data unavailable.</p>'

    # --- Section 5: N-1 Contingency Summary ---
    if n1 and n1.get("cases"):
        n1_rows = []
        for c in n1["cases"]:
            isl = c.get("islanded_buses") or []
            isl_txt = ", ".join(f"B{x}" for x in isl) if isl else "None"
            v_viol = c.get("voltage_violations", 0)
            t_viol = c.get("thermal_violations", 0)
            v_cnt = len(v_viol) if isinstance(v_viol, list) else v_viol
            t_cnt = len(t_viol) if isinstance(t_viol, list) else t_viol
            n1_rows.append(
                f"<tr>"
                f"<td><strong>{_esc(c.get('branch_id'))}</strong></td>"
                f"<td>{_esc(c.get('branch_name'))}</td>"
                f"<td>{'Yes' if c.get('converged') else 'No'}</td>"
                f"<td>{_esc(isl_txt)}</td>"
                f"<td class='num'>{_fmt(c.get('min_v_pu'), 4)}</td>"
                f"<td class='num'>{_fmt(c.get('max_loading_pct'), 1, '%')}</td>"
                f"<td class='num'>V:{_esc(v_cnt)} / T:{_esc(t_cnt)}</td>"
                f"<td>{_status_badge(str(c.get('severity', 'OK')))}</td>"
                f"</tr>"
            )
        worst = n1.get("worst_case")
        worst_txt = (
            f"{worst.get('branch_id')} (Vmin={_fmt(worst.get('min_v_pu'), 4)}, MaxLoad={_fmt(worst.get('max_loading_pct'), 1, '%')})"
            if isinstance(worst, dict)
            else _esc(worst)
        )
        n1_html = f"""
        <div class="kpi-grid">
          <div class="kpi"><div class="kpi-label">Contingencies Tested</div><div class="kpi-val">{_esc(n1.get('total_tested', len(n1['cases'])))}</div></div>
          <div class="kpi"><div class="kpi-label">Critical Cases</div><div class="kpi-val crit-text">{_esc(n1.get('critical_count', 0))}</div></div>
          <div class="kpi"><div class="kpi-label">Warning Cases</div><div class="kpi-val warn-text">{_esc(n1.get('warning_count', 0))}</div></div>
          <div class="kpi"><div class="kpi-label">Worst Outage</div><div class="kpi-val small-val">{worst_txt}</div></div>
        </div>
        <table>
          <thead><tr><th>Outage Branch</th><th>Description</th><th>Converged</th><th>Islanded Buses</th><th class="num">Min V (pu)</th><th class="num">Max Loading</th><th class="num">Violations</th><th>Severity</th></tr></thead>
          <tbody>{''.join(n1_rows)}</tbody>
        </table>
        """
    else:
        n1_html = '<p class="meta-note">N-1 contingency scan was not included in this snapshot.</p>'

    # --- Section 6: IEC Schedules ---
    sc_rows_html = []
    for r in iec_60909:
        sc_rows_html.append(
            f"<tr>"
            f"<td><strong>B{_esc(r.get('bus_id'))}</strong> {_esc(r.get('name'))}</td>"
            f"<td class='num'>{_fmt(r.get('v_base_kv'), 2)}</td>"
            f"<td class='num'>{_fmt(r.get('ik3_ka'), 3)}</td>"
            f"<td class='num'>{_fmt(r.get('ip_ka'), 3)}</td>"
            f"<td class='num'>{_fmt(r.get('ib_ka'), 3)}</td>"
            f"<td class='num'>{_fmt(r.get('ith_ka'), 3)}</td>"
            f"<td class='num'>{_fmt(r.get('ik1_ka'), 3)}</td>"
            f"<td class='num'>{_fmt(r.get('ik2_ka'), 3)}</td>"
            f"<td class='num'>{_fmt(r.get('ik2e_ka'), 3)}</td>"
            f"<td class='num'>{_fmt(r.get('sk_mva'), 1)}</td>"
            f"<td class='num'>{_fmt(r.get('kappa'), 3)}</td>"
            f"</tr>"
        )

    v_rows_html = [
        f"<tr><td><strong>B{_esc(r.get('bus_id'))}</strong></td><td>{_esc(r.get('name'))}</td>"
        f"<td class='num'>{_fmt(r.get('v_base_kv'), 2)}</td><td class='num'>{_fmt(r.get('v_pu'), 4)}</td>"
        f"<td class='num'>{_fmt(r.get('v_kv'), 2)}</td><td class='num'>{_fmt(r.get('min_limit_pu'), 2)} – {_fmt(r.get('max_limit_pu'), 2)}</td>"
        f"<td class='num'>{_fmt(r.get('deviation_pct'), 2, '%')}</td><td>{_status_badge(str(r.get('status', 'PASS')))}</td></tr>"
        for r in iec_60038
    ]

    tx_rows_html = [
        f"<tr><td><strong>{_esc(r.get('transformer_id'))}</strong></td><td>{_esc(r.get('name'))}</td>"
        f"<td class='num'>{_fmt(r.get('rated_mva'), 1)}</td><td>{_fmt(r.get('lv_kv'), 2)} / {_fmt(r.get('hv_kv'), 1)} kV</td>"
        f"<td class='num'>{_fmt(r.get('uk_pct'), 2, '%')}</td><td>{_esc(r.get('vector_group'))}</td>"
        f"<td class='num'>{_fmt(r.get('tap'), 4)}</td><td class='num'>{_fmt(r.get('loading_mva'), 2)} ({_fmt(r.get('loading_pct'), 1)}%)</td>"
        f"<td>{_status_badge(str(r.get('status', 'PASS')))}</td></tr>"
        for r in iec_60076
    ]

    cb_rows_html = [
        f"<tr><td><strong>{_esc(r.get('breaker_id'))}</strong></td><td>{_esc(r.get('name'))}</td>"
        f"<td class='num'>{_fmt(r.get('rated_kv'), 2)}</td><td class='num'>{_fmt(r.get('ik3_ka'), 3)}</td>"
        f"<td class='num'>{_fmt(r.get('ip_ka'), 3)}</td><td class='num'>{_fmt(r.get('selected_isc_ka'), 1)}</td>"
        f"<td class='num'>{_fmt(r.get('rated_making_ka'), 1)}</td><td class='num'>{_fmt(r.get('margin_pct'), 1, '%')}</td>"
        f"<td>{_status_badge(str(r.get('status', 'PASS')))}</td></tr>"
        for r in iec_62271
    ]

    ct_rows_html = [
        f"<tr><td><strong>{_esc(r.get('element_id'))}</strong></td><td>{_esc(r.get('name'))}</td>"
        f"<td class='num'>{_fmt(r.get('nominal_kv'), 2)}</td><td class='num'>{_fmt(r.get('i_nominal_a'), 1)}</td>"
        f"<td class='num'>{_fmt(r.get('i_load_a'), 1)}</td><td><strong>{_esc(r.get('ct_ratio'))}</strong></td>"
        f"<td>{_esc(r.get('ct_class_prot'))} / {_esc(r.get('ct_class_meas'))}</td><td>{_esc(r.get('vt_ratio'))}</td></tr>"
        for r in iec_61869
    ]

    cond_rows_html = []
    for r in iec_60287:
        spec = r.get("conductor_spec") or r.get("conductor") or r.get("cable_type") or "—"
        sel_s = r.get("selected_s_mm2", r.get("section_mm2", r.get("selected_mm2")))
        v_drop = r.get("voltage_drop_pct", r.get("v_drop_pct", r.get("dv_pct")))
        cond_rows_html.append(
            f"<tr>"
            f"<td><strong>{_esc(r.get('branch_id'))}</strong></td>"
            f"<td>{_esc(r.get('name'))}</td>"
            f"<td class='num'>{_fmt(r.get('nominal_kv', r.get('v_base_kv')), 2)}</td>"
            f"<td>{_esc(spec)}</td>"
            f"<td class='num'>{_fmt(r.get('iz_a'), 1)}</td>"
            f"<td class='num'>{_fmt(r.get('i_load_a'), 1)}</td>"
            f"<td class='num'>{_fmt(r.get('s_min_mm2'), 1)}</td>"
            f"<td class='num'>{_fmt(sel_s, 0)}</td>"
            f"<td class='num'>{_fmt(v_drop, 2, '%')}</td>"
            f"<td>{_status_badge(str(r.get('status', 'PASS')))}</td>"
            f"</tr>"
        )

    # --- Section 7: SIPROTEC 5 IED Settings Schedule ---
    ied_rows_html = []
    for ied in ieds:
        s = ied.get("settings", {}) or {}
        funcs = ", ".join(ied.get("functions", []) or [])
        z_str = (
            f"Z1:{_fmt(s.get('zone1_pct'), 0)}% / Z2:{_fmt(s.get('zone2_pct'), 0)}% / Z3:{_fmt(s.get('zone3_pct'), 0)}%"
            if float(s.get("zone1_pct", 0) or 0) > 0
            else "—"
        )
        diff_str = f"{_fmt(s.get('diff_pickup_pu'), 2)} pu" if float(s.get("diff_pickup_pu", 0) or 0) > 0 else "—"
        ied_rows_html.append(
            f"<tr>"
            f"<td><strong>{_esc(ied.get('ied_id'))}</strong></td>"
            f"<td>{_esc(ied.get('model'))}</td>"
            f"<td>{_esc(ied.get('bay_name'))}</td>"
            f"<td>{_esc(ied.get('protected_element_id'))} ({_esc(ied.get('breaker_id'))})</td>"
            f"<td>{_esc(ied.get('ct_ratio'))}<br/><span class='sub'>{_esc(ied.get('ip_address'))} | {_esc(ied.get('goose_appid'))}</span></td>"
            f"<td>{_esc(funcs)}</td>"
            f"<td class='num'>{_fmt(s.get('pickup_a'), 0)} A / TMS {_fmt(s.get('tms'), 2)} ({_esc(s.get('iec_curve'))})</td>"
            f"<td>{z_str}</td>"
            f"<td>{diff_str}</td>"
            f"<td>79:{'ON' if s.get('ar_enabled') else 'OFF'} / 50BF:{'ON' if s.get('bf_enabled') else 'OFF'}</td>"
            f"</tr>"
        )

    # --- Section 8: SOE & Fault Log ---
    soe_rows_html = []
    for ev in soe_log[:35]:
        soe_rows_html.append(
            f"<tr>"
            f"<td class='mono'>{_esc(ev.get('time_short', ev.get('timestamp')))}</td>"
            f"<td><strong>{_esc(ev.get('source'))}</strong></td>"
            f"<td>{_status_badge(str(ev.get('severity', 'INFO')))}</td>"
            f"<td>{_esc(ev.get('message'))}</td>"
            f"<td class='sub'>{_esc(ev.get('detail', ''))}</td>"
            f"</tr>"
        )

    fault_banner = ""
    if active_faults:
        flist = "; ".join(
            f"{f.get('fault_type')} on {f.get('target_type')} {f.get('target_id')} ({_fmt(f.get('fault_current_ka'), 2)} kA)"
            for f in active_faults
        )
        fault_banner = f'<div class="alert-crit"><strong>Active Fault Condition(s):</strong> {_esc(flist)}</div>'

    tx_block = (
        f"""
        <h3>6.3 IEC 60076 Power Transformer Schedule</h3>
        <table>
          <thead><tr><th>ID</th><th>Transformer</th><th class="num">Rated (MVA)</th><th>Voltage Ratio</th><th class="num">uk%</th><th>Vector Group</th><th class="num">Tap</th><th class="num">Loading</th><th>Status</th></tr></thead>
          <tbody>{''.join(tx_rows_html)}</tbody>
        </table>
        """
        if tx_rows_html
        else ""
    )

    cond_block = (
        f"""
        <h3>6.6 IEC 60287 / 60364 Conductor &amp; Cable Sizing Schedule</h3>
        <table>
          <thead><tr><th>Branch</th><th>Name</th><th class="num">Un (kV)</th><th>Conductor / Cable</th><th class="num">Iz (A)</th><th class="num">Ib (A)</th><th class="num">S_min (mm²)</th><th class="num">Selected (mm²)</th><th class="num">ΔV %</th><th>Status</th></tr></thead>
          <tbody>{''.join(cond_rows_html)}</tbody>
        </table>
        """
        if cond_rows_html
        else ""
    )

    tcc_summary = ""
    if tcc:
        tcc_summary = (
            f"<p class='meta-note'><strong>IEC 60255-151 Coordination:</strong> Path <strong>{_esc(tcc.get('active_path', 'default'))}</strong> "
            f"&nbsp;|&nbsp; CTI @ {_fmt(tcc.get('cti_test_current_a'), 0)} A = <strong>{_fmt(tcc.get('cti_seconds'), 3)} s</strong> "
            f"{_status_badge(str(tcc.get('cti_status', 'PASS')))} "
            f"&nbsp;|&nbsp; Ik_min = {_fmt(tcc.get('ik_min_a'), 0)} A, Ik_max = {_fmt(tcc.get('ik_max_a'), 0)} A</p>"
        )

    sc_mode = iec_design.get("sc_mode", "max").upper()
    c_factor = iec_design.get("c_factor", 1.10)
    tk_s = iec_design.get("tk_s", iec_60909[0].get("tk_s", 0.5) if iec_60909 else 0.5)

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>IEC Grid &amp; SIPROTEC 5 Engineering Report — {_esc(net_name)}</title>
  <style>
    :root {{
      --ink: #0f172a;
      --muted: #475569;
      --border: #cbd5e1;
      --bg-subtle: #f8fafc;
      --accent: #0369a1;
      --ok-bg: #dcfce7; --ok-fg: #166534;
      --warn-bg: #fef3c7; --warn-fg: #92400e;
      --crit-bg: #fee2e2; --crit-fg: #991b1b;
      --info-bg: #e0f2fe; --info-fg: #075985;
    }}
    * {{ box-sizing: border-box; }}
    body {{
      margin: 0;
      padding: 24px;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
      font-size: 12.5px;
      line-height: 1.45;
      color: var(--ink);
      background: #e2e8f0;
    }}
    .page {{
      max-width: 1080px;
      margin: 0 auto;
      background: #ffffff;
      padding: 32px 38px;
      border-radius: 6px;
      box-shadow: 0 4px 24px rgba(15, 23, 42, 0.08);
    }}
    .toolbar {{
      max-width: 1080px;
      margin: 0 auto 14px auto;
      display: flex;
      justify-content: space-between;
      align-items: center;
      background: #0f172a;
      color: #f8fafc;
      padding: 10px 18px;
      border-radius: 6px;
    }}
    .toolbar-meta {{ font-size: 12px; color: #cbd5e1; }}
    .btn-print {{
      background: #0284c7;
      color: #ffffff;
      border: none;
      padding: 8px 16px;
      border-radius: 4px;
      font-weight: 600;
      font-size: 12.5px;
      cursor: pointer;
    }}
    .btn-print:hover {{ background: #0369a1; }}
    header.doc-header {{
      border-bottom: 2.5px solid #0f172a;
      padding-bottom: 14px;
      margin-bottom: 20px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
    }}
    .doc-kicker {{
      text-transform: uppercase;
      letter-spacing: 0.08em;
      font-size: 10.5px;
      font-weight: 700;
      color: var(--accent);
      margin-bottom: 4px;
    }}
    h1 {{ margin: 0; font-size: 21px; font-weight: 700; color: #0f172a; }}
    .doc-sub {{ margin: 4px 0 0 0; color: var(--muted); font-size: 12px; }}
    .doc-stamp {{ text-align: right; font-size: 11px; color: var(--muted); white-space: nowrap; }}
    h2 {{
      margin: 26px 0 10px 0;
      font-size: 14.5px;
      font-weight: 700;
      color: #0f172a;
      border-left: 4px solid var(--accent);
      padding-left: 10px;
      page-break-after: avoid;
    }}
    h3 {{
      margin: 16px 0 6px 0;
      font-size: 12.5px;
      font-weight: 700;
      color: #1e293b;
      page-break-after: avoid;
    }}
    .kpi-grid {{
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 10px;
      margin: 10px 0 14px 0;
    }}
    .kpi {{
      border: 1px solid var(--border);
      background: var(--bg-subtle);
      border-radius: 5px;
      padding: 10px 12px;
    }}
    .kpi-label {{ font-size: 10.5px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }}
    .kpi-val {{ font-size: 15.5px; font-weight: 700; color: #0f172a; margin-top: 3px; }}
    .kpi-val.small-val {{ font-size: 12px; }}
    .crit-text {{ color: var(--crit-fg); }}
    .warn-text {{ color: var(--warn-fg); }}
    .meta-note {{ margin: 6px 0 10px 0; color: #334155; font-size: 12px; }}
    .alert-crit {{
      background: var(--crit-bg);
      color: var(--crit-fg);
      border: 1px solid #fca5a5;
      padding: 8px 12px;
      border-radius: 5px;
      margin-bottom: 14px;
    }}
    table {{
      width: 100%;
      border-collapse: collapse;
      margin: 6px 0 14px 0;
      font-size: 11.5px;
    }}
    th, td {{
      border: 1px solid #cbd5e1;
      padding: 5px 7px;
      text-align: left;
      vertical-align: middle;
    }}
    th {{
      background: #f1f5f9;
      font-weight: 700;
      color: #1e293b;
      white-space: nowrap;
    }}
    tbody tr:nth-child(even) {{ background: #f8fafc; }}
    .num {{ text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }}
    .mono {{ font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 11px; white-space: nowrap; }}
    .sub {{ font-size: 10.5px; color: var(--muted); }}
    .badge {{
      display: inline-block;
      padding: 1.5px 6px;
      border-radius: 3px;
      font-size: 10px;
      font-weight: 700;
      letter-spacing: 0.03em;
      white-space: nowrap;
    }}
    .badge-ok {{ background: var(--ok-bg); color: var(--ok-fg); }}
    .badge-warn {{ background: var(--warn-bg); color: var(--warn-fg); }}
    .badge-crit {{ background: var(--crit-bg); color: var(--crit-fg); }}
    .badge-info {{ background: var(--info-bg); color: var(--info-fg); }}
    .chart-box {{
      border: 1px solid var(--border);
      border-radius: 5px;
      padding: 10px 12px;
      margin: 10px 0 14px 0;
      background: #ffffff;
      page-break-inside: avoid;
    }}
    .chart-title {{ font-size: 11.5px; font-weight: 600; color: #334155; margin-bottom: 6px; }}
    details.compact-details summary {{ cursor: pointer; font-weight: 600; color: var(--accent); margin: 6px 0; }}
    footer.doc-footer {{
      margin-top: 28px;
      padding-top: 10px;
      border-top: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      font-size: 10.5px;
      color: var(--muted);
    }}
    @media print {{
      body {{ background: #ffffff; padding: 0; font-size: 10.5px; }}
      .toolbar {{ display: none !important; }}
      .page {{ box-shadow: none; max-width: 100%; padding: 0; border-radius: 0; }}
      .kpi-grid {{ gap: 6px; }}
      table {{ font-size: 10px; }}
      th, td {{ padding: 3.5px 5px; }}
      tr {{ page-break-inside: avoid; }}
      h2 {{ page-break-after: avoid; margin-top: 18px; }}
    }}
  </style>
</head>
<body>
  <div class="toolbar">
    <div class="toolbar-meta">IEC Power System &amp; SIPROTEC 5 Engineering Report &nbsp;|&nbsp; {_esc(net_name)}</div>
    <button class="btn-print" onclick="window.print()">Print / Save as PDF</button>
  </div>

  <div class="page">
    <header class="doc-header">
      <div>
        <div class="doc-kicker">IEC 60038 / 60909 / 60076 / 62271 / 61869 / 60287 / 60255 / 61850</div>
        <h1>Power System &amp; Protection Engineering Report</h1>
        <p class="doc-sub">{_esc(net_name)} — {_esc(net.get('description', ''))}</p>
      </div>
      <div class="doc-stamp">
        <div><strong>Generated:</strong> {_esc(generated_utc)}</div>
        <div><strong>Network ID:</strong> {_esc(net_id)} | <strong>Base:</strong> {_fmt(s_base, 1)} MVA</div>
        <div><strong>Nominal / Live Freq:</strong> {_fmt(freq_nom, 1)} Hz / {_fmt(freq_live, 2)} Hz</div>
      </div>
    </header>

    {fault_banner}

    <h2>1. Executive Summary</h2>
    <div class="kpi-grid">
      <div class="kpi">
        <div class="kpi-label">Total Generation</div>
        <div class="kpi-val">{_fmt(total_gen_mw, 2)} MW</div>
        <div class="sub">{_fmt(total_gen_mvar, 2)} Mvar</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Total Load Demand</div>
        <div class="kpi-val">{_fmt(total_load_mw, 2)} MW</div>
        <div class="sub">{_fmt(total_load_mvar, 2)} Mvar</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Active Power Losses</div>
        <div class="kpi-val">{_fmt(total_loss_mw, 3)} MW</div>
        <div class="sub">{_fmt(loss_pct, 2)}% of generation</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Bus Voltage Envelope</div>
        <div class="kpi-val">{_fmt(min_v, 4)} – {_fmt(max_v, 4)} pu</div>
        <div class="sub">Solver: {_esc(pf.get('algorithm_label', state.get('algorithm', 'NR')))}</div>
      </div>
    </div>
    <p class="meta-note">
      <strong>Compliance Summary:</strong>
      IEC 60038 Voltage: <strong>{v_pass}/{len(iec_60038)}</strong> PASS &nbsp;|&nbsp;
      IEC 62271 Switchgear: <strong>{cb_pass}/{len(iec_62271)}</strong> PASS &nbsp;|&nbsp;
      IEC 60287 Conductors: <strong>{cond_pass}/{len(iec_60287)}</strong> PASS &nbsp;|&nbsp;
      SIPROTEC 5 IEDs: <strong>{len(ieds)}</strong> configured &nbsp;|&nbsp;
      Unacked Alarms: <strong>{_esc(state.get('unacked_alarm_count', 0))}</strong>
    </p>

    <h2>2. Network Parameters &amp; IEC Adaptation</h2>
    <h3>2.1 Bus Schedule &amp; Live Power Flow Operating Point</h3>
    <table>
      <thead>
        <tr>
          <th>Bus</th><th>Name</th><th>Type</th><th class="num">Un (kV)</th><th>Load Class</th>
          <th class="num">P Load (MW)</th><th class="num">Q Load (Mvar)</th><th class="num">cos φ</th>
          <th>Shunt Cap (Mvar)</th><th class="num">V (pu)</th><th class="num">Angle</th><th>State</th>
        </tr>
      </thead>
      <tbody>{''.join(bus_rows_html)}</tbody>
    </table>

    <h3>2.2 Branch, Transformer &amp; Tie-Switch Schedule</h3>
    <table>
      <thead>
        <tr>
          <th>Branch</th><th>Name</th><th>From → To</th><th>Type</th>
          <th class="num">R (pu)</th><th class="num">X (pu)</th><th class="num">S_n (MVA)</th>
          <th class="num">P (MW)</th><th class="num">Q (Mvar)</th><th class="num">Loss (MW)</th>
          <th class="num">Loading</th><th>Status</th>
        </tr>
      </thead>
      <tbody>{''.join(branch_rows_html)}</tbody>
    </table>

    <h2>3. Load Selection &amp; 24-Hour QSTS Summary</h2>
    {qsts_section_html}

    <h2>4. Power Flow &amp; Benchmark Validation</h2>
    {bench_html}

    <h2>5. N-1 Contingency Security Summary</h2>
    {n1_html}

    <h2>6. IEC Standards Engineering Schedules</h2>
    <h3>6.1 IEC 60909-0 Short-Circuit Study (Mode: {_esc(sc_mode)}, c = {_fmt(c_factor, 2)}, t_k = {_fmt(tk_s, 2)} s)</h3>
    <table>
      <thead>
        <tr>
          <th>Bus</th><th class="num">Un (kV)</th><th class="num">Ik''3 (kA)</th><th class="num">ip (kA)</th>
          <th class="num">Ib (kA)</th><th class="num">Ith (kA)</th><th class="num">Ik''1 (kA)</th>
          <th class="num">Ik''2 (kA)</th><th class="num">Ik''2E (kA)</th><th class="num">Sk'' (MVA)</th><th class="num">κ</th>
        </tr>
      </thead>
      <tbody>{''.join(sc_rows_html)}</tbody>
    </table>

    <h3>6.2 IEC 60038 Voltage Tolerance Compliance</h3>
    <table>
      <thead>
        <tr><th>Bus</th><th>Name</th><th class="num">Un (kV)</th><th class="num">V (pu)</th><th class="num">V (kV)</th><th class="num">Limits (pu)</th><th class="num">Deviation</th><th>Status</th></tr>
      </thead>
      <tbody>{''.join(v_rows_html)}</tbody>
    </table>

    {tx_block}

    <h3>6.4 IEC 62271-100 Circuit Breaker Adequacy Schedule</h3>
    <table>
      <thead>
        <tr><th>Breaker</th><th>Name</th><th class="num">Ur (kV)</th><th class="num">Ik''3 (kA)</th><th class="num">ip (kA)</th><th class="num">Isc Rated (kA)</th><th class="num">Ima Rated (kA)</th><th class="num">Margin</th><th>Status</th></tr>
      </thead>
      <tbody>{''.join(cb_rows_html)}</tbody>
    </table>

    <h3>6.5 IEC 61869 CT / VT Instrument Transformer Schedule</h3>
    <table>
      <thead>
        <tr><th>Element</th><th>Name</th><th class="num">Un (kV)</th><th class="num">In (A)</th><th class="num">I_load (A)</th><th>CT Ratio</th><th>CT Accuracy</th><th>VT Ratio</th></tr>
      </thead>
      <tbody>{''.join(ct_rows_html)}</tbody>
    </table>

    {cond_block}
    {tcc_summary}

    <h2>7. SIPROTEC 5 IED Settings Schedule</h2>
    <table>
      <thead>
        <tr>
          <th>IED ID</th><th>Model</th><th>Bay</th><th>Protected Element</th><th>CT / IEC 61850</th>
          <th>ANSI Functions</th><th class="num">51 IDMT Settings</th><th>21 Distance Zones</th>
          <th>87 Diff</th><th>79 / 50BF</th>
        </tr>
      </thead>
      <tbody>{''.join(ied_rows_html)}</tbody>
    </table>

    <h2>8. Recent Sequence of Events (SOE) &amp; Fault Log</h2>
    <p class="meta-note">Total Alarms Recorded: <strong>{len(alarms)}</strong> (Unacknowledged: <strong>{_esc(state.get('unacked_alarm_count', 0))}</strong>) &nbsp;|&nbsp; Showing latest {len(soe_rows_html)} SOE entries.</p>
    <table>
      <thead>
        <tr><th>Time (UTC)</th><th>Source</th><th>Severity</th><th>Event Message</th><th>Details</th></tr>
      </thead>
      <tbody>{''.join(soe_rows_html) if soe_rows_html else '<tr><td colspan="5">No SOE events recorded.</td></tr>'}</tbody>
    </table>

    <footer class="doc-footer">
      <span>IEC Grid &amp; Siemens SIPROTEC 5 Co-Simulation Platform</span>
      <span>Self-Contained Engineering Dossier — Print / Save as PDF Ready</span>
    </footer>
  </div>
</body>
</html>
"""
