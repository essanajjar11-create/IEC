import { useCallback, useEffect, useState } from 'react';
import { HeaderBar } from './components/HeaderBar';
import { InspectorDrawer } from './components/InspectorDrawer';
import { PlaybackBar } from './components/PlaybackBar';
import { SidebarNav } from './components/SidebarNav';
import { SldCanvas } from './components/SldCanvas';
import { api, connectScadaWs, isDemoMode, subscribeDemoMode } from './services/api';
import type {
  BreakerInfo,
  BusConfigPayload,
  FaultInjectionPayload,
  SboBreakerPayload,
  SboBreakerResponse,
  ScadaState,
  SelectionTarget,
  ViewId,
} from './types/scada';
import { AlarmsSoeView } from './views/AlarmsSoeView';
import { Iec61850View } from './views/Iec61850View';
import { IecDesignView } from './views/IecDesignView';
import { PowerFlowView } from './views/PowerFlowView';
import { SiprotecView } from './views/SiprotecView';
import { Substation3DView } from './views/Substation3DView';

export function App() {
  const [state, setState] = useState<ScadaState | null>(null);
  const [activeView, setActiveView] = useState<ViewId>('scada');
  const [selection, setSelection] = useState<SelectionTarget | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [demoMode, setDemoMode] = useState(isDemoMode());
  const [toast, setToast] = useState<{ msg: string; kind: 'info' | 'error' } | null>(null);

  const showToast = useCallback((msg: string, kind: 'info' | 'error' = 'info') => {
    setToast({ msg, kind });
    window.setTimeout(() => {
      setToast((curr) => (curr?.msg === msg ? null : curr));
    }, 4500);
  }, []);

  const refreshState = useCallback(async () => {
    try {
      const s = await api.getState();
      setState(s);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Backend unreachable', 'error');
    }
  }, [showToast]);

  useEffect(() => subscribeDemoMode(setDemoMode), []);

  useEffect(() => {
    let disposer: (() => void) | undefined;
    let cancelled = false;
    // Wait for the first state request so offline demo mode is detected
    // before the live WebSocket connection is attempted.
    refreshState().finally(() => {
      if (cancelled) return;
      disposer = connectScadaWs(
        (s) => setState(s),
        (connected) => setWsConnected(connected)
      );
    });
    return () => {
      cancelled = true;
      disposer?.();
    };
  }, [refreshState]);

  const handleSelectNetwork = async (network_id: 'ieee9_iec' | 'ieee33_iec') => {
    try {
      const s = await api.selectNetwork(network_id);
      setState(s);
      setSelection(null);
      showToast(`Loaded ${s.network.name}`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Network switch failed', 'error');
    }
  };

  const handleRunScenario = async (scenario_id: string) => {
    try {
      const res = await api.runScenario(scenario_id);
      setState(res.state);
      setSelection(null);
      const summary = res.summary.length > 0 ? res.summary.join(' | ') : res.message;
      const isFaultScenario =
        scenario_id === 'permanent_lockout_cilo' ||
        scenario_id === 'stuck_breaker_50bf' ||
        scenario_id === 'ieee33_flisr';
      showToast(`${res.scenario.short_label}: ${summary}`, isFaultScenario ? 'error' : 'info');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Scenario execution failed', 'error');
    }
  };

  const handleReset = async () => {
    try {
      const s = await api.resetNetwork();
      setState(s);
      setSelection(null);
      showToast('Grid reset to nominal IEC state');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Reset failed', 'error');
    }
  };

  const handleOperateBreaker = async (breaker_id: string, action: string) => {
    try {
      const res = await api.operateBreaker(breaker_id, action);
      if (res.state) setState(res.state);
      showToast(res.message, res.ok ? 'info' : 'error');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Breaker command failed', 'error');
    }
  };

  const handleSboBreaker = async (payload: SboBreakerPayload): Promise<SboBreakerResponse | null> => {
    try {
      const res = await api.sboBreaker(payload);
      if (res.state) setState(res.state);
      showToast(res.message, res.ok ? 'info' : 'error');
      return res;
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'SBOw command failed', 'error');
      return null;
    }
  };

  const handleQuickToggle = (cb: BreakerInfo) => {
    handleOperateBreaker(cb.breaker_id, cb.is_closed ? 'OPEN' : 'CLOSE');
  };

  const handleInjectFault = async (payload: FaultInjectionPayload) => {
    try {
      const res = await api.injectFault(payload);
      setState(res.state);
      const summary = res.summary.join(' | ') || `Fault Ik = ${res.fault.fault_current_ka.toFixed(2)} kA`;
      showToast(summary, 'error');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Fault injection failed', 'error');
    }
  };

  const handleClearFaults = async () => {
    try {
      const s = await api.clearFaults();
      setState(s);
      showToast('All faults cleared and breakers restored');
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Clear faults failed', 'error');
    }
  };

  const handleUpdateBusLoad = async (bus_id: number, p: number, q: number) => {
    try {
      const s = await api.updateBusLoad(bus_id, p, q);
      setState(s);
      showToast(`Updated Bus ${bus_id} load to ${p.toFixed(2)} MW / ${q.toFixed(2)} Mvar`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Load update failed', 'error');
    }
  };

  const handleUpdateBusConfig = async (payload: BusConfigPayload) => {
    try {
      const s = await api.updateBusConfig(payload);
      setState(s);
      const parts: string[] = [];
      if (payload.load_class !== undefined) parts.push(`class=${payload.load_class}`);
      if (payload.shunt_enabled !== undefined) parts.push(`shunt=${payload.shunt_enabled ? 'ON' : 'OFF'}`);
      if (payload.shunt_rated_mvar !== undefined) parts.push(`Qcap=${payload.shunt_rated_mvar} Mvar`);
      showToast(`Updated Bus ${payload.bus_id} (${parts.join(', ')})`);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Bus config update failed', 'error');
    }
  };

  const handleUpdatePlayback = async (body: {
    playing?: boolean;
    hour?: number;
    profile?: string;
    load_scale?: number;
    zip_preset?: string;
  }) => {
    try {
      const s = await api.updatePlayback(body);
      setState(s);
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'Playback update failed', 'error');
    }
  };

  if (!state) {
    return (
      <div className="flex h-screen items-center justify-center bg-[#020617] text-slate-300">
        <div className="text-center">
          <div className="font-mono-num text-sm font-semibold text-sky-400">
            Loading IEC Grid &amp; SIPROTEC 5 SCADA data...
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Trying the FastAPI backend, then falling back to static demo data
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#020617] text-slate-100">
      <HeaderBar
        state={state}
        wsConnected={wsConnected}
        onSelectNetwork={handleSelectNetwork}
        onRunScenario={handleRunScenario}
        onReset={handleReset}
        onClearFaults={handleClearFaults}
        onJumpAlarms={() => setActiveView('alarms')}
      />

      {demoMode && (
        <div className="flex shrink-0 items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-3 py-1 text-center text-[11px] text-amber-200">
          <span>
            Static demo mode: the live Python backend is not connected. Data comes from precomputed
            snapshots, and switching / protection actions are simulated in your browser.
          </span>
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden">
        <SidebarNav
          activeView={activeView}
          onSelectView={setActiveView}
          unackedAlarms={state.unacked_alarm_count}
        />

        <main className="flex min-h-0 flex-1 flex-col overflow-y-auto p-2.5 lg:p-3">
          {activeView === 'scada' && (
            <div className="flex min-h-[540px] flex-1 flex-col gap-2.5">
              <div className="grid min-h-[480px] flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_316px] xl:grid-cols-[minmax(0,1fr)_328px]">
                <div className="flex min-h-[480px] min-w-0 flex-col">
                  <SldCanvas
                    state={state}
                    selection={selection}
                    onSelect={setSelection}
                    onQuickToggleBreaker={handleQuickToggle}
                  />
                </div>
                <div className="min-h-0 overflow-y-auto">
                  <InspectorDrawer
                    state={state}
                    selection={selection}
                    onOperateBreaker={handleOperateBreaker}
                    onSboBreaker={handleSboBreaker}
                    onInjectFault={handleInjectFault}
                    onUpdateBusLoad={handleUpdateBusLoad}
                    onUpdateBusConfig={handleUpdateBusConfig}
                  />
                </div>
              </div>
              <div className="shrink-0">
                <PlaybackBar state={state} onUpdatePlayback={handleUpdatePlayback} />
              </div>
            </div>
          )}

          {activeView === 'twin3d' && (
            <Substation3DView
              state={state}
              selection={selection}
              onSelect={setSelection}
              onQuickToggleBreaker={handleQuickToggle}
              onOperateBreaker={handleOperateBreaker}
              onSboBreaker={handleSboBreaker}
              onInjectFault={handleInjectFault}
              onUpdateBusLoad={handleUpdateBusLoad}
              onUpdateBusConfig={handleUpdateBusConfig}
              onUpdatePlayback={handleUpdatePlayback}
              onRefreshState={refreshState}
              onToast={showToast}
            />
          )}

          {activeView === 'powerflow' && (
            <PowerFlowView state={state} onRefreshState={refreshState} onToast={showToast} />
          )}

          {activeView === 'iec' && <IecDesignView state={state} onToast={showToast} />}

          {activeView === 'siprotec' && (
            <SiprotecView state={state} onRefreshState={refreshState} onToast={showToast} />
          )}

          {activeView === 'iec61850' && <Iec61850View state={state} onToast={showToast} />}

          {activeView === 'alarms' && (
            <AlarmsSoeView state={state} onRefreshState={refreshState} onToast={showToast} />
          )}
        </main>
      </div>

      {toast && (
        <div
          className={`fixed bottom-4 right-4 z-50 max-w-lg rounded-md border px-3.5 py-2 text-xs font-medium shadow-xl ${
            toast.kind === 'error'
              ? 'border-red-500/50 bg-[#1F0B0E] text-red-200'
              : 'border-sky-500/50 bg-[#0B1B2B] text-sky-200'
          }`}
        >
          {toast.msg}
        </div>
      )}
    </div>
  );
}

export default App;
