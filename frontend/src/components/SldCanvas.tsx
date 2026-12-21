import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Activity, Cpu, Maximize2, Waves, ZoomIn, ZoomOut } from 'lucide-react';
import type {
  ActiveFault,
  BranchInfo,
  BranchResult,
  BreakerInfo,
  BusInfo,
  GeneratorInfo,
  ScadaState,
  SelectionTarget,
  SiprotecIED,
} from '../types/scada';
import {
  BusbarSymbol,
  CircuitBreakerSymbol,
  DistributionSourceSymbol,
  FaultMarkerSymbol,
  FlowArrowSymbol,
  GeneratorSymbol,
  IedBadgeSymbol,
  LoadFeederSymbol,
  RadialBusNode,
  TransformerSymbol,
} from './sld/IecSymbols';
import {
  SLD_LAYOUTS,
  buildOrthogonalSvgPath,
  type BranchLayout,
  type BusLayout,
  type Point,
  type SubstationZone,
} from './sld/sldLayouts';

interface SldCanvasProps {
  state: ScadaState;
  selection: SelectionTarget | null;
  onSelect: (target: SelectionTarget) => void;
  onQuickToggleBreaker: (breaker: BreakerInfo) => void;
}

const MIN_ZOOM = 0.65;
const MAX_ZOOM = 2.6;

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function interpolatePolyline(points: Point[], fraction: number): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  let total = 0;
  const segLens: number[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const len = Math.hypot(points[i + 1].x - points[i].x, points[i + 1].y - points[i].y);
    segLens.push(len);
    total += len;
  }
  if (total < 1e-6) return points[0];
  let target = clamp(fraction, 0.05, 0.95) * total;
  for (let i = 0; i < segLens.length; i++) {
    if (target <= segLens[i] || i === segLens.length - 1) {
      const t = segLens[i] > 1e-6 ? target / segLens[i] : 0;
      return {
        x: points[i].x + (points[i + 1].x - points[i].x) * t,
        y: points[i].y + (points[i + 1].y - points[i].y) * t,
      };
    }
    target -= segLens[i];
  }
  return points[points.length - 1];
}

function getBranchStrokeColor(
  br: BranchInfo,
  brRes: BranchResult | undefined,
  isFaulted: boolean,
  is9Bus: boolean
): string {
  const energized = brRes?.energized ?? false;
  if (isFaulted) return '#EF4444';
  if (!energized) {
    return br.is_tie_switch ? '#7E22CE' : '#334155';
  }
  if (br.is_tie_switch) return '#A855F7';
  const loadPct = brRes?.loading_pct ?? 0;
  if (loadPct > 100) return '#EF4444';
  if (loadPct > 85) return '#F59E0B';
  return is9Bus ? '#38BDF8' : '#22C55E';
}

function isMainTrunk33(br: BranchInfo): boolean {
  return !br.is_tie_switch && br.from_bus <= 17 && br.to_bus <= 18 && br.to_bus === br.from_bus + 1;
}

function computeTieTagOffset(brLayout: BranchLayout): { dx: number; dy: number } {
  const { breakerPos, labelPos, breakerOrientation } = brLayout;
  if (breakerOrientation === 'vertical') {
    return labelPos.x <= breakerPos.x ? { dx: 27, dy: 0 } : { dx: -27, dy: 0 };
  }
  return labelPos.y >= breakerPos.y ? { dx: 0, dy: -16 } : { dx: 0, dy: 16 };
}

function computeFaultPlacement(
  brLayout: BranchLayout,
  fault: ActiveFault,
  is9Bus: boolean
): { x: number; y: number; calloutPos: 'top' | 'bottom' | 'right' } {
  const raw = interpolatePolyline(brLayout.points, (fault.distance_pct || 50) / 100);
  const distToCb = Math.hypot(raw.x - brLayout.breakerPos.x, raw.y - brLayout.breakerPos.y);

  // On short 33-bus horizontal segments, place marker cleanly above conductor so CB stays uncovered
  if (!is9Bus && brLayout.points.length === 2) {
    const segLen = Math.hypot(
      brLayout.points[1].x - brLayout.points[0].x,
      brLayout.points[1].y - brLayout.points[0].y
    );
    if (segLen < 100) {
      return {
        x: brLayout.breakerPos.x,
        y: brLayout.breakerPos.y - 25,
        calloutPos: 'right',
      };
    }
  }

  const pos = distToCb < 38 ? brLayout.arrowPos : raw;
  const calloutPos: 'top' | 'bottom' = brLayout.labelPos.y >= pos.y ? 'top' : 'bottom';
  return { x: pos.x, y: pos.y, calloutPos };
}

function renderSubstationZone(zone: SubstationZone, is9Bus: boolean) {
  // Position fieldset-style CAD legend pill so no conductor crosses the text or overflows the box
  const isSub1 = !is9Bus && zone.name.includes('SUB-1');
  const placeOnBottom = isSub1;
  const placeOnRight =
    (is9Bus && zone.name.includes('GEN-1')) || (!is9Bus && zone.name.includes('LATERAL C'));
  // Only split top-right voltage pill on wide IEEE 9-Bus zones (avoids TS3 drop at x=548 on LATERAL A)
  const showSplitHeader = is9Bus && zone.w >= 320;
  const pillY = placeOnBottom ? zone.y + zone.h : zone.y;
  const labelText = isSub1
    ? `SUB-1 · ${zone.voltageLabel}`
    : showSplitHeader
    ? zone.name
    : `${zone.name} · ${zone.voltageLabel}`;
  const fontSize = isSub1 ? 7.3 : 7.8;
  const estWidth = Math.min(
    zone.w - 12,
    Math.max(88, Math.round(labelText.length * (isSub1 ? 5.1 : 5.5) + 16))
  );
  const pillX = isSub1
    ? zone.x + (zone.w - estWidth) / 2
    : placeOnRight
    ? zone.x + zone.w - estWidth - 10
    : zone.x + 10;

  return (
    <g key={zone.name} className="pointer-events-none">
      <rect
        x={zone.x}
        y={zone.y}
        width={zone.w}
        height={zone.h}
        rx={8}
        fill="#081022"
        fillOpacity={0.34}
        stroke="#1E293B"
        strokeWidth={1.1}
        strokeDasharray="6 4"
      />
      {/* Left, right, or centered CAD zone title tab */}
      <g transform={`translate(${pillX}, ${pillY})`}>
        <rect
          x={0}
          y={-8}
          width={estWidth}
          height={16}
          rx={3.5}
          fill="#050B18"
          stroke="#1E293B"
          strokeWidth={0.9}
        />
        <text
          x={estWidth / 2}
          y={2.8}
          textAnchor="middle"
          fill="#64748B"
          fontSize={fontSize}
          fontWeight={700}
          letterSpacing="0.05em"
        >
          {labelText}
        </text>
      </g>
      {/* Voltage pill on opposite top corner for wide IEEE 9-Bus zones */}
      {showSplitHeader && !placeOnRight && (
        <g transform={`translate(${zone.x + zone.w - 86}, ${zone.y})`}>
          <rect
            x={0}
            y={-8}
            width={76}
            height={16}
            rx={3.5}
            fill="#050B18"
            stroke="#1E293B"
            strokeWidth={0.9}
          />
          <text
            x={38}
            y={3}
            textAnchor="middle"
            fill="#38BDF8"
            fillOpacity={0.85}
            fontSize="7.8"
            fontWeight={600}
            className="font-mono-num"
          >
            {zone.voltageLabel}
          </text>
        </g>
      )}
    </g>
  );
}

export function SldCanvas({
  state,
  selection,
  onSelect,
  onQuickToggleBreaker,
}: SldCanvasProps) {
  const { network, power_flow, active_faults, ieds } = state;
  const is9Bus = network.network_id === 'ieee9_iec';
  const layout = SLD_LAYOUTS[network.network_id];
  const baseWidth = layout?.width ?? network.canvas_width;
  const baseHeight = layout?.height ?? network.canvas_height;

  // Interactive viewport state (Zoom + Pan + Layers)
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState<Point>({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [showIeds, setShowIeds] = useState(true);
  const [showFlows, setShowFlows] = useState(true);
  const [showAnim, setShowAnim] = useState(true);

  const svgRef = useRef<SVGSVGElement | null>(null);
  const viewStateRef = useRef({ zoom: 1, pan: { x: 0, y: 0 }, baseWidth, baseHeight });
  const suppressClickRef = useRef(false);
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
  }>({ active: false, moved: false, startClientX: 0, startClientY: 0, startPanX: 0, startPanY: 0 });

  viewStateRef.current = { zoom, pan, baseWidth, baseHeight };

  // Reset zoom/pan on network switch
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [network.network_id]);

  // Attach non-passive wheel listener so wheel zoom never triggers passive-listener warnings or scrolls page
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const { zoom: curZoom, pan: curPan, baseWidth: bw, baseHeight: bh } = viewStateRef.current;
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      const nextZoom = clamp(Number((curZoom * factor).toFixed(3)), MIN_ZOOM, MAX_ZOOM);
      if (nextZoom === curZoom) return;

      const rect = svg.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / Math.max(rect.width, 1);
      const relY = (e.clientY - rect.top) / Math.max(rect.height, 1);
      const curW = bw / curZoom;
      const curH = bh / curZoom;
      const curViewX = (bw - curW) / 2 + curPan.x;
      const curViewY = (bh - curH) / 2 + curPan.y;

      const cursorSvgX = curViewX + relX * curW;
      const cursorSvgY = curViewY + relY * curH;

      const nextW = bw / nextZoom;
      const nextH = bh / nextZoom;
      const nextViewX = cursorSvgX - relX * nextW;
      const nextViewY = cursorSvgY - relY * nextH;

      setZoom(nextZoom);
      setPan({
        x: nextViewX - (bw - nextW) / 2,
        y: nextViewY - (bh - nextH) / 2,
      });
    };

    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  // Fast lookup maps
  const {
    busMap,
    busResMap,
    brResMap,
    genByBus,
    cbByBranch,
    feederCbByBus,
    iedByBranch,
    iedByFeederBus,
    faultByBranch,
    faultByBus,
  } = useMemo(() => {
    const bMap = new Map<number, BusInfo>(network.buses.map((b) => [b.bus_id, b]));
    const bRes = new Map((power_flow?.buses ?? []).map((b) => [b.bus_id, b]));
    const brRes = new Map((power_flow?.branches ?? []).map((br) => [br.branch_id, br]));
    const gMap = new Map<number, GeneratorInfo>(network.generators.map((g) => [g.bus_id, g]));
    const cbBr = new Map<string, BreakerInfo>();
    const fCbBus = new Map<number, BreakerInfo>();
    for (const cb of network.breakers) {
      if (cb.branch_id) cbBr.set(cb.branch_id, cb);
      if (cb.is_load_feeder && cb.bus_id !== null) fCbBus.set(cb.bus_id, cb);
    }
    const iedBr = new Map<string, SiprotecIED>();
    const iedBus = new Map<number, SiprotecIED>();
    for (const ied of ieds) {
      if (ied.protected_element_type === 'branch') {
        iedBr.set(ied.protected_element_id, ied);
      } else if (ied.protected_element_type === 'bus') {
        iedBus.set(Number(ied.protected_element_id), ied);
      }
    }
    const fBr = new Map<string, ActiveFault>();
    const fBus = new Map<number, ActiveFault>();
    for (const f of active_faults) {
      if (f.target_type === 'branch') fBr.set(f.target_id, f);
      else if (f.target_type === 'bus') fBus.set(Number(f.target_id), f);
    }
    return {
      busMap: bMap,
      busResMap: bRes,
      brResMap: brRes,
      genByBus: gMap,
      cbByBranch: cbBr,
      feederCbByBus: fCbBus,
      iedByBranch: iedBr,
      iedByFeederBus: iedBus,
      faultByBranch: fBr,
      faultByBus: fBus,
    };
  }, [network, power_flow, active_faults, ieds]);

  // Helper to resolve bus/branch layout with clean fallback for unknown networks
  const getBusLayout = (bus: BusInfo): BusLayout => {
    const found = layout?.buses[bus.bus_id];
    if (found) return found;
    return {
      x: bus.x,
      y: bus.y,
      orientation: 'horizontal',
      barLength: is9Bus ? 64 : 24,
      labelPos: 'top',
      telemetryPos: 'bottom',
      loadDir: bus.base_p_load_mw > 0 ? 'down' : undefined,
    };
  };

  const getBranchLayout = (br: BranchInfo): BranchLayout | null => {
    const found = layout?.branches[br.branch_id];
    if (found) return found;
    const fBus = busMap.get(br.from_bus);
    const tBus = busMap.get(br.to_bus);
    if (!fBus || !tBus) return null;
    const mx = (fBus.x + tBus.x) / 2;
    const my = (fBus.y + tBus.y) / 2;
    const angle = (Math.atan2(tBus.y - fBus.y, tBus.x - fBus.x) * 180) / Math.PI;
    const horiz = Math.abs(tBus.x - fBus.x) >= Math.abs(tBus.y - fBus.y);
    return {
      points: [
        { x: fBus.x, y: fBus.y },
        { x: tBus.x, y: tBus.y },
      ],
      breakerPos: { x: mx, y: my },
      breakerOrientation: horiz ? 'horizontal' : 'vertical',
      labelPos: { x: mx, y: my + 20 },
      transformerPos: br.is_transformer ? { x: mx, y: my } : undefined,
      transformerAngle: br.is_transformer ? angle : undefined,
      arrowPos: { x: mx, y: my },
      arrowAngleDeg: angle,
    };
  };

  // Zoom / Pan handlers (viewBox-based so SVG stays razor-sharp at every zoom level)
  const viewW = baseWidth / zoom;
  const viewH = baseHeight / zoom;
  const viewX = (baseWidth - viewW) / 2 + pan.x;
  const viewY = (baseHeight - viewH) / 2 + pan.y;

  const handleZoomBy = (factor: number) => {
    setZoom((prev) => clamp(Number((prev * factor).toFixed(3)), MIN_ZOOM, MAX_ZOOM));
  };

  const handleFitView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const handlePointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    suppressClickRef.current = false;
    dragRef.current = {
      active: true,
      moved: false,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: pan.x,
      startPanY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragRef.current.active) return;
    const dxPx = e.clientX - dragRef.current.startClientX;
    const dyPx = e.clientY - dragRef.current.startClientY;
    if (!dragRef.current.moved && Math.hypot(dxPx, dyPx) < 4) return;

    if (!dragRef.current.moved) {
      dragRef.current.moved = true;
      setIsDragging(true);
    }
    const svg = svgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const scaleX = viewW / Math.max(rect.width, 1);
    const scaleY = viewH / Math.max(rect.height, 1);
    const scale = Math.max(scaleX, scaleY);
    setPan({
      x: dragRef.current.startPanX - dxPx * scale,
      y: dragRef.current.startPanY - dyPx * scale,
    });
  };

  const handlePointerUp = () => {
    if (dragRef.current.moved) {
      suppressClickRef.current = true;
      setIsDragging(false);
      window.setTimeout(() => {
        suppressClickRef.current = false;
      }, 0);
    }
    dragRef.current.active = false;
  };

  const handleClickCapture = (e: React.MouseEvent<SVGSVGElement>) => {
    if (suppressClickRef.current) {
      e.stopPropagation();
      suppressClickRef.current = false;
    }
  };

  // Separate open tie switches to render beneath active conductors
  const sortedBranches = useMemo(() => {
    return [...network.branches].sort((a, b) => {
      const aRes = brResMap.get(a.branch_id);
      const bRes = brResMap.get(b.branch_id);
      const aOpenTie = a.is_tie_switch && !(aRes?.energized ?? false) ? 0 : a.is_tie_switch ? 2 : 1;
      const bOpenTie = b.is_tie_switch && !(bRes?.energized ?? false) ? 0 : b.is_tie_switch ? 2 : 1;
      return aOpenTie - bOpenTie;
    });
  }, [network.branches, brResMap]);

  // Render Layer 2: Orthogonal Conductors + Flow Overlay + Directional Arrows
  const renderBranchConductor = (br: BranchInfo) => {
    const brLayout = getBranchLayout(br);
    if (!brLayout) return null;

    const brRes = brResMap.get(br.branch_id);
    const energized = brRes?.energized ?? false;
    const isFaulted = faultByBranch.has(br.branch_id);
    const isSelected = selection?.type === 'branch' && selection.id === br.branch_id;
    const strokeColor = getBranchStrokeColor(br, brRes, isFaulted, is9Bus);
    const d = buildOrthogonalSvgPath(brLayout.points, is9Bus ? 12 : 10);
    const pMw = brRes?.p_from_mw ?? 0;
    const hasFlow = energized && Math.abs(pMw) > 0.005;
    const reversed = pMw < -0.001;
    const isClosedTie = br.is_tie_switch && energized;

    const baseStrokeWidth = isSelected
      ? 4.2
      : isClosedTie
      ? 3.0
      : br.is_tie_switch
      ? 1.9
      : is9Bus
      ? 3.0
      : isMainTrunk33(br)
      ? 2.8
      : 2.1;

    return (
      <g key={`cond-${br.branch_id}`}>
        {/* Wide transparent hit area for clicking line/branch */}
        <path
          d={d}
          fill="none"
          stroke="transparent"
          strokeWidth={16}
          className="cursor-pointer"
          onClick={() => onSelect({ type: 'branch', id: br.branch_id })}
        >
          <title>
            {`${br.name} (${br.branch_id}) | ${
              energized
                ? `P=${pMw.toFixed(2)} MW, Q=${(brRes?.q_from_mvar ?? 0).toFixed(2)} Mvar, Load=${(
                    brRes?.loading_pct ?? 0
                  ).toFixed(1)}%`
                : 'DE-ENERGIZED / OPEN'
            }`}
          </title>
        </path>

        {/* Active FLISR tie-switch purple glow */}
        {isClosedTie && (
          <path
            d={d}
            fill="none"
            stroke="#A855F7"
            strokeWidth={7.5}
            strokeOpacity={0.32}
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#sldGlowFlisr)"
            className="pointer-events-none"
          />
        )}

        {/* Active fault conductor crimson glow */}
        {isFaulted && (
          <path
            d={d}
            fill="none"
            stroke="#EF4444"
            strokeWidth={7}
            strokeOpacity={0.35}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="fault-pulse pointer-events-none"
          />
        )}

        {/* Selected conductor halo */}
        {isSelected && (
          <path
            d={d}
            fill="none"
            stroke="#F8FAFC"
            strokeWidth={6.5}
            strokeOpacity={0.28}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="pointer-events-none"
          />
        )}

        {/* Primary conductor path */}
        <path
          d={d}
          fill="none"
          stroke={isSelected ? '#F8FAFC' : strokeColor}
          strokeWidth={baseStrokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={br.is_tie_switch && !energized ? '6 5' : undefined}
          opacity={energized || isFaulted ? 0.96 : br.is_tie_switch ? 0.58 : 0.42}
          className="pointer-events-none transition-colors duration-200"
        />

        {/* Animated current flow pulse overlay */}
        {showAnim && hasFlow && (
          <path
            d={d}
            fill="none"
            stroke={isFaulted ? '#FCA5A5' : isClosedTie ? '#F3E8FF' : '#E0F2FE'}
            strokeWidth={is9Bus ? 1.5 : 1.3}
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity={0.62}
            className={`pointer-events-none ${reversed ? 'flow-animated-reverse' : 'flow-animated'}`}
          />
        )}

        {/* Directional active-power arrowhead */}
        {hasFlow && (
          <FlowArrowSymbol
            x={brLayout.arrowPos.x}
            y={brLayout.arrowPos.y}
            angleDeg={brLayout.arrowAngleDeg}
            reversed={reversed}
            color={isFaulted ? '#FCA5A5' : isClosedTie ? '#E9D5FF' : is9Bus ? '#7DD3FC' : '#86EFAC'}
            size={is9Bus ? 1.05 : 0.85}
          />
        )}
      </g>
    );
  };

  // Render Layer 3: Buses, Generators, Source Incomer & Load Feeders
  const renderBusLayer = (bus: BusInfo) => {
    const bLayout = getBusLayout(bus);
    const bRes = busResMap.get(bus.bus_id);
    const energized = bRes?.energized ?? false;
    const isSelected = selection?.type === 'bus' && selection.id === String(bus.bus_id);
    const isFaulted = faultByBus.has(bus.bus_id);
    const isGen = bus.bus_type === 'SLACK' || bus.bus_type === 'PV';

    if (is9Bus) {
      if (isGen) {
        return (
          <GeneratorSymbol
            key={`bus-${bus.bus_id}`}
            x={bLayout.x}
            y={bLayout.y}
            bus={bus}
            busRes={bRes}
            gen={genByBus.get(bus.bus_id)}
            energized={energized}
            isSelected={isSelected}
            isFaulted={isFaulted}
            labelPos={bLayout.labelPos}
            telemetryPos={bLayout.telemetryPos}
            genDir={bLayout.genDir}
            onClick={() => onSelect({ type: 'bus', id: String(bus.bus_id) })}
          />
        );
      }

      const feederCb = feederCbByBus.get(bus.bus_id);
      const feederIed = iedByFeederBus.get(bus.bus_id);
      return (
        <g key={`bus-${bus.bus_id}`}>
          {bus.base_p_load_mw > 0 && bLayout.loadDir && (
            <LoadFeederSymbol
              x={bLayout.x}
              y={bLayout.y}
              busOrientation={bLayout.orientation}
              barLength={bLayout.barLength}
              dir={bLayout.loadDir}
              bus={bus}
              busRes={bRes}
              energized={energized}
              feederBreaker={feederCb}
              feederIed={feederIed}
              showIeds={showIeds}
              isBreakerSelected={
                Boolean(feederCb) && selection?.type === 'breaker' && selection.id === feederCb?.breaker_id
              }
              onSelectBreaker={(e) => {
                e.stopPropagation();
                if (feederCb) onSelect({ type: 'breaker', id: feederCb.breaker_id });
              }}
              onToggleBreaker={(e) => {
                e.stopPropagation();
                if (feederCb) onQuickToggleBreaker(feederCb);
              }}
            />
          )}
          <BusbarSymbol
            x={bLayout.x}
            y={bLayout.y}
            bus={bus}
            busRes={bRes}
            orientation={bLayout.orientation}
            barLength={bLayout.barLength}
            labelPos={bLayout.labelPos}
            telemetryPos={bLayout.telemetryPos}
            isSelected={isSelected}
            isFaulted={isFaulted}
            onClick={() => onSelect({ type: 'bus', id: String(bus.bus_id) })}
          />
        </g>
      );
    }

    // IEEE 33-Bus radial distribution system
    if (bus.bus_type === 'SLACK') {
      return (
        <DistributionSourceSymbol
          key={`bus-${bus.bus_id}`}
          x={bLayout.x}
          y={bLayout.y}
          bus={bus}
          busRes={bRes}
          isSelected={isSelected}
          isFaulted={isFaulted}
          labelPos={bLayout.labelPos}
          onClick={() => onSelect({ type: 'bus', id: String(bus.bus_id) })}
        />
      );
    }

    return (
      <RadialBusNode
        key={`bus-${bus.bus_id}`}
        x={bLayout.x}
        y={bLayout.y}
        bus={bus}
        busRes={bRes}
        labelPos={bLayout.labelPos}
        isSelected={isSelected}
        isFaulted={isFaulted}
        onClick={() => onSelect({ type: 'bus', id: String(bus.bus_id) })}
      />
    );
  };

  // Render Layer 4: Transformers & Circuit Breakers
  const renderBranchApparatus = (br: BranchInfo) => {
    const brLayout = getBranchLayout(br);
    if (!brLayout) return null;

    const brRes = brResMap.get(br.branch_id);
    const cb = cbByBranch.get(br.branch_id);
    const energized = brRes?.energized ?? false;
    const isFaulted = faultByBranch.has(br.branch_id);
    const isBranchSelected = selection?.type === 'branch' && selection.id === br.branch_id;
    const strokeColor = getBranchStrokeColor(br, brRes, isFaulted, is9Bus);

    return (
      <g key={`app-${br.branch_id}`}>
        {br.is_transformer && brLayout.transformerPos && (
          <TransformerSymbol
            x={brLayout.transformerPos.x}
            y={brLayout.transformerPos.y}
            branch={br}
            branchRes={brRes}
            angleDeg={brLayout.transformerAngle ?? 0}
            energized={energized}
            isSelected={isBranchSelected}
            isFaulted={isFaulted}
            strokeColor={strokeColor}
            onClick={() => onSelect({ type: 'branch', id: br.branch_id })}
          />
        )}

        {cb && (
          <CircuitBreakerSymbol
            x={brLayout.breakerPos.x}
            y={brLayout.breakerPos.y}
            breaker={cb}
            orientation={brLayout.breakerOrientation}
            isSelected={selection?.type === 'breaker' && selection.id === cb.breaker_id}
            isTieSwitch={br.is_tie_switch}
            compact={!is9Bus}
            showTag={br.is_tie_switch ? br.branch_id : undefined}
            tagOffset={br.is_tie_switch ? computeTieTagOffset(brLayout) : undefined}
            onSelect={(e) => {
              e.stopPropagation();
              onSelect({ type: 'breaker', id: cb.breaker_id });
            }}
            onToggle={(e) => {
              e.stopPropagation();
              onQuickToggleBreaker(cb);
            }}
          />
        )}
      </g>
    );
  };

  // Render Layer 5: Branch Telemetry Pills & SIPROTEC 5 IED Badges
  const renderBranchAnnotations = (br: BranchInfo) => {
    const brLayout = getBranchLayout(br);
    if (!brLayout) return null;

    const brRes = brResMap.get(br.branch_id);
    const cb = cbByBranch.get(br.branch_id);
    const ied = iedByBranch.get(br.branch_id);
    const energized = brRes?.energized ?? false;
    const isSelected = selection?.type === 'branch' && selection.id === br.branch_id;
    const pMw = brRes?.p_from_mw ?? 0;
    const qMvar = brRes?.q_from_mvar ?? 0;
    const loadPct = brRes?.loading_pct ?? 0;

    // On IEEE 9-Bus show flow pills on all branches; on IEEE 33-Bus show on metered bays, closed/active ties, or selected branch
    const showPillHere =
      showFlows &&
      (is9Bus || Boolean(cb && !br.is_tie_switch) || (br.is_tie_switch && energized) || isSelected);

    const pillBorder =
      !energized
        ? '#1E293B'
        : loadPct > 100
        ? '#EF4444'
        : loadPct > 85
        ? '#F59E0B'
        : br.is_tie_switch
        ? '#A855F7'
        : '#1E293B';

    return (
      <g key={`ann-${br.branch_id}`}>
        {showPillHere &&
          (is9Bus ? (
            <g
              transform={`translate(${brLayout.labelPos.x}, ${brLayout.labelPos.y})`}
              className="pointer-events-none"
            >
              <rect
                x={-44}
                y={-13}
                width={88}
                height={26}
                rx={4}
                fill="#060D1E"
                fillOpacity={0.93}
                stroke={isSelected ? '#F8FAFC' : pillBorder}
                strokeWidth={isSelected ? 1.2 : 0.9}
              />
              <text
                x={-38}
                y={-1.5}
                fill={energized ? '#E2E8F0' : '#64748B'}
                fontSize="8.3"
                fontWeight={700}
                className="font-mono-num"
              >
                {energized ? `${Math.abs(pMw).toFixed(1)} MW` : `${br.branch_id} OPEN`}
              </text>
              {energized && (
                <text
                  x={38}
                  y={-1.5}
                  textAnchor="end"
                  fill={loadPct > 85 ? '#FBBF24' : '#38BDF8'}
                  fontSize="7.6"
                  fontWeight={600}
                  className="font-mono-num"
                >
                  {loadPct.toFixed(0)}%
                </text>
              )}
              <text
                x={-38}
                y={8.8}
                fill={energized ? '#94A3B8' : '#475569'}
                fontSize="7.4"
                className="font-mono-num"
              >
                {energized
                  ? `${qMvar >= 0 ? '+' : ''}${qMvar.toFixed(1)} Mvar`
                  : br.is_transformer
                  ? 'ISOLATED'
                  : 'DE-ENERGIZED'}
              </text>
            </g>
          ) : (
            <g
              transform={`translate(${brLayout.labelPos.x}, ${brLayout.labelPos.y})`}
              className="pointer-events-none"
            >
              <rect
                x={-29}
                y={-9}
                width={58}
                height={18}
                rx={3.5}
                fill="#060D1E"
                fillOpacity={0.93}
                stroke={isSelected ? '#F8FAFC' : pillBorder}
                strokeWidth={0.9}
              />
              <text
                y={2.8}
                textAnchor="middle"
                fill={
                  !energized
                    ? '#64748B'
                    : br.is_tie_switch
                    ? '#E9D5FF'
                    : loadPct > 85
                    ? '#FBBF24'
                    : '#CBD5E1'
                }
                fontSize="7.6"
                fontWeight={600}
                className="font-mono-num"
              >
                {energized
                  ? Math.abs(pMw) >= 1
                    ? `${Math.abs(pMw).toFixed(2)}MW`
                    : `${Math.round(Math.abs(pMw) * 1000)}kW`
                  : 'OPEN'}
              </text>
            </g>
          ))}

        {showIeds && ied && brLayout.iedTagPos && (
          <IedBadgeSymbol
            x={brLayout.iedTagPos.x}
            y={brLayout.iedTagPos.y}
            ied={ied}
            compact={!is9Bus}
            onClick={(e) => {
              e.stopPropagation();
              onSelect({ type: 'breaker', id: ied.breaker_id });
            }}
          />
        )}
      </g>
    );
  };

  // Render Layer 6: Active Fault Markers (always on top)
  const renderFaultLayer = () => {
    return active_faults.map((fault) => {
      if (fault.target_type === 'branch') {
        const br = network.branches.find((b) => b.branch_id === fault.target_id);
        if (!br) return null;
        const brLayout = getBranchLayout(br);
        if (!brLayout) return null;
        const place = computeFaultPlacement(brLayout, fault, is9Bus);
        return (
          <FaultMarkerSymbol
            key={`fault-${fault.id}`}
            x={place.x}
            y={place.y}
            fault={fault}
            compact={!is9Bus}
            calloutPos={place.calloutPos}
          />
        );
      }

      const bus = busMap.get(Number(fault.target_id));
      if (!bus) return null;
      const bLayout = getBusLayout(bus);
      return (
        <FaultMarkerSymbol
          key={`fault-${fault.id}`}
          x={bLayout.x}
          y={bLayout.y - (is9Bus ? 24 : 18)}
          fault={fault}
          compact={!is9Bus}
          calloutPos="top"
        />
      );
    });
  };

  const activeFlisrCount = useMemo(
    () =>
      network.branches.filter(
        (br) => br.is_tie_switch && (brResMap.get(br.branch_id)?.energized ?? false)
      ).length,
    [network.branches, brResMap]
  );

  return (
    <div className="relative flex h-full min-h-[480px] w-full flex-col overflow-hidden rounded-lg border border-slate-800 bg-[#040916]">
      {/* Control-Room SLD Toolbar Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/90 bg-[#0B1222] px-3 py-1.5 text-[11px]">
        <div className="flex items-center gap-2 min-w-0">
          <span className="truncate font-semibold text-slate-100">{network.name}</span>
          <span className="hidden text-slate-600 sm:inline">·</span>
          <span className="hidden text-[10px] font-medium uppercase tracking-wider text-slate-400 md:inline">
            IEC 60617 SLD
          </span>
          {activeFlisrCount > 0 && (
            <span className="inline-flex items-center gap-1 rounded border border-purple-500/50 bg-purple-500/15 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-purple-200">
              FLISR ACTIVE ({activeFlisrCount} TIE)
            </span>
          )}
        </div>

        {/* Interactive Layer Toggles + Zoom Controls */}
        <div className="flex items-center gap-1.5">
          {/* Layer toggles */}
          <div className="flex items-center rounded border border-slate-800 bg-slate-950/90 p-0.5">
            <button
              type="button"
              onClick={() => setShowIeds((v) => !v)}
              className={`inline-flex cursor-pointer items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                showIeds
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-500/40'
                  : 'border border-transparent text-slate-500 hover:text-slate-300'
              }`}
              title="Toggle SIPROTEC 5 IED tags"
            >
              <Cpu className="h-3 w-3" />
              <span>IEDs</span>
            </button>
            <button
              type="button"
              onClick={() => setShowFlows((v) => !v)}
              className={`inline-flex cursor-pointer items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                showFlows
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                  : 'border border-transparent text-slate-500 hover:text-slate-300'
              }`}
              title="Toggle power-flow & loading telemetry pills"
            >
              <Activity className="h-3 w-3" />
              <span>Flows</span>
            </button>
            <button
              type="button"
              onClick={() => setShowAnim((v) => !v)}
              className={`inline-flex cursor-pointer items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium transition-colors ${
                showAnim
                  ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                  : 'border border-transparent text-slate-500 hover:text-slate-300'
              }`}
              title="Toggle animated current pulses"
            >
              <Waves className="h-3 w-3" />
              <span>Anim</span>
            </button>
          </div>

          {/* Zoom / Fit Controls */}
          <div className="flex items-center rounded border border-slate-800 bg-slate-950/90 p-0.5">
            <button
              type="button"
              onClick={() => handleZoomBy(1 / 1.2)}
              className="flex h-5 w-5 cursor-pointer items-center justify-center rounded text-slate-300 hover:bg-slate-800 hover:text-white"
              title="Zoom Out"
              aria-label="Zoom Out"
            >
              <ZoomOut className="h-3.5 w-3.5" />
            </button>
            <span className="min-w-[36px] text-center font-mono-num text-[10px] font-medium text-slate-300">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => handleZoomBy(1.2)}
              className="flex h-5 w-5 cursor-pointer items-center justify-center rounded text-slate-300 hover:bg-slate-800 hover:text-white"
              title="Zoom In"
              aria-label="Zoom In"
            >
              <ZoomIn className="h-3.5 w-3.5" />
            </button>
            <div className="mx-0.5 h-3.5 w-px bg-slate-800" />
            <button
              type="button"
              onClick={handleFitView}
              className="flex h-5 items-center gap-1 cursor-pointer rounded px-1.5 text-[10px] font-medium text-slate-300 hover:bg-slate-800 hover:text-white"
              title="Fit diagram to view"
              aria-label="Fit to View"
            >
              <Maximize2 className="h-3 w-3" />
              <span className="hidden xl:inline">Fit</span>
            </button>
          </div>
        </div>
      </div>

      {/* Main SVG Viewport */}
      <div className="relative min-h-0 flex-1 overflow-hidden bg-[#030712]">
        <svg
          ref={svgRef}
          viewBox={`${viewX} ${viewY} ${viewW} ${viewH}`}
          className={`h-full w-full select-none ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
          preserveAspectRatio="xMidYMid meet"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          onClickCapture={handleClickCapture}
        >
          <defs>
            <pattern id="sldGridMinor" width="40" height="40" patternUnits="userSpaceOnUse">
              <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#0B1325" strokeWidth="0.9" />
            </pattern>
            <pattern id="sldGridMajor" width="160" height="160" patternUnits="userSpaceOnUse">
              <rect width="160" height="160" fill="url(#sldGridMinor)" />
              <path d="M 160 0 L 0 0 0 160" fill="none" stroke="#111C33" strokeWidth="1.1" />
            </pattern>
            <radialGradient id="sldBgGlow" cx="50%" cy="48%" r="62%">
              <stop offset="0%" stopColor="#0C172E" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#020617" stopOpacity="0" />
            </radialGradient>
            <filter id="sldGlowFlisr" x="-25%" y="-25%" width="150%" height="150%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          {/* Engineering grid background (oversized so panning stays seamless) */}
          <rect
            x={-baseWidth}
            y={-baseHeight}
            width={baseWidth * 3}
            height={baseHeight * 3}
            fill="url(#sldGridMajor)"
          />
          <rect x={0} y={0} width={baseWidth} height={baseHeight} fill="url(#sldBgGlow)" />

          {/* Layer 1: Substation bay frames */}
          {layout?.substations?.map((zone) => renderSubstationZone(zone, is9Bus))}

          {/* Layer 2: Orthogonal conductors, flow animation & directional arrows */}
          {sortedBranches.map(renderBranchConductor)}

          {/* Layer 3: Busbars, generators, incomer & load feeders */}
          {network.buses.map(renderBusLayer)}

          {/* Layer 4: Transformers & circuit breakers */}
          {sortedBranches.map(renderBranchApparatus)}

          {/* Layer 5: Branch power-flow pills & SIPROTEC 5 IED badges */}
          {sortedBranches.map(renderBranchAnnotations)}

          {/* Layer 6: Active fault lightning markers (topmost) */}
          {renderFaultLayer()}
        </svg>
      </div>

      {/* Compact Control-Room Legend Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/90 bg-[#080E1C] px-3 py-1 text-[10px] text-slate-400">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {is9Bus ? (
            <span className="flex items-center gap-1.5">
              <span className="inline-block h-1.5 w-3.5 rounded-full bg-sky-400" />
              <span>220 kV HV</span>
            </span>
          ) : (
            <>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
                <span>≥0.95 pu</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full bg-amber-500" />
                <span>0.92–0.95 pu</span>
              </span>
              <span className="flex items-center gap-1.5">
                <span className="inline-block h-2 w-2 rounded-full bg-red-500" />
                <span>&lt;0.92 pu</span>
              </span>
            </>
          )}
          <span className="hidden h-3 w-px bg-slate-800 sm:inline-block" />
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-emerald-500 border border-emerald-950" />
            <span>CB Closed</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-[2px] border border-slate-400 bg-[#090D1A]" />
            <span>Open</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2.5 w-2.5 rounded-[2px] border border-red-500 bg-red-950" />
            <span>Tripped</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-flex h-2.5 w-3.5 items-center justify-center rounded-[2px] bg-amber-500 font-mono-num text-[7px] font-extrabold text-slate-950">
              86
            </span>
            <span>Lockout</span>
          </span>
          {!is9Bus && (
            <span className="flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-purple-500" />
              <span>FLISR Tie</span>
            </span>
          )}
        </div>
        <div className="hidden text-[9.5px] text-slate-500 xl:block">
          Scroll: Zoom · Drag: Pan · Click: Inspect · Dbl-Click CB: Toggle
        </div>
      </div>
    </div>
  );
}
