import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Crosshair, Shield } from 'lucide-react';
import {
  Area,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';
import type {
  DiffCharacteristicResponse,
  IecDesignReport,
  RxDiagramResponse,
  ScadaState,
} from '../types/scada';

interface IecDesignViewProps {
  state: ScadaState;
  onToast: (msg: string, kind?: 'info' | 'error') => void;
}

type IecTab = '60909' | '60287' | '62271' | '60076' | '61869' | '60255' | 'rx87';

const TK_OPTIONS = [0.1, 0.5, 1.0];

function getZoneNum(zone: string | number): number {
  if (typeof zone === 'number' && Number.isFinite(zone)) return zone;
  const m = String(zone).match(/\d+/);
  return m ? Number(m[0]) : 3;
}

function RxImpedanceSvg({ data }: { data: RxDiagramResponse }) {
  const width = 460;
  const height = 380;
  const pad = { left: 48, right: 24, top: 24, bottom: 42 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  // Gather world bounds across origin, all zones, line vector, and fault point
  const rVals: number[] = [0, data.line_impedance.r_ohm];
  const xVals: number[] = [0, data.line_impedance.x_ohm];

  for (const z of data.zones) {
    rVals.push(z.center_r - z.radius_ohm, z.center_r + z.radius_ohm);
    xVals.push(z.center_x - z.radius_ohm, z.center_x + z.radius_ohm);
  }
  if (data.fault_point) {
    rVals.push(data.fault_point.r_ohm);
    xVals.push(data.fault_point.x_ohm);
  }

  let rMin = Math.min(...rVals);
  let rMax = Math.max(...rVals);
  let xMin = Math.min(...xVals);
  let xMax = Math.max(...xVals);

  const rSpan = Math.max(rMax - rMin, 10);
  const xSpan = Math.max(xMax - xMin, 10);
  rMin -= rSpan * 0.14;
  rMax += rSpan * 0.14;
  xMin -= xSpan * 0.12;
  xMax += xSpan * 0.14;

  // Equal aspect ratio so Mho circles stay true geometric circles
  const scale = Math.min(plotW / (rMax - rMin), plotH / (xMax - xMin));
  const worldW = plotW / scale;
  const worldH = plotH / scale;
  const rMid = (rMin + rMax) / 2;
  const xMid = (xMin + xMax) / 2;
  const viewRMin = rMid - worldW / 2;
  const viewRMax = rMid + worldW / 2;
  const viewXMin = xMid - worldH / 2;
  const viewXMax = xMid + worldH / 2;

  const mapR = (r: number) => pad.left + (r - viewRMin) * scale;
  const mapX = (x: number) => pad.top + (viewXMax - x) * scale;

  // Generate nice grid ticks
  const niceStep = (range: number) => {
    const raw = range / 5;
    const pow10 = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1e-6))));
    const norm = raw / pow10;
    if (norm <= 1.5) return 1 * pow10;
    if (norm <= 3) return 2 * pow10;
    if (norm <= 7) return 5 * pow10;
    return 10 * pow10;
  };

  const step = niceStep(Math.max(worldW, worldH));
  const rTicks: number[] = [];
  for (let v = Math.ceil(viewRMin / step) * step; v <= viewRMax; v += step) {
    rTicks.push(Math.round(v * 100) / 100);
  }
  const xTicks: number[] = [];
  for (let v = Math.ceil(viewXMin / step) * step; v <= viewXMax; v += step) {
    xTicks.push(Math.round(v * 100) / 100);
  }

  // Draw outer Zone 3 first, then Zone 2, then Zone 1 on top
  const sortedZones = [...data.zones].sort((a, b) => getZoneNum(b.zone) - getZoneNum(a.zone));

  const zoneStyle = (zoneNum: number) => {
    if (zoneNum === 1) {
      return { stroke: '#38BDF8', fill: 'rgba(56, 189, 248, 0.14)', dash: undefined, labelColor: '#38BDF8' };
    }
    if (zoneNum === 2) {
      return { stroke: '#F59E0B', fill: 'rgba(245, 158, 11, 0.09)', dash: '5 3', labelColor: '#F59E0B' };
    }
    return { stroke: '#94A3B8', fill: 'rgba(148, 163, 184, 0.05)', dash: '6 5', labelColor: '#94A3B8' };
  };

  const originX = mapR(0);
  const originY = mapX(0);
  const lineEndX = mapR(data.line_impedance.r_ohm);
  const lineEndY = mapX(data.line_impedance.x_ohm);
  // Place ZL label cleanly to the left of the arrow tip so it does not overlap Z2
  const zlLabelX = Math.max(lineEndX - 10, pad.left + 88);
  const zlLabelY = Math.min(Math.max(lineEndY + 2, pad.top + 14), pad.top + plotH - 8);

  const fpX = data.fault_point ? mapR(data.fault_point.r_ohm) : 0;
  const fpY = data.fault_point ? mapX(data.fault_point.x_ohm) : 0;
  const fpBoxW = 122;
  const fpBoxX = fpX + 8 + fpBoxW > pad.left + plotW ? Math.max(pad.left + 4, fpX - fpBoxW - 8) : fpX + 8;
  const fpBoxY = Math.min(Math.max(fpY - 18, pad.top + 4), pad.top + plotH - 26);

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-[340px] w-full rounded-md border border-slate-800 bg-[#020617]"
      role="img"
      aria-label={`ANSI 21 Distance R-X Mho Characteristic for ${data.ied_id}`}
    >
      <defs>
        <clipPath id={`rx-clip-${data.ied_id}`}>
          <rect x={pad.left} y={pad.top} width={plotW} height={plotH} />
        </clipPath>
        <marker
          id="rx-line-arrow"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="6"
          markerHeight="6"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#22C55E" />
        </marker>
      </defs>

      {/* Grid lines */}
      {rTicks.map((t) => {
        const px = mapR(t);
        const isZero = Math.abs(t) < 1e-6;
        return (
          <g key={`rt-${t}`}>
            <line
              x1={px}
              y1={pad.top}
              x2={px}
              y2={pad.top + plotH}
              stroke={isZero ? '#475569' : '#1E293B'}
              strokeWidth={isZero ? 1.4 : 1}
              strokeDasharray={isZero ? undefined : '3 3'}
            />
            <text
              x={px}
              y={pad.top + plotH + 14}
              textAnchor="middle"
              fill="#64748B"
              fontSize="10"
              fontFamily="Fira Code, monospace"
            >
              {t}
            </text>
          </g>
        );
      })}
      {xTicks.map((t) => {
        const py = mapX(t);
        const isZero = Math.abs(t) < 1e-6;
        return (
          <g key={`xt-${t}`}>
            <line
              x1={pad.left}
              y1={py}
              x2={pad.left + plotW}
              y2={py}
              stroke={isZero ? '#475569' : '#1E293B'}
              strokeWidth={isZero ? 1.4 : 1}
              strokeDasharray={isZero ? undefined : '3 3'}
            />
            <text
              x={pad.left - 8}
              y={py + 3}
              textAnchor="end"
              fill="#64748B"
              fontSize="10"
              fontFamily="Fira Code, monospace"
            >
              {t}
            </text>
          </g>
        );
      })}

      {/* Plot border */}
      <rect x={pad.left} y={pad.top} width={plotW} height={plotH} fill="none" stroke="#334155" strokeWidth={1} />

      {/* Clipped geometry */}
      <g clipPath={`url(#rx-clip-${data.ied_id})`}>
        {/* Mho Circles (Z3 -> Z2 -> Z1) */}
        {sortedZones.map((z) => {
          const zNum = getZoneNum(z.zone);
          const st = zoneStyle(zNum);
          const cx = mapR(z.center_r);
          const cy = mapX(z.center_x);
          const radPx = z.radius_ohm * scale;
          const labelAngle = Math.PI * 0.2;
          const labelX = mapR(z.center_r + z.radius_ohm * Math.cos(labelAngle) * 0.88);
          const labelY = mapX(z.center_x + z.radius_ohm * Math.sin(labelAngle) * 0.88);
          return (
            <g key={`z-${zNum}`}>
              <circle
                cx={cx}
                cy={cy}
                r={Math.max(radPx, 1)}
                fill={st.fill}
                stroke={st.stroke}
                strokeWidth={zNum === 1 ? 2.2 : 1.6}
                strokeDasharray={st.dash}
              />
              <text
                x={labelX}
                y={labelY}
                fill={st.labelColor}
                fontSize="10.5"
                fontWeight="700"
                fontFamily="Fira Code, monospace"
              >
                Z{zNum}
              </text>
            </g>
          );
        })}

        {/* Line impedance vector */}
        <line
          x1={originX}
          y1={originY}
          x2={lineEndX}
          y2={lineEndY}
          stroke="#22C55E"
          strokeWidth={2.6}
          markerEnd="url(#rx-line-arrow)"
        />
        <circle cx={originX} cy={originY} r={3.5} fill="#E2E8F0" />
        <text
          x={zlLabelX}
          y={zlLabelY}
          textAnchor="end"
          fill="#4ADE80"
          fontSize="10"
          fontWeight="600"
          fontFamily="Fira Code, monospace"
        >
          ZL ({data.line_impedance.z_mag_ohm.toFixed(1)} Ω)
        </text>

        {/* Active Fault Impedance Point */}
        {data.fault_point && (
          <g>
            <line
              x1={originX}
              y1={originY}
              x2={fpX}
              y2={fpY}
              stroke="#EF4444"
              strokeWidth={1.6}
              strokeDasharray="4 3"
            />
            <circle
              cx={fpX}
              cy={fpY}
              r={10}
              fill="rgba(239, 68, 68, 0.25)"
              stroke="#EF4444"
              strokeWidth={1.2}
              className="fault-pulse"
            />
            <circle
              cx={fpX}
              cy={fpY}
              r={4.5}
              fill="#EF4444"
              stroke="#FEF2F2"
              strokeWidth={1.5}
            />
            <rect
              x={fpBoxX}
              y={fpBoxY}
              width={fpBoxW}
              height={22}
              rx={4}
              fill="#450A0A"
              stroke="#EF4444"
              strokeWidth={1}
            />
            <text
              x={fpBoxX + 6}
              y={fpBoxY + 14}
              fill="#FECACA"
              fontSize="9.5"
              fontWeight="700"
              fontFamily="Fira Code, monospace"
            >
              Zf {data.fault_point.zone_hit} ({data.fault_point.z_mag_ohm.toFixed(1)}Ω)
            </text>
          </g>
        )}
      </g>

      {/* Axis labels */}
      <text
        x={pad.left + plotW / 2}
        y={height - 8}
        textAnchor="middle"
        fill="#94A3B8"
        fontSize="11"
        fontFamily="Fira Sans, sans-serif"
      >
        Resistance R (Ω)
      </text>
      <text
        x={14}
        y={pad.top + plotH / 2}
        textAnchor="middle"
        fill="#94A3B8"
        fontSize="11"
        fontFamily="Fira Sans, sans-serif"
        transform={`rotate(-90 14 ${pad.top + plotH / 2})`}
      >
        Reactance X (Ω)
      </text>
    </svg>
  );
}

export function IecDesignView({ state, onToast }: IecDesignViewProps) {
  const [scMode, setScMode] = useState<'max' | 'min'>('max');
  const [tkS, setTkS] = useState<number>(0.5);
  const [tccPathByNet, setTccPathByNet] = useState<Record<string, string | undefined>>({});
  const [report, setReport] = useState<IecDesignReport | null>(null);
  const [tab, setTab] = useState<IecTab>('60909');

  // 21 Distance R-X & 87 Differential state
  const distanceIeds = useMemo(
    () =>
      state.ieds.filter(
        (ied) => ied.model === '7SA87' || ied.model === '7SL87' || ied.functions.includes('21')
      ),
    [state.ieds]
  );
  const diffIeds = useMemo(
    () =>
      state.ieds.filter(
        (ied) =>
          ied.model === '7UT85' ||
          ied.model === '7SL87' ||
          ied.functions.some((f) => f.toUpperCase().startsWith('87'))
      ),
    [state.ieds]
  );

  const [selectedRxIed, setSelectedRxIed] = useState<string>('');
  const [selectedDiffIed, setSelectedDiffIed] = useState<string>('');
  const [rxData, setRxData] = useState<RxDiagramResponse | null>(null);
  const [diffData, setDiffData] = useState<DiffCharacteristicResponse | null>(null);

  const networkId = state.network.network_id;
  const activeTccPath = tccPathByNet[networkId];
  const activeFaultSig = state.active_faults
    .map((f) => `${f.id}:${f.target_id}:${f.fault_type}:${f.distance_pct}`)
    .join('|');

  // Keep selected R-X & 87 IEDs valid when network switches
  useEffect(() => {
    if (distanceIeds.length > 0 && !distanceIeds.some((i) => i.ied_id === selectedRxIed)) {
      setSelectedRxIed(distanceIeds[0].ied_id);
    } else if (distanceIeds.length === 0) {
      setSelectedRxIed('');
      setRxData(null);
    }
  }, [distanceIeds, selectedRxIed]);

  useEffect(() => {
    if (diffIeds.length > 0 && !diffIeds.some((i) => i.ied_id === selectedDiffIed)) {
      setSelectedDiffIed(diffIeds[0].ied_id);
    } else if (diffIeds.length === 0) {
      setSelectedDiffIed('');
      setDiffData(null);
    }
  }, [diffIeds, selectedDiffIed]);

  const loadReport = async (mode: 'max' | 'min', tk: number, path?: string) => {
    try {
      const r = await api.getIecDesign(mode, tk, path);
      setReport(r);
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Failed to load IEC design report', 'error');
    }
  };

  useEffect(() => {
    loadReport(scMode, tkS, activeTccPath);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [networkId, scMode, tkS, activeTccPath]);

  useEffect(() => {
    if (tab !== 'rx87') return;
    if (selectedRxIed) {
      api
        .getRxDiagram(selectedRxIed)
        .then(setRxData)
        .catch((e) => onToast(e instanceof Error ? e.message : 'Failed to load R-X diagram', 'error'));
    }
  }, [tab, selectedRxIed, networkId, activeFaultSig, onToast]);

  useEffect(() => {
    if (tab !== 'rx87') return;
    if (selectedDiffIed) {
      api
        .getDiffCharacteristic(selectedDiffIed)
        .then(setDiffData)
        .catch((e) => onToast(e instanceof Error ? e.message : 'Failed to load 87 differential curve', 'error'));
    }
  }, [tab, selectedDiffIed, networkId, activeFaultSig, onToast]);

  // Sanitize TCC log-log points so all log values are strictly positive (> 0)
  const tccChartSpec = useMemo(() => {
    if (!report) return null;
    const tcc = report.iec_60255_tcc;
    const cleanPoints = tcc.points
      .filter((pt) => typeof pt.current_a === 'number' && pt.current_a > 0)
      .map((pt) => {
        const next: Record<string, number | null> = { current_a: pt.current_a };
        for (const s of tcc.series) {
          const val = pt[s.key];
          next[s.key] = typeof val === 'number' && val > 0 ? val : null;
        }
        return next;
      });

    const currents = cleanPoints.map((p) => Number(p.current_a)).filter((v) => v > 0);
    if (tcc.ik_min_a > 0) currents.push(tcc.ik_min_a);
    if (tcc.ik_max_a > 0) currents.push(tcc.ik_max_a);
    const minI = currents.length > 0 ? Math.max(1, Math.min(...currents) * 0.85) : 10;
    const maxI = currents.length > 0 ? Math.max(...currents) * 1.15 : 10000;

    return {
      points: cleanPoints,
      xDomain: [minI, maxI] as [number, number],
      ikMin: tcc.ik_min_a > 0 ? tcc.ik_min_a : null,
      ikMax: tcc.ik_max_a > 0 ? tcc.ik_max_a : null,
    };
  }, [report]);

  // Prepare 87 Differential Recharts data with shaded Operate Zone above trip boundary
  const diffChartSpec = useMemo(() => {
    if (!diffData || !diffData.applicable) return null;
    const op = diffData.operating_point;
    const curveMaxX = Math.max(...diffData.curve.map((p) => p.i_stab_pu), 6);
    const curveMaxY = Math.max(...diffData.curve.map((p) => p.i_diff_trip_pu), diffData.unrestrained_pu, 6);
    const maxX = Math.ceil(Math.max(curveMaxX, op.i_stab_pu * 1.15, 6));
    const maxY = Math.ceil(Math.max(curveMaxY * 1.15, op.i_diff_pu * 1.18, diffData.unrestrained_pu + 1.5));

    const points = diffData.curve.map((pt) => ({
      i_stab_pu: pt.i_stab_pu,
      i_diff_trip_pu: pt.i_diff_trip_pu,
      operate_band: [pt.i_diff_trip_pu, maxY] as [number, number],
    }));

    // Extend right edge to maxX if operating point pushed X axis out
    if (points.length > 0 && maxX > points[points.length - 1].i_stab_pu) {
      const lastTrip = points[points.length - 1].i_diff_trip_pu;
      points.push({
        i_stab_pu: maxX,
        i_diff_trip_pu: lastTrip,
        operate_band: [lastTrip, maxY],
      });
    }

    return { points, maxX, maxY };
  }, [diffData]);

  if (!report) {
    return <div className="p-6 text-sm text-slate-400">Calculating IEC 60909 &amp; equipment schedules...</div>;
  }

  const conductorPassCount = (report.iec_60287 ?? []).filter((c) => c.status === 'PASS').length;
  const conductorTotal = (report.iec_60287 ?? []).length;

  return (
    <div className="space-y-4">
      {/* Top Tab Bar + c_max/c_min + tk(s) Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0F172A] p-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: '60909', label: 'IEC 60909 Short-Circuit' },
            { id: '60287', label: 'IEC 60287 Conductors' },
            { id: '62271', label: 'IEC 62271 Breakers' },
            { id: '60076', label: 'IEC 60076 Transformers' },
            { id: '61869', label: 'IEC 61869 CT / VT' },
            { id: '60255', label: 'IEC 60255 TCC' },
            { id: 'rx87', label: '21 Distance R-X & 87 Diff' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as IecTab)}
              className={`cursor-pointer rounded border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                tab === t.id
                  ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* tk (s) clearing-time selector */}
          <div className="flex items-center gap-1 rounded border border-slate-700 bg-slate-950 p-0.5 text-xs">
            <span className="px-2 font-mono-num text-[10px] font-semibold uppercase text-slate-400">tk</span>
            {TK_OPTIONS.map((tk) => (
              <button
                key={tk}
                type="button"
                onClick={() => setTkS(tk)}
                className={`cursor-pointer rounded px-2 py-1 font-mono-num font-medium ${
                  tkS === tk ? 'bg-amber-500/20 text-amber-300' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {tk.toFixed(1)}s
              </button>
            ))}
          </div>

          {/* c_max / c_min selector */}
          <div className="flex items-center gap-1 rounded border border-slate-700 bg-slate-950 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setScMode('max')}
              className={`cursor-pointer rounded px-2.5 py-1 font-medium ${
                scMode === 'max' ? 'bg-red-500/20 text-red-300' : 'text-slate-400'
              }`}
            >
              c_max (1.10)
            </button>
            <button
              type="button"
              onClick={() => setScMode('min')}
              className={`cursor-pointer rounded px-2.5 py-1 font-medium ${
                scMode === 'min' ? 'bg-sky-500/20 text-sky-300' : 'text-slate-400'
              }`}
            >
              c_min (1.00)
            </button>
          </div>
        </div>
      </div>

      {/* ===================== TAB: IEC 60909 ===================== */}
      {tab === '60909' && (
        <div className="space-y-4">
          <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-200">
                IEC 60909-0 Fault Currents (I&apos;&apos;k3 vs Peak ip vs SLG I&apos;&apos;k1 vs LLG I&apos;&apos;k2E)
              </div>
              <span className="font-mono-num text-[10px] text-amber-300">
                Clearing Time tk = {report.tk_s ?? tkS} s · Ith = I&apos;&apos;k3 · √(m + n)
              </span>
            </div>
            <div className="h-60">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={report.iec_60909}>
                  <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
                  <XAxis dataKey="bus_id" stroke="#64748B" fontSize={10} tickFormatter={(v) => `B${v}`} />
                  <YAxis stroke="#64748B" fontSize={11} unit=" kA" />
                  <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 11 }} />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="ik3_ka" name="I''k3 3PH (kA)" fill="#38BDF8" />
                  <Bar dataKey="ip_ka" name="ip Peak (kA)" fill="#EF4444" />
                  <Bar dataKey="ik1_ka" name="I''k1 SLG (kA)" fill="#F59E0B" />
                  <Bar dataKey="ik2e_ka" name="I''k2E LLG (kA)" fill="#A855F7" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0F172A] p-3">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Bus</th>
                  <th className="py-2 pr-3">Un (kV)</th>
                  <th className="py-2 pr-3">I&apos;&apos;k3 (kA)</th>
                  <th className="py-2 pr-3">ip (kA)</th>
                  <th className="py-2 pr-3">Ib (kA)</th>
                  <th className="py-2 pr-3">Ith ({tkS.toFixed(1)}s)</th>
                  <th className="py-2 pr-3">S&apos;&apos;k (MVA)</th>
                  <th className="py-2 pr-3">I&apos;&apos;k1 SLG</th>
                  <th className="py-2 pr-3">I&apos;&apos;k2 LL</th>
                  <th className="py-2 pr-3">I&apos;&apos;k2E LLG</th>
                  <th className="py-2 pr-3">m / n</th>
                  <th className="py-2">κ / R/X</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {report.iec_60909.map((r) => (
                  <tr key={r.bus_id} className="hover:bg-slate-800/40">
                    <td className="py-1.5 pr-3 font-medium text-slate-100">
                      B{r.bus_id} · {r.name}
                    </td>
                    <td className="py-1.5 pr-3 font-mono-num text-slate-300">{r.v_base_kv}</td>
                    <td className="py-1.5 pr-3 font-mono-num font-semibold text-sky-300">{r.ik3_ka.toFixed(3)}</td>
                    <td className="py-1.5 pr-3 font-mono-num text-red-300">{r.ip_ka.toFixed(3)}</td>
                    <td className="py-1.5 pr-3 font-mono-num text-slate-200">{r.ib_ka.toFixed(3)}</td>
                    <td className="py-1.5 pr-3 font-mono-num font-semibold text-amber-200">{r.ith_ka.toFixed(3)}</td>
                    <td className="py-1.5 pr-3 font-mono-num text-emerald-300">{r.sk_mva.toFixed(1)}</td>
                    <td className="py-1.5 pr-3 font-mono-num text-amber-300">{r.ik1_ka.toFixed(3)}</td>
                    <td className="py-1.5 pr-3 font-mono-num text-slate-300">{r.ik2_ka.toFixed(3)}</td>
                    <td className="py-1.5 pr-3 font-mono-num font-medium text-purple-300">
                      {(r.ik2e_ka ?? 0).toFixed(3)}
                    </td>
                    <td className="py-1.5 pr-3 font-mono-num text-[11px] text-slate-300">
                      {(r.m_factor ?? 0).toFixed(2)} / {(r.n_factor ?? 1).toFixed(2)}
                    </td>
                    <td className="py-1.5 font-mono-num text-slate-400">
                      {r.kappa.toFixed(2)} / {r.rx_ratio.toFixed(3)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ===================== TAB: IEC 60287 CONDUCTORS ===================== */}
      {tab === '60287' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Circuits Sized</div>
              <div className="mt-1 font-mono-num text-sm font-semibold text-sky-300">
                {conductorPassCount}/{conductorTotal} PASS
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">SC Clearing Time tk</div>
              <div className="mt-1 font-mono-num text-sm font-semibold text-amber-300">{tkS.toFixed(1)} s</div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Max Ampacity Loading</div>
              <div className="mt-1 font-mono-num text-sm font-semibold text-emerald-300">
                {conductorTotal > 0
                  ? `${Math.max(...report.iec_60287.map((c) => c.loading_pct)).toFixed(1)}%`
                  : '—'}
              </div>
            </div>
            <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Max Voltage Drop</div>
              <div className="mt-1 font-mono-num text-sm font-semibold text-slate-100">
                {conductorTotal > 0
                  ? `${Math.max(...report.iec_60287.map((c) => c.voltage_drop_pct)).toFixed(2)}%`
                  : '—'}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0F172A] p-3">
            <div className="mb-2 flex items-center justify-between">
              <div className="text-xs font-semibold text-slate-200">
                IEC 60287 / IEC 60364 Conductor &amp; Cable Thermal Sizing Schedule
              </div>
              <span className="font-mono-num text-[10px] text-slate-400">
                Adiabatic SC Check: S ≥ (Ith · √tk) / k
              </span>
            </div>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Branch</th>
                  <th className="py-2 pr-3">Voltage</th>
                  <th className="py-2 pr-3">Conductor / Cable Spec</th>
                  <th className="py-2 pr-3">Ampacity Iz (A)</th>
                  <th className="py-2 pr-3">Load Ib (A)</th>
                  <th className="py-2 pr-3">Thermal SC S_min (mm²)</th>
                  <th className="py-2 pr-3">Selected S (mm²)</th>
                  <th className="py-2 pr-3">Voltage Drop (%)</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(report.iec_60287 ?? []).map((row) => (
                  <tr key={row.branch_id} className="hover:bg-slate-800/40">
                    <td className="py-1.5 pr-3">
                      <span className="font-mono-num font-semibold text-slate-100">{row.branch_id}</span>
                      <span className="ml-1.5 text-[10px] text-slate-400">{row.length_km} km</span>
                    </td>
                    <td className="py-1.5 pr-3 font-mono-num text-slate-300">{row.nominal_kv} kV</td>
                    <td className="py-1.5 pr-3">
                      <span className="font-medium text-sky-200">{row.conductor_spec}</span>
                      <span className="ml-1.5 text-[10px] text-slate-400">
                        ({row.material}, k={row.k_factor})
                      </span>
                    </td>
                    <td className="py-1.5 pr-3 font-mono-num text-slate-200">{row.iz_a.toFixed(1)}</td>
                    <td className="py-1.5 pr-3 font-mono-num text-amber-300">
                      {row.i_load_a.toFixed(1)}{' '}
                      <span className="text-[10px] text-slate-400">({row.loading_pct.toFixed(1)}%)</span>
                    </td>
                    <td className="py-1.5 pr-3 font-mono-num text-slate-300">{row.s_min_mm2.toFixed(1)}</td>
                    <td
                      className={`py-1.5 pr-3 font-mono-num font-semibold ${
                        row.thermal_sc_ok ? 'text-emerald-300' : 'text-red-400'
                      }`}
                    >
                      {row.selected_s_mm2}
                    </td>
                    <td
                      className={`py-1.5 pr-3 font-mono-num ${
                        row.voltage_drop_pct > 5 ? 'text-amber-300' : 'text-slate-300'
                      }`}
                    >
                      {row.voltage_drop_pct.toFixed(2)}%
                    </td>
                    <td className="py-1.5">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] font-semibold ${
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
        </div>
      )}

      {/* ===================== TAB: IEC 62271 BREAKERS ===================== */}
      {tab === '62271' && (
        <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0F172A] p-3">
          <div className="mb-2 text-xs font-semibold text-slate-200">
            IEC 62271-100 Circuit Breaker Breaking &amp; Making Adequacy
          </div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
              <tr>
                <th className="py-2 pr-3">Breaker</th>
                <th className="py-2 pr-3">Bus</th>
                <th className="py-2 pr-3">Ur (kV)</th>
                <th className="py-2 pr-3">I&apos;&apos;k3 (kA)</th>
                <th className="py-2 pr-3">ip (kA)</th>
                <th className="py-2 pr-3">Selected Isc (kA)</th>
                <th className="py-2 pr-3">Making Ima (kA)</th>
                <th className="py-2 pr-3">Margin (%)</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {report.iec_62271.map((cb) => (
                <tr key={cb.breaker_id} className="hover:bg-slate-800/40">
                  <td className="py-1.5 pr-3 font-medium text-slate-100">{cb.name}</td>
                  <td className="py-1.5 pr-3 font-mono-num text-slate-300">B{cb.bus_id}</td>
                  <td className="py-1.5 pr-3 font-mono-num text-slate-300">{cb.rated_kv}</td>
                  <td className="py-1.5 pr-3 font-mono-num text-sky-300">{cb.ik3_ka.toFixed(2)}</td>
                  <td className="py-1.5 pr-3 font-mono-num text-red-300">{cb.ip_ka.toFixed(2)}</td>
                  <td className="py-1.5 pr-3 font-mono-num font-semibold text-slate-100">{cb.selected_isc_ka}</td>
                  <td className="py-1.5 pr-3 font-mono-num text-slate-300">{cb.rated_making_ka}</td>
                  <td className="py-1.5 pr-3 font-mono-num text-emerald-300">{cb.margin_pct.toFixed(1)}%</td>
                  <td className="py-1.5">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                        cb.status === 'PASS' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/20 text-red-300'
                      }`}
                    >
                      {cb.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ===================== TAB: IEC 60076 TRANSFORMERS ===================== */}
      {tab === '60076' && (
        <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0F172A] p-3">
          <div className="mb-2 text-xs font-semibold text-slate-200">IEC 60076 Power Transformer Schedule</div>
          {report.iec_60076.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-400">
              No explicit step-up transformers modeled on this MV radial feeder (12.66 kV source substation modeled via SkQ = 250 MVA).
            </div>
          ) : (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="py-2 pr-3">ID</th>
                  <th className="py-2 pr-3">Name</th>
                  <th className="py-2 pr-3">Sr (MVA)</th>
                  <th className="py-2 pr-3">LV / HV (kV)</th>
                  <th className="py-2 pr-3">uk (%)</th>
                  <th className="py-2 pr-3">Vector</th>
                  <th className="py-2 pr-3">Tap</th>
                  <th className="py-2 pr-3">Loading (%)</th>
                  <th className="py-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {report.iec_60076.map((tx) => (
                  <tr key={tx.transformer_id} className="hover:bg-slate-800/40">
                    <td className="py-1.5 pr-3 font-mono-num font-semibold text-sky-300">{tx.transformer_id}</td>
                    <td className="py-1.5 pr-3 text-slate-100">{tx.name}</td>
                    <td className="py-1.5 pr-3 font-mono-num text-slate-200">{tx.rated_mva}</td>
                    <td className="py-1.5 pr-3 font-mono-num text-slate-300">
                      {tx.lv_kv} / {tx.hv_kv}
                    </td>
                    <td className="py-1.5 pr-3 font-mono-num text-slate-300">{tx.uk_pct}%</td>
                    <td className="py-1.5 pr-3 font-mono-num text-amber-300">{tx.vector_group}</td>
                    <td className="py-1.5 pr-3 font-mono-num text-slate-200">{tx.tap.toFixed(4)}</td>
                    <td className="py-1.5 pr-3 font-mono-num text-emerald-300">{tx.loading_pct.toFixed(1)}%</td>
                    <td className="py-1.5">
                      <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                        {tx.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {/* ===================== TAB: IEC 61869 CT / VT ===================== */}
      {tab === '61869' && (
        <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0F172A] p-3">
          <div className="mb-2 text-xs font-semibold text-slate-200">
            IEC 61869 Instrument Transformer Sizing (CT / VT)
          </div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
              <tr>
                <th className="py-2 pr-3">Element</th>
                <th className="py-2 pr-3">Un (kV)</th>
                <th className="py-2 pr-3">I_nom (A)</th>
                <th className="py-2 pr-3">I_load (A)</th>
                <th className="py-2 pr-3">CT Ratio</th>
                <th className="py-2 pr-3">Protection Core</th>
                <th className="py-2 pr-3">Metering Core</th>
                <th className="py-2">VT Ratio</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {report.iec_61869.map((ct) => (
                <tr key={ct.element_id} className="hover:bg-slate-800/40">
                  <td className="py-1.5 pr-3 font-medium text-slate-100">{ct.element_id}</td>
                  <td className="py-1.5 pr-3 font-mono-num text-slate-300">{ct.nominal_kv}</td>
                  <td className="py-1.5 pr-3 font-mono-num text-slate-200">{ct.i_nominal_a}</td>
                  <td className="py-1.5 pr-3 font-mono-num text-amber-300">{ct.i_load_a}</td>
                  <td className="py-1.5 pr-3 font-mono-num font-semibold text-sky-300">{ct.ct_ratio}</td>
                  <td className="py-1.5 pr-3 text-slate-300">{ct.ct_class_prot}</td>
                  <td className="py-1.5 pr-3 text-slate-400">{ct.ct_class_meas}</td>
                  <td className="py-1.5 font-mono-num text-slate-300">{ct.vt_ratio}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* ===================== TAB: IEC 60255 TCC ===================== */}
      {tab === '60255' && tccChartSpec && (
        <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-semibold text-slate-100">
                IEC 60255-151 IDMT Protection Coordination (TCC Log-Log)
              </div>
              <div className="text-xs text-slate-400">
                {report.iec_60255_tcc.active_path_label} · Grading at {report.iec_60255_tcc.cti_test_current_a} A
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {report.iec_60255_tcc.available_paths && report.iec_60255_tcc.available_paths.length > 0 && (
                <select
                  value={report.iec_60255_tcc.active_path}
                  onChange={(e) =>
                    setTccPathByNet((prev) => ({
                      ...prev,
                      [networkId]: e.target.value,
                    }))
                  }
                  className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-200 focus:border-sky-500 focus:outline-none"
                >
                  {report.iec_60255_tcc.available_paths.map((p) => (
                    <option key={p.id} value={p.id}>
                      Path: {p.label}
                    </option>
                  ))}
                </select>
              )}

              {tccChartSpec.ikMin && (
                <span className="rounded border border-amber-500/30 bg-amber-500/10 px-2 py-1 font-mono-num text-[11px] text-amber-300">
                  Ik_min = {Math.round(tccChartSpec.ikMin)} A
                </span>
              )}
              {tccChartSpec.ikMax && (
                <span className="rounded border border-red-500/30 bg-red-500/10 px-2 py-1 font-mono-num text-[11px] text-red-300">
                  Ik_max = {Math.round(tccChartSpec.ikMax)} A
                </span>
              )}

              <div
                className={`rounded border px-3 py-1 font-mono-num text-xs font-semibold ${
                  report.iec_60255_tcc.cti_status === 'PASS'
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                }`}
              >
                CTI = {report.iec_60255_tcc.cti_seconds.toFixed(3)} s ({report.iec_60255_tcc.cti_status})
              </div>
            </div>
          </div>

          <div className="h-80">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={tccChartSpec.points} margin={{ top: 10, right: 24, left: 6, bottom: 26 }}>
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
                <XAxis
                  dataKey="current_a"
                  scale="log"
                  type="number"
                  domain={tccChartSpec.xDomain}
                  allowDataOverflow
                  stroke="#64748B"
                  fontSize={11}
                  tickFormatter={(v) => `${Math.round(Number(v))}`}
                  label={{ value: 'Fault Current (A)', position: 'insideBottom', offset: -14, fill: '#94A3B8', fontSize: 11 }}
                />
                <YAxis
                  scale="log"
                  domain={[0.01, 20]}
                  allowDataOverflow
                  stroke="#64748B"
                  fontSize={11}
                  unit=" s"
                />
                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 11 }} />
                <Legend verticalAlign="top" height={28} wrapperStyle={{ fontSize: 11 }} />
                {tccChartSpec.ikMin && (
                  <ReferenceLine
                    x={tccChartSpec.ikMin}
                    stroke="#F59E0B"
                    strokeWidth={1.6}
                    strokeDasharray="5 4"
                    label={{
                      value: `Ik_min (${Math.round(tccChartSpec.ikMin)} A)`,
                      position: 'insideBottomRight',
                      fill: '#F59E0B',
                      fontSize: 10,
                    }}
                  />
                )}
                {tccChartSpec.ikMax && (
                  <ReferenceLine
                    x={tccChartSpec.ikMax}
                    stroke="#EF4444"
                    strokeWidth={1.6}
                    strokeDasharray="5 4"
                    label={{
                      value: `Ik_max (${Math.round(tccChartSpec.ikMax)} A)`,
                      position: 'insideTopRight',
                      fill: '#EF4444',
                      fontSize: 10,
                    }}
                  />
                )}
                {report.iec_60255_tcc.series.map((s) => (
                  <Line
                    key={s.key}
                    type="monotone"
                    dataKey={s.key}
                    name={`${s.label} (${s.curve}, Is=${s.pickup_a}A, TMS=${s.tms})`}
                    stroke={s.color}
                    strokeWidth={2.2}
                    dot={false}
                    connectNulls
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* ===================== TAB: 21 DISTANCE R-X & 87 DIFF ===================== */}
      {tab === 'rx87' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {/* Left Panel: ANSI 21 Distance R-X Mho Characteristic */}
          <div className="space-y-3 rounded-lg border border-slate-800 bg-[#0F172A] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                  <Crosshair className="h-4 w-4 text-sky-400" />
                  ANSI 21 Distance R-X Impedance Diagram
                </div>
                <div className="text-xs text-slate-400">
                  Mho Zones 1–3, primary line vector &amp; live fault impedance
                </div>
              </div>

              {distanceIeds.length > 0 && (
                <select
                  value={selectedRxIed}
                  onChange={(e) => setSelectedRxIed(e.target.value)}
                  className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono-num text-xs font-medium text-slate-200 focus:border-sky-500 focus:outline-none"
                >
                  {distanceIeds.map((ied) => (
                    <option key={ied.ied_id} value={ied.ied_id}>
                      {ied.ied_id} ({ied.model} · {ied.protected_element_id})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {distanceIeds.length === 0 ? (
              <div className="flex h-80 flex-col items-center justify-center rounded-md border border-dashed border-slate-700 bg-slate-950/60 p-6 text-center">
                <AlertTriangle className="h-7 w-7 text-amber-400/80" />
                <div className="mt-2 text-xs font-semibold text-slate-200">
                  No 21 Distance IEDs on Active Network
                </div>
                <p className="mt-1 max-w-sm text-[11px] text-slate-400">
                  IEEE 33-Bus MV radial distribution feeders use SIPROTEC 5 7SJ85 directional overcurrent protection. Switch to{' '}
                  <span className="font-semibold text-sky-300">WSCC IEEE 9-Bus</span> to inspect 7SA87/7SL87 Mho Distance zones.
                </p>
              </div>
            ) : !rxData ? (
              <div className="flex h-80 items-center justify-center rounded-md border border-slate-800 bg-slate-950 text-xs text-slate-400">
                Loading R-X Mho characteristic...
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950 px-3 py-2 text-[11px]">
                  <div className="font-mono-num text-slate-300">
                    <span className="font-semibold text-sky-300">{rxData.branch_id}</span> · Z_L ={' '}
                    {rxData.line_impedance.r_ohm.toFixed(2)} + j{rxData.line_impedance.x_ohm.toFixed(2)} Ω (
                    {rxData.line_impedance.angle_deg.toFixed(1)}°)
                  </div>
                  {rxData.fault_point ? (
                    <span className="rounded border border-red-500/50 bg-red-500/20 px-2 py-0.5 font-mono-num text-[10px] font-bold text-red-200">
                      ACTIVE FAULT · {rxData.fault_point.zone_hit} ({rxData.fault_point.fault_current_ka.toFixed(2)} kA)
                    </span>
                  ) : (
                    <span className="rounded border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono-num text-[10px] text-emerald-300">
                      NO ACTIVE FAULT ON BAY
                    </span>
                  )}
                </div>

                <RxImpedanceSvg data={rxData} />

                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  {[...rxData.zones]
                    .sort((a, b) => getZoneNum(a.zone) - getZoneNum(b.zone))
                    .map((z) => {
                      const zNum = getZoneNum(z.zone);
                      return (
                        <div key={zNum} className="rounded border border-slate-800 bg-slate-950 px-2.5 py-2">
                          <div className="flex items-center gap-1.5 font-semibold">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{
                                backgroundColor: zNum === 1 ? '#38BDF8' : zNum === 2 ? '#F59E0B' : '#94A3B8',
                              }}
                            />
                            <span className="text-slate-200">Zone {zNum}</span>
                          </div>
                          <div className="mt-0.5 font-mono-num text-[10px] text-slate-400">
                            {z.reach_pct}% ({z.reach_ohm.toFixed(1)} Ω) · t={z.time_s}s
                          </div>
                        </div>
                      );
                    })}
                </div>
              </>
            )}
          </div>

          {/* Right Panel: ANSI 87 Dual-Slope Differential Characteristic */}
          <div className="space-y-3 rounded-lg border border-slate-800 bg-[#0F172A] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-sm font-semibold text-slate-100">
                  <Shield className="h-4 w-4 text-amber-400" />
                  ANSI 87 Dual-Slope Differential Characteristic
                </div>
                <div className="text-xs text-slate-400">
                  Restraint (I_stab) vs Differential (I_diff) trip boundary &amp; live point
                </div>
              </div>

              {diffIeds.length > 0 && (
                <select
                  value={selectedDiffIed}
                  onChange={(e) => setSelectedDiffIed(e.target.value)}
                  className="rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 font-mono-num text-xs font-medium text-slate-200 focus:border-sky-500 focus:outline-none"
                >
                  {diffIeds.map((ied) => (
                    <option key={ied.ied_id} value={ied.ied_id}>
                      {ied.ied_id} ({ied.model} · {ied.protected_element_id})
                    </option>
                  ))}
                </select>
              )}
            </div>

            {diffIeds.length === 0 ? (
              <div className="flex h-80 flex-col items-center justify-center rounded-md border border-dashed border-slate-700 bg-slate-950/60 p-6 text-center">
                <AlertTriangle className="h-7 w-7 text-amber-400/80" />
                <div className="mt-2 text-xs font-semibold text-slate-200">
                  No 87 Differential IEDs on Active Network
                </div>
                <p className="mt-1 max-w-sm text-[11px] text-slate-400">
                  Switch to <span className="font-semibold text-sky-300">WSCC IEEE 9-Bus</span> to inspect SIPROTEC 5 7UT85 Transformer (87T) and 7SL87 Line (87L) differential characteristics.
                </p>
              </div>
            ) : !diffData || !diffChartSpec ? (
              <div className="flex h-80 items-center justify-center rounded-md border border-slate-800 bg-slate-950 text-xs text-slate-400">
                Loading 87 differential characteristic...
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-slate-800 bg-slate-950 px-3 py-2 text-[11px]">
                  <div className="font-mono-num text-slate-300">
                    <span className="font-semibold text-amber-300">{diffData.function}</span> · {diffData.protected_element_id} ·
                    Id&gt;={diffData.pickup_pu} pu · m1={diffData.slope1} · m2={diffData.slope2}
                  </div>
                  <span
                    className={`rounded border px-2 py-0.5 font-mono-num text-[10px] font-bold ${
                      diffData.operating_point.tripped
                        ? 'border-red-500/50 bg-red-500/20 text-red-200'
                        : 'border-emerald-500/30 bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {diffData.operating_point.tripped ? 'OPERATE / TRIPPED' : 'RESTRAINED'}
                  </span>
                </div>

                <div className="h-[340px] rounded-md border border-slate-800 bg-[#020617] p-2">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={diffChartSpec.points}
                      margin={{ top: 8, right: 20, left: 12, bottom: 26 }}
                    >
                      <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
                      <XAxis
                        dataKey="i_stab_pu"
                        type="number"
                        domain={[0, diffChartSpec.maxX]}
                        stroke="#64748B"
                        fontSize={10}
                        label={{
                          value: 'Restraint Current I_stab (pu)',
                          position: 'insideBottom',
                          offset: -14,
                          fill: '#94A3B8',
                          fontSize: 11,
                        }}
                      />
                      <YAxis
                        type="number"
                        domain={[0, diffChartSpec.maxY]}
                        stroke="#64748B"
                        fontSize={10}
                        label={{
                          value: 'I_diff (pu)',
                          angle: -90,
                          position: 'insideLeft',
                          style: { textAnchor: 'middle' },
                          fill: '#94A3B8',
                          fontSize: 11,
                        }}
                      />
                      <Tooltip
                        contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 11 }}
                        formatter={(val: unknown, name: string) => [
                          `${Array.isArray(val) ? Number(val[0]).toFixed(3) : Number(val).toFixed(3)} pu`,
                          name,
                        ]}
                      />
                      <Legend verticalAlign="top" height={24} wrapperStyle={{ fontSize: 10 }} />
                      <Area
                        type="linear"
                        dataKey="operate_band"
                        name="Operate (Trip) Zone"
                        fill="#EF4444"
                        fillOpacity={0.16}
                        stroke="none"
                        tooltipType="none"
                        isAnimationActive={false}
                      />
                      <Area
                        type="linear"
                        dataKey="i_diff_trip_pu"
                        name="Restraint Zone"
                        fill="#22C55E"
                        fillOpacity={0.07}
                        stroke="none"
                        legendType="none"
                        tooltipType="none"
                        isAnimationActive={false}
                      />
                      <ReferenceLine
                        y={diffData.unrestrained_pu}
                        stroke="#EF4444"
                        strokeDasharray="4 4"
                        label={{
                          value: `87H High-Set (${diffData.unrestrained_pu} pu)`,
                          position: 'insideTopRight',
                          fill: '#FCA5A5',
                          fontSize: 10,
                        }}
                      />
                      <Line
                        type="linear"
                        dataKey="i_diff_trip_pu"
                        name="87 Trip Boundary (pu)"
                        stroke="#F59E0B"
                        strokeWidth={2.5}
                        dot={false}
                        isAnimationActive={false}
                      />
                      <ReferenceDot
                        x={diffData.operating_point.i_stab_pu}
                        y={diffData.operating_point.i_diff_pu}
                        r={7}
                        fill={diffData.operating_point.tripped ? '#EF4444' : '#22C55E'}
                        stroke="#F8FAFC"
                        strokeWidth={2}
                      />
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>

                <div className="grid grid-cols-3 gap-2 text-[11px]">
                  <div className="rounded border border-slate-800 bg-slate-950 px-2.5 py-2">
                    <div className="text-[10px] uppercase text-slate-400">Live I_stab</div>
                    <div className="font-mono-num font-semibold text-sky-300">
                      {diffData.operating_point.i_stab_pu.toFixed(3)} pu
                    </div>
                  </div>
                  <div className="rounded border border-slate-800 bg-slate-950 px-2.5 py-2">
                    <div className="text-[10px] uppercase text-slate-400">Live I_diff</div>
                    <div
                      className={`font-mono-num font-semibold ${
                        diffData.operating_point.tripped ? 'text-red-400' : 'text-emerald-400'
                      }`}
                    >
                      {diffData.operating_point.i_diff_pu.toFixed(3)} pu
                    </div>
                  </div>
                  <div className="rounded border border-slate-800 bg-slate-950 px-2.5 py-2">
                    <div className="text-[10px] uppercase text-slate-400">Condition</div>
                    <div className="truncate font-mono-num text-[10px] font-semibold text-slate-200">
                      {diffData.operating_point.condition}
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
