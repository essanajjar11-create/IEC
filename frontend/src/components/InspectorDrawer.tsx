import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Gauge,
  Lock,
  Power,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  XCircle,
  Zap,
} from 'lucide-react';
import { api } from '../services/api';
import type {
  BusConfigPayload,
  FaultInjectionPayload,
  FaultType,
  LoadClass,
  SboBreakerPayload,
  SboBreakerResponse,
  ScadaState,
  SelectionTarget,
  SynchrocheckResult,
} from '../types/scada';

const FAULT_TYPES: readonly FaultType[] = ['3PH', 'SLG', 'LL', 'LLG'];
const LOAD_CLASSES: Array<{ value: LoadClass; label: string }> = [
  { value: 'mixed', label: 'Mixed (Standard)' },
  { value: 'industrial', label: 'Industrial (Motors)' },
  { value: 'residential', label: 'Residential (ZIP)' },
  { value: 'commercial', label: 'Commercial (HVAC)' },
];

interface InspectorDrawerProps {
  state: ScadaState;
  selection: SelectionTarget | null;
  onOperateBreaker: (breaker_id: string, action: string) => void;
  onSboBreaker: (payload: SboBreakerPayload) => Promise<SboBreakerResponse | null>;
  onInjectFault: (payload: FaultInjectionPayload) => void;
  onUpdateBusLoad: (bus_id: number, p: number, q: number) => void;
  onUpdateBusConfig: (payload: BusConfigPayload) => void;
}

function polarToSvg(cx: number, cy: number, r: number, angleDegFromTop: number) {
  const rad = ((angleDegFromTop - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArcSector(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
  const start = polarToSvg(cx, cy, r, startDeg);
  const end = polarToSvg(cx, cy, r, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${cx} ${cy} L ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(
    2
  )} ${end.y.toFixed(2)} Z`;
}

function describeArcStroke(cx: number, cy: number, r: number, startDeg: number, endDeg: number) {
  const start = polarToSvg(cx, cy, r, startDeg);
  const end = polarToSvg(cx, cy, r, endDeg);
  const largeArc = endDeg - startDeg > 180 ? 1 : 0;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(
    2
  )}`;
}

function SynchroscopeDial({
  sync,
  bypassSync,
  onToggleBypass,
}: {
  sync: SynchrocheckResult | null;
  bypassSync: boolean;
  onToggleBypass: (checked: boolean) => void;
}) {
  const maxAng = sync?.limits?.max_angle_deg ?? 20;
  const maxDv = sync?.limits?.max_dv_pct ?? 5;
  const maxDf = sync?.limits?.max_df_hz ?? 0.2;

  const isDeadMode = sync?.mode === 'DEAD_LINE_LIVE_BUS' || sync?.mode === 'DEAD_BUS_DEAD_LINE';
  const rawAngle = sync ? sync.delta_angle_deg : 0;
  // Normalize phase angle into [-180, 180] for intuitive dial rotation
  const wrappedAngle = ((((rawAngle + 180) % 360) + 360) % 360) - 180;
  const needleAngle = isDeadMode ? 0 : wrappedAngle;

  const badge = !sync
    ? { label: 'CHECKING...', cls: 'border-slate-700 bg-slate-800 text-slate-300' }
    : isDeadMode
    ? { label: 'DEAD-LINE OK', cls: 'border-amber-500/50 bg-amber-500/15 text-amber-200' }
    : sync.sync_ok
    ? { label: 'SYNC OK', cls: 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300' }
    : { label: 'OUT OF SYNC', cls: 'border-red-500/50 bg-red-500/15 text-red-300' };

  const needleColor = !sync
    ? '#94A3B8'
    : isDeadMode
    ? '#F59E0B'
    : sync.sync_ok
    ? '#10B981'
    : '#EF4444';

  const cx = 110;
  const cy = 92;
  const outerR = 72;
  const innerR = 64;
  const tickAngles = [-180, -150, -120, -90, -60, -45, -20, 0, 20, 45, 60, 90, 120, 150];

  const dvExceeded = Boolean(sync && !isDeadMode && Math.abs(sync.delta_v_pct) > maxDv);
  const angExceeded = Boolean(sync && !isDeadMode && Math.abs(sync.delta_angle_deg) > maxAng);
  const dfExceeded = Boolean(sync && !isDeadMode && Math.abs(sync.delta_f_hz) > maxDf);

  return (
    <div className="space-y-2.5 rounded-md border border-slate-800 bg-slate-950/90 p-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-300">
          <Gauge className="h-3.5 w-3.5" />
          ANSI 25 Synchroscope (RSYN1)
        </div>
        <span className={`rounded border px-1.5 py-0.5 font-mono-num text-[9.5px] font-bold ${badge.cls}`}>
          {badge.label}
        </span>
      </div>

      <div className="flex justify-center">
        <svg viewBox="0 0 220 184" className="h-[164px] w-[200px]" role="img" aria-label="ANSI 25 Synchroscope Dial">
          {/* Outer bezel */}
          <circle cx={cx} cy={cy} r={outerR + 6} fill="#020617" stroke="#1E293B" strokeWidth={2} />
          <circle cx={cx} cy={cy} r={outerR} fill="#090F1E" stroke="#334155" strokeWidth={1.2} />

          {/* Green sync window sector (±20° around 12 o'clock) */}
          <path
            d={describeArcSector(cx, cy, innerR, -maxAng, maxAng)}
            fill="rgba(16, 185, 129, 0.16)"
          />
          <path
            d={describeArcStroke(cx, cy, innerR, -maxAng, maxAng)}
            fill="none"
            stroke="#10B981"
            strokeWidth={3.5}
            strokeLinecap="round"
          />

          {/* Subtle reference crosshair */}
          <line x1={cx} y1={cy - innerR + 4} x2={cx} y2={cy + innerR - 4} stroke="#1E293B" strokeDasharray="2 3" />
          <line x1={cx - innerR + 4} y1={cy} x2={cx + innerR - 4} y2={cy} stroke="#1E293B" strokeDasharray="2 3" />

          {/* Dial graduation ticks */}
          {tickAngles.map((deg) => {
            const isMajor = deg === 0 || Math.abs(deg) === 90 || Math.abs(deg) === 180 || Math.abs(deg) === maxAng;
            const p1 = polarToSvg(cx, cy, outerR - 1, deg);
            const p2 = polarToSvg(cx, cy, outerR - (isMajor ? 10 : 5), deg);
            const stroke =
              deg === 0 ? '#10B981' : Math.abs(deg) === maxAng ? '#34D399' : isMajor ? '#64748B' : '#334155';
            return (
              <line
                key={deg}
                x1={p1.x}
                y1={p1.y}
                x2={p2.x}
                y2={p2.y}
                stroke={stroke}
                strokeWidth={deg === 0 ? 2.2 : isMajor ? 1.5 : 1}
              />
            );
          })}

          {/* Dial Labels */}
          <text x={cx} y={13} textAnchor="middle" fill="#34D399" fontSize="9" fontWeight="700" fontFamily="monospace">
            0° SYNC
          </text>
          <text x={24} y={cy + 3} textAnchor="middle" fill="#64748B" fontSize="8.5" fontFamily="monospace">
            -90°
          </text>
          <text x={196} y={cy + 3} textAnchor="middle" fill="#64748B" fontSize="8.5" fontFamily="monospace">
            +90°
          </text>
          <text x={cx} y={178} textAnchor="middle" fill="#64748B" fontSize="8.5" fontFamily="monospace">
            180°
          </text>
          <text x={55} y={48} textAnchor="middle" fill="#475569" fontSize="7.5" fontWeight="600">
            SLOW
          </text>
          <text x={165} y={48} textAnchor="middle" fill="#475569" fontSize="7.5" fontWeight="600">
            FAST
          </text>
          <text x={cx} y={cy + 30} textAnchor="middle" fill="#475569" fontSize="8" fontFamily="monospace">
            ±{maxAng}° WINDOW
          </text>

          {/* Rotating Needle */}
          <g
            transform={`rotate(${needleAngle.toFixed(1)} ${cx} ${cy})`}
            style={{ transition: 'transform 280ms ease-out' }}
          >
            {/* Counterweight tail */}
            <line x1={cx} y1={cy + 14} x2={cx} y2={cy} stroke="#475569" strokeWidth={2.5} strokeLinecap="round" />
            {/* Main pointer */}
            <polygon
              points={`${cx},${cy - innerR + 4} ${cx - 4},${cy - 4} ${cx + 4},${cy - 4}`}
              fill={needleColor}
            />
          </g>

          {/* Center Pivot Hub */}
          <circle cx={cx} cy={cy} r={6} fill="#0F172A" stroke={needleColor} strokeWidth={2} />
          <circle cx={cx} cy={cy} r={2} fill={needleColor} />
        </svg>
      </div>

      {/* Live ΔV / Δθ / Δf Telemetry Strip */}
      <div className="grid grid-cols-3 gap-1.5 text-center">
        <div className="rounded border border-slate-800 bg-[#0B1120] px-1.5 py-1">
          <div className="text-[9.5px] text-slate-400">ΔV %</div>
          <div
            className={`font-mono-num text-[11px] font-semibold ${
              dvExceeded ? 'text-red-400' : 'text-emerald-300'
            }`}
          >
            {sync ? `${sync.delta_v_pct.toFixed(2)}%` : '--'}
          </div>
        </div>
        <div className="rounded border border-slate-800 bg-[#0B1120] px-1.5 py-1">
          <div className="text-[9.5px] text-slate-400">Δθ°</div>
          <div
            className={`font-mono-num text-[11px] font-semibold ${
              angExceeded ? 'text-red-400' : isDeadMode ? 'text-amber-300' : 'text-emerald-300'
            }`}
          >
            {sync ? `${sync.delta_angle_deg >= 0 ? '+' : ''}${sync.delta_angle_deg.toFixed(1)}°` : '--'}
          </div>
        </div>
        <div className="rounded border border-slate-800 bg-[#0B1120] px-1.5 py-1">
          <div className="text-[9.5px] text-slate-400">Δf Hz</div>
          <div
            className={`font-mono-num text-[11px] font-semibold ${
              dfExceeded ? 'text-red-400' : 'text-emerald-300'
            }`}
          >
            {sync ? `${sync.delta_f_hz.toFixed(2)}` : '--'}
          </div>
        </div>
      </div>

      {sync && (
        <div className="flex items-center justify-between px-0.5 font-mono-num text-[10px] text-slate-400">
          <span>
            Bus A: {sync.v_from_pu > 0.2 ? `${sync.v_from_pu.toFixed(3)} pu` : 'DEAD'}
          </span>
          <span>
            Bus B: {sync.v_to_pu > 0.2 ? `${sync.v_to_pu.toFixed(3)} pu` : 'DEAD'}
          </span>
        </div>
      )}

      {sync?.reason && (
        <div className="rounded border border-slate-800/80 bg-slate-900/70 px-2 py-1 text-[10px] leading-snug text-slate-300">
          {sync.reason}
        </div>
      )}

      <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-[11px] text-slate-300">
        <input
          type="checkbox"
          checked={bypassSync}
          onChange={(e) => onToggleBypass(e.target.checked)}
          className="accent-amber-500"
        />
        <span>Bypass Sync 25 (Test Override)</span>
      </label>
    </div>
  );
}

export function InspectorDrawer({
  state,
  selection,
  onOperateBreaker,
  onSboBreaker,
  onInjectFault,
  onUpdateBusLoad,
  onUpdateBusConfig,
}: InspectorDrawerProps) {
  const [faultType, setFaultType] = useState<FaultType>('3PH');
  const [distancePct, setDistancePct] = useState(35);
  const [rfOhm, setRfOhm] = useState(0);
  const [permanent, setPermanent] = useState(true);
  const [enableFlisr, setEnableFlisr] = useState(true);
  const [pEdit, setPEdit] = useState(0);
  const [qEdit, setQEdit] = useState(0);

  // Breaker SBOw & ANSI 25 state
  const [sboEnabled, setSboEnabled] = useState(true);
  const [bypassSync, setBypassSync] = useState(false);
  const [syncData, setSyncData] = useState<SynchrocheckResult | null>(null);
  const [sboBusy, setSboBusy] = useState(false);
  const [sboNotice, setSboNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [sboRemaining, setSboRemaining] = useState<number>(0);

  const selectedBus =
    selection?.type === 'bus' ? state.network.buses.find((b) => String(b.bus_id) === selection.id) : null;
  const selectedBusRes =
    selection?.type === 'bus' ? state.power_flow?.buses.find((b) => String(b.bus_id) === selection.id) : null;
  const selectedBranch =
    selection?.type === 'branch' ? state.network.branches.find((br) => br.branch_id === selection.id) : null;
  const selectedBranchRes =
    selection?.type === 'branch' ? state.power_flow?.branches.find((br) => br.branch_id === selection.id) : null;
  const selectedBreaker =
    selection?.type === 'breaker' ? state.network.breakers.find((cb) => cb.breaker_id === selection.id) : null;

  useEffect(() => {
    if (selectedBus) {
      setPEdit(selectedBus.p_load_mw);
      setQEdit(selectedBus.q_load_mvar);
    }
  }, [selectedBus?.bus_id, selectedBus?.p_load_mw, selectedBus?.q_load_mvar]);

  // Reset per-breaker notice when switching selected breaker
  useEffect(() => {
    setSboNotice(null);
  }, [selectedBreaker?.breaker_id]);

  // Fetch live ANSI 25 Synchrocheck telemetry whenever breaker or grid state updates
  useEffect(() => {
    if (!selectedBreaker) {
      setSyncData(null);
      return;
    }
    let cancelled = false;
    api
      .getSynchrocheck(selectedBreaker.breaker_id)
      .then((res) => {
        if (!cancelled) setSyncData(res);
      })
      .catch(() => {
        if (!cancelled) setSyncData(null);
      });
    return () => {
      cancelled = true;
    };
  }, [
    selectedBreaker?.breaker_id,
    selectedBreaker?.status,
    state.network.network_id,
    state.timestamp,
    state.power_flow?.min_v_pu,
  ]);

  const pendingForBreaker =
    selectedBreaker && state.sbo_pending?.breaker_id === selectedBreaker.breaker_id
      ? state.sbo_pending
      : null;

  // Live 1s countdown for pending SBOw token (clock-skew safe)
  useEffect(() => {
    if (!pendingForBreaker) {
      setSboRemaining(0);
      return;
    }
    setSboRemaining(Math.max(0, Math.ceil(pendingForBreaker.remaining_s)));
    const id = window.setInterval(() => {
      setSboRemaining((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [pendingForBreaker?.breaker_id, pendingForBreaker?.selected_at, pendingForBreaker?.remaining_s]);

  const executeSbo = async (action: 'OPEN' | 'CLOSE', phase: 'SELECT' | 'OPERATE' | 'CANCEL') => {
    if (!selectedBreaker) return;
    setSboBusy(true);
    try {
      const res = await onSboBreaker({
        breaker_id: selectedBreaker.breaker_id,
        action,
        phase,
        bypass_sync: bypassSync,
      });
      if (res) {
        if (res.synchrocheck) setSyncData(res.synchrocheck);
        setSboNotice({ ok: res.ok, text: res.message });
      }
    } finally {
      setSboBusy(false);
    }
  };

  if (!selection) {
    return (
      <div className="flex h-full flex-col rounded-lg border border-slate-800 bg-[#0F172A] p-4">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Inspector &amp; Fault Lab</div>
        <p className="mt-2 text-xs leading-relaxed text-slate-400">
          Select any bus, transmission line, transformer, or circuit breaker on the single-line diagram to inspect live
          telemetry, command SBOw switching, configure shunt capacitor banks, or inject IEC 60909 faults.
        </p>
        <div className="mt-4 space-y-2 border-t border-slate-800 pt-4">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Quick Fault Scenarios</div>
          <button
            type="button"
            onClick={() =>
              onInjectFault({
                target_type: 'branch',
                target_id: state.network.network_id === 'ieee9_iec' ? 'L4-5' : 'B6-7',
                fault_type: '3PH',
                distance_pct: 30,
                rf_ohm: 0,
                permanent: true,
                enable_flisr: true,
              })
            }
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-red-500/40 bg-red-500/15 px-3 py-2 text-xs font-medium text-red-200 hover:bg-red-500/25"
          >
            <Zap className="h-3.5 w-3.5" />
            {state.network.network_id === 'ieee9_iec'
              ? '3PH Fault on L4-5 (21 Zone 1 + 86)'
              : '3PH Fault on B6-7 (51 + FLISR)'}
          </button>
          <button
            type="button"
            onClick={() =>
              onInjectFault({
                target_type: 'branch',
                target_id: state.network.network_id === 'ieee9_iec' ? 'L7-8' : 'B2-3',
                fault_type: 'SLG',
                distance_pct: 40,
                rf_ohm: 2,
                permanent: false,
                enable_flisr: false,
              })
            }
            className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-200 hover:bg-amber-500/20"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Transient SLG Fault (79 Auto-Reclose)
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full flex-col overflow-y-auto rounded-lg border border-slate-800 bg-[#0F172A] p-3.5">
      {selectedBus && (
        <div className="space-y-3.5">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-widest text-sky-400">Bus Node</div>
            <div className="text-base font-semibold text-white">
              Bus {selectedBus.bus_id} · {selectedBus.name}
            </div>
            <div className="text-xs text-slate-400">
              {selectedBus.bus_type} · {selectedBus.v_base_kv} kV nominal
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded border border-slate-800 bg-slate-950 p-2">
              <div className="text-[10px] text-slate-400">Voltage</div>
              <div className="font-mono-num text-sm font-semibold text-sky-300">
                {selectedBusRes?.energized ? `${selectedBusRes.v_pu.toFixed(4)} pu` : 'DEAD'}
              </div>
              <div className="font-mono-num text-[10px] text-slate-400">
                {selectedBusRes?.v_kv.toFixed(2)} kV ∠{selectedBusRes?.angle_deg.toFixed(2)}°
              </div>
            </div>
            <div className="rounded border border-slate-800 bg-slate-950 p-2">
              <div className="text-[10px] text-slate-400">Load (P / Q)</div>
              <div className="font-mono-num text-sm font-semibold text-amber-300">
                {selectedBusRes?.p_load_mw.toFixed(2)} MW
              </div>
              <div className="font-mono-num text-[10px] text-slate-400">
                {selectedBusRes?.q_load_mvar.toFixed(2)} Mvar
              </div>
            </div>
            <div className="rounded border border-slate-800 bg-slate-950 p-2">
              <div className="text-[10px] text-slate-400">Power Factor (cos φ)</div>
              <div
                className={`font-mono-num text-sm font-semibold ${
                  (selectedBusRes?.power_factor ?? 1) < 0.9
                    ? 'text-amber-300'
                    : 'text-emerald-300'
                }`}
              >
                {(selectedBusRes?.power_factor ?? 1).toFixed(3)}
              </div>
              <div className="text-[10px] text-slate-500">
                {(selectedBusRes?.q_load_mvar ?? 0) > 0.001
                  ? 'Lagging'
                  : (selectedBusRes?.q_load_mvar ?? 0) < -0.001
                  ? 'Leading'
                  : 'Unity'}
              </div>
            </div>
            <div className="rounded border border-slate-800 bg-slate-950 p-2">
              <div className="text-[10px] text-slate-400">Shunt Reactive</div>
              <div
                className={`font-mono-num text-sm font-semibold ${
                  (selectedBusRes?.shunt_q_mvar ?? 0) > 0 ? 'text-cyan-300' : 'text-slate-400'
                }`}
              >
                {(selectedBusRes?.shunt_q_mvar ?? 0) > 0
                  ? `+${selectedBusRes!.shunt_q_mvar.toFixed(2)} Mvar`
                  : '0.00 Mvar'}
              </div>
              <div className="text-[10px] capitalize text-slate-500">
                Class: {selectedBus.load_class ?? 'mixed'}
              </div>
            </div>
          </div>

          {/* Per-Bus Load Class & Shunt Capacitor Bank Controls */}
          <div className="space-y-2.5 border-t border-slate-800 pt-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
              Load Model &amp; Reactive Support
            </div>

            <label className="block text-[11px] text-slate-400">
              Load Class (Per-Bus ZIP)
              <select
                value={selectedBus.load_class ?? 'mixed'}
                onChange={(e) =>
                  onUpdateBusConfig({
                    bus_id: selectedBus.bus_id,
                    load_class: e.target.value as LoadClass,
                  })
                }
                className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-100 focus:border-sky-500 focus:outline-none"
              >
                {LOAD_CLASSES.map((lc) => (
                  <option key={lc.value} value={lc.value}>
                    {lc.label}
                  </option>
                ))}
              </select>
            </label>

            {selectedBus.shunt_rated_mvar > 0 && (
              <div
                className={`flex items-center justify-between rounded-md border p-2.5 transition-colors ${
                  selectedBus.shunt_enabled
                    ? 'border-cyan-500/50 bg-cyan-500/10'
                    : 'border-slate-800 bg-slate-950'
                }`}
              >
                <div>
                  <div className="text-xs font-semibold text-slate-100">Shunt Capacitor Bank</div>
                  <div className="font-mono-num text-[10.5px] text-cyan-300">
                    +{selectedBus.shunt_rated_mvar >= 1
                      ? selectedBus.shunt_rated_mvar.toFixed(1)
                      : selectedBus.shunt_rated_mvar.toFixed(2)}{' '}
                    Mvar rated
                    {selectedBus.shunt_enabled && selectedBusRes
                      ? ` · +${selectedBusRes.shunt_q_mvar.toFixed(2)} live`
                      : ''}
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={selectedBus.shunt_enabled}
                  onClick={() =>
                    onUpdateBusConfig({
                      bus_id: selectedBus.bus_id,
                      shunt_enabled: !selectedBus.shunt_enabled,
                    })
                  }
                  className={`relative inline-flex h-6 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                    selectedBus.shunt_enabled
                      ? 'border-cyan-400 bg-cyan-500/30'
                      : 'border-slate-700 bg-slate-800'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full transition-transform ${
                      selectedBus.shunt_enabled
                        ? 'translate-x-6 bg-cyan-300'
                        : 'translate-x-1 bg-slate-400'
                    }`}
                  />
                  <span className="sr-only">
                    {selectedBus.shunt_enabled ? 'Disable shunt capacitor bank' : 'Enable shunt capacitor bank'}
                  </span>
                </button>
              </div>
            )}
          </div>

          {selectedBus.bus_type === 'PQ' && (
            <div className="space-y-2 border-t border-slate-800 pt-3">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">Adjust Bus Load</div>
              <label className="block text-[11px] text-slate-400">
                Active Load P (MW): <span className="font-mono-num text-slate-200">{pEdit.toFixed(2)}</span>
                <input
                  type="range"
                  min={0}
                  max={state.network.network_id === 'ieee9_iec' ? 220 : 1.5}
                  step={state.network.network_id === 'ieee9_iec' ? 5 : 0.05}
                  value={pEdit}
                  onChange={(e) => setPEdit(Number(e.target.value))}
                  className="mt-1 w-full accent-sky-500"
                />
              </label>
              <label className="block text-[11px] text-slate-400">
                Reactive Load Q (Mvar): <span className="font-mono-num text-slate-200">{qEdit.toFixed(2)}</span>
                <input
                  type="range"
                  min={0}
                  max={state.network.network_id === 'ieee9_iec' ? 120 : 1.0}
                  step={state.network.network_id === 'ieee9_iec' ? 2 : 0.05}
                  value={qEdit}
                  onChange={(e) => setQEdit(Number(e.target.value))}
                  className="mt-1 w-full accent-amber-500"
                />
              </label>
              <button
                type="button"
                onClick={() => onUpdateBusLoad(selectedBus.bus_id, pEdit, qEdit)}
                className="w-full cursor-pointer rounded bg-sky-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-sky-500"
              >
                Apply Load &amp; Re-Solve
              </button>
            </div>
          )}

          <div className="space-y-2 border-t border-slate-800 pt-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-red-300">Inject Bus Fault</div>
            <div className="grid grid-cols-4 gap-1">
              {FAULT_TYPES.map((ft) => (
                <button
                  key={ft}
                  type="button"
                  onClick={() => setFaultType(ft)}
                  className={`cursor-pointer rounded border px-1.5 py-1 text-[11px] font-semibold ${
                    faultType === ft
                      ? 'border-red-500 bg-red-500/20 text-red-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {ft}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={permanent}
                onChange={(e) => setPermanent(e.target.checked)}
                className="accent-red-500"
              />
              Permanent fault (ANSI 86 Lockout)
            </label>
            <button
              type="button"
              onClick={() =>
                onInjectFault({
                  target_type: 'bus',
                  target_id: String(selectedBus.bus_id),
                  fault_type: faultType,
                  distance_pct: 50,
                  rf_ohm: rfOhm,
                  permanent,
                  enable_flisr: enableFlisr,
                })
              }
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-500"
            >
              <Zap className="h-3.5 w-3.5" />
              Inject {faultType} Fault
            </button>
          </div>
        </div>
      )}

      {selectedBranch && (
        <div className="space-y-4">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-widest text-sky-400">
              {selectedBranch.is_transformer ? 'Power Transformer' : selectedBranch.is_tie_switch ? 'Tie Switch' : 'Line / Feeder'}
            </div>
            <div className="text-base font-semibold text-white">{selectedBranch.name}</div>
            <div className="text-xs text-slate-400">
              From Bus {selectedBranch.from_bus} → Bus {selectedBranch.to_bus}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="rounded border border-slate-800 bg-slate-950 p-2">
              <div className="text-[10px] text-slate-400">Active Flow</div>
              <div className="font-mono-num text-sm font-semibold text-sky-300">
                {(selectedBranchRes?.p_from_mw ?? 0).toFixed(2)} MW
              </div>
              <div className="font-mono-num text-[10px] text-slate-400">
                {(selectedBranchRes?.q_from_mvar ?? 0).toFixed(2)} Mvar
              </div>
            </div>
            <div className="rounded border border-slate-800 bg-slate-950 p-2">
              <div className="text-[10px] text-slate-400">Current / Load</div>
              <div className="font-mono-num text-sm font-semibold text-emerald-300">
                {(selectedBranchRes?.i_from_ka ?? 0).toFixed(3)} kA
              </div>
              <div className="font-mono-num text-[10px] text-slate-400">
                {(selectedBranchRes?.loading_pct ?? 0).toFixed(1)}% of {selectedBranch.rated_mva} MVA
              </div>
            </div>
          </div>

          <div className="space-y-2 border-t border-slate-800 pt-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-red-300">Fault Injection</div>
            <div className="grid grid-cols-4 gap-1">
              {FAULT_TYPES.map((ft) => (
                <button
                  key={ft}
                  type="button"
                  onClick={() => setFaultType(ft)}
                  className={`cursor-pointer rounded border px-1.5 py-1 text-[11px] font-semibold ${
                    faultType === ft
                      ? 'border-red-500 bg-red-500/20 text-red-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {ft}
                </button>
              ))}
            </div>
            <label className="block text-[11px] text-slate-400">
              Fault Distance: <span className="font-mono-num text-slate-200">{distancePct}%</span>
              <input
                type="range"
                min={10}
                max={90}
                value={distancePct}
                onChange={(e) => setDistancePct(Number(e.target.value))}
                className="mt-1 w-full accent-red-500"
              />
            </label>
            <label className="block text-[11px] text-slate-400">
              Fault Resistance Rf (Ω): <span className="font-mono-num text-slate-200">{rfOhm}</span>
              <input
                type="range"
                min={0}
                max={30}
                value={rfOhm}
                onChange={(e) => setRfOhm(Number(e.target.value))}
                className="mt-1 w-full accent-amber-500"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300">
              <input
                type="checkbox"
                checked={permanent}
                onChange={(e) => setPermanent(e.target.checked)}
                className="accent-red-500"
              />
              Permanent fault (86 Lockout)
            </label>
            {state.network.network_id === 'ieee33_iec' && (
              <label className="flex items-center gap-2 text-xs text-slate-300">
                <input
                  type="checkbox"
                  checked={enableFlisr}
                  onChange={(e) => setEnableFlisr(e.target.checked)}
                  className="accent-purple-500"
                />
                Enable FLISR self-healing
              </label>
            )}
            <button
              type="button"
              onClick={() =>
                onInjectFault({
                  target_type: 'branch',
                  target_id: selectedBranch.branch_id,
                  fault_type: faultType,
                  distance_pct: distancePct,
                  rf_ohm: rfOhm,
                  permanent,
                  enable_flisr: enableFlisr,
                })
              }
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-500"
            >
              <Zap className="h-3.5 w-3.5" />
              Inject {faultType} on {selectedBranch.branch_id}
            </button>
          </div>
        </div>
      )}

      {selectedBreaker && (
        <div className="space-y-3">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-widest text-emerald-400">
              Circuit Breaker (XCBR1 · CSWI1)
            </div>
            <div className="text-base font-semibold text-white">{selectedBreaker.name}</div>
            <div className="font-mono-num text-xs text-slate-400">
              {selectedBreaker.breaker_id} · {selectedBreaker.rated_kv} kV / {selectedBreaker.rated_ka} kA
            </div>
          </div>

          <div className="flex items-center justify-between rounded border border-slate-800 bg-slate-950 px-3 py-2">
            <span className="text-xs text-slate-400">Breaker Position</span>
            <span
              className={`rounded px-2 py-0.5 font-mono-num text-xs font-semibold ${
                selectedBreaker.status === 'CLOSED'
                  ? 'bg-emerald-500/20 text-emerald-300'
                  : selectedBreaker.status === 'OPEN'
                  ? 'bg-slate-700/60 text-slate-200'
                  : selectedBreaker.status === 'TRIPPED'
                  ? 'bg-red-500/20 text-red-300'
                  : 'bg-amber-500/20 text-amber-300'
              }`}
            >
              {selectedBreaker.status}
            </span>
          </div>

          {/* IEC 61850 SBOw (Select-Before-Operate) Toggle & Switching Panel */}
          <div className="space-y-2 rounded-md border border-slate-800 bg-slate-950/70 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-200">
                <ShieldCheck className="h-3.5 w-3.5 text-sky-400" />
                IEC 61850 SBOw Mode
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={sboEnabled}
                onClick={() => setSboEnabled((v) => !v)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono-num text-[10px] font-semibold transition-colors ${
                  sboEnabled
                    ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                    : 'border-slate-700 bg-slate-800 text-slate-400'
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${sboEnabled ? 'bg-sky-400' : 'bg-slate-500'}`} />
                {sboEnabled ? 'SBOw ON' : 'DIRECT'}
              </button>
            </div>

            {sboEnabled ? (
              <div className="space-y-2">
                {pendingForBreaker ? (
                  <div className="space-y-2 rounded border border-amber-500/40 bg-amber-500/10 p-2">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-semibold text-amber-200">
                        SELECTED: {pendingForBreaker.action}
                      </span>
                      <span className="font-mono-num text-[10px] text-amber-300">
                        TTL {sboRemaining}s
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-300">
                      CILO1 &amp; RSYN1 verified. Confirm step 2 to execute command.
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={sboBusy}
                        onClick={() => executeSbo(pendingForBreaker.action, 'OPERATE')}
                        className="flex cursor-pointer items-center justify-center gap-1 rounded bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        2. OPERATE
                      </button>
                      <button
                        type="button"
                        disabled={sboBusy}
                        onClick={() => executeSbo(pendingForBreaker.action, 'CANCEL')}
                        className="flex cursor-pointer items-center justify-center gap-1 rounded border border-slate-600 bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        CANCEL
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <div className="text-[10px] text-slate-400">
                      Step 1: Verify CILO1 interlock + ANSI 25 synchrocheck before operate.
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={sboBusy}
                        onClick={() => executeSbo('CLOSE', 'SELECT')}
                        className={`flex cursor-pointer items-center justify-center gap-1 rounded border px-2 py-2 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                          !selectedBreaker.is_closed
                            ? 'border-emerald-500/60 bg-emerald-600/25 text-emerald-200 hover:bg-emerald-600/35'
                            : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        <Power className="h-3.5 w-3.5" />
                        1. SELECT CLOSE
                      </button>
                      <button
                        type="button"
                        disabled={sboBusy}
                        onClick={() => executeSbo('OPEN', 'SELECT')}
                        className={`flex cursor-pointer items-center justify-center gap-1 rounded border px-2 py-2 text-[11px] font-semibold transition-colors disabled:opacity-50 ${
                          selectedBreaker.is_closed
                            ? 'border-sky-500/60 bg-sky-600/20 text-sky-200 hover:bg-sky-600/30'
                            : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                        }`}
                      >
                        1. SELECT OPEN
                      </button>
                    </div>
                  </div>
                )}

                {sboNotice && (
                  <div
                    className={`flex items-start gap-1.5 rounded border px-2 py-1.5 text-[10.5px] leading-snug ${
                      sboNotice.ok
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                        : 'border-red-500/40 bg-red-500/10 text-red-200'
                    }`}
                  >
                    {sboNotice.ok ? (
                      <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : (
                      <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" />
                    )}
                    <span>{sboNotice.text}</span>
                  </div>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onOperateBreaker(selectedBreaker.breaker_id, 'CLOSE')}
                  className="flex cursor-pointer items-center justify-center gap-1.5 rounded bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <Power className="h-3.5 w-3.5" />
                  CLOSE
                </button>
                <button
                  type="button"
                  onClick={() => onOperateBreaker(selectedBreaker.breaker_id, 'OPEN')}
                  className="flex cursor-pointer items-center justify-center gap-1.5 rounded border border-slate-600 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 hover:bg-slate-700"
                >
                  OPEN
                </button>
              </div>
            )}
          </div>

          {/* ANSI 25 Synchroscope Dial */}
          <SynchroscopeDial
            sync={syncData}
            bypassSync={bypassSync}
            onToggleBypass={setBypassSync}
          />

          {selectedBreaker.status === 'LOCKOUT' && (
            <button
              type="button"
              onClick={() => onOperateBreaker(selectedBreaker.breaker_id, 'RESET_LOCKOUT')}
              className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded border border-amber-500/50 bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-200 hover:bg-amber-500/25"
            >
              <Unlock className="h-3.5 w-3.5" />
              Reset ANSI 86 Lockout
            </button>
          )}

          <div className="space-y-2 border-t border-slate-800 pt-3">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              CILO1 &amp; 50BF Test Controls
            </div>
            <button
              type="button"
              onClick={() => onOperateBreaker(selectedBreaker.breaker_id, 'TOGGLE_EARTHING')}
              className={`flex w-full cursor-pointer items-center justify-between rounded border px-3 py-2 text-xs font-medium ${
                selectedBreaker.earthing_switch_closed
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                  : 'border-slate-700 bg-slate-900 text-slate-300'
              }`}
            >
              <span className="flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5" />
                Earthing Switch
              </span>
              <span className="font-mono-num">{selectedBreaker.earthing_switch_closed ? 'CLOSED' : 'OPEN'}</span>
            </button>
            <button
              type="button"
              onClick={() => onOperateBreaker(selectedBreaker.breaker_id, 'TOGGLE_STUCK')}
              className={`flex w-full cursor-pointer items-center justify-between rounded border px-3 py-2 text-xs font-medium ${
                selectedBreaker.stuck_breaker
                  ? 'border-red-500/60 bg-red-500/15 text-red-200'
                  : 'border-slate-700 bg-slate-900 text-slate-300'
              }`}
            >
              <span>Stuck Breaker (50BF Test)</span>
              <span className="font-mono-num">{selectedBreaker.stuck_breaker ? 'ARMED' : 'OFF'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
