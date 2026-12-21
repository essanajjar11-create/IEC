import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ChevronDown,
  FileText,
  Layers,
  Loader2,
  PlayCircle,
  RotateCcw,
  ShieldAlert,
  Zap,
} from 'lucide-react';
import { api } from '../services/api';
import type { DemoScenario, ScadaState } from '../types/scada';

const FALLBACK_SCENARIOS: DemoScenario[] = [
  {
    id: 'peak_summer_cap',
    name: 'Peak Summer + Shunt Caps & OLTC',
    short_label: 'Peak Summer + Caps',
    network_id: 'ieee9_iec',
    category: 'Voltage Control',
    description: 'IEEE 9-Bus at hour 18 peak (1.15x), per-bus ZIP loads, switched shunt capacitor banks (+60 Mvar), and MNR OLTC.',
    highlights: ['Per-Bus ZIP', 'Shunt Caps ON', 'MNR OLTC'],
  },
  {
    id: 'n1_line_outage',
    name: 'N-1 Line Outage (L5-7)',
    short_label: 'N-1 Line Outage',
    network_id: 'ieee9_iec',
    category: 'Contingency',
    description: 'Opens CB_L57 on 220 kV corridor L5-7 to demonstrate post-contingency flow redistribution.',
    highlights: ['CB_L57 OPEN', 'N-1 Security'],
  },
  {
    id: 'transient_ar79',
    name: 'Transient Fault (79 Auto-Reclose)',
    short_label: 'Transient Fault (79 AR)',
    network_id: 'ieee9_iec',
    category: 'Protection',
    description: 'Transient SLG fault on L7-8 cleared by 7SA87 Zone 1 + POTT and restored via ANSI 79 Auto-Reclose.',
    highlights: ['7SA87 Zone 1', '79 AR', 'COMTRADE'],
  },
  {
    id: 'permanent_lockout_cilo',
    name: 'Permanent Fault (86 Lockout + CILO1)',
    short_label: 'Permanent Fault (86 + CILO)',
    network_id: 'ieee9_iec',
    category: 'Interlocking',
    description: 'Permanent 3PH fault on L4-5 latching ANSI 86 Lockout with a CILO1 blocked close attempt.',
    highlights: ['86 Lockout', 'CILO1 Block', 'COMTRADE'],
  },
  {
    id: 'stuck_breaker_50bf',
    name: 'Stuck Breaker (50BF GOOSE Back-Trip)',
    short_label: 'Stuck Breaker (50BF GOOSE)',
    network_id: 'ieee9_iec',
    category: 'Breaker Failure',
    description: 'Arms stuck breaker on CB_L45 and injects a 3PH fault on L4-5 triggering 50BF GOOSE back-trip.',
    highlights: ['Stuck CB_L45', '50BF GOOSE', 'Bus 4 Isolation'],
  },
  {
    id: 'ieee33_flisr',
    name: 'IEEE 33-Bus FLISR Self-Healing',
    short_label: 'IEEE 33-Bus FLISR',
    network_id: 'ieee33_iec',
    category: 'Distribution Automation',
    description: 'Permanent 3PH fault on B6-7 with 7SJ85 trip and FLISR tie-switch restoration keeping 33/33 buses energized.',
    highlights: ['7SJ85 Trip', 'FLISR Tie Close', '33/33 Energized'],
  },
];

interface HeaderBarProps {
  state: ScadaState;
  wsConnected: boolean;
  onSelectNetwork: (id: 'ieee9_iec' | 'ieee33_iec') => void;
  onRunScenario: (scenario_id: string) => Promise<void>;
  onReset: () => void;
  onClearFaults: () => void;
  onJumpAlarms: () => void;
}

export function HeaderBar({
  state,
  wsConnected,
  onSelectNetwork,
  onRunScenario,
  onReset,
  onClearFaults,
  onJumpAlarms,
}: HeaderBarProps) {
  const [scenarios, setScenarios] = useState<DemoScenario[]>(FALLBACK_SCENARIOS);
  const [menuOpen, setMenuOpen] = useState(false);
  const [runningId, setRunningId] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const hasFault = state.active_faults.length > 0;
  const pf = state.power_flow;

  useEffect(() => {
    let active = true;
    api
      .getScenarios()
      .then((res) => {
        if (active && Array.isArray(res.scenarios) && res.scenarios.length > 0) {
          setScenarios(res.scenarios);
        }
      })
      .catch(() => {
        // fallback list already loaded
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const triggerScenario = async (scenario_id: string) => {
    setRunningId(scenario_id);
    setMenuOpen(false);
    try {
      await onRunScenario(scenario_id);
    } finally {
      setRunningId(null);
    }
  };

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-800 bg-[#0F172A] px-3.5">
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-md border border-sky-500/40 bg-sky-500/10 text-sky-400">
            <Zap className="h-4 w-4" />
          </div>
          <div className="leading-tight">
            <div className="text-sm font-semibold tracking-wide text-slate-100">
              IEC GRID &amp; SIPROTEC 5 SCADA
            </div>
            <div className="text-[10px] font-medium uppercase tracking-widest text-slate-400">
              IEC 60909 · 60255 · 61850 · Modbus TCP
            </div>
          </div>
        </div>

        <div className="hidden h-7 w-px bg-slate-800 md:block" />

        <div className="flex items-center rounded-md border border-slate-700 bg-slate-900 p-0.5">
          <button
            type="button"
            onClick={() => onSelectNetwork('ieee9_iec')}
            className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors ${
              state.network.network_id === 'ieee9_iec'
                ? 'border border-sky-500/40 bg-sky-500/20 text-sky-300'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            IEEE 9-Bus (220 kV)
          </button>
          <button
            type="button"
            onClick={() => onSelectNetwork('ieee33_iec')}
            className={`cursor-pointer rounded px-2.5 py-1 text-xs font-medium transition-colors ${
              state.network.network_id === 'ieee33_iec'
                ? 'border border-amber-500/40 bg-amber-500/20 text-amber-300'
                : 'border border-transparent text-slate-400 hover:text-slate-200'
            }`}
          >
            IEEE 33-Bus (12.66 kV)
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <div className="hidden items-center gap-2.5 rounded-md border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs 2xl:flex">
          <div className="flex items-center gap-1.5">
            <Activity className="h-3.5 w-3.5 text-emerald-400" />
            <span className="text-slate-400">f:</span>
            <span className="font-mono-num font-semibold text-emerald-400">
              {state.frequency_hz.toFixed(2)} Hz
            </span>
          </div>
          <span className="text-slate-700">|</span>
          <div className="flex items-center gap-1">
            <span className="text-slate-400">PF:</span>
            <span className="font-mono-num font-medium text-sky-300">
              {state.algorithm.toUpperCase()}
            </span>
          </div>
          <span className="text-slate-700">|</span>
          <div className="flex items-center gap-1">
            <span className="text-slate-400">Bus:</span>
            <span className="font-mono-num font-medium text-slate-200">
              {pf ? `${pf.energized_bus_count}/${pf.total_bus_count}` : '--'}
            </span>
          </div>
        </div>

        {/* Compact frequency readout on xl screens below 2xl */}
        <div className="hidden items-center gap-1.5 rounded-md border border-slate-800 bg-slate-950 px-2.5 py-1 text-xs xl:flex 2xl:hidden">
          <Activity className="h-3.5 w-3.5 text-emerald-400" />
          <span className="font-mono-num font-semibold text-emerald-400">
            {state.frequency_hz.toFixed(2)} Hz
          </span>
          <span className="text-slate-700">|</span>
          <span className="font-mono-num text-slate-300">
            {pf ? `${pf.energized_bus_count}/${pf.total_bus_count}` : '--'}
          </span>
        </div>

        {/* Turnkey Demo Scenarios Dropdown */}
        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            disabled={runningId !== null}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-60 ${
              menuOpen
                ? 'border-sky-500/60 bg-sky-500/15 text-sky-200'
                : 'border-sky-500/35 bg-sky-500/10 text-sky-300 hover:border-sky-400/60 hover:bg-sky-500/20'
            }`}
            title="Run Turnkey Engineering Demo Scenarios"
          >
            {runningId !== null ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Layers className="h-3.5 w-3.5" />
            )}
            <span>Demo Scenarios</span>
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${menuOpen ? 'rotate-180' : ''}`} />
          </button>

          {menuOpen && (
            <div
              role="menu"
              className="absolute right-0 top-full z-50 mt-1.5 w-[360px] overflow-hidden rounded-lg border border-slate-700 bg-[#0B1120] shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-slate-800 bg-slate-950/80 px-3 py-2">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-sky-300">
                  <PlayCircle className="h-3.5 w-3.5" />
                  Turnkey SCADA &amp; Protection Scenarios
                </div>
                <span className="font-mono-num text-[10px] text-slate-400">{scenarios.length} presets</span>
              </div>
              <div className="max-h-[420px] divide-y divide-slate-800/70 overflow-y-auto">
                {scenarios.map((sc) => (
                  <button
                    key={sc.id}
                    type="button"
                    role="menuitem"
                    onClick={() => triggerScenario(sc.id)}
                    className="group flex w-full cursor-pointer flex-col gap-1 px-3 py-2.5 text-left transition-colors hover:bg-slate-800/70"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-100 group-hover:text-sky-300">
                        {sc.short_label}
                      </span>
                      <div className="flex items-center gap-1">
                        <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 text-[9.5px] font-medium text-slate-300">
                          {sc.category}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 font-mono-num text-[9.5px] font-semibold ${
                            sc.network_id === 'ieee33_iec'
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-sky-500/15 text-sky-300'
                          }`}
                        >
                          {sc.network_id === 'ieee33_iec' ? '33-Bus' : '9-Bus'}
                        </span>
                      </div>
                    </div>
                    <p className="text-[11px] leading-snug text-slate-400">{sc.description}</p>
                    {sc.highlights?.length > 0 && (
                      <div className="mt-0.5 flex flex-wrap gap-1">
                        {sc.highlights.map((tag) => (
                          <span
                            key={tag}
                            className="rounded bg-slate-900/90 px-1.5 py-0.5 font-mono-num text-[9.5px] text-slate-300"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* One-Click Print/PDF Engineering Report */}
        <a
          href={api.urls.reportHtml}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-emerald-500/60 hover:bg-slate-800 hover:text-emerald-200"
          title="Open Print-Ready Engineering Report (Save to PDF)"
        >
          <FileText className="h-3.5 w-3.5 text-emerald-400" />
          <span className="hidden lg:inline">Export Report</span>
        </a>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold tracking-wide ${
            hasFault
              ? 'border-red-500/50 bg-red-500/15 text-red-300'
              : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${hasFault ? 'bg-red-500 fault-pulse' : 'bg-emerald-400'}`}
          />
          {hasFault ? `${state.active_faults.length} FAULT` : 'NORMAL'}
        </span>

        {hasFault && (
          <button
            type="button"
            onClick={onClearFaults}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1.5 text-xs font-medium text-amber-200 transition-colors hover:bg-amber-500/25"
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Clear Faults
          </button>
        )}

        <button
          type="button"
          onClick={onJumpAlarms}
          className="relative inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
          title="Open Alarms & SOE"
        >
          <AlertTriangle
            className={`h-3.5 w-3.5 ${state.unacked_alarm_count > 0 ? 'text-red-400' : 'text-slate-400'}`}
          />
          <span className="font-mono-num">{state.unacked_alarm_count}</span>
        </button>

        <button
          type="button"
          onClick={onReset}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-sky-500/60 hover:bg-slate-800"
          title="Reset Grid to Default"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Reset</span>
        </button>

        <span
          className={`h-2.5 w-2.5 rounded-full ${wsConnected ? 'bg-emerald-400' : 'bg-red-500'}`}
          title={wsConnected ? 'WebSocket live link active' : 'WebSocket disconnected'}
        />
      </div>
    </header>
  );
}
