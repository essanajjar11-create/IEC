import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpDown,
  Award,
  CheckCircle2,
  Clock,
  Download,
  Gauge,
  GitBranch,
  Play,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
  Zap,
} from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';
import type {
  BenchmarkResponse,
  CompareResponse,
  LoadProfileType,
  N1ContingencyCase,
  N1ContingencyResponse,
  PvCurveResponse,
  QstsResponse,
  ReconfigurationResult,
  ScadaState,
} from '../types/scada';

interface PowerFlowViewProps {
  state: ScadaState;
  onRefreshState: () => void;
  onToast: (msg: string, kind?: 'info' | 'error') => void;
}

type PfSubTab = 'solver' | 'qsts' | 'n1' | 'stability' | 'benchmark';
type N1SortKey = 'severity' | 'branch_id' | 'min_v_pu' | 'max_loading_pct' | 'islanded';

const SEVERITY_RANK: Record<N1ContingencyCase['severity'], number> = {
  CRITICAL: 3,
  WARNING: 2,
  OK: 1,
};

const PROFILE_OPTIONS: Array<{ value: LoadProfileType; label: string }> = [
  { value: 'mixed', label: 'Mixed Feeder (IEC Default)' },
  { value: 'residential', label: 'Residential Evening Peak' },
  { value: 'industrial', label: 'Industrial Daytime Shift' },
  { value: 'commercial', label: 'Commercial Office Peak' },
];

export function PowerFlowView({ state, onRefreshState, onToast }: PowerFlowViewProps) {
  const [subTab, setSubTab] = useState<PfSubTab>('solver');

  // Solver & Compare state
  const [alg, setAlg] = useState<'nr' | 'mnr' | 'fdlf' | 'bfs'>(state.algorithm);
  const [zipPreset, setZipPreset] = useState<string>(state.zip_preset);
  const [qLimits, setQLimits] = useState(true);
  const [oltc, setOltc] = useState(true);
  const [busy, setBusy] = useState(false);
  const [compare, setCompare] = useState<CompareResponse | null>(null);

  // 24h QSTS state
  const [qstsProfile, setQstsProfile] = useState<LoadProfileType>('mixed');
  const [qstsZip, setQstsZip] = useState<string>('per_bus');
  const [autoCapControl, setAutoCapControl] = useState<boolean>(true);
  const [qstsBusy, setQstsBusy] = useState(false);
  const [qstsResult, setQstsResult] = useState<QstsResponse | null>(null);

  // N-1 Contingency state
  const [n1Zip, setN1Zip] = useState<string>('constant_pq');
  const [n1Busy, setN1Busy] = useState(false);
  const [n1Result, setN1Result] = useState<N1ContingencyResponse | null>(null);
  const [n1SortKey, setN1SortKey] = useState<N1SortKey>('severity');
  const [n1SortDesc, setN1SortDesc] = useState<boolean>(true);

  // P-V Stability & Optimal Reconfig state
  const defaultTargetBus = state.network.network_id === 'ieee33_iec' ? 18 : 5;
  const [pvBusId, setPvBusId] = useState<number>(defaultTargetBus);
  const [pvZip, setPvZip] = useState<string>('constant_pq');
  const [pvBusy, setPvBusy] = useState(false);
  const [pvResult, setPvResult] = useState<PvCurveResponse | null>(null);

  const [reconfigBusy, setReconfigBusy] = useState(false);
  const [reconfigResult, setReconfigResult] = useState<ReconfigurationResult | null>(null);
  const [reconfigApplied, setReconfigApplied] = useState(false);

  // Benchmark Validation state
  const [benchBusy, setBenchBusy] = useState(false);
  const [benchmark, setBenchmark] = useState<BenchmarkResponse | null>(null);

  const pf = state.power_flow;
  const networkId = state.network.network_id;

  // Reset network-dependent analysis results when switching 9-bus / 33-bus
  useEffect(() => {
    setCompare(null);
    setQstsResult(null);
    setN1Result(null);
    setPvResult(null);
    setReconfigResult(null);
    setReconfigApplied(false);
    setPvBusId(networkId === 'ieee33_iec' ? 18 : 5);
  }, [networkId]);

  const loadBenchmark = async (silent = false) => {
    setBenchBusy(true);
    try {
      const res = await api.getBenchmark();
      setBenchmark(res);
    } catch (e) {
      if (!silent) {
        onToast(e instanceof Error ? e.message : 'Failed to load benchmark validation', 'error');
      }
    } finally {
      setBenchBusy(false);
    }
  };

  useEffect(() => {
    if (subTab === 'benchmark' || benchmark?.network_id !== networkId) {
      loadBenchmark(subTab !== 'benchmark');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [networkId, subTab]);

  // Build ZIP preset options guaranteeing "Per-Bus Class" (`per_bus`) is always selectable
  const zipOptions = useMemo(() => {
    const list = Object.values(state.zip_presets);
    const hasPerBus = list.some((z) => z.name === 'per_bus');
    const formatted = list.map((z) => ({
      value: z.name,
      label:
        z.name === 'per_bus'
          ? 'Per-Bus Class (Auto ZIP)'
          : `${z.label} (${z.z}/${z.i}/${z.p})`,
    }));
    if (!hasPerBus) {
      formatted.push({ value: 'per_bus', label: 'Per-Bus Class (Auto ZIP)' });
    }
    return formatted;
  }, [state.zip_presets]);

  const pqBuses = useMemo(
    () => state.network.buses.filter((b) => b.bus_type === 'PQ'),
    [state.network.buses]
  );

  // --- Handlers ---
  const handleRun = async () => {
    setBusy(true);
    try {
      const res = await api.runPowerFlow({
        algorithm: alg,
        zip_preset: zipPreset,
        enforce_q_limits: qLimits,
        oltc_enabled: oltc,
      });
      onRefreshState();
      onToast(
        `${res.algorithm_label}: ${res.converged ? 'Converged' : 'Did not converge'} (${res.iterations} iter)`,
        res.converged ? 'info' : 'error'
      );
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Power flow failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCompare = async () => {
    setBusy(true);
    try {
      const res = await api.comparePowerFlow(zipPreset);
      setCompare(res);
      onToast('Completed 4-algorithm benchmark comparison');
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Comparison failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleRunQsts = async () => {
    setQstsBusy(true);
    try {
      const res = await api.runQsts({
        profile_name: qstsProfile,
        zip_preset: qstsZip,
        auto_cap_control: autoCapControl,
      });
      setQstsResult(res);
      onToast(`24h QSTS complete: ${res.total_energy_mwh.toFixed(1)} MWh, ${res.loss_pct.toFixed(2)}% loss`);
    } catch (e) {
      onToast(e instanceof Error ? e.message : '24h QSTS simulation failed', 'error');
    } finally {
      setQstsBusy(false);
    }
  };

  const handleRunN1 = async () => {
    setN1Busy(true);
    try {
      const res = await api.runN1(n1Zip);
      setN1Result(res);
      onToast(
        `N-1 Scan complete: ${res.total_tested} outages tested (${res.critical_count} critical, ${res.warning_count} warnings)`,
        res.critical_count > 0 ? 'error' : 'info'
      );
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'N-1 contingency scan failed', 'error');
    } finally {
      setN1Busy(false);
    }
  };

  const handleRunPv = async () => {
    setPvBusy(true);
    try {
      const res = await api.runPvCurve({
        target_bus_id: pvBusId,
        zip_preset: pvZip,
      });
      setPvResult(res);
      onToast(`P-V Curve Bus ${res.target_bus_id}: λ_max = ${res.lambda_max.toFixed(2)} (margin +${res.stability_margin_mw.toFixed(2)} MW)`);
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'P-V nose curve calculation failed', 'error');
    } finally {
      setPvBusy(false);
    }
  };

  const handleReconfigure = async (apply: boolean) => {
    setReconfigBusy(true);
    try {
      const res = await api.runReconfigure(apply);
      setReconfigResult(res.reconfiguration);
      setReconfigApplied(res.applied);
      if (res.applied) {
        onRefreshState();
        onToast(
          `Applied optimal reconfiguration: losses reduced by ${res.reconfiguration.loss_reduction_pct?.toFixed(1) ?? '0'}%`
        );
      } else if (res.reconfiguration.applicable) {
        onToast(
          `Found optimal radial topology: ${((res.reconfiguration.opt_loss_mw ?? 0) * 1000).toFixed(1)} kW (-${res.reconfiguration.loss_reduction_pct?.toFixed(1) ?? '0'}%)`
        );
      } else {
        onToast(res.reconfiguration.message);
      }
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Optimal reconfiguration failed', 'error');
    } finally {
      setReconfigBusy(false);
    }
  };

  const exportCsv = () => {
    if (!pf) return;
    const headers = [
      'bus_id',
      'name',
      'type',
      'load_class',
      'v_pu',
      'v_kv',
      'angle_deg',
      'p_gen_mw',
      'q_gen_mvar',
      'p_load_mw',
      'q_load_mvar',
      'power_factor',
      'shunt_q_mvar',
    ];
    const rows = pf.buses.map((b) =>
      [
        b.bus_id,
        b.name,
        b.bus_type,
        b.load_class ?? 'mixed',
        b.v_pu,
        b.v_kv,
        b.angle_deg,
        b.p_gen_mw,
        b.q_gen_mvar,
        b.p_load_mw,
        b.q_load_mvar,
        b.power_factor ?? 1.0,
        b.shunt_q_mvar ?? 0.0,
      ].join(',')
    );
    const blob = new Blob([[headers.join(','), ...rows].join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${state.network.network_id}_powerflow.csv`;
    a.click();
  };

  const toggleN1Sort = (key: N1SortKey) => {
    if (n1SortKey === key) {
      setN1SortDesc((d) => !d);
    } else {
      setN1SortKey(key);
      setN1SortDesc(key !== 'branch_id' && key !== 'min_v_pu');
    }
  };

  const sortedN1Cases = useMemo(() => {
    if (!n1Result) return [];
    const copy = [...n1Result.cases];
    copy.sort((a, b) => {
      let cmp = 0;
      switch (n1SortKey) {
        case 'severity':
          cmp = SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity];
          if (cmp === 0) cmp = a.max_loading_pct - b.max_loading_pct;
          break;
        case 'branch_id':
          cmp = a.branch_id.localeCompare(b.branch_id);
          break;
        case 'min_v_pu':
          cmp = a.min_v_pu - b.min_v_pu;
          break;
        case 'max_loading_pct':
          cmp = a.max_loading_pct - b.max_loading_pct;
          break;
        case 'islanded':
          cmp = a.islanded_buses.length - b.islanded_buses.length;
          break;
      }
      return n1SortDesc ? -cmp : cmp;
    });
    return copy;
  }, [n1Result, n1SortKey, n1SortDesc]);

  const convData = (pf?.iteration_history ?? []).map((h) => ({
    iter: h.iter,
    mismatch: Math.max(h.max_mismatch, 1e-10),
  }));

  const voltData = (pf?.buses ?? []).map((b) => ({
    bus: `B${b.bus_id}`,
    v_pu: b.energized ? b.v_pu : 0,
  }));

  const qstsVDomain = useMemo<[number, number]>(() => {
    if (!qstsResult || qstsResult.hourly.length === 0) return [0.88, 1.06];
    const minV = Math.min(...qstsResult.hourly.map((h) => h.min_v_pu), 0.94);
    const maxV = Math.max(...qstsResult.hourly.map((h) => h.max_v_pu), 1.06);
    return [Math.max(0.8, Math.floor((minV - 0.015) * 50) / 50), Math.min(1.12, Math.ceil((maxV + 0.015) * 50) / 50)];
  }, [qstsResult]);

  const pvVDomain = useMemo<[number, number]>(() => {
    if (!pvResult || pvResult.points.length === 0) return [0.5, 1.08];
    const minV = Math.min(...pvResult.points.map((p) => Math.min(p.v_target_pu, p.min_v_pu)));
    return [Math.max(0.3, Math.floor((minV - 0.04) * 20) / 20), 1.08];
  }, [pvResult]);

  const SUB_TABS: Array<{ id: PfSubTab; label: string; icon: typeof SlidersHorizontal }> = [
    { id: 'solver', label: 'Solver & Compare', icon: SlidersHorizontal },
    { id: 'qsts', label: '24h QSTS', icon: Clock },
    { id: 'n1', label: 'N-1 Contingency', icon: ShieldAlert },
    { id: 'stability', label: 'P-V Stability & Reconfig', icon: Gauge },
    { id: 'benchmark', label: 'Benchmark Validation', icon: Award },
  ];

  return (
    <div className="space-y-4">
      {/* Sub-tab Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0F172A] p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {SUB_TABS.map((t) => {
            const Icon = t.icon;
            const active = subTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded border px-3 py-1.5 text-xs font-medium transition-colors ${
                  active
                    ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                    : 'border-slate-700/80 bg-slate-900 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          <span className="rounded border border-slate-700 bg-slate-950 px-2 py-0.5 font-mono-num text-slate-300">
            {state.network.name}
          </span>
        </div>
      </div>

      {/* ===================== TAB 1: SOLVER & COMPARE ===================== */}
      {subTab === 'solver' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0F172A] p-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={alg}
                onChange={(e) => setAlg(e.target.value as 'nr' | 'mnr' | 'fdlf' | 'bfs')}
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-sky-500 focus:outline-none"
              >
                <option value="nr">Newton-Raphson (Full Polar)</option>
                <option value="mnr">Modified NR (Iwamoto + OLTC + Q-Lim)</option>
                <option value="fdlf">Fast Decoupled (Stott-Alsac XB)</option>
                <option value="bfs">Backward/Forward Sweep (Radial)</option>
              </select>

              <select
                value={zipPreset}
                onChange={(e) => setZipPreset(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-sky-500 focus:outline-none"
              >
                {zipOptions.map((z) => (
                  <option key={z.value} value={z.value}>
                    ZIP: {z.label}
                  </option>
                ))}
              </select>

              <label className="flex items-center gap-1.5 text-xs text-slate-300">
                <input type="checkbox" checked={qLimits} onChange={(e) => setQLimits(e.target.checked)} className="accent-sky-500" />
                Q-Limits
              </label>
              <label className="flex items-center gap-1.5 text-xs text-slate-300">
                <input type="checkbox" checked={oltc} onChange={(e) => setOltc(e.target.checked)} className="accent-sky-500" />
                OLTC Tap
              </label>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={handleRun}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                Solve Power Flow
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={handleCompare}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Compare All 4
              </button>
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800"
              >
                <Download className="h-3.5 w-3.5" />
                CSV
              </button>
            </div>
          </div>

          {/* KPI cards */}
          {pf && (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              {[
                { label: 'Status', val: pf.converged ? 'CONVERGED' : 'NO CONV', color: pf.converged ? 'text-emerald-400' : 'text-red-400' },
                { label: 'Iterations / Time', val: `${pf.iterations} / ${pf.solve_time_ms.toFixed(2)} ms`, color: 'text-sky-300' },
                { label: 'Total Generation', val: `${pf.total_gen_mw.toFixed(2)} MW`, color: 'text-emerald-300' },
                { label: 'Active Losses', val: `${pf.total_loss_mw.toFixed(4)} MW`, color: 'text-amber-300' },
                { label: 'Voltage Range', val: `${pf.min_v_pu.toFixed(4)}–${pf.max_v_pu.toFixed(4)} pu`, color: 'text-slate-100' },
              ].map((k) => (
                <div key={k.label} className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{k.label}</div>
                  <div className={`mt-1 font-mono-num text-sm font-semibold ${k.color}`}>{k.val}</div>
                </div>
              ))}
            </div>
          )}

          {/* Algorithm Comparison Benchmark Table */}
          {compare && (
            <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0F172A] p-3">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-emerald-300">
                Algorithm Comparison Benchmark ({compare.network_id} · ZIP={compare.zip_preset})
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Algorithm</th>
                    <th className="py-2 pr-3">Status</th>
                    <th className="py-2 pr-3">Iters</th>
                    <th className="py-2 pr-3">Time (ms)</th>
                    <th className="py-2 pr-3">Max Mismatch</th>
                    <th className="py-2 pr-3">Loss (MW)</th>
                    <th className="py-2 pr-3">Vmin–Vmax (pu)</th>
                    <th className="py-2">Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {compare.summary.map((row) => (
                    <tr key={row.algorithm} className="hover:bg-slate-800/40">
                      <td className="py-2 pr-3 font-medium text-slate-100">{row.label}</td>
                      <td className="py-2 pr-3">
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            row.converged ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'
                          }`}
                        >
                          {row.converged ? 'PASS' : 'FAIL'}
                        </span>
                      </td>
                      <td className="py-2 pr-3 font-mono-num text-slate-200">{row.iterations}</td>
                      <td className="py-2 pr-3 font-mono-num text-slate-200">{row.solve_time_ms.toFixed(2)}</td>
                      <td className="py-2 pr-3 font-mono-num text-slate-300">{row.max_mismatch.toExponential(2)}</td>
                      <td className="py-2 pr-3 font-mono-num text-amber-300">{row.total_loss_mw.toFixed(4)}</td>
                      <td className="py-2 pr-3 font-mono-num text-sky-300">
                        {row.min_v_pu.toFixed(4)}–{row.max_v_pu.toFixed(4)}
                      </td>
                      <td className="py-2 text-slate-400">{row.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Charts */}
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
              <div className="mb-2 text-xs font-semibold text-slate-200">Convergence Profile (Log Mismatch)</div>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={convData}>
                    <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
                    <XAxis dataKey="iter" stroke="#64748B" fontSize={11} />
                    <YAxis
                      scale="log"
                      domain={['auto', 'auto']}
                      stroke="#64748B"
                      fontSize={11}
                      tickFormatter={(v) => Number(v).toExponential(0)}
                    />
                    <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 11 }} />
                    <Line type="monotone" dataKey="mismatch" stroke="#38BDF8" strokeWidth={2} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
              <div className="mb-2 text-xs font-semibold text-slate-200">Bus Voltage Profile (IEC 60038 Bounds)</div>
              <div className="h-56">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={voltData}>
                    <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
                    <XAxis dataKey="bus" stroke="#64748B" fontSize={10} />
                    <YAxis domain={[0.85, 1.1]} stroke="#64748B" fontSize={11} />
                    <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 11 }} />
                    <ReferenceLine y={0.95} stroke="#F59E0B" strokeDasharray="4 4" />
                    <ReferenceLine y={1.05} stroke="#F59E0B" strokeDasharray="4 4" />
                    <Bar dataKey="v_pu" fill="#22C55E" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Bus table */}
          {pf && (
            <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0F172A] p-3">
              <div className="mb-2 flex items-center justify-between">
                <div className="text-xs font-semibold text-slate-200">Bus Results Table</div>
                <span className="font-mono-num text-[10px] text-slate-400">
                  {pf.energized_bus_count}/{pf.total_bus_count} buses energized · ZIP: {pf.zip_preset}
                </span>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Bus</th>
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Type</th>
                    <th className="py-2 pr-3">V (pu)</th>
                    <th className="py-2 pr-3">V (kV)</th>
                    <th className="py-2 pr-3">Angle (°)</th>
                    <th className="py-2 pr-3">Pgen (MW)</th>
                    <th className="py-2 pr-3">Qgen (Mvar)</th>
                    <th className="py-2 pr-3">Pload (MW)</th>
                    <th className="py-2 pr-3">Qload (Mvar)</th>
                    <th className="py-2 pr-3">cos φ</th>
                    <th className="py-2">Shunt Mvar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {pf.buses.map((b) => {
                    const pfVal = typeof b.power_factor === 'number' ? b.power_factor : 1.0;
                    const shuntQ = typeof b.shunt_q_mvar === 'number' ? b.shunt_q_mvar : 0.0;
                    const hasLoad = Math.abs(b.p_load_mw) > 1e-6 || Math.abs(b.q_load_mvar) > 1e-6;
                    return (
                      <tr key={b.bus_id} className="hover:bg-slate-800/40">
                        <td className="py-1.5 pr-3 font-mono-num font-semibold text-slate-200">{b.bus_id}</td>
                        <td className="py-1.5 pr-3 text-slate-300">{b.name}</td>
                        <td className="py-1.5 pr-3 text-[10px] text-slate-400">
                          {b.bus_type}
                          {b.load_class && b.bus_type === 'PQ' && hasLoad && (
                            <span className="ml-1 rounded bg-slate-800 px-1 py-0.5 text-[9px] uppercase text-slate-400">
                              {b.load_class.slice(0, 3)}
                            </span>
                          )}
                        </td>
                        <td
                          className={`py-1.5 pr-3 font-mono-num font-semibold ${
                            !b.energized ? 'text-slate-500' : b.v_pu < 0.95 ? 'text-amber-300' : 'text-emerald-400'
                          }`}
                        >
                          {b.v_pu.toFixed(4)}
                        </td>
                        <td className="py-1.5 pr-3 font-mono-num text-slate-200">{b.v_kv.toFixed(2)}</td>
                        <td className="py-1.5 pr-3 font-mono-num text-slate-300">{b.angle_deg.toFixed(2)}</td>
                        <td className="py-1.5 pr-3 font-mono-num text-emerald-300">{b.p_gen_mw.toFixed(2)}</td>
                        <td className="py-1.5 pr-3 font-mono-num text-slate-300">{b.q_gen_mvar.toFixed(2)}</td>
                        <td className="py-1.5 pr-3 font-mono-num text-amber-300">{b.p_load_mw.toFixed(3)}</td>
                        <td className="py-1.5 pr-3 font-mono-num text-slate-300">{b.q_load_mvar.toFixed(3)}</td>
                        <td
                          className={`py-1.5 pr-3 font-mono-num ${
                            !hasLoad ? 'text-slate-500' : pfVal < 0.9 ? 'text-amber-300' : 'text-sky-300'
                          }`}
                        >
                          {hasLoad ? pfVal.toFixed(3) : '—'}
                        </td>
                        <td
                          className={`py-1.5 font-mono-num font-medium ${
                            shuntQ > 1e-4 ? 'text-cyan-300' : 'text-slate-500'
                          }`}
                        >
                          {shuntQ > 1e-4 ? `+${shuntQ.toFixed(2)}` : '0.00'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* ===================== TAB 2: 24H QSTS ===================== */}
      {subTab === 'qsts' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0F172A] p-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={qstsProfile}
                onChange={(e) => setQstsProfile(e.target.value as LoadProfileType)}
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-sky-500 focus:outline-none"
              >
                {PROFILE_OPTIONS.map((p) => (
                  <option key={p.value} value={p.value}>
                    Profile: {p.label}
                  </option>
                ))}
              </select>

              <select
                value={qstsZip}
                onChange={(e) => setQstsZip(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-sky-500 focus:outline-none"
              >
                {zipOptions.map((z) => (
                  <option key={z.value} value={z.value}>
                    ZIP: {z.label}
                  </option>
                ))}
              </select>

              <label className="flex cursor-pointer items-center gap-2 rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200">
                <input
                  type="checkbox"
                  checked={autoCapControl}
                  onChange={(e) => setAutoCapControl(e.target.checked)}
                  className="accent-cyan-400"
                />
                Auto Shunt Capacitors (V &lt; 0.96 pu)
              </label>
            </div>

            <button
              type="button"
              disabled={qstsBusy}
              onClick={handleRunQsts}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" />
              {qstsBusy ? 'Simulating 24h...' : 'Run 24h QSTS'}
            </button>
          </div>

          {!qstsResult ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-700 bg-[#0F172A]/70 p-10 text-center">
              <Clock className="h-8 w-8 text-sky-400/80" />
              <div className="mt-3 text-sm font-semibold text-slate-100">
                24-Hour Quasi-Static Time-Series (QSTS) Simulation
              </div>
              <p className="mt-1 max-w-lg text-xs text-slate-400">
                Evaluate hourly energy consumption, active losses, voltage regulation envelope (IEC 60038), and automatic voltage-controlled shunt capacitor switching across a 24-hour load cycle.
              </p>
              <button
                type="button"
                disabled={qstsBusy}
                onClick={handleRunQsts}
                className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                Run 24h QSTS
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
                <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Daily Energy</div>
                  <div className="mt-1 font-mono-num text-sm font-semibold text-sky-300">
                    {qstsResult.total_energy_mwh.toFixed(2)} MWh
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Daily Losses</div>
                  <div className="mt-1 font-mono-num text-sm font-semibold text-amber-300">
                    {qstsResult.total_loss_mwh.toFixed(3)} MWh ({qstsResult.loss_pct.toFixed(2)}%)
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Peak Load / Hour</div>
                  <div className="mt-1 font-mono-num text-sm font-semibold text-emerald-300">
                    {qstsResult.peak_load_mw.toFixed(2)} MW @ {String(qstsResult.peak_hour).padStart(2, '0')}:00
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Min Voltage / Hour</div>
                  <div
                    className={`mt-1 font-mono-num text-sm font-semibold ${
                      qstsResult.min_v_pu < 0.95 ? 'text-amber-300' : 'text-emerald-400'
                    }`}
                  >
                    {qstsResult.min_v_pu.toFixed(4)} pu @ {String(qstsResult.worst_v_hour).padStart(2, '0')}:00
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Cap Switch Events</div>
                  <div className="mt-1 font-mono-num text-sm font-semibold text-cyan-300">
                    {qstsResult.cap_switch_events} ({qstsResult.auto_cap_control ? 'Auto ON' : 'Manual'})
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <div className="text-xs font-semibold text-slate-200">24-Hour Load &amp; Active Loss Profile</div>
                    <span className="font-mono-num text-[10px] text-slate-400">
                      {qstsResult.profile_name} · ZIP={qstsResult.zip_preset}
                    </span>
                  </div>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <ComposedChart data={qstsResult.hourly}>
                        <defs>
                          <linearGradient id="qstsLoadFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#38BDF8" stopOpacity={0.35} />
                            <stop offset="95%" stopColor="#38BDF8" stopOpacity={0.03} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
                        <XAxis dataKey="label" stroke="#64748B" fontSize={10} interval={2} />
                        <YAxis yAxisId="left" stroke="#38BDF8" fontSize={10} unit=" MW" />
                        <YAxis yAxisId="right" orientation="right" stroke="#F59E0B" fontSize={10} unit=" MW" />
                        <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 11 }} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <Area
                          yAxisId="left"
                          type="monotone"
                          dataKey="total_load_mw"
                          name="Total Load (MW)"
                          stroke="#38BDF8"
                          strokeWidth={2}
                          fill="url(#qstsLoadFill)"
                          isAnimationActive={false}
                        />
                        <Line
                          yAxisId="right"
                          type="monotone"
                          dataKey="total_loss_mw"
                          name="Active Losses (MW)"
                          stroke="#F59E0B"
                          strokeWidth={2}
                          dot={{ r: 2 }}
                          isAnimationActive={false}
                        />
                      </ComposedChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <div className="text-xs font-semibold text-slate-200">24-Hour Min / Max Bus Voltage Envelope</div>
                    <span className="font-mono-num text-[10px] text-amber-300">IEC 60038 Limit: 0.95 pu</span>
                  </div>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <LineChart data={qstsResult.hourly}>
                        <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
                        <XAxis dataKey="label" stroke="#64748B" fontSize={10} interval={2} />
                        <YAxis domain={qstsVDomain} stroke="#64748B" fontSize={10} tickFormatter={(v) => Number(v).toFixed(2)} />
                        <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 11 }} />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        <ReferenceLine
                          y={0.95}
                          stroke="#F59E0B"
                          strokeDasharray="5 4"
                          label={{ value: '0.95 pu Min', position: 'insideTopRight', fill: '#F59E0B', fontSize: 10 }}
                        />
                        <ReferenceLine y={1.05} stroke="#475569" strokeDasharray="4 4" />
                        <Line
                          type="monotone"
                          dataKey="min_v_pu"
                          name="System Vmin (pu)"
                          stroke="#22C55E"
                          strokeWidth={2.4}
                          dot={{ r: 2.5 }}
                          isAnimationActive={false}
                        />
                        <Line
                          type="monotone"
                          dataKey="max_v_pu"
                          name="System Vmax (pu)"
                          stroke="#94A3B8"
                          strokeWidth={1.6}
                          strokeDasharray="4 3"
                          dot={false}
                          isAnimationActive={false}
                        />
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ===================== TAB 3: N-1 CONTINGENCY ===================== */}
      {subTab === 'n1' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0F172A] p-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={n1Zip}
                onChange={(e) => setN1Zip(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-sky-500 focus:outline-none"
              >
                {zipOptions.map((z) => (
                  <option key={z.value} value={z.value}>
                    ZIP: {z.label}
                  </option>
                ))}
              </select>
              <span className="text-xs text-slate-400">
                Single-branch outage security screening (voltage &lt; 0.95 pu, thermal &gt; 100%, islanding)
              </span>
            </div>

            <button
              type="button"
              disabled={n1Busy}
              onClick={handleRunN1}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              <ShieldAlert className="h-3.5 w-3.5" />
              {n1Busy ? 'Scanning Contingencies...' : 'Run N-1 Scan'}
            </button>
          </div>

          {!n1Result ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-700 bg-[#0F172A]/70 p-10 text-center">
              <ShieldAlert className="h-8 w-8 text-amber-400/80" />
              <div className="mt-3 text-sm font-semibold text-slate-100">N-1 Deterministic Security Assessment</div>
              <p className="mt-1 max-w-lg text-xs text-slate-400">
                Sequentially trips each active transmission line, transformer, or feeder section to identify bus islanding, IEC 60038 undervoltage, and thermal overloads.
              </p>
              <button
                type="button"
                disabled={n1Busy}
                onClick={handleRunN1}
                className="mt-4 inline-flex cursor-pointer items-center gap-1.5 rounded bg-sky-600 px-4 py-2 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
              >
                <Play className="h-3.5 w-3.5" />
                Run N-1 Scan
              </button>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Total Tested</div>
                  <div className="mt-1 font-mono-num text-base font-semibold text-sky-300">
                    {n1Result.total_tested} Outages
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Critical</div>
                  <div
                    className={`mt-1 font-mono-num text-base font-semibold ${
                      n1Result.critical_count > 0 ? 'text-red-400' : 'text-emerald-400'
                    }`}
                  >
                    {n1Result.critical_count}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Warnings</div>
                  <div
                    className={`mt-1 font-mono-num text-base font-semibold ${
                      n1Result.warning_count > 0 ? 'text-amber-300' : 'text-slate-300'
                    }`}
                  >
                    {n1Result.warning_count}
                  </div>
                </div>
                <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
                  <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Worst Outage</div>
                  <div className="mt-1 font-mono-num text-sm font-semibold text-slate-100">
                    {n1Result.worst_case ? (
                      <>
                        {n1Result.worst_case.branch_id}{' '}
                        <span
                          className={`ml-1 rounded px-1.5 py-0.5 text-[10px] ${
                            n1Result.worst_case.severity === 'CRITICAL'
                              ? 'bg-red-500/20 text-red-300'
                              : n1Result.worst_case.severity === 'WARNING'
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-emerald-500/20 text-emerald-300'
                          }`}
                        >
                          {n1Result.worst_case.severity}
                        </span>
                      </>
                    ) : (
                      'None'
                    )}
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0F172A] p-3">
                <div className="mb-2 flex items-center justify-between">
                  <div className="text-xs font-semibold text-slate-200">
                    N-1 Contingency Screening Matrix (Click headers to sort)
                  </div>
                  <span className="font-mono-num text-[10px] text-slate-400">
                    Sorted by {n1SortKey} ({n1SortDesc ? 'DESC' : 'ASC'})
                  </span>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="py-2 pr-3">
                        <button
                          type="button"
                          onClick={() => toggleN1Sort('branch_id')}
                          className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-slate-200"
                        >
                          Outage Branch <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="py-2 pr-3">Convergence</th>
                      <th className="py-2 pr-3">
                        <button
                          type="button"
                          onClick={() => toggleN1Sort('islanded')}
                          className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-slate-200"
                        >
                          Islanded Buses <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="py-2 pr-3">
                        <button
                          type="button"
                          onClick={() => toggleN1Sort('min_v_pu')}
                          className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-slate-200"
                        >
                          Vmin (pu) <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="py-2 pr-3">
                        <button
                          type="button"
                          onClick={() => toggleN1Sort('max_loading_pct')}
                          className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-slate-200"
                        >
                          Max Loading (%) <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                      <th className="py-2 pr-3">Violations</th>
                      <th className="py-2">
                        <button
                          type="button"
                          onClick={() => toggleN1Sort('severity')}
                          className="inline-flex cursor-pointer items-center gap-1 uppercase hover:text-slate-200"
                        >
                          Severity <ArrowUpDown className="h-3 w-3" />
                        </button>
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {sortedN1Cases.map((c) => {
                      const allViolations = [...c.voltage_violations, ...c.thermal_violations];
                      return (
                        <tr key={c.branch_id} className="hover:bg-slate-800/40">
                          <td className="py-2 pr-3">
                            <span className="font-mono-num font-semibold text-slate-100">{c.branch_id}</span>
                            <span className="ml-2 text-[11px] text-slate-400">{c.branch_name}</span>
                          </td>
                          <td className="py-2 pr-3">
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] font-semibold ${
                                c.converged ? 'bg-emerald-500/15 text-emerald-300' : 'bg-red-500/20 text-red-300'
                              }`}
                            >
                              {c.converged ? 'CONV' : 'DIVERGED'}
                            </span>
                          </td>
                          <td className="py-2 pr-3 font-mono-num text-slate-300">
                            {c.islanded_buses.length === 0 ? (
                              <span className="text-slate-500">None</span>
                            ) : (
                              <span className="text-red-300">
                                {c.islanded_buses.length > 6
                                  ? `${c.islanded_buses.length} buses (B${c.islanded_buses[0]}..B${c.islanded_buses[c.islanded_buses.length - 1]})`
                                  : c.islanded_buses.map((id) => `B${id}`).join(', ')}
                              </span>
                            )}
                          </td>
                          <td
                            className={`py-2 pr-3 font-mono-num font-semibold ${
                              c.min_v_pu < 0.9 ? 'text-red-400' : c.min_v_pu < 0.95 ? 'text-amber-300' : 'text-emerald-400'
                            }`}
                          >
                            {c.min_v_pu.toFixed(4)}
                          </td>
                          <td className="py-2 pr-3 font-mono-num">
                            <span
                              className={
                                c.max_loading_pct >= 100
                                  ? 'font-semibold text-red-400'
                                  : c.max_loading_pct >= 85
                                  ? 'text-amber-300'
                                  : 'text-slate-200'
                              }
                            >
                              {c.max_loading_pct.toFixed(1)}%
                            </span>
                          </td>
                          <td className="py-2 pr-3 text-[11px] text-slate-300">
                            {allViolations.length === 0 ? (
                              <span className="text-slate-500">None</span>
                            ) : (
                              <div className="flex flex-wrap gap-1">
                                {allViolations.slice(0, 3).map((v, idx) => (
                                  <span key={idx} className="rounded bg-slate-800 px-1.5 py-0.5 font-mono-num text-[10px] text-amber-200">
                                    {v}
                                  </span>
                                ))}
                                {allViolations.length > 3 && (
                                  <span className="text-[10px] text-slate-400">+{allViolations.length - 3} more</span>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-2">
                            <span
                              className={`rounded border px-2 py-0.5 font-mono-num text-[10px] font-semibold ${
                                c.severity === 'CRITICAL'
                                  ? 'border-red-500/40 bg-red-500/20 text-red-300'
                                  : c.severity === 'WARNING'
                                  ? 'border-amber-500/40 bg-amber-500/20 text-amber-300'
                                  : 'border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                              }`}
                            >
                              {c.severity}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* ===================== TAB 4: P-V STABILITY & RECONFIG ===================== */}
      {subTab === 'stability' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Left Panel: P-V Nose Curve */}
          <div className="space-y-4 rounded-lg border border-slate-800 bg-[#0F172A] p-4 xl:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                  <Activity className="h-4 w-4 text-sky-400" />
                  Continuation Power Flow (P-V Nose Curve)
                </div>
                <div className="text-xs text-slate-400">
                  Voltage collapse boundary &amp; active power loadability margin
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={pvBusId}
                onChange={(e) => setPvBusId(Number(e.target.value))}
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-sky-500 focus:outline-none"
              >
                {pqBuses.map((b) => (
                  <option key={b.bus_id} value={b.bus_id}>
                    Target Bus: B{b.bus_id} · {b.name}
                  </option>
                ))}
              </select>

              <select
                value={pvZip}
                onChange={(e) => setPvZip(e.target.value)}
                className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-sky-500 focus:outline-none"
              >
                {zipOptions.map((z) => (
                  <option key={z.value} value={z.value}>
                    ZIP: {z.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={pvBusy}
                onClick={handleRunPv}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
              >
                <Gauge className="h-3.5 w-3.5" />
                {pvBusy ? 'Tracing P-V Curve...' : 'Compute P-V Nose Curve'}
              </button>
            </div>

            {pvResult ? (
              <>
                <div className="grid grid-cols-3 gap-2.5">
                  <div className="rounded border border-slate-800 bg-slate-950 p-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">λ_max (Collapse)</div>
                    <div className="mt-0.5 font-mono-num text-base font-bold text-sky-300">
                      {pvResult.lambda_max.toFixed(2)}×
                    </div>
                  </div>
                  <div className="rounded border border-slate-800 bg-slate-950 p-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Stability Margin</div>
                    <div className="mt-0.5 font-mono-num text-sm font-bold text-emerald-400">
                      +{pvResult.stability_margin_mw.toFixed(2)} MW ({pvResult.stability_margin_pct.toFixed(1)}%)
                    </div>
                  </div>
                  <div className="rounded border border-slate-800 bg-slate-950 p-2.5">
                    <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Base → Max Load</div>
                    <div className="mt-0.5 font-mono-num text-sm font-semibold text-slate-200">
                      {pvResult.base_load_mw.toFixed(2)} → {pvResult.max_load_mw.toFixed(2)} MW
                    </div>
                  </div>
                </div>

                <div className="h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart data={pvResult.points} margin={{ top: 8, right: 24, left: 10, bottom: 26 }}>
                      <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
                      <XAxis
                        dataKey="total_load_mw"
                        type="number"
                        domain={['dataMin', 'dataMax']}
                        stroke="#64748B"
                        fontSize={10}
                        tickFormatter={(v) => Number(v).toFixed(1)}
                        label={{ value: 'Total System Load (MW)', position: 'insideBottom', offset: -14, fill: '#94A3B8', fontSize: 11 }}
                      />
                      <YAxis
                        domain={pvVDomain}
                        stroke="#64748B"
                        fontSize={10}
                        tickFormatter={(v) => Number(v).toFixed(2)}
                        label={{
                          value: 'Voltage (pu)',
                          angle: -90,
                          position: 'insideLeft',
                          style: { textAnchor: 'middle' },
                          fill: '#94A3B8',
                          fontSize: 11,
                        }}
                      />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 11 }}
                        formatter={(value: number, name: string) => [Number(value).toFixed(4), name]}
                        labelFormatter={(l) => `Total Load: ${Number(l).toFixed(2)} MW`}
                      />
                      <Legend verticalAlign="top" height={24} wrapperStyle={{ fontSize: 11 }} />
                      <ReferenceLine
                        y={0.95}
                        stroke="#F59E0B"
                        strokeDasharray="4 4"
                        label={{ value: '0.95 pu', position: 'insideTopRight', fill: '#F59E0B', fontSize: 10 }}
                      />
                      <ReferenceLine
                        x={pvResult.base_load_mw}
                        stroke="#22C55E"
                        strokeDasharray="4 4"
                        label={{ value: 'Base (λ=1)', position: 'insideBottomLeft', fill: '#22C55E', fontSize: 10 }}
                      />
                      <ReferenceLine
                        x={pvResult.max_load_mw}
                        stroke="#EF4444"
                        strokeDasharray="3 3"
                        label={{ value: `λmax=${pvResult.lambda_max.toFixed(2)}`, position: 'insideTopRight', fill: '#EF4444', fontSize: 10 }}
                      />
                      <Line
                        type="monotone"
                        dataKey="v_target_pu"
                        name={`Bus B${pvResult.target_bus_id} Voltage (pu)`}
                        stroke="#38BDF8"
                        strokeWidth={2.5}
                        dot={{ r: 2 }}
                        isAnimationActive={false}
                      />
                      <Line
                        type="monotone"
                        dataKey="min_v_pu"
                        name="System Vmin (pu)"
                        stroke="#A855F7"
                        strokeWidth={1.8}
                        strokeDasharray="5 3"
                        dot={false}
                        isAnimationActive={false}
                      />
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              </>
            ) : (
              <div className="flex h-72 flex-col items-center justify-center rounded border border-dashed border-slate-700/80 bg-slate-950/60 p-6 text-center">
                <Gauge className="h-7 w-7 text-sky-400/70" />
                <div className="mt-2 text-xs font-semibold text-slate-200">
                  Select a load bus and compute the P-V nose curve
                </div>
                <div className="mt-1 text-[11px] text-slate-400">
                  Progressively scales system demand from λ = 0.5 until voltage collapse (λ_max).
                </div>
              </div>
            )}
          </div>

          {/* Right Panel: Optimal Radial Reconfiguration */}
          <div className="space-y-4 rounded-lg border border-slate-800 bg-[#0F172A] p-4 xl:col-span-5">
            <div>
              <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                <GitBranch className="h-4 w-4 text-emerald-400" />
                Optimal Radial Reconfiguration
              </div>
              <div className="text-xs text-slate-400">
                Baran &amp; Wu distribution loss minimization via tie-switch branch exchange
              </div>
            </div>

            {networkId !== 'ieee33_iec' ? (
              <div className="rounded-lg border border-slate-700/80 bg-slate-950 p-4">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                  <div className="space-y-1.5 text-xs">
                    <div className="font-semibold text-slate-100">
                      Applies to IEEE 33-Bus MV Radial Feeder
                    </div>
                    <p className="leading-relaxed text-slate-400">
                      The active topology (<span className="font-mono-num text-sky-300">WSCC IEEE 9-Bus</span>) is a meshed 220 kV transmission ring without normally-open tie switches. Switch the active network to{' '}
                      <span className="font-semibold text-slate-200">IEEE 33-Bus (12.66 kV)</span> in the top bar to optimize tie switches{' '}
                      <span className="font-mono-num text-purple-300">TS1–TS5</span> and cut distribution losses from ~202.7 kW to ~139.5 kW (-31%).
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={reconfigBusy}
                    onClick={() => handleReconfigure(false)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                  >
                    <Zap className="h-3.5 w-3.5" />
                    {reconfigBusy ? 'Optimizing...' : 'Find Optimal Switches'}
                  </button>
                  <button
                    type="button"
                    disabled={reconfigBusy}
                    onClick={() => handleReconfigure(true)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Apply to Live Grid
                  </button>
                </div>

                {reconfigResult && reconfigResult.applicable ? (
                  <div className="space-y-3">
                    {reconfigApplied && (
                      <div className="flex items-center gap-2 rounded border border-emerald-500/40 bg-emerald-500/15 px-3 py-2 text-xs font-medium text-emerald-200">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                        Optimal switching plan applied to live SCADA network!
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="rounded border border-slate-800 bg-slate-950 p-3">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Base Loss</div>
                        <div className="mt-1 font-mono-num text-sm font-semibold text-amber-300">
                          {((reconfigResult.base_loss_mw ?? 0) * 1000).toFixed(2)} kW
                        </div>
                        <div className="font-mono-num text-[10px] text-slate-500">
                          {(reconfigResult.base_loss_mw ?? 0).toFixed(5)} MW
                        </div>
                      </div>
                      <div className="rounded border border-emerald-500/30 bg-emerald-950/20 p-3">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-emerald-300">Optimal Loss</div>
                        <div className="mt-1 font-mono-num text-sm font-bold text-emerald-400">
                          {((reconfigResult.opt_loss_mw ?? 0) * 1000).toFixed(2)} kW
                        </div>
                        <div className="font-mono-num text-[10px] text-emerald-300/80">
                          {(reconfigResult.opt_loss_mw ?? 0).toFixed(5)} MW
                        </div>
                      </div>
                      <div className="rounded border border-slate-800 bg-slate-950 p-3">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Loss Reduction</div>
                        <div className="mt-1 font-mono-num text-base font-bold text-emerald-400">
                          -{(reconfigResult.loss_reduction_pct ?? 0).toFixed(2)}%
                        </div>
                      </div>
                      <div className="rounded border border-slate-800 bg-slate-950 p-3">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Vmin Improvement</div>
                        <div className="mt-1 font-mono-num text-xs font-semibold text-sky-300">
                          {(reconfigResult.base_min_v_pu ?? 0).toFixed(4)} → {(reconfigResult.opt_min_v_pu ?? 0).toFixed(4)} pu
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2 rounded border border-slate-800 bg-slate-950 p-3">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                        Optimal Radial Switching Schedule
                      </div>
                      <div>
                        <div className="mb-1 text-[10px] uppercase text-amber-300">Open Sectionalizing Branches</div>
                        <div className="flex flex-wrap gap-1.5">
                          {(reconfigResult.open_branches ?? []).map((br) => (
                            <span
                              key={br}
                              className="rounded border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 font-mono-num text-xs font-semibold text-amber-200"
                            >
                              OPEN {br}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="pt-1">
                        <div className="mb-1 text-[10px] uppercase text-purple-300">Close Tie Switches</div>
                        <div className="flex flex-wrap gap-1.5">
                          {(reconfigResult.close_ties ?? []).map((ts) => (
                            <span
                              key={ts}
                              className="rounded border border-purple-500/40 bg-purple-500/15 px-2 py-0.5 font-mono-num text-xs font-semibold text-purple-200"
                            >
                              CLOSE {ts}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="flex h-64 flex-col items-center justify-center rounded border border-dashed border-slate-700/80 bg-slate-950/60 p-6 text-center">
                    <GitBranch className="h-7 w-7 text-emerald-400/70" />
                    <div className="mt-2 text-xs font-semibold text-slate-200">
                      Ready to Optimize IEEE 33-Bus Radial Topology
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400">
                      Evaluates tie switches TS1–TS5 via branch exchange to minimize active losses while preserving radiality.
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* ===================== TAB 5: BENCHMARK VALIDATION ===================== */}
      {subTab === 'benchmark' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0F172A] p-3">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <Award className="h-4 w-4 text-emerald-400" />
                Published Literature Benchmark Validation
              </div>
              <div className="mt-0.5 text-xs text-slate-400">
                {benchmark
                  ? benchmark.reference_source
                  : 'Comparing live power-flow solver against IEEE published textbook reference values'}
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              {benchmark && (
                <>
                  <span className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1 font-mono-num text-xs text-sky-300">
                    Max Error: {benchmark.max_pct_error.toFixed(4)}%
                  </span>
                  <span
                    className={`rounded border px-2.5 py-1 font-mono-num text-xs font-semibold ${
                      benchmark.all_passed
                        ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        : 'border-red-500/40 bg-red-500/15 text-red-300'
                    }`}
                  >
                    {benchmark.all_passed ? 'ALL PASS' : 'MISMATCH'}
                  </span>
                </>
              )}
              <button
                type="button"
                disabled={benchBusy}
                onClick={() => loadBenchmark(false)}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${benchBusy ? 'animate-spin' : ''}`} />
                Re-verify
              </button>
            </div>
          </div>

          {!benchmark ? (
            <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-8 text-center text-xs text-slate-400">
              Running benchmark verification against published literature...
            </div>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0F172A] p-3">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">Metric</th>
                    <th className="py-2 pr-3">Unit</th>
                    <th className="py-2 pr-3">Published Reference</th>
                    <th className="py-2 pr-3">Computed (Live)</th>
                    <th className="py-2 pr-3">Abs Error</th>
                    <th className="py-2 pr-3">% Error</th>
                    <th className="py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {benchmark.rows.map((row) => (
                    <tr key={row.metric} className="hover:bg-slate-800/40">
                      <td className="py-2 pr-3 font-medium text-slate-100">{row.metric}</td>
                      <td className="py-2 pr-3 font-mono-num text-slate-400">{row.unit}</td>
                      <td className="py-2 pr-3 font-mono-num text-slate-200">{row.reference.toFixed(4)}</td>
                      <td className="py-2 pr-3 font-mono-num font-semibold text-sky-300">{row.computed.toFixed(4)}</td>
                      <td className="py-2 pr-3 font-mono-num text-slate-300">{row.abs_error.toFixed(5)}</td>
                      <td className="py-2 pr-3 font-mono-num text-emerald-300">{row.pct_error.toFixed(4)}%</td>
                      <td className="py-2">
                        <span
                          className={`rounded px-2 py-0.5 font-mono-num text-[10px] font-semibold ${
                            row.status === 'PASS'
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-red-500/20 text-red-300'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
