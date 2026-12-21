import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Box,
  Compass,
  Cpu,
  Crosshair,
  Eye,
  Flame,
  Gauge,
  KeyRound,
  Layers,
  Lightbulb,
  Monitor,
  Moon,
  Power,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  Sliders,
  Sun,
  Tag,
  Waves,
  X,
  Zap,
} from 'lucide-react';
import { InspectorDrawer } from '../components/InspectorDrawer';
import { PlaybackBar } from '../components/PlaybackBar';
import { SiprotecModal } from '../components/siprotec/SiprotecModal';
import {
  SHOWCASE_PIECES,
  type ShowcasePieceId,
} from '../components/twin3d/equipmentModels';
import {
  DEFAULT_SHOWCASE_CONTROLS,
  SubstationSceneManager,
  type CameraPreset,
  type HoverInfo,
  type LightingMode,
  type OverlayMarkerMeta,
  type ProjectedMarkerPos,
  type SceneMode,
  type ShowcaseControlState,
} from '../components/twin3d/SubstationSceneManager';
import { api } from '../services/api';
import type {
  BreakerInfo,
  BusConfigPayload,
  FaultInjectionPayload,
  IedCommandType,
  IedOperatingMode,
  SboBreakerPayload,
  SboBreakerResponse,
  ScadaState,
  SelectionTarget,
  SettingGroupId,
} from '../types/scada';

interface Substation3DViewProps {
  state: ScadaState;
  selection: SelectionTarget | null;
  onSelect: (target: SelectionTarget) => void;
  onQuickToggleBreaker: (breaker: BreakerInfo) => void;
  onOperateBreaker: (breaker_id: string, action: string) => void;
  onSboBreaker: (payload: SboBreakerPayload) => Promise<SboBreakerResponse | null>;
  onInjectFault: (payload: FaultInjectionPayload) => void;
  onUpdateBusLoad: (bus_id: number, p: number, q: number) => void;
  onUpdateBusConfig: (payload: BusConfigPayload) => void;
  onUpdatePlayback: (body: {
    playing?: boolean;
    hour?: number;
    profile?: string;
    load_scale?: number;
    zip_preset?: string;
  }) => void;
  onRefreshState: () => void;
  onToast: (msg: string, kind?: 'info' | 'error') => void;
}

const CAMERA_PRESETS: Array<{ id: CameraPreset; label: string; icon: typeof Compass }> = [
  { id: 'overview', label: 'Overview', icon: Compass },
  { id: 'gen_tx', label: 'Gen & TX', icon: Gauge },
  { id: 'switchyard', label: 'Switchyard', icon: Layers },
  { id: 'siprotec', label: 'SIPROTEC Room', icon: Cpu },
  { id: 'focus', label: 'Focus', icon: Crosshair },
];

export function Substation3DView({
  state,
  selection,
  onSelect,
  onQuickToggleBreaker,
  onOperateBreaker,
  onSboBreaker,
  onInjectFault,
  onUpdateBusLoad,
  onUpdateBusConfig,
  onUpdatePlayback,
  onRefreshState,
  onToast,
}: Substation3DViewProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const managerRef = useRef<SubstationSceneManager | null>(null);
  const markerDomMapRef = useRef<Map<string, HTMLDivElement>>(new Map());

  // Latest prop refs so SceneManager callbacks never go stale
  const stateRef = useRef(state);
  stateRef.current = state;
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onQuickToggleRef = useRef(onQuickToggleBreaker);
  onQuickToggleRef.current = onQuickToggleBreaker;

  // 3D Viewport UI state
  const [sceneMode, setSceneMode] = useState<SceneMode>('yard');
  const [lightingMode, setLightingMode] = useState<LightingMode>('night');
  const [showPulses, setShowPulses] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [activePreset, setActivePreset] = useState<CameraPreset>('overview');
  const [showcasePiece, setShowcasePiece] = useState<ShowcasePieceId>('transformer');
  const [showcaseCtrl, setShowcaseCtrl] = useState<ShowcaseControlState>(DEFAULT_SHOWCASE_CONTROLS);
  const [hoverInfo, setHoverInfo] = useState<HoverInfo | null>(null);
  const [markers, setMarkers] = useState<OverlayMarkerMeta[]>([]);
  const [webglError, setWebglError] = useState<string | null>(null);

  // Interactive SIPROTEC 5 state (Yard quick-operate bar + Showcase live IED + HMI modal)
  const [selectedIedId, setSelectedIedId] = useState<string | null>(null);
  const [modalIedId, setModalIedId] = useState<string | null>(null);
  const [showcaseIedId, setShowcaseIedId] = useState<string>(() =>
    state.network.network_id === 'ieee33_iec' ? 'IED_M6_7' : 'IED_L45'
  );
  const [ledTestIedId, setLedTestIedId] = useState<string | null>(null);
  const [cmdBusy, setCmdBusy] = useState(false);
  const ledTestTimerRef = useRef<number | null>(null);

  // Keep Showcase IED valid across network switches (9-Bus -> IED_L45, 33-Bus -> IED_M6_7)
  useEffect(() => {
    const exists = state.ieds.some((i) => i.ied_id === showcaseIedId);
    if (!exists) {
      const preferred =
        state.network.network_id === 'ieee33_iec'
          ? state.ieds.find((i) => i.ied_id === 'IED_M6_7')?.ied_id
          : state.ieds.find((i) => i.ied_id === 'IED_L45')?.ied_id;
      setShowcaseIedId(preferred ?? state.ieds[0]?.ied_id ?? '');
    }
    if (selectedIedId && !state.ieds.some((i) => i.ied_id === selectedIedId)) {
      setSelectedIedId(null);
    }
    if (modalIedId && !state.ieds.some((i) => i.ied_id === modalIedId)) {
      setModalIedId(null);
    }
  }, [state.network.network_id, state.ieds, showcaseIedId, selectedIedId, modalIedId]);

  useEffect(() => {
    return () => {
      if (ledTestTimerRef.current !== null) {
        window.clearTimeout(ledTestTimerRef.current);
      }
    };
  }, []);

  const selectedYardIed = useMemo(
    () => (selectedIedId ? state.ieds.find((i) => i.ied_id === selectedIedId) ?? null : null),
    [state.ieds, selectedIedId]
  );

  const showcaseIed = useMemo(
    () =>
      state.ieds.find((i) => i.ied_id === showcaseIedId) ??
      state.ieds.find((i) => i.ied_id === (state.network.network_id === 'ieee33_iec' ? 'IED_M6_7' : 'IED_L45')) ??
      state.ieds[0] ??
      null,
    [state.ieds, showcaseIedId, state.network.network_id]
  );

  const showcaseIedBreaker = useMemo(
    () =>
      showcaseIed
        ? state.network.breakers.find((b) => b.breaker_id === showcaseIed.breaker_id) ?? null
        : null,
    [state.network.breakers, showcaseIed]
  );

  const sendIedCmd = useCallback(
    async (iedId: string, command: IedCommandType, params: Record<string, unknown> = {}) => {
      if (command === 'LED_TEST') {
        setLedTestIedId(iedId);
        managerRef.current?.setLedTestIed(iedId);
        if (ledTestTimerRef.current !== null) window.clearTimeout(ledTestTimerRef.current);
        ledTestTimerRef.current = window.setTimeout(() => {
          setLedTestIedId(null);
          managerRef.current?.setLedTestIed(null);
        }, 2500);
      }
      setCmdBusy(true);
      try {
        const res = await api.sendIedCommand(iedId, command, params);
        onToast(res.message, res.ok ? 'info' : 'error');
        onRefreshState();
      } catch (err) {
        onToast(err instanceof Error ? err.message : `IED command ${command} failed`, 'error');
      } finally {
        setCmdBusy(false);
      }
    },
    [onRefreshState, onToast]
  );

  const activeShowcaseMeta = useMemo(
    () => SHOWCASE_PIECES.find((p) => p.id === showcasePiece) ?? SHOWCASE_PIECES[0],
    [showcasePiece]
  );

  // Zero-re-render 60fps marker DOM projection updater
  const handleMarkersProject = useCallback((positions: ProjectedMarkerPos[]) => {
    const map = markerDomMapRef.current;
    for (const pos of positions) {
      const el = map.get(pos.id);
      if (!el) continue;
      if (!pos.visible) {
        el.style.opacity = '0';
        el.style.pointerEvents = 'none';
      } else {
        el.style.opacity = '1';
        el.style.transform = `translate3d(${pos.x.toFixed(1)}px, ${pos.y.toFixed(1)}px, 0) translate(-50%, -100%)`;
      }
    }
  }, []);

  // Initialize Three.js WebGL Engine once on mount
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const mgr = new SubstationSceneManager(el, {
      onSelect: (target) => onSelectRef.current(target),
      onSelectIed: (iedId) => setSelectedIedId(iedId),
      onOpenIed: (iedId) => setModalIedId(iedId),
      onQuickToggleBreaker: (breakerId) => {
        const cb = stateRef.current.network.breakers.find((b) => b.breaker_id === breakerId);
        if (cb) onQuickToggleRef.current(cb);
      },
      onHoverChange: (info) => setHoverInfo(info),
      onMarkersListChange: (list) => setMarkers(list),
      onMarkersProject: handleMarkersProject,
      onWebGLError: (msg) => setWebglError(msg),
    });

    managerRef.current = mgr;
    mgr.updateState(stateRef.current);

    return () => {
      mgr.dispose();
      managerRef.current = null;
    };
  }, [handleMarkersProject]);

  // Sync live SCADA state into 3D scene
  useEffect(() => {
    managerRef.current?.updateState(state);
  }, [state]);

  // Sync active selection highlight
  useEffect(() => {
    managerRef.current?.setSelection(selection);
  }, [selection]);

  // Sync scene mode
  useEffect(() => {
    managerRef.current?.setMode(sceneMode);
  }, [sceneMode]);

  // Sync lighting mode
  useEffect(() => {
    managerRef.current?.setLightingMode(lightingMode);
  }, [lightingMode]);

  // Sync toggles
  useEffect(() => {
    managerRef.current?.setShowFlowPulses(showPulses);
  }, [showPulses]);

  useEffect(() => {
    managerRef.current?.setShow3DLabels(showLabels);
  }, [showLabels]);

  // Sync Showcase piece & controls
  useEffect(() => {
    managerRef.current?.setShowcasePiece(showcasePiece);
  }, [showcasePiece]);

  useEffect(() => {
    managerRef.current?.setShowcaseControls({
      ...showcaseCtrl,
      showcaseIedId: showcaseIed?.ied_id ?? null,
      showcaseLedTest: Boolean(showcaseIed && ledTestIedId === showcaseIed.ied_id),
    });
  }, [showcaseCtrl, showcaseIed, ledTestIedId]);

  const handleCameraPreset = (preset: CameraPreset) => {
    setActivePreset(preset);
    managerRef.current?.flyToPreset(preset);
  };

  const updateShowcaseCtrl = <K extends keyof ShowcaseControlState>(
    key: K,
    val: ShowcaseControlState[K]
  ) => {
    setShowcaseCtrl((prev) => ({ ...prev, [key]: val }));
  };

  const pf = state.power_flow;
  const activeFaultCount = state.active_faults.length;

  return (
    <div className="flex min-h-[540px] flex-1 flex-col gap-2.5">
      {/* Top 3D Control-Room Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0B1222] px-3 py-2">
        {/* Left: Scene Mode Switcher */}
        <div className="flex items-center gap-2">
          <div className="flex rounded-md border border-slate-800 bg-slate-950 p-0.5">
            <button
              type="button"
              onClick={() => setSceneMode('yard')}
              className={`flex cursor-pointer items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                sceneMode === 'yard'
                  ? 'bg-sky-500/20 text-sky-300 shadow-inner'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Box className="h-3.5 w-3.5" />
              Full 3D Yard
            </button>
            <button
              type="button"
              onClick={() => setSceneMode('showcase')}
              className={`flex cursor-pointer items-center gap-1.5 rounded px-2.5 py-1 text-xs font-semibold transition-colors ${
                sceneMode === 'showcase'
                  ? 'bg-cyan-500/20 text-cyan-300 shadow-inner'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Eye className="h-3.5 w-3.5" />
              Piece Showcase
            </button>
          </div>

          {/* Live Network Badge */}
          <span className="hidden items-center gap-1.5 rounded border border-slate-800 bg-slate-950/90 px-2 py-1 font-mono-num text-[11px] text-slate-300 xl:inline-flex">
            <Activity className="h-3 w-3 text-emerald-400" />
            {state.network.network_id === 'ieee9_iec' ? 'IEEE 9-Bus · 220 kV' : 'IEEE 33-Bus · 12.66 kV'}
          </span>

          {activeFaultCount > 0 && sceneMode === 'yard' && (
            <span className="inline-flex items-center gap-1 rounded border border-red-500/50 bg-red-500/15 px-2 py-0.5 font-mono-num text-[11px] font-semibold text-red-300">
              <Zap className="h-3 w-3" />
              {activeFaultCount} Active Fault{activeFaultCount > 1 ? 's' : ''}
            </span>
          )}
        </div>

        {/* Center: Camera Fly-To Presets (Yard Mode) or Quick Piece Pill (Showcase Mode) */}
        {sceneMode === 'yard' ? (
          <div className="flex flex-wrap items-center gap-1">
            {CAMERA_PRESETS.map((p) => {
              const Icon = p.icon;
              const isAct = activePreset === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleCameraPreset(p.id)}
                  className={`flex cursor-pointer items-center gap-1.5 rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
                    isAct
                      ? 'border-sky-500/50 bg-sky-500/15 text-sky-200'
                      : 'border-slate-800 bg-slate-900/70 text-slate-400 hover:border-slate-700 hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3 w-3" />
                  {p.label}
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-xs text-cyan-300">
            <Sliders className="h-3.5 w-3.5" />
            <span className="font-semibold">{activeShowcaseMeta.title}</span>
            <span className="hidden rounded border border-slate-700 bg-slate-900 px-1.5 py-0.5 font-mono-num text-[10px] text-slate-400 md:inline">
              {activeShowcaseMeta.standard}
            </span>
          </div>
        )}

        {/* Right: Lighting & Visual Overlay Toggles */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setLightingMode((m) => (m === 'night' ? 'day' : 'night'))}
            className={`flex cursor-pointer items-center gap-1.5 rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
              lightingMode === 'night'
                ? 'border-indigo-500/40 bg-indigo-500/15 text-indigo-200'
                : 'border-amber-500/40 bg-amber-500/15 text-amber-200'
            }`}
            title="Toggle Night Control-Room vs Daylight Yard lighting"
          >
            {lightingMode === 'night' ? (
              <>
                <Moon className="h-3 w-3" />
                Night
              </>
            ) : (
              <>
                <Sun className="h-3 w-3" />
                Day
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setShowPulses((v) => !v)}
            className={`flex cursor-pointer items-center gap-1.5 rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
              showPulses
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
            }`}
            title="Toggle animated 3D active-power flow pulses"
          >
            <Waves className="h-3 w-3" />
            Flow Pulses
          </button>

          <button
            type="button"
            onClick={() => setShowLabels((v) => !v)}
            className={`flex cursor-pointer items-center gap-1.5 rounded border px-2 py-1 text-[11px] font-medium transition-colors ${
              showLabels
                ? 'border-sky-500/40 bg-sky-500/15 text-sky-300'
                : 'border-slate-800 bg-slate-900 text-slate-400 hover:text-slate-200'
            }`}
            title={
              sceneMode === 'showcase'
                ? 'Toggle 3D component callout pins'
                : 'Toggle 3D substation equipment labels'
            }
          >
            <Tag className="h-3 w-3" />
            {sceneMode === 'showcase' ? 'Part Pins' : '3D Labels'}
          </button>
        </div>
      </div>

      {/* Main Split: 3D Interactive WebGL Viewport + Right Inspector / Showcase Panel */}
      <div className="grid min-h-[460px] flex-1 grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1fr)_316px] xl:grid-cols-[minmax(0,1fr)_328px]">
        {/* Left: WebGL Viewport Container */}
        <div className="relative min-h-[440px] min-w-0 overflow-hidden rounded-lg border border-slate-800 bg-[#050B18]">
          {/* Three.js Canvas Mount */}
          <div ref={containerRef} className="h-full w-full" />

          {/* Graceful WebGL Fallback */}
          {webglError && (
            <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#060D1F]/95 p-6">
              <div className="max-w-md rounded-lg border border-amber-500/40 bg-slate-900 p-5 text-center shadow-2xl">
                <AlertTriangle className="mx-auto h-8 w-8 text-amber-400" />
                <div className="mt-2 text-sm font-semibold text-white">
                  3D WebGL Context Unavailable
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  Hardware-accelerated WebGL could not be initialized ({webglError}). Enable GPU
                  acceleration in your browser or use the Live SCADA SLD view.
                </p>
              </div>
            </div>
          )}

          {/* 2D Projected 3D Labels & Showcase Component Callout Pins */}
          {showLabels && !webglError && (
            <div className="pointer-events-none absolute inset-0 overflow-hidden">
              {markers.map((m) => (
                <div
                  key={m.id}
                  ref={(el) => {
                    if (el) markerDomMapRef.current.set(m.id, el);
                    else markerDomMapRef.current.delete(m.id);
                  }}
                  style={{ opacity: 0, willChange: 'transform' }}
                  className="absolute left-0 top-0 select-none transition-opacity duration-150"
                >
                  {m.kind === 'hotspot' ? (
                    <div className="flex flex-col items-center">
                      <div className="flex items-center gap-1.5 whitespace-nowrap rounded-md border border-sky-400/50 bg-[#061024]/90 px-2 py-1 shadow-lg backdrop-blur-sm">
                        <span className="flex h-4 w-4 items-center justify-center rounded-full bg-sky-500/25 font-mono-num text-[9px] font-bold text-sky-300">
                          {m.badge}
                        </span>
                        <span className="text-[10.5px] font-semibold text-slate-100">{m.label}</span>
                      </div>
                      <div className="h-3 w-px bg-sky-400/70" />
                      <div className="h-2 w-2 rounded-full border border-sky-200 bg-sky-400 shadow-[0_0_8px_#38bdf8]" />
                    </div>
                  ) : (
                    <div className="flex items-center gap-1 whitespace-nowrap rounded border border-slate-700/80 bg-[#060E1F]/85 px-1.5 py-0.5 shadow-md backdrop-blur-[2px]">
                      <span
                        className="h-1.5 w-1.5 shrink-0 rounded-full"
                        style={{ backgroundColor: m.accent }}
                      />
                      <span className="text-[9.5px] font-semibold text-slate-100">{m.label}</span>
                      {m.badge && (
                        <span
                          className="font-mono-num text-[9px] font-semibold"
                          style={{ color: m.accent }}
                        >
                          {m.badge}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* Floating Raycaster Hover Tooltip */}
          {hoverInfo && sceneMode === 'yard' && !webglError && (
            <div
              style={{
                left: `${Math.min(
                  Math.max(hoverInfo.x + 14, 10),
                  Math.max(120, (containerRef.current?.clientWidth ?? 900) - 270)
                )}px`,
                top: `${Math.max(hoverInfo.y - 54, 10)}px`,
              }}
              className="pointer-events-none absolute z-20 min-w-[180px] max-w-[260px] rounded-md border border-slate-700 bg-[#071022]/95 px-2.5 py-1.5 shadow-2xl backdrop-blur-sm"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-white">
                  {hoverInfo.pick.label}
                </span>
                <span
                  className="shrink-0 rounded px-1.5 py-0.5 font-mono-num text-[9px] font-bold uppercase"
                  style={{
                    color: hoverInfo.accent,
                    backgroundColor: `${hoverInfo.accent}22`,
                    border: `1px solid ${hoverInfo.accent}55`,
                  }}
                >
                  {hoverInfo.badge}
                </span>
              </div>
              <div className="mt-0.5 font-mono-num text-[10px] text-slate-300">
                {hoverInfo.subtitle}
              </div>
            </div>
          )}

          {/* Top-Left Live HUD Summary Pill */}
          {!webglError && (
            <div className="pointer-events-none absolute left-3 top-3 z-10 flex flex-wrap items-center gap-2">
              {sceneMode === 'yard' ? (
                <div className="flex items-center gap-3 rounded-md border border-slate-800/90 bg-[#060E1F]/85 px-2.5 py-1.5 text-[11px] backdrop-blur-sm">
                  <div>
                    <span className="text-slate-400">Freq </span>
                    <span className="font-mono-num font-semibold text-sky-300">
                      {state.frequency_hz.toFixed(2)} Hz
                    </span>
                  </div>
                  <div className="h-3 w-px bg-slate-800" />
                  <div>
                    <span className="text-slate-400">Gen </span>
                    <span className="font-mono-num font-semibold text-emerald-400">
                      {pf ? `${pf.total_gen_mw.toFixed(1)} MW` : '--'}
                    </span>
                  </div>
                  <div className="h-3 w-px bg-slate-800" />
                  <div>
                    <span className="text-slate-400">Vmin </span>
                    <span
                      className={`font-mono-num font-semibold ${
                        (pf?.min_v_pu ?? 1) < 0.92
                          ? 'text-red-400'
                          : (pf?.min_v_pu ?? 1) < 0.95
                          ? 'text-amber-300'
                          : 'text-emerald-400'
                      }`}
                    >
                      {pf ? `${pf.min_v_pu.toFixed(4)} pu` : '--'}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="rounded-md border border-cyan-500/30 bg-[#060E1F]/85 px-2.5 py-1.5 text-[11px] backdrop-blur-sm">
                  <div className="font-semibold text-cyan-300">{activeShowcaseMeta.title}</div>
                  <div className="font-mono-num text-[10px] text-slate-400">
                    {activeShowcaseMeta.voltageClass}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Live SIPROTEC 5 Quick-Operate Action Bar (when a 3D cabinet is clicked in Yard mode) */}
          {sceneMode === 'yard' && selectedYardIed && !webglError && (
            <div className="absolute bottom-11 left-3 right-3 z-20 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-cyan-500/50 bg-[#071124]/95 px-3 py-2 shadow-2xl backdrop-blur-md">
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-md border border-cyan-500/40 bg-cyan-500/15 text-cyan-300">
                  <Cpu className="h-4 w-4" />
                </span>
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="font-mono-num text-xs font-bold text-white">
                      {selectedYardIed.ied_id}
                    </span>
                    <span className="rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-sky-300">
                      SIPROTEC {selectedYardIed.model}
                    </span>
                    <span className="rounded border border-indigo-500/40 bg-indigo-500/15 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-indigo-200">
                      SG {selectedYardIed.active_setting_group}
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono-num text-[10px] font-semibold ${
                        selectedYardIed.control_authority === 'LOCAL'
                          ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                          : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                      }`}
                    >
                      {selectedYardIed.control_authority}
                    </span>
                    <span
                      className={`rounded border px-1.5 py-0.5 font-mono-num text-[10px] font-semibold ${
                        selectedYardIed.operating_mode === 'TEST'
                          ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                          : selectedYardIed.operating_mode === 'BLOCKED'
                          ? 'border-slate-500/50 bg-slate-700/40 text-slate-300'
                          : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      }`}
                    >
                      {selectedYardIed.operating_mode}
                    </span>
                  </div>
                  <div className="text-[10.5px] text-slate-400">
                    {selectedYardIed.bay_name} · {selectedYardIed.last_trip_reason || 'IEC 61850 GOOSE Online'}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setModalIedId(selectedYardIed.ied_id)}
                  className="flex cursor-pointer items-center gap-1.5 rounded-md border border-cyan-400/70 bg-cyan-500/25 px-2.5 py-1 text-[11px] font-semibold text-cyan-100 hover:bg-cyan-500/35"
                >
                  <Monitor className="h-3.5 w-3.5" />
                  Open Interactive SIPROTEC 5 Front Panel
                </button>
                <button
                  type="button"
                  disabled={cmdBusy}
                  onClick={() =>
                    sendIedCmd(selectedYardIed.ied_id, 'SET_AUTHORITY', {
                      authority: selectedYardIed.control_authority === 'LOCAL' ? 'REMOTE' : 'LOCAL',
                    })
                  }
                  className="flex cursor-pointer items-center gap-1 rounded border border-amber-500/40 bg-amber-500/15 px-2 py-1 text-[10.5px] font-semibold text-amber-200 hover:bg-amber-500/25 disabled:opacity-50"
                >
                  <KeyRound className="h-3 w-3" />
                  {selectedYardIed.control_authority === 'LOCAL' ? 'Set REMOTE' : 'Set LOCAL'}
                </button>
                <button
                  type="button"
                  disabled={cmdBusy}
                  onClick={() => sendIedCmd(selectedYardIed.ied_id, 'RESET_86')}
                  className="flex cursor-pointer items-center gap-1 rounded border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[10.5px] font-semibold text-rose-200 hover:bg-rose-500/25 disabled:opacity-50"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset 86
                </button>
                <button
                  type="button"
                  disabled={cmdBusy}
                  onClick={() => sendIedCmd(selectedYardIed.ied_id, 'LED_TEST')}
                  className="flex cursor-pointer items-center gap-1 rounded border border-sky-500/40 bg-sky-500/15 px-2 py-1 text-[10.5px] font-semibold text-sky-200 hover:bg-sky-500/25 disabled:opacity-50"
                >
                  <Lightbulb className="h-3 w-3" />
                  LED Test
                </button>
                <button
                  type="button"
                  onClick={() => managerRef.current?.focusIed(selectedYardIed.ied_id)}
                  className="flex cursor-pointer items-center gap-1 rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[10.5px] font-semibold text-slate-200 hover:border-sky-500/50"
                >
                  <Crosshair className="h-3 w-3" />
                  Focus Cabinet
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIedId(null)}
                  className="cursor-pointer rounded border border-slate-700 bg-slate-900 p-1 text-slate-400 hover:text-white"
                  title="Close SIPROTEC bar"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Bottom-Left Controls Hint */}
          {!webglError && (
            <div className="pointer-events-none absolute bottom-3 left-3 z-10 rounded-md border border-slate-800/80 bg-[#060E1F]/80 px-2.5 py-1 text-[10px] text-slate-400 backdrop-blur-sm">
              {sceneMode === 'yard'
                ? 'Left-drag: Orbit · Right-drag: Pan · Scroll: Zoom · Click: Inspect · Dbl-click Breaker: Toggle · Dbl-click IED: Operate HMI'
                : 'Left-drag: Orbit 360° · Scroll: Zoom · Test live hardware mechanics on the right panel'}
            </div>
          )}
        </div>

        {/* Right Panel: Live InspectorDrawer (Yard) OR Interactive Showcase Controls (Showcase) */}
        <div className="min-h-0 overflow-y-auto">
          {sceneMode === 'yard' ? (
            <InspectorDrawer
              state={state}
              selection={selection}
              onOperateBreaker={onOperateBreaker}
              onSboBreaker={onSboBreaker}
              onInjectFault={onInjectFault}
              onUpdateBusLoad={onUpdateBusLoad}
              onUpdateBusConfig={onUpdateBusConfig}
            />
          ) : (
            <div className="flex h-full flex-col gap-3 rounded-lg border border-slate-800 bg-[#0F172A] p-3.5">
              <div>
                <div className="text-[10px] font-semibold uppercase tracking-widest text-cyan-400">
                  Interactive 3D Hardware Studio
                </div>
                <div className="mt-0.5 text-sm font-semibold text-white">
                  Equipment Turntable &amp; Test Bench
                </div>
              </div>

              {/* 7 Equipment Selector Tabs */}
              <div className="grid grid-cols-2 gap-1.5">
                {SHOWCASE_PIECES.map((piece) => {
                  const selected = piece.id === showcasePiece;
                  return (
                    <button
                      key={piece.id}
                      type="button"
                      onClick={() => setShowcasePiece(piece.id)}
                      className={`cursor-pointer rounded-md border px-2 py-1.5 text-left text-[11px] font-semibold transition-colors ${
                        selected
                          ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
                          : 'border-slate-800 bg-slate-950 text-slate-400 hover:border-slate-700 hover:text-slate-200'
                      }`}
                    >
                      {piece.shortLabel}
                    </button>
                  );
                })}
              </div>

              {/* Equipment Description & IEC Spec Table */}
              <div className="rounded-md border border-slate-800 bg-slate-950/90 p-2.5">
                <div className="text-xs font-semibold text-white">{activeShowcaseMeta.title}</div>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                  {activeShowcaseMeta.description}
                </p>
                <div className="mt-2.5 space-y-1 border-t border-slate-800 pt-2">
                  {activeShowcaseMeta.specs.map((sp) => (
                    <div
                      key={sp.label}
                      className="flex items-center justify-between gap-2 text-[10.5px]"
                    >
                      <span className="text-slate-400">{sp.label}</span>
                      <span className="font-mono-num font-medium text-slate-200">{sp.value}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Live Hardware Controls */}
              <div className="space-y-2.5 rounded-md border border-slate-800 bg-slate-950/80 p-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[10.5px] font-semibold uppercase tracking-wider text-sky-300">
                    Live Hardware Controls
                  </span>
                  <button
                    type="button"
                    onClick={() => updateShowcaseCtrl('autoRotate', !showcaseCtrl.autoRotate)}
                    className={`flex cursor-pointer items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-medium ${
                      showcaseCtrl.autoRotate
                        ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-300'
                        : 'border-slate-700 bg-slate-900 text-slate-400'
                    }`}
                  >
                    <RotateCw className="h-2.5 w-2.5" />
                    Auto-Spin
                  </button>
                </div>

                {/* Common Energize & Fault Arc Test Buttons */}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateShowcaseCtrl('energized', !showcaseCtrl.energized)}
                    className={`flex cursor-pointer items-center justify-center gap-1.5 rounded border px-2 py-1.5 text-[11px] font-semibold ${
                      showcaseCtrl.energized
                        ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                        : 'border-slate-700 bg-slate-900 text-slate-400'
                    }`}
                  >
                    <Power className="h-3 w-3" />
                    {showcaseCtrl.energized ? 'Energized' : 'De-Energized'}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      updateShowcaseCtrl('faultArcActive', !showcaseCtrl.faultArcActive)
                    }
                    className={`flex cursor-pointer items-center justify-center gap-1.5 rounded border px-2 py-1.5 text-[11px] font-semibold ${
                      showcaseCtrl.faultArcActive
                        ? 'border-red-500 bg-red-500/25 text-red-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-red-500/40'
                    }`}
                  >
                    <Flame className="h-3 w-3" />
                    {showcaseCtrl.faultArcActive ? 'Fault Arc ON' : 'Simulate Arc'}
                  </button>
                </div>

                {/* Piece-Specific Controls */}
                {showcasePiece === 'breaker' && (
                  <div className="space-y-2 border-t border-slate-800 pt-2">
                    <div className="grid grid-cols-3 gap-1">
                      {(['CLOSED', 'OPEN', 'LOCKOUT'] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => updateShowcaseCtrl('breakerStatus', st)}
                          className={`cursor-pointer rounded border px-1.5 py-1 text-[10.5px] font-semibold ${
                            showcaseCtrl.breakerStatus === st
                              ? st === 'CLOSED'
                                ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                                : st === 'LOCKOUT'
                                ? 'border-red-500 bg-red-500/20 text-red-300'
                                : 'border-amber-500 bg-amber-500/20 text-amber-300'
                              : 'border-slate-700 bg-slate-900 text-slate-400'
                          }`}
                        >
                          {st === 'LOCKOUT' ? 'TRIP 86' : st}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        updateShowcaseCtrl('earthingClosed', !showcaseCtrl.earthingClosed)
                      }
                      className={`flex w-full cursor-pointer items-center justify-between rounded border px-2.5 py-1.5 text-[11px] font-semibold ${
                        showcaseCtrl.earthingClosed
                          ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                          : 'border-slate-700 bg-slate-900 text-slate-300'
                      }`}
                    >
                      <span>Earthing Knife Blade (CILO)</span>
                      <span className="font-mono-num text-[10px]">
                        {showcaseCtrl.earthingClosed ? 'CLOSED' : 'OPEN'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => updateShowcaseCtrl('stuckBreaker', !showcaseCtrl.stuckBreaker)}
                      className={`flex w-full cursor-pointer items-center justify-between rounded border px-2.5 py-1.5 text-[11px] font-semibold ${
                        showcaseCtrl.stuckBreaker
                          ? 'border-red-500/60 bg-red-500/20 text-red-200'
                          : 'border-slate-700 bg-slate-900 text-slate-300'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <ShieldAlert className="h-3.5 w-3.5" />
                        Stuck Breaker 50BF Beacon
                      </span>
                      <span className="font-mono-num text-[10px]">
                        {showcaseCtrl.stuckBreaker ? 'ACTIVE' : 'OFF'}
                      </span>
                    </button>
                  </div>
                )}

                {showcasePiece === 'transformer' && (
                  <div className="space-y-2 border-t border-slate-800 pt-2">
                    <label className="block text-[11px] text-slate-400">
                      Loading / ONAF Fan Speed:{' '}
                      <span className="font-mono-num font-semibold text-sky-300">
                        {showcaseCtrl.loadingPct}%
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={140}
                        value={showcaseCtrl.loadingPct}
                        onChange={(e) => updateShowcaseCtrl('loadingPct', Number(e.target.value))}
                        className="mt-1 w-full accent-sky-500"
                      />
                    </label>
                    <label className="block text-[11px] text-slate-400">
                      OLTC Tap Position:{' '}
                      <span className="font-mono-num font-semibold text-amber-300">
                        {showcaseCtrl.tap.toFixed(3)} pu
                      </span>
                      <input
                        type="range"
                        min={0.9}
                        max={1.1}
                        step={0.0125}
                        value={showcaseCtrl.tap}
                        onChange={(e) => updateShowcaseCtrl('tap', Number(e.target.value))}
                        className="mt-1 w-full accent-amber-500"
                      />
                    </label>
                  </div>
                )}

                {showcasePiece === 'generator' && (
                  <div className="space-y-2 border-t border-slate-800 pt-2">
                    <label className="block text-[11px] text-slate-400">
                      Grid Frequency (Shaft RPM):{' '}
                      <span className="font-mono-num font-semibold text-emerald-300">
                        {showcaseCtrl.frequencyHz.toFixed(2)} Hz
                      </span>
                      <input
                        type="range"
                        min={47.5}
                        max={52.5}
                        step={0.1}
                        value={showcaseCtrl.frequencyHz}
                        onChange={(e) => updateShowcaseCtrl('frequencyHz', Number(e.target.value))}
                        className="mt-1 w-full accent-emerald-500"
                      />
                    </label>
                  </div>
                )}

                {showcasePiece === 'capacitor' && (
                  <div className="border-t border-slate-800 pt-2">
                    <button
                      type="button"
                      onClick={() => updateShowcaseCtrl('shuntEnabled', !showcaseCtrl.shuntEnabled)}
                      className={`flex w-full cursor-pointer items-center justify-between rounded border px-2.5 py-1.5 text-[11px] font-semibold ${
                        showcaseCtrl.shuntEnabled
                          ? 'border-cyan-400/60 bg-cyan-500/15 text-cyan-200'
                          : 'border-slate-700 bg-slate-900 text-slate-400'
                      }`}
                    >
                      <span>Shunt Bank Switching</span>
                      <span className="font-mono-num text-[10px]">
                        {showcaseCtrl.shuntEnabled ? '+25 Mvar ON' : 'OFF'}
                      </span>
                    </button>
                  </div>
                )}

                {showcasePiece === 'pylon' && (
                  <div className="space-y-2 border-t border-slate-800 pt-2">
                    <label className="block text-[11px] text-slate-400">
                      Line Loading (Flow Pulse Speed):{' '}
                      <span className="font-mono-num font-semibold text-sky-300">
                        {showcaseCtrl.loadingPct}%
                      </span>
                      <input
                        type="range"
                        min={10}
                        max={130}
                        value={showcaseCtrl.loadingPct}
                        onChange={(e) => updateShowcaseCtrl('loadingPct', Number(e.target.value))}
                        className="mt-1 w-full accent-sky-500"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        updateShowcaseCtrl(
                          'flowDirection',
                          showcaseCtrl.flowDirection === 1 ? -1 : 1
                        )
                      }
                      className="flex w-full cursor-pointer items-center justify-between rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 hover:border-sky-500/50"
                    >
                      <span>Active Power Direction</span>
                      <span className="font-mono-num text-[10px] text-sky-300">
                        {showcaseCtrl.flowDirection === 1 ? 'FORWARD (+P)' : 'REVERSE (-P)'}
                      </span>
                    </button>
                  </div>
                )}

                {showcasePiece === 'siprotec' && showcaseIed && (
                  <div className="space-y-2.5 border-t border-slate-800 pt-2.5">
                    {/* Live IED Binding Selector */}
                    <div>
                      <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-cyan-300">
                        Live Substation IED Binding
                      </label>
                      <select
                        value={showcaseIed.ied_id}
                        onChange={(e) => setShowcaseIedId(e.target.value)}
                        className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1.5 font-mono-num text-[11px] text-slate-100 focus:border-cyan-400 focus:outline-none"
                      >
                        {state.ieds.map((ied) => (
                          <option key={ied.ied_id} value={ied.ied_id}>
                            {ied.ied_id} ({ied.model}) — {ied.bay_name}
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Live Status Strip */}
                    <div className="flex flex-wrap items-center gap-1 text-[10px] font-mono-num">
                      <span className="rounded border border-sky-500/40 bg-sky-500/15 px-1.5 py-0.5 font-semibold text-sky-200">
                        SG {showcaseIed.active_setting_group}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 font-semibold ${
                          showcaseIed.control_authority === 'LOCAL'
                            ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                            : 'border-cyan-500/40 bg-cyan-500/15 text-cyan-200'
                        }`}
                      >
                        {showcaseIed.control_authority}
                      </span>
                      <span
                        className={`rounded border px-1.5 py-0.5 font-semibold ${
                          showcaseIed.operating_mode === 'TEST'
                            ? 'border-amber-500/50 bg-amber-500/20 text-amber-200'
                            : showcaseIed.operating_mode === 'BLOCKED'
                            ? 'border-slate-600 bg-slate-800 text-slate-300'
                            : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {showcaseIed.operating_mode}
                      </span>
                      {showcaseIedBreaker && (
                        <span
                          className={`rounded border px-1.5 py-0.5 font-semibold ${
                            showcaseIedBreaker.status === 'CLOSED'
                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                              : showcaseIedBreaker.status === 'OPEN'
                              ? 'border-amber-500/40 bg-amber-500/15 text-amber-200'
                              : 'border-red-500/50 bg-red-500/20 text-red-200'
                          }`}
                        >
                          CB: {showcaseIedBreaker.status}
                        </span>
                      )}
                    </div>

                    {/* Primary Launch Full Interactive SIPROTEC 5 HMI Button */}
                    <button
                      type="button"
                      onClick={() => setModalIedId(showcaseIed.ied_id)}
                      className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-md border border-cyan-400/70 bg-cyan-500/25 px-2.5 py-2 text-[11.5px] font-semibold text-cyan-100 shadow hover:bg-cyan-500/35"
                    >
                      <Monitor className="h-3.5 w-3.5" />
                      Open Full Interactive SIPROTEC 5 HMI
                    </button>

                    {/* Live LOCAL / REMOTE Keyswitch Toggle */}
                    <button
                      type="button"
                      disabled={cmdBusy}
                      onClick={() =>
                        sendIedCmd(showcaseIed.ied_id, 'SET_AUTHORITY', {
                          authority: showcaseIed.control_authority === 'LOCAL' ? 'REMOTE' : 'LOCAL',
                        })
                      }
                      className={`flex w-full cursor-pointer items-center justify-between rounded border px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-50 ${
                        showcaseIed.control_authority === 'LOCAL'
                          ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                          : 'border-cyan-500/40 bg-slate-900 text-cyan-200 hover:border-cyan-400'
                      }`}
                    >
                      <span className="flex items-center gap-1.5">
                        <KeyRound className="h-3.5 w-3.5" />
                        Keyswitch (LOCAL / REMOTE)
                      </span>
                      <span className="font-mono-num text-[10px]">
                        {showcaseIed.control_authority}
                      </span>
                    </button>

                    {/* Live Local Breaker OPEN (O) / CLOSE (I) */}
                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        disabled={cmdBusy}
                        onClick={() =>
                          sendIedCmd(showcaseIed.ied_id, 'LOCAL_BREAKER', { action: 'OPEN' })
                        }
                        className="cursor-pointer rounded border border-red-500/60 bg-red-500/20 px-2 py-1.5 text-[11px] font-bold text-red-200 hover:bg-red-500/30 disabled:opacity-50"
                      >
                        OPEN (O)
                      </button>
                      <button
                        type="button"
                        disabled={cmdBusy}
                        onClick={() =>
                          sendIedCmd(showcaseIed.ied_id, 'LOCAL_BREAKER', { action: 'CLOSE' })
                        }
                        className="cursor-pointer rounded border border-emerald-500/60 bg-emerald-500/20 px-2 py-1.5 text-[11px] font-bold text-emerald-200 hover:bg-emerald-500/30 disabled:opacity-50"
                      >
                        CLOSE (I)
                      </button>
                    </div>

                    {/* Live Setting Group Selector (SG A / B / C / D) */}
                    <div>
                      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Active Setting Group
                      </div>
                      <div className="grid grid-cols-4 gap-1">
                        {(['A', 'B', 'C', 'D'] as SettingGroupId[]).map((sg) => {
                          const active = showcaseIed.active_setting_group === sg;
                          return (
                            <button
                              key={sg}
                              type="button"
                              disabled={cmdBusy}
                              onClick={() =>
                                sendIedCmd(showcaseIed.ied_id, 'SWITCH_GROUP', { group: sg })
                              }
                              className={`cursor-pointer rounded border py-1 font-mono-num text-[10.5px] font-semibold disabled:opacity-50 ${
                                active
                                  ? 'border-sky-400 bg-sky-500/25 text-sky-100'
                                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              SG {sg}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Live Operating Mode Switcher (ON / TEST / BLOCKED) */}
                    <div>
                      <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                        Operating Mode
                      </div>
                      <div className="grid grid-cols-3 gap-1">
                        {(['ON', 'TEST', 'BLOCKED'] as IedOperatingMode[]).map((md) => {
                          const active = showcaseIed.operating_mode === md;
                          return (
                            <button
                              key={md}
                              type="button"
                              disabled={cmdBusy}
                              onClick={() =>
                                sendIedCmd(showcaseIed.ied_id, 'SET_MODE', { mode: md })
                              }
                              className={`cursor-pointer rounded border py-1 font-mono-num text-[10.5px] font-semibold disabled:opacity-50 ${
                                active
                                  ? md === 'TEST'
                                    ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                                    : md === 'BLOCKED'
                                    ? 'border-slate-400 bg-slate-600/40 text-white'
                                    : 'border-emerald-400 bg-emerald-500/25 text-emerald-100'
                                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              {md}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Live Diagnostic & Protection Test Buttons */}
                    <div className="space-y-1.5 pt-0.5">
                      <button
                        type="button"
                        disabled={cmdBusy}
                        onClick={() => sendIedCmd(showcaseIed.ied_id, 'LED_TEST')}
                        className={`flex w-full cursor-pointer items-center justify-between rounded border px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-50 ${
                          ledTestIedId === showcaseIed.ied_id
                            ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                            : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-sky-500/50'
                        }`}
                      >
                        <span className="flex items-center gap-1.5">
                          <Lightbulb className="h-3.5 w-3.5 text-amber-300" />
                          LED Lamp Test
                        </span>
                        <span className="font-mono-num text-[10px]">
                          {ledTestIedId === showcaseIed.ied_id ? 'FLASHING' : 'RUN'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={cmdBusy}
                        onClick={() => sendIedCmd(showcaseIed.ied_id, 'MANUAL_TRIP_TEST')}
                        className="flex w-full cursor-pointer items-center justify-between rounded border border-red-500/50 bg-red-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-red-200 hover:bg-red-500/25 disabled:opacity-50"
                      >
                        <span className="flex items-center gap-1.5">
                          <Zap className="h-3.5 w-3.5" />
                          Manual Trip Test
                        </span>
                        <span className="font-mono-num text-[10px]">
                          {showcaseIed.leds?.trip ? 'TRIPPED' : 'TEST'}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={cmdBusy}
                        onClick={() => sendIedCmd(showcaseIed.ied_id, 'RESET_86')}
                        className="flex w-full cursor-pointer items-center justify-between rounded border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/20 disabled:opacity-50"
                      >
                        <span className="flex items-center gap-1.5">
                          <RotateCcw className="h-3.5 w-3.5" />
                          Reset 86 Lockout
                        </span>
                        <span className="font-mono-num text-[10px]">
                          {showcaseIed.leds?.lockout_86 ? '86 SET' : 'CLEAR'}
                        </span>
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Component Callouts Legend */}
              <div className="space-y-1.5 border-t border-slate-800 pt-2">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  3D Component Callouts ({markers.length})
                </div>
                <div className="space-y-1">
                  {markers.map((m) => (
                    <div
                      key={m.id}
                      className="rounded border border-slate-800/80 bg-slate-950/60 px-2 py-1"
                    >
                      <div className="flex items-center gap-1.5 text-[10.5px] font-semibold text-sky-200">
                        <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-sky-500/20 font-mono-num text-[9px] text-sky-300">
                          {m.badge}
                        </span>
                        {m.label}
                      </div>
                      {m.detail && (
                        <div className="mt-0.5 pl-5 text-[10px] leading-snug text-slate-400">
                          {m.detail}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Bottom 24h Live Load-Profile Playback Bar (Yard Mode) */}
      {sceneMode === 'yard' && (
        <div className="shrink-0">
          <PlaybackBar state={state} onUpdatePlayback={onUpdatePlayback} />
        </div>
      )}

      {/* Full Interactive Siemens SIPROTEC 5 Front Panel Modal Overlay */}
      {modalIedId && (
        <SiprotecModal
          iedId={modalIedId}
          state={state}
          onClose={() => setModalIedId(null)}
          onRefreshState={onRefreshState}
          onToast={onToast}
        />
      )}
    </div>
  );
}
