import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Cpu,
  Download,
  FileCode2,
  GitBranch,
  Play,
  RefreshCw,
  Settings2,
  Sliders,
  Zap,
} from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { SiprotecFrontPanel } from '../components/siprotec/SiprotecFrontPanel';
import { api } from '../services/api';
import type {
  ComtradeResponse,
  FaultType,
  IedInjectTestResponse,
  IedOperatingMode,
  ScadaState,
  SettingGroupId,
  SiprotecIED,
} from '../types/scada';

interface SiprotecViewProps {
  state: ScadaState;
  onRefreshState: () => void;
  onToast: (msg: string, kind?: 'info' | 'error') => void;
}

type WorkbenchTab = 'injection' | 'digsi' | 'comtrade' | 'cfc';

const LED_DEFS: Array<{ key: string; label: string; colorOn: string }> = [
  { key: 'run', label: 'RUN', colorOn: 'bg-emerald-400 shadow-[0_0_6px_#34d399]' },
  { key: 'error', label: 'ERR', colorOn: 'bg-red-500 shadow-[0_0_6px_#ef4444]' },
  { key: 'pickup', label: 'PU', colorOn: 'bg-amber-400 shadow-[0_0_6px_#fbbf24]' },
  { key: 'trip', label: 'TRIP', colorOn: 'bg-red-500 shadow-[0_0_8px_#ef4444]' },
  { key: 'goose_tx', label: 'GSE', colorOn: 'bg-sky-400 shadow-[0_0_6px_#38bdf8]' },
  { key: 'ar_active', label: '79', colorOn: 'bg-cyan-400' },
  { key: 'bf_trip', label: '50BF', colorOn: 'bg-orange-500' },
  { key: 'lockout_86', label: '86', colorOn: 'bg-amber-500 shadow-[0_0_6px_#f59e0b]' },
];

const SETTING_GROUPS: SettingGroupId[] = ['A', 'B', 'C', 'D'];
const OPERATING_MODES: IedOperatingMode[] = ['ON', 'TEST', 'BLOCKED'];
const FAULT_TYPES: FaultType[] = ['3PH', 'SLG', 'LL', 'LLG'];

export function SiprotecView({ state, onRefreshState, onToast }: SiprotecViewProps) {
  const [selectedIedId, setSelectedIedId] = useState<string>(
    () => state.ieds.find((i) => i.ied_id === 'IED_L45')?.ied_id ?? state.ieds[0]?.ied_id ?? ''
  );
  const [activeTab, setActiveTab] = useState<WorkbenchTab>('injection');
  const topPanelRef = useRef<HTMLDivElement | null>(null);

  // Secondary Injection Tester state
  const [testCurrentA, setTestCurrentA] = useState<number>(3500);
  const [faultType, setFaultType] = useState<FaultType>('3PH');
  const [distancePct, setDistancePct] = useState<number>(35);
  const [injectBusy, setInjectBusy] = useState(false);
  const [injectResult, setInjectResult] = useState<IedInjectTestResponse | null>(null);

  // DIGSI 5 Settings editor state
  const [draft, setDraft] = useState<Record<string, number | string | boolean>>({});
  const [savingSettings, setSavingSettings] = useState(false);

  // COMTRADE Oscillography state
  const [comtrade, setComtrade] = useState<ComtradeResponse | null>(null);
  const [comtradeBusy, setComtradeBusy] = useState(false);

  const networkId = state.network.network_id;
  const latestSoeId = state.soe_log[0]?.id ?? '';

  // Keep selected IED valid when network switches (9-bus <-> 33-bus)
  useEffect(() => {
    if (!state.ieds.some((i) => i.ied_id === selectedIedId)) {
      const preferred =
        state.ieds.find((i) => i.ied_id === 'IED_L45' || i.ied_id === 'IED_M6_7') ?? state.ieds[0];
      if (preferred) setSelectedIedId(preferred.ied_id);
    }
  }, [state.ieds, selectedIedId]);

  const selectedIed: SiprotecIED | null = useMemo(
    () => state.ieds.find((i) => i.ied_id === selectedIedId) ?? state.ieds[0] ?? null,
    [state.ieds, selectedIedId]
  );

  // Sync DIGSI 5 draft whenever selected IED or active setting group changes
  useEffect(() => {
    if (selectedIed) {
      setDraft({ ...selectedIed.settings });
    }
  }, [selectedIed?.ied_id, selectedIed?.active_setting_group, selectedIed?.settings]);

  const loadComtrade = useCallback(async () => {
    try {
      const res = await api.getComtradeLatest(false);
      setComtrade(res);
    } catch {
      // keep silent on background refresh; explicit actions toast errors
    }
  }, []);

  useEffect(() => {
    void loadComtrade();
  }, [loadComtrade, state.has_comtrade, state.active_faults.length, networkId, latestSoeId]);

  const handleInjectDemoFault = async () => {
    setComtradeBusy(true);
    try {
      const is33 = networkId === 'ieee33_iec';
      const targetId = is33 ? 'B6-7' : 'L4-5';
      const res = await api.injectFault({
        target_type: 'branch',
        target_id: targetId,
        fault_type: '3PH',
        distance_pct: is33 ? 50 : 30,
        rf_ohm: 0,
        permanent: true,
        enable_flisr: is33,
      });
      onRefreshState();
      await loadComtrade();
      onToast(
        res.summary[0] || `Captured COMTRADE oscillogram for ${targetId} (${res.fault.fault_current_ka.toFixed(2)} kA)`
      );
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Demo fault capture failed', 'error');
    } finally {
      setComtradeBusy(false);
    }
  };

  const handleInjectSecondaryTest = async () => {
    if (!selectedIed) return;
    setInjectBusy(true);
    try {
      const mode: IedOperatingMode = selectedIed.operating_mode ?? 'ON';
      const res = await api.injectIedTest(selectedIed.ied_id, {
        test_current_a: testCurrentA,
        fault_type: faultType,
        distance_pct: distancePct,
        apply_to_grid: mode === 'ON',
      });
      setInjectResult(res);
      onToast(
        res.message || `${selectedIed.ied_id}: Secondary injection (${testCurrentA} A, ${faultType})`,
        res.ok ? 'info' : 'error'
      );
      onRefreshState();
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Secondary injection test failed', 'error');
    } finally {
      setInjectBusy(false);
    }
  };

  const handleModeSwitch = async (nextMode: IedOperatingMode) => {
    if (!selectedIed) return;
    try {
      const res = await api.sendIedCommand(selectedIed.ied_id, 'SET_MODE', { mode: nextMode });
      onToast(res.message || `${selectedIed.ied_id} mode -> ${nextMode}`, res.ok ? 'info' : 'error');
      onRefreshState();
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Failed to switch operating mode', 'error');
    }
  };

  const handleSwitchGroup = async (grp: SettingGroupId) => {
    if (!selectedIed) return;
    try {
      const res = await api.sendIedCommand(selectedIed.ied_id, 'SWITCH_GROUP', { group: grp });
      onToast(res.message || `${selectedIed.ied_id} switched to Setting Group ${grp}`, res.ok ? 'info' : 'error');
      onRefreshState();
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Failed to switch setting group', 'error');
    }
  };

  const handleToggleFunction = async (fn: string) => {
    if (!selectedIed) return;
    try {
      const res = await api.sendIedCommand(selectedIed.ied_id, 'TOGGLE_FUNCTION', { function: fn });
      onToast(res.message || `${selectedIed.ied_id}: Toggled ANSI ${fn}`, res.ok ? 'info' : 'error');
      onRefreshState();
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Failed to toggle function', 'error');
    }
  };

  const handleSaveDigsiSettings = async () => {
    if (!selectedIed) return;
    setSavingSettings(true);
    try {
      await api.updateIedSettings(selectedIed.ied_id, draft);
      onToast(
        `Saved DIGSI 5 SG ${selectedIed.active_setting_group ?? 'A'} settings for ${selectedIed.ied_id} (${selectedIed.model})`
      );
      onRefreshState();
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Failed to update IED settings', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const focusIedInHmi = (iedId: string) => {
    setSelectedIedId(iedId);
    setInjectResult(null);
    topPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const demoBranchLabel = networkId === 'ieee33_iec' ? 'B6-7' : 'L4-5';
  const selectedMode: IedOperatingMode = selectedIed?.operating_mode ?? 'ON';
  const selectedGroup: SettingGroupId = selectedIed?.active_setting_group ?? 'A';

  return (
    <div className="space-y-4">
      {/* Top Interactive SIPROTEC 5 Substation Protection Workstation */}
      <div ref={topPanelRef} className="rounded-xl border border-slate-800 bg-[#0F172A] p-3.5">
        {/* IED Selector Ribbon */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-2.5">
          <div className="flex items-center gap-2">
            <Cpu className="h-4 w-4 text-[#00b5b5]" />
            <div>
              <div className="text-xs font-bold uppercase tracking-wider text-slate-100">
                Siemens SIPROTEC 5 Protection Engineering Workstation
              </div>
              <div className="text-[10.5px] text-slate-400">
                Interactive hardware HMI, secondary injection test bench, DIGSI 5 groups, SIGRA oscillography &amp; CFC
              </div>
            </div>
          </div>
          <span className="font-mono-num text-[10.5px] text-slate-400">
            {state.ieds.length} IEDs Online · {networkId === 'ieee33_iec' ? 'IEEE 33-Bus' : 'IEEE 9-Bus'}
          </span>
        </div>

        {/* All IEDs Quick-Switch Strip */}
        <div className="mb-3.5 flex flex-wrap gap-1.5">
          {state.ieds.map((ied) => {
            const active = selectedIed?.ied_id === ied.ied_id;
            const tripped = Boolean(ied.leds.trip || ied.leds.lockout_86);
            const auth = ied.control_authority ?? 'REMOTE';
            const grp = ied.active_setting_group ?? 'A';
            const md = ied.operating_mode ?? 'ON';
            return (
              <button
                key={ied.ied_id}
                type="button"
                onClick={() => {
                  setSelectedIedId(ied.ied_id);
                  setInjectResult(null);
                }}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 font-mono-num text-[10.5px] transition ${
                  active
                    ? 'border-[#00b5b5] bg-[#009999]/20 text-white shadow-[0_0_12px_rgba(0,153,153,0.25)]'
                    : tripped
                    ? 'border-red-500/60 bg-red-500/15 text-red-200 hover:border-red-400'
                    : 'border-slate-700/90 bg-slate-900/90 text-slate-300 hover:border-slate-500 hover:text-white'
                }`}
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    tripped
                      ? 'bg-red-500 shadow-[0_0_6px_#ef4444]'
                      : md === 'TEST'
                      ? 'bg-amber-400'
                      : 'bg-emerald-400'
                  }`}
                />
                <span className="font-bold">{ied.ied_id}</span>
                <span className="text-[9.5px] text-sky-300">{ied.model}</span>
                {auth === 'LOCAL' && (
                  <span className="rounded bg-amber-500/25 px-1 text-[8.5px] font-bold text-amber-200">LOC</span>
                )}
                {grp !== 'A' && (
                  <span className="rounded bg-sky-500/25 px-1 text-[8.5px] font-bold text-sky-200">SG{grp}</span>
                )}
              </button>
            );
          })}
        </div>

        {/* Split Main Workspace: Left Physical SIPROTEC 5 Unit | Right Tabbed Engineering Workbench */}
        {selectedIed && (
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(470px,1.08fr)_minmax(0,1fr)]">
            <SiprotecFrontPanel
              ied={selectedIed}
              state={state}
              onRefreshState={onRefreshState}
              onToast={onToast}
            />

            {/* Right Tabbed Relay Engineering Workbench */}
            <div className="flex flex-col overflow-hidden rounded-xl border border-slate-800 bg-[#0B1220]">
              {/* Workbench Tabs */}
              <div className="grid grid-cols-2 border-b border-slate-800 bg-[#0F172A] sm:grid-cols-4">
                {[
                  { id: 'injection' as const, label: 'Secondary Injection', icon: Zap },
                  { id: 'digsi' as const, label: 'DIGSI 5 Settings', icon: Sliders },
                  { id: 'comtrade' as const, label: 'COMTRADE (SIGRA)', icon: Activity },
                  { id: 'cfc' as const, label: 'CFC Logic', icon: GitBranch },
                ].map((t) => {
                  const Icon = t.icon;
                  const isActive = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`inline-flex cursor-pointer items-center justify-center gap-1.5 border-b-2 px-2.5 py-2.5 text-[11px] font-semibold transition ${
                        isActive
                          ? 'border-[#00b5b5] bg-[#009999]/10 text-[#38d9d9]'
                          : 'border-transparent text-slate-400 hover:bg-slate-800/50 hover:text-slate-200'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{t.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Tab Body */}
              <div className="flex-1 p-3.5">
                {/* TAB 1: Secondary Injection Tester (Omicron CMC-style) */}
                {activeTab === 'injection' && (
                  <div className="space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-amber-300">
                          Secondary Injection Test Set (CMC 356 Style)
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Target: <strong className="font-mono-num text-slate-200">{selectedIed.ied_id}</strong> ({selectedIed.model}) · Active{' '}
                          <span className="font-mono-num text-sky-300">SG {selectedGroup}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        {OPERATING_MODES.map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => void handleModeSwitch(m)}
                            className={`cursor-pointer rounded border px-2 py-0.5 font-mono-num text-[10px] font-bold ${
                              selectedMode === m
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

                    <div
                      className={`rounded-md border px-3 py-2 text-[11px] ${
                        selectedMode === 'TEST'
                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                          : selectedMode === 'BLOCKED'
                          ? 'border-red-500/40 bg-red-500/10 text-red-200'
                          : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-200'
                      }`}
                    >
                      {selectedMode === 'TEST'
                        ? 'TEST MODE (Safe Bench): Relay evaluates protection, lights TRIP LED, logs TEST fault record & publishes GOOSE [TEST=TRUE] without opening the live grid breaker.'
                        : selectedMode === 'BLOCKED'
                        ? 'BLOCKED MODE: Output contacts blocked. Pickup LED illuminates on overcurrent, but tripping is inhibited.'
                        : 'ON MODE (Live Service): Injection above threshold will issue a LIVE trip to the connected circuit breaker and update the grid.'}
                    </div>

                    <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-800 bg-slate-950/70 p-3 sm:grid-cols-2">
                      <label className="block text-xs text-slate-300 sm:col-span-2">
                        <div className="mb-1 flex items-center justify-between">
                          <span>Injected Fault Current (Primary Equiv.)</span>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={0}
                              max={50000}
                              step={50}
                              value={testCurrentA}
                              onChange={(e) => setTestCurrentA(Number(e.target.value))}
                              className="w-24 rounded border border-slate-700 bg-slate-900 px-2 py-0.5 text-right font-mono-num text-xs font-bold text-amber-300"
                            />
                            <span className="font-mono-num text-[11px] text-slate-400">A</span>
                          </div>
                        </div>
                        <input
                          type="range"
                          min={50}
                          max={12000}
                          step={50}
                          value={Math.min(12000, testCurrentA)}
                          onChange={(e) => setTestCurrentA(Number(e.target.value))}
                          className="w-full accent-amber-400"
                        />
                        <div className="mt-1 flex justify-between font-mono-num text-[9.5px] text-slate-500">
                          <span>50 A</span>
                          <span>51 Pickup: {String(selectedIed.settings.pickup_a ?? '-')} A</span>
                          <span>50 Inst: {String(selectedIed.settings.inst_pickup_a ?? '-')} A</span>
                          <span>12 kA</span>
                        </div>
                      </label>

                      <label className="block text-xs text-slate-300">
                        Fault Type
                        <select
                          value={faultType}
                          onChange={(e) => setFaultType(e.target.value as FaultType)}
                          className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono-num text-xs text-slate-100"
                        >
                          {FAULT_TYPES.map((ft) => (
                            <option key={ft} value={ft}>
                              {ft}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block text-xs text-slate-300">
                        Fault Distance (% Line Length)
                        <div className="mt-1 flex items-center gap-2">
                          <input
                            type="range"
                            min={5}
                            max={180}
                            step={5}
                            value={distancePct}
                            onChange={(e) => setDistancePct(Number(e.target.value))}
                            className="flex-1 accent-sky-400"
                          />
                          <span className="w-12 text-right font-mono-num text-xs font-bold text-sky-300">
                            {distancePct}%
                          </span>
                        </div>
                      </label>
                    </div>

                    <button
                      type="button"
                      disabled={injectBusy}
                      onClick={() => void handleInjectSecondaryTest()}
                      data-testid="siprotec-inject-test-btn"
                      className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg bg-amber-600 px-4 py-2.5 text-xs font-bold text-white shadow hover:bg-amber-500 disabled:opacity-50"
                    >
                      <Play className="h-4 w-4" />
                      {injectBusy
                        ? 'Injecting Secondary Test Signal...'
                        : `Inject Test Signal (${testCurrentA} A · ${faultType} · ${distancePct}%)`}
                    </button>

                    {/* Live Injection Result Readout */}
                    {injectResult && (
                      <div
                        data-testid="siprotec-inject-result"
                        className="rounded-lg border border-slate-700 bg-slate-950 p-3 font-mono-num text-xs"
                      >
                        <div className="mb-2 flex items-center justify-between border-b border-slate-800 pb-1.5">
                          <span className="font-bold text-slate-200">TEST BENCH RESULT</span>
                          <span
                            className={`rounded px-2 py-0.5 text-[10px] font-bold ${
                              injectResult.blocked
                                ? 'bg-slate-700 text-slate-200'
                                : injectResult.tripped
                                ? 'bg-red-500/25 text-red-300'
                                : injectResult.pickup
                                ? 'bg-amber-500/25 text-amber-300'
                                : 'bg-emerald-500/20 text-emerald-300'
                            }`}
                          >
                            {injectResult.blocked
                              ? 'BLOCKED'
                              : injectResult.tripped
                              ? `TRIPPED (${injectResult.mode})`
                              : injectResult.pickup
                              ? 'PICKUP ONLY'
                              : 'NO PICKUP'}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-[11px]">
                          <div className="rounded bg-slate-900 p-2">
                            <div className="text-[9.5px] text-slate-400">Operated Element</div>
                            <div className="mt-0.5 font-bold text-sky-300">
                              {injectResult.operated_function || 'None'}
                            </div>
                          </div>
                          <div className="rounded bg-slate-900 p-2">
                            <div className="text-[9.5px] text-slate-400">Trip Time</div>
                            <div className="mt-0.5 font-bold text-amber-300">
                              {injectResult.tripped ? `${injectResult.trip_time_ms.toFixed(1)} ms` : '—'}
                            </div>
                          </div>
                          <div className="rounded bg-slate-900 p-2">
                            <div className="text-[9.5px] text-slate-400">Pickup / Mode</div>
                            <div className="mt-0.5 font-bold text-emerald-300">
                              {injectResult.pickup ? 'YES' : 'NO'} · {injectResult.mode}
                            </div>
                          </div>
                        </div>
                        <div className="mt-2 text-[10.5px] text-slate-300">{injectResult.message}</div>
                      </div>
                    )}

                    {/* Recent Fault Records on Selected IED */}
                    <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
                      <div className="mb-1.5 flex items-center justify-between text-[10.5px]">
                        <span className="font-semibold uppercase tracking-wider text-slate-300">
                          {selectedIed.ied_id} Fault Records ({selectedIed.fault_records?.length ?? 0})
                        </span>
                        <span className="font-mono-num text-slate-400">Latest 4 entries</span>
                      </div>
                      {(selectedIed.fault_records ?? []).length === 0 ? (
                        <div className="py-2 text-center font-mono-num text-[10.5px] text-slate-500">
                          No fault records logged yet — inject a test or grid fault
                        </div>
                      ) : (
                        <div className="space-y-1 font-mono-num text-[10.5px]">
                          {(selectedIed.fault_records ?? []).slice(0, 4).map((rec) => (
                            <div
                              key={rec.id}
                              className="flex items-center justify-between rounded bg-slate-900/90 px-2 py-1"
                            >
                              <span className="truncate text-slate-200">
                                #{String(rec.record_no).padStart(3, '0')} · {rec.ansi_function} ({rec.fault_type})
                              </span>
                              <span className="shrink-0 text-amber-300">
                                {rec.fault_current_ka.toFixed(2)} kA · {rec.trip_time_ms.toFixed(1)} ms ·{' '}
                                <strong className={rec.mode === 'TEST' ? 'text-sky-300' : 'text-red-300'}>
                                  {rec.mode}
                                </strong>
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 2: DIGSI 5 Settings & Groups (SG A-D) */}
                {activeTab === 'digsi' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold uppercase tracking-wider text-sky-300">
                          DIGSI 5 Parameterization · {selectedIed.ied_id} ({selectedIed.model})
                        </div>
                        <div className="text-[11px] text-slate-400">{selectedIed.bay_name}</div>
                      </div>
                      <div className="flex items-center gap-1">
                        {SETTING_GROUPS.map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => void handleSwitchGroup(g)}
                            className={`cursor-pointer rounded border px-2 py-1 font-mono-num text-[10.5px] font-bold ${
                              selectedGroup === g
                                ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                                : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-white'
                            }`}
                          >
                            SG {g}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Protection Function Enable / Disable Toggles */}
                    <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5">
                      <div className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-400">
                        ANSI Protection Functions (Click to Toggle ON/OFF)
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedIed.functions.map((fn) => {
                          const enabled = selectedIed.function_states?.[fn] ?? true;
                          return (
                            <button
                              key={fn}
                              type="button"
                              onClick={() => void handleToggleFunction(fn)}
                              className={`cursor-pointer rounded border px-2 py-1 font-mono-num text-[10.5px] font-bold transition ${
                                enabled
                                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25'
                                  : 'border-red-500/40 bg-red-500/10 text-red-300 line-through hover:bg-red-500/20'
                              }`}
                            >
                              ANSI {fn}: {enabled ? 'ON' : 'OFF'}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Full Settings Grid */}
                    <div className="grid grid-cols-2 gap-2.5 text-xs">
                      <label className="block text-slate-300">
                        51 Pickup (A)
                        <input
                          type="number"
                          value={Number(draft.pickup_a ?? 0)}
                          onChange={(e) => setDraft({ ...draft, pickup_a: Number(e.target.value) })}
                          className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono-num text-slate-100"
                        />
                      </label>
                      <label className="block text-slate-300">
                        TMS
                        <input
                          type="number"
                          step="0.01"
                          value={Number(draft.tms ?? 0.2)}
                          onChange={(e) => setDraft({ ...draft, tms: Number(e.target.value) })}
                          className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono-num text-slate-100"
                        />
                      </label>
                      <label className="block text-slate-300">
                        IEC 60255 Curve
                        <select
                          value={String(draft.iec_curve ?? 'SI')}
                          onChange={(e) => setDraft({ ...draft, iec_curve: e.target.value })}
                          className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-slate-100"
                        >
                          <option value="SI">SI (Standard Inverse)</option>
                          <option value="VI">VI (Very Inverse)</option>
                          <option value="EI">EI (Extremely Inverse)</option>
                          <option value="LTI">LTI (Long-Time Inverse)</option>
                        </select>
                      </label>
                      <label className="block text-slate-300">
                        50 Inst Pickup (A)
                        <input
                          type="number"
                          value={Number(draft.inst_pickup_a ?? 0)}
                          onChange={(e) => setDraft({ ...draft, inst_pickup_a: Number(e.target.value) })}
                          className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono-num text-slate-100"
                        />
                      </label>
                      {selectedIed.functions.includes('21') && (
                        <>
                          <label className="block text-slate-300">
                            21 Zone 1 Reach (%)
                            <input
                              type="number"
                              value={Number(draft.zone1_pct ?? 80)}
                              onChange={(e) => setDraft({ ...draft, zone1_pct: Number(e.target.value) })}
                              className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono-num text-slate-100"
                            />
                          </label>
                          <label className="block text-slate-300">
                            21 Zone 1 Delay (s)
                            <input
                              type="number"
                              step="0.01"
                              value={Number(draft.zone1_t_s ?? 0.02)}
                              onChange={(e) => setDraft({ ...draft, zone1_t_s: Number(e.target.value) })}
                              className="mt-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 font-mono-num text-slate-100"
                            />
                          </label>
                        </>
                      )}
                      <label className="flex items-center gap-2 text-slate-300">
                        <input
                          type="checkbox"
                          checked={Boolean(draft.ar_enabled)}
                          onChange={(e) => setDraft({ ...draft, ar_enabled: e.target.checked })}
                          className="accent-sky-500"
                        />
                        79 Auto-Reclose Enabled
                      </label>
                      <label className="flex items-center gap-2 text-slate-300">
                        <input
                          type="checkbox"
                          checked={Boolean(draft.bf_enabled)}
                          onChange={(e) => setDraft({ ...draft, bf_enabled: e.target.checked })}
                          className="accent-orange-500"
                        />
                        50BF Breaker Failure
                      </label>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 pt-2.5">
                      <a
                        href={api.urls.cidDownload(selectedIed.ied_id)}
                        download={`${selectedIed.ied_id}.cid`}
                        className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-mono-num text-[11px] text-slate-300 hover:border-emerald-500/50 hover:text-emerald-300"
                      >
                        <FileCode2 className="h-3.5 w-3.5" />
                        Download {selectedIed.ied_id}.cid
                      </a>
                      <button
                        type="button"
                        disabled={savingSettings}
                        onClick={() => void handleSaveDigsiSettings()}
                        className="cursor-pointer rounded bg-sky-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
                      >
                        {savingSettings ? 'Writing...' : `Write SG ${selectedGroup} & Regenerate SCD/CID`}
                      </button>
                    </div>
                  </div>
                )}

                {/* TAB 3: COMTRADE Oscillography (SIGRA) */}
                {activeTab === 'comtrade' && (
                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300">
                          COMTRADE Oscillography (SIGRA)
                          <span className="rounded border border-slate-700 bg-slate-950 px-1.5 py-0.5 font-mono-num text-[9.5px] font-medium text-slate-300">
                            IEEE C37.111
                          </span>
                        </div>
                        {comtrade && comtrade.available ? (
                          <div className="mt-0.5 font-mono-num text-[10px] text-slate-400">
                            {comtrade.device_id} · <span className="text-red-300">{comtrade.target_id}</span> ({comtrade.fault_type}) · Ik{' '}
                            <span className="text-amber-300">{comtrade.fault_current_ka.toFixed(2)} kA</span> · Trip {comtrade.trip_time_ms.toFixed(1)} ms
                          </div>
                        ) : (
                          <div className="mt-0.5 text-[10.5px] text-slate-400">
                            240 ms transient waveform recorder (3-phase I/V + PTRC1/XCBR1)
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        {comtrade && comtrade.available && (
                          <>
                            <a
                              href={api.urls.comtradeCfg}
                              download={`${comtrade.filename_base}.cfg`}
                              className="inline-flex items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-2 py-1 font-mono-num text-[10.5px] font-semibold text-sky-200 hover:bg-sky-500/25"
                            >
                              <Download className="h-3 w-3" />
                              .CFG
                            </a>
                            <a
                              href={api.urls.comtradeDat}
                              download={`${comtrade.filename_base}.dat`}
                              className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 font-mono-num text-[10.5px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                            >
                              <Download className="h-3 w-3" />
                              .DAT
                            </a>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={() => void loadComtrade()}
                          className="cursor-pointer rounded border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:text-white"
                          title="Refresh latest COMTRADE record"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {!comtrade || !comtrade.available ? (
                      <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-slate-700 bg-slate-950/70 px-5 py-8 text-center">
                        <Zap className="h-6 w-6 text-amber-400/80" />
                        <div className="mt-2 text-xs font-semibold text-slate-100">
                          No Fault Oscillogram Captured Yet
                        </div>
                        <p className="mt-1 max-w-md text-[11px] text-slate-400">
                          Trigger a grid fault on the Live SCADA SLD or click below to capture synchronized 3-phase current, voltage, and digital trip waveforms.
                        </p>
                        <button
                          type="button"
                          disabled={comtradeBusy}
                          onClick={() => void handleInjectDemoFault()}
                          className="mt-3 inline-flex cursor-pointer items-center gap-1.5 rounded bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-50"
                        >
                          <Zap className="h-3.5 w-3.5" />
                          {comtradeBusy
                            ? 'Injecting & Recording...'
                            : `Inject Demo ${demoBranchLabel} Fault to Capture Oscillogram`}
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {/* Plot 1: 3-Phase Currents */}
                        <div className="rounded-md border border-slate-800 bg-[#020617] p-2">
                          <div className="mb-1 flex items-center justify-between text-[10px]">
                            <span className="font-semibold uppercase text-slate-300">CH 1–3 · Currents (kA)</span>
                            <span className="font-mono-num text-slate-400">
                              Fault @ {comtrade.fault_inception_ms.toFixed(0)} ms
                            </span>
                          </div>
                          <div className="h-28">
                            <ResponsiveContainer width="100%" height="100%">
                              <LineChart data={comtrade.samples} syncId="comtrade-sigra" margin={{ top: 4, right: 12, left: 2, bottom: 0 }}>
                                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
                                <XAxis dataKey="t_ms" type="number" domain={[0, comtrade.window_ms]} stroke="#64748B" fontSize={9.5} tickFormatter={(v) => `${Math.round(Number(v))}ms`} />
                                <YAxis stroke="#64748B" fontSize={9.5} unit="kA" width={46} />
                                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 10.5 }} labelFormatter={(t) => `t = ${Number(t).toFixed(1)} ms`} />
                                <Legend wrapperStyle={{ fontSize: 9.5 }} />
                                <ReferenceLine x={comtrade.fault_inception_ms} stroke="#F59E0B" strokeDasharray="4 3" />
                                <ReferenceLine x={comtrade.trip_timestamp_ms} stroke="#EF4444" strokeDasharray="4 3" />
                                <ReferenceLine x={comtrade.breaker_clear_ms} stroke="#22C55E" strokeDasharray="4 3" />
                                <Line type="monotone" dataKey="ia_ka" name="Ia" stroke="#EF4444" strokeWidth={1.6} dot={false} isAnimationActive={false} />
                                <Line type="monotone" dataKey="ib_ka" name="Ib" stroke="#F59E0B" strokeWidth={1.6} dot={false} isAnimationActive={false} />
                                <Line type="monotone" dataKey="ic_ka" name="Ic" stroke="#38BDF8" strokeWidth={1.6} dot={false} isAnimationActive={false} />
                              </LineChart>
                            </ResponsiveContainer>
                          </div>
                        </div>

                        {/* Plot 2: 3-Phase Voltages */}
                        <div className="rounded-md border border-slate-800 bg-[#020617] p-2">
                          <div className="mb-1 flex items-center justify-between text-[10px]">
                            <span className="font-semibold uppercase text-slate-300">CH 4–6 · Voltages (kV)</span>
                            <span className="font-mono-num text-slate-400">Un = {comtrade.v_base_kv} kV</span>
                          </div>
                          <div className="h-28">
                            <ResponsiveContainer width="100%" height="100%">
                              <LineChart data={comtrade.samples} syncId="comtrade-sigra" margin={{ top: 4, right: 12, left: 2, bottom: 0 }}>
                                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
                                <XAxis dataKey="t_ms" type="number" domain={[0, comtrade.window_ms]} stroke="#64748B" fontSize={9.5} tickFormatter={(v) => `${Math.round(Number(v))}ms`} />
                                <YAxis stroke="#64748B" fontSize={9.5} unit="kV" width={46} />
                                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 10.5 }} labelFormatter={(t) => `t = ${Number(t).toFixed(1)} ms`} />
                                <Legend wrapperStyle={{ fontSize: 9.5 }} />
                                <ReferenceLine x={comtrade.fault_inception_ms} stroke="#F59E0B" strokeDasharray="4 3" />
                                <ReferenceLine x={comtrade.trip_timestamp_ms} stroke="#EF4444" strokeDasharray="4 3" />
                                <ReferenceLine x={comtrade.breaker_clear_ms} stroke="#22C55E" strokeDasharray="4 3" />
                                <Line type="monotone" dataKey="va_kv" name="Va" stroke="#EF4444" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                                <Line type="monotone" dataKey="vb_kv" name="Vb" stroke="#F59E0B" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                                <Line type="monotone" dataKey="vc_kv" name="Vc" stroke="#38BDF8" strokeWidth={1.5} dot={false} isAnimationActive={false} />
                              </LineChart>
                            </ResponsiveContainer>
                          </div>
                        </div>

                        {/* Plot 3: Digital Channels */}
                        <div className="rounded-md border border-slate-800 bg-[#020617] p-2">
                          <div className="mb-1 flex items-center justify-between text-[10px]">
                            <span className="font-semibold uppercase text-slate-300">BIN 1–2 · PTRC1.Tr &amp; XCBR1.Pos</span>
                            <span className="font-mono-num text-emerald-300">
                              Clear: {comtrade.breaker_clear_ms.toFixed(1)} ms
                            </span>
                          </div>
                          <div className="h-24">
                            <ResponsiveContainer width="100%" height="100%">
                              <LineChart data={comtrade.samples} syncId="comtrade-sigra" margin={{ top: 4, right: 12, left: 2, bottom: 0 }}>
                                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
                                <XAxis dataKey="t_ms" type="number" domain={[0, comtrade.window_ms]} stroke="#64748B" fontSize={9.5} tickFormatter={(v) => `${Math.round(Number(v))}ms`} />
                                <YAxis domain={[-0.15, 1.2]} ticks={[0, 1]} stroke="#64748B" fontSize={9.5} width={46} tickFormatter={(v) => (v === 1 ? 'HIGH' : 'LOW')} />
                                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 10.5 }} labelFormatter={(t) => `t = ${Number(t).toFixed(1)} ms`} />
                                <Legend wrapperStyle={{ fontSize: 9.5 }} />
                                <ReferenceLine x={comtrade.fault_inception_ms} stroke="#F59E0B" strokeDasharray="4 3" />
                                <ReferenceLine x={comtrade.trip_timestamp_ms} stroke="#EF4444" strokeDasharray="4 3" />
                                <ReferenceLine x={comtrade.breaker_clear_ms} stroke="#22C55E" strokeDasharray="4 3" />
                                <Line type="stepAfter" dataKey="trip" name="PTRC1.Tr" stroke="#EF4444" strokeWidth={2} dot={false} isAnimationActive={false} />
                                <Line type="stepAfter" dataKey="cb_closed" name="XCBR1.Pos" stroke="#22C55E" strokeWidth={1.8} strokeDasharray="5 3" dot={false} isAnimationActive={false} />
                              </LineChart>
                            </ResponsiveContainer>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 4: CFC Automation Logic */}
                {activeTab === 'cfc' && (
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div className="text-xs font-bold uppercase tracking-wider text-sky-300">
                        SIPROTEC 5 CFC Automation Logic (Live Signals)
                      </div>
                      <span className="font-mono-num text-[10px] text-slate-400">
                        {state.cfc.blocks.length} Active Charts
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                      {state.cfc.blocks.map((blk) => (
                        <div key={blk.id} className="rounded-md border border-slate-700/80 bg-slate-950 p-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-xs font-semibold text-slate-100">{blk.title}</div>
                              <div className="text-[10px] text-slate-400">{blk.standard}</div>
                            </div>
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] font-semibold ${
                                blk.output_value
                                  ? 'border border-emerald-500/40 bg-emerald-500/20 text-emerald-300'
                                  : 'border border-slate-700 bg-slate-800 text-slate-400'
                              }`}
                            >
                              {blk.output_value ? 'TRUE' : 'FALSE'}
                            </span>
                          </div>
                          <div className="mt-2 space-y-1 border-t border-slate-800 pt-1.5">
                            {blk.inputs.map((inp) => (
                              <div key={inp.label} className="flex items-center justify-between text-[10.5px]">
                                <span className="text-slate-400">{inp.label}</span>
                                <span className={`font-mono-num font-semibold ${inp.value ? 'text-emerald-400' : 'text-slate-500'}`}>
                                  {inp.value ? '1' : '0'}
                                </span>
                              </div>
                            ))}
                          </div>
                          <div className="mt-2 rounded bg-slate-900 px-2 py-1 font-mono-num text-[9.5px] text-sky-300/90">
                            {blk.formula}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Virtual Relay Rack */}
      <div className="rounded-xl border border-slate-800 bg-[#0F172A] p-3.5">
        <div className="mb-3 flex items-center justify-between">
          <div className="text-xs font-semibold uppercase tracking-wider text-sky-300">
            Substation Virtual Relay Rack ({state.ieds.length} SIPROTEC 5 Units)
          </div>
          <span className="font-mono-num text-[10px] text-slate-400">
            Click &quot;Operate HMI&quot; on any relay to focus it on the interactive front panel
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {state.ieds.map((ied) => {
            const isSelected = selectedIed?.ied_id === ied.ied_id;
            const auth = ied.control_authority ?? 'REMOTE';
            const grp = ied.active_setting_group ?? 'A';
            const md = ied.operating_mode ?? 'ON';
            return (
              <div
                key={ied.ied_id}
                className={`flex flex-col rounded-lg border p-3 transition ${
                  isSelected
                    ? 'border-[#00b5b5]/80 bg-[#0d1929] shadow-[0_0_16px_rgba(0,153,153,0.18)]'
                    : 'border-slate-800 bg-[#0B1220]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="rounded border border-sky-500/30 bg-sky-500/15 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-sky-300">
                        {ied.model}
                      </span>
                      <span className="font-mono-num text-xs font-semibold text-white">{ied.ied_id}</span>
                      <span
                        className={`rounded px-1 py-0.5 font-mono-num text-[9px] font-bold ${
                          auth === 'LOCAL'
                            ? 'bg-amber-500/20 text-amber-300'
                            : 'bg-sky-500/15 text-sky-300'
                        }`}
                      >
                        {auth}
                      </span>
                      <span className="rounded bg-slate-800 px-1 py-0.5 font-mono-num text-[9px] font-bold text-cyan-300">
                        SG {grp}
                      </span>
                      <span
                        className={`rounded px-1 py-0.5 font-mono-num text-[9px] font-bold ${
                          md === 'TEST'
                            ? 'bg-amber-500/20 text-amber-200'
                            : md === 'BLOCKED'
                            ? 'bg-red-500/20 text-red-300'
                            : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {md}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-slate-300">{ied.bay_name}</div>
                    <div className="font-mono-num text-[10px] text-slate-400">
                      {ied.ip_address} · GOOSE {ied.goose_appid} · CT {ied.ct_ratio}
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    <a
                      href={api.urls.cidDownload(ied.ied_id)}
                      download={`${ied.ied_id}.cid`}
                      className="inline-flex items-center gap-1 rounded border border-slate-700 bg-slate-900 px-1.5 py-1 font-mono-num text-[10px] text-slate-400 hover:border-emerald-500/50 hover:text-emerald-300"
                      title={`Download IEC 61850 ${ied.ied_id}.cid`}
                    >
                      <FileCode2 className="h-3 w-3" />
                      <span>.cid</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedIedId(ied.ied_id);
                        setActiveTab('digsi');
                        topPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      className="cursor-pointer rounded border border-slate-700 bg-slate-900 p-1 text-slate-300 hover:border-sky-500/50 hover:text-sky-300"
                      title="Edit DIGSI 5 Settings"
                    >
                      <Settings2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Virtual Front Panel LED Bank */}
                <div className="mt-2.5 grid grid-cols-8 gap-1 rounded border border-slate-800 bg-slate-950 p-2">
                  {LED_DEFS.map((led) => {
                    const on = Boolean(ied.leds[led.key]);
                    return (
                      <div key={led.key} className="flex flex-col items-center gap-1">
                        <span
                          className={`h-2.5 w-2.5 rounded-full ${
                            on ? led.colorOn : 'border border-slate-700 bg-slate-800'
                          }`}
                        />
                        <span className="font-mono-num text-[8.5px] text-slate-400">{led.label}</span>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-2 flex flex-wrap gap-1">
                  {ied.functions.map((fn) => {
                    const enabled = ied.function_states?.[fn] ?? true;
                    return (
                      <span
                        key={fn}
                        className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] ${
                          enabled ? 'bg-slate-800 text-slate-300' : 'bg-red-950/60 text-red-300 line-through'
                        }`}
                      >
                        {fn}
                      </span>
                    );
                  })}
                </div>

                <div className="mt-2.5 flex items-center justify-between border-t border-slate-800/80 pt-2 text-[10px]">
                  <span className="text-slate-400">
                    Pickup: <strong className="font-mono-num text-slate-200">{String(ied.settings.pickup_a)} A</strong> · TMS:{' '}
                    <strong className="font-mono-num text-slate-200">{String(ied.settings.tms)}</strong>
                  </span>
                  <div className="flex items-center gap-2">
                    <span className="font-mono-num text-amber-300">Trips: {ied.trip_count}</span>
                    <button
                      type="button"
                      onClick={() => focusIedInHmi(ied.ied_id)}
                      className="cursor-pointer rounded border border-[#009999]/60 bg-[#009999]/15 px-2 py-0.5 font-mono-num text-[10px] font-bold text-[#38d9d9] hover:bg-[#009999]/30"
                    >
                      Operate HMI
                    </button>
                  </div>
                </div>
                {ied.last_trip_reason && (
                  <div className="mt-1.5 rounded border border-red-500/30 bg-red-500/10 px-2 py-1 font-mono-num text-[10px] text-red-200">
                    {ied.last_trip_reason}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
