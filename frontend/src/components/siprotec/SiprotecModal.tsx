import { useEffect, useMemo, useState } from 'react';
import { Activity, Cpu, FileCode2, Play, ShieldCheck, Sliders, X, Zap } from 'lucide-react';
import { api } from '../../services/api';
import type {
  FaultType,
  IedInjectTestResponse,
  IedOperatingMode,
  ScadaState,
  SettingGroupId,
} from '../../types/scada';
import { SiprotecFrontPanel } from './SiprotecFrontPanel';

export interface SiprotecModalProps {
  iedId: string;
  state: ScadaState;
  onClose: () => void;
  onRefreshState: () => void;
  onToast: (msg: string, kind?: 'info' | 'error') => void;
}

const SETTING_GROUPS: SettingGroupId[] = ['A', 'B', 'C', 'D'];
const MODES: IedOperatingMode[] = ['ON', 'TEST', 'BLOCKED'];
const FAULT_TYPES: FaultType[] = ['3PH', 'SLG', 'LL', 'LLG'];

export function SiprotecModal({
  iedId,
  state,
  onClose,
  onRefreshState,
  onToast,
}: SiprotecModalProps) {
  const ied = useMemo(
    () => state.ieds.find((item) => item.ied_id === iedId) ?? state.ieds[0] ?? null,
    [state.ieds, iedId]
  );

  const [testCurrentA, setTestCurrentA] = useState(3500);
  const [faultType, setFaultType] = useState<FaultType>('3PH');
  const [distancePct, setDistancePct] = useState(35);
  const [injecting, setInjecting] = useState(false);
  const [lastResult, setLastResult] = useState<IedInjectTestResponse | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  if (!ied) return null;

  const mode: IedOperatingMode = ied.operating_mode ?? 'ON';
  const activeGroup: SettingGroupId = ied.active_setting_group ?? 'A';
  const authority = ied.control_authority ?? 'REMOTE';

  const handleModeChange = async (nextMode: IedOperatingMode) => {
    try {
      const res = await api.sendIedCommand(ied.ied_id, 'SET_MODE', { mode: nextMode });
      onToast(res.message || `${ied.ied_id} mode -> ${nextMode}`, res.ok ? 'info' : 'error');
      onRefreshState();
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Mode switch failed', 'error');
    }
  };

  const handleGroupChange = async (grp: SettingGroupId) => {
    try {
      const res = await api.sendIedCommand(ied.ied_id, 'SWITCH_GROUP', { group: grp });
      onToast(res.message || `${ied.ied_id} active group -> SG ${grp}`, res.ok ? 'info' : 'error');
      onRefreshState();
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Setting group switch failed', 'error');
    }
  };

  const handleInjectTest = async () => {
    setInjecting(true);
    try {
      const res = await api.injectIedTest(ied.ied_id, {
        test_current_a: testCurrentA,
        fault_type: faultType,
        distance_pct: distancePct,
        apply_to_grid: mode === 'ON',
      });
      setLastResult(res);
      onToast(res.message || `${ied.ied_id}: Secondary injection completed`, res.ok ? 'info' : 'error');
      onRefreshState();
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Secondary injection failed', 'error');
    } finally {
      setInjecting(false);
    }
  };

  return (
    <div
      data-testid="siprotec-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-sm sm:p-5"
      onClick={onClose}
    >
      <div
        className="flex max-h-[94vh] w-full max-w-[1140px] flex-col overflow-hidden rounded-xl border border-slate-700 bg-[#0B1220] shadow-[0_25px_70px_rgba(0,0,0,0.85)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 bg-[#0F172A] px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            <Cpu className="h-4 w-4 text-[#00b5b5]" />
            <span className="text-sm font-bold text-white">
              SIPROTEC 5 Interactive HMI · {ied.ied_id}
            </span>
            <span className="rounded border border-[#009999]/50 bg-[#009999]/15 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-[#38d9d9]">
              {ied.model}
            </span>
            <span className="hidden text-xs text-slate-400 sm:inline">{ied.bay_name}</span>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={api.urls.cidDownload(ied.ied_id)}
              download={`${ied.ied_id}.cid`}
              className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 font-mono-num text-[10.5px] text-slate-300 hover:border-emerald-500/50 hover:text-emerald-300"
            >
              <FileCode2 className="h-3.5 w-3.5" />
              {ied.ied_id}.cid
            </a>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close SIPROTEC 5 Modal"
              className="cursor-pointer rounded border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:border-slate-500 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Modal Content: Physical Front Panel + Quick Secondary Injection / DIGSI 5 Sidebar */}
        <div className="grid grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.85fr)]">
          <SiprotecFrontPanel
            ied={ied}
            state={state}
            onRefreshState={onRefreshState}
            onToast={onToast}
            compact
          />

          {/* Quick Secondary Injection & DIGSI 5 Commissioning Sidebar */}
          <div className="flex flex-col gap-3">
            {/* Relay State Summary & Quick Controls */}
            <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-sky-300">
                  <Sliders className="h-3.5 w-3.5" />
                  DIGSI 5 Quick Commissioning
                </span>
                <span className="font-mono-num text-[10px] text-slate-400">
                  {authority} · SG {activeGroup}
                </span>
              </div>

              <div className="space-y-2.5 text-xs">
                <div>
                  <div className="mb-1 text-[10.5px] text-slate-400">Operating Mode (LLN0.Mod)</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {MODES.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => void handleModeChange(m)}
                        className={`cursor-pointer rounded border py-1 font-mono-num text-[10.5px] font-bold ${
                          mode === m
                            ? m === 'TEST'
                              ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                              : m === 'BLOCKED'
                              ? 'border-red-400 bg-red-500/20 text-red-200'
                              : 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                            : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1 text-[10.5px] text-slate-400">Active Setting Group (SGCB)</div>
                  <div className="grid grid-cols-4 gap-1.5">
                    {SETTING_GROUPS.map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => void handleGroupChange(g)}
                        className={`cursor-pointer rounded border py-1 font-mono-num text-[10.5px] font-bold ${
                          activeGroup === g
                            ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                            : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        SG {g}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Quick Secondary Injection Tester */}
            <div className="flex flex-1 flex-col justify-between rounded-lg border border-slate-800 bg-[#0F172A] p-3">
              <div>
                <div className="mb-2 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
                    <Zap className="h-3.5 w-3.5" />
                    Secondary Injection Bench
                  </span>
                  <span
                    className={`rounded px-1.5 py-0.5 font-mono-num text-[9.5px] font-bold ${
                      mode === 'TEST'
                        ? 'bg-amber-500/20 text-amber-200'
                        : mode === 'BLOCKED'
                        ? 'bg-red-500/20 text-red-200'
                        : 'bg-emerald-500/20 text-emerald-200'
                    }`}
                  >
                    {mode === 'TEST' ? 'SAFE BENCH' : mode === 'BLOCKED' ? 'BLOCKED' : 'LIVE TRIP'}
                  </span>
                </div>

                <div className="space-y-2.5 text-xs">
                  <label className="block text-slate-300">
                    <div className="mb-1 flex justify-between text-[11px]">
                      <span>Test Current (Primary Equiv.)</span>
                      <span className="font-mono-num font-bold text-amber-300">{testCurrentA} A</span>
                    </div>
                    <input
                      type="range"
                      min={100}
                      max={12000}
                      step={50}
                      value={testCurrentA}
                      onChange={(e) => setTestCurrentA(Number(e.target.value))}
                      className="w-full accent-amber-400"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block text-[11px] text-slate-300">
                      Fault Type
                      <select
                        value={faultType}
                        onChange={(e) => setFaultType(e.target.value as FaultType)}
                        className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono-num text-xs text-slate-100"
                      >
                        {FAULT_TYPES.map((ft) => (
                          <option key={ft} value={ft}>
                            {ft}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-[11px] text-slate-300">
                      Distance (%)
                      <input
                        type="number"
                        min={5}
                        max={180}
                        value={distancePct}
                        onChange={(e) => setDistancePct(Number(e.target.value))}
                        className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 font-mono-num text-xs text-slate-100"
                      />
                    </label>
                  </div>

                  <button
                    type="button"
                    disabled={injecting}
                    onClick={() => void handleInjectTest()}
                    className="inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded bg-amber-600 px-3 py-2 text-xs font-bold text-white hover:bg-amber-500 disabled:opacity-50"
                  >
                    <Play className="h-3.5 w-3.5" />
                    {injecting ? 'Injecting Signal...' : 'Inject Test Signal'}
                  </button>
                </div>

                {lastResult && (
                  <div className="mt-3 rounded border border-slate-700 bg-slate-950 p-2.5 font-mono-num text-[10.5px]">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1 text-slate-300">
                        <Activity className="h-3 w-3 text-sky-400" />
                        {lastResult.operated_function || 'No Operation'}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9.5px] font-bold ${
                          lastResult.blocked
                            ? 'bg-slate-700 text-slate-200'
                            : lastResult.tripped
                            ? 'bg-red-500/25 text-red-300'
                            : lastResult.pickup
                            ? 'bg-amber-500/25 text-amber-300'
                            : 'bg-emerald-500/20 text-emerald-300'
                        }`}
                      >
                        {lastResult.blocked
                          ? 'BLOCKED'
                          : lastResult.tripped
                          ? `TRIP ${lastResult.trip_time_ms.toFixed(1)} ms`
                          : lastResult.pickup
                          ? 'PICKUP ONLY'
                          : 'NO PICKUP'}
                      </span>
                    </div>
                    <div className="mt-1 text-[10px] text-slate-400">{lastResult.message}</div>
                  </div>
                )}
              </div>

              <div className="mt-3 flex items-center justify-between border-t border-slate-800 pt-2 font-mono-num text-[10px] text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#00b5b5]" />
                  51 Pickup: {String(ied.settings.pickup_a ?? '-')} A
                </span>
                <span>Trips: {ied.trip_count}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
