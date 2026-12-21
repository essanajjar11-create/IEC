import React from 'react';
import type {
  ActiveFault,
  BranchInfo,
  BranchResult,
  BreakerInfo,
  BusInfo,
  BusResult,
  GeneratorInfo,
  SiprotecIED,
} from '../../types/scada';

export type CardinalPos = 'top' | 'bottom' | 'left' | 'right';
export type CardinalDir = 'up' | 'down' | 'left' | 'right';

export function getVoltageColor(vPu: number, energized: boolean, isHv: boolean): string {
  if (!energized) return '#475569';
  if (vPu < 0.92) return '#EF4444';
  if (vPu < 0.95) return '#F59E0B';
  if (vPu > 1.05) return '#F97316';
  return isHv ? '#38BDF8' : '#22C55E';
}

export function getVoltageStatusBorder(vPu: number, energized: boolean): string {
  if (!energized) return '#334155';
  if (vPu < 0.92) return '#EF4444';
  if (vPu < 0.95 || vPu > 1.05) return '#F59E0B';
  return '#1E3A5F';
}

export function getBreakerVisuals(
  status: BreakerInfo['status'],
  isTieSwitch = false
): { fill: string; stroke: string; glow: string } {
  switch (status) {
    case 'CLOSED':
      return isTieSwitch
        ? { fill: '#A855F7', stroke: '#E9D5FF', glow: '#A855F7' }
        : { fill: '#22C55E', stroke: '#052E16', glow: '#22C55E' };
    case 'OPEN':
      return isTieSwitch
        ? { fill: '#090D1A', stroke: '#A855F7', glow: 'none' }
        : { fill: '#090D1A', stroke: '#94A3B8', glow: 'none' };
    case 'TRIPPED':
      return { fill: '#7F1D1D', stroke: '#EF4444', glow: '#EF4444' };
    case 'LOCKOUT':
      return { fill: '#F59E0B', stroke: '#FEF3C7', glow: '#F59E0B' };
  }
}

/* -------------------------------------------------------------------------- */
/*  1. IEC 60617 Generator Symbol (Stator, AC Sine Wave, Neutral Earth, Pill) */
/* -------------------------------------------------------------------------- */

export interface GeneratorSymbolProps {
  x: number;
  y: number;
  bus: BusInfo;
  busRes?: BusResult;
  gen?: GeneratorInfo;
  energized: boolean;
  isSelected: boolean;
  isFaulted: boolean;
  labelPos?: CardinalPos;
  telemetryPos?: CardinalPos;
  genDir?: CardinalDir;
  onClick: () => void;
}

export function GeneratorSymbol({
  x,
  y,
  bus,
  busRes,
  gen,
  energized,
  isSelected,
  isFaulted,
  labelPos = 'bottom',
  telemetryPos = 'bottom',
  genDir = 'right',
  onClick,
}: GeneratorSymbolProps) {
  const vPu = busRes?.v_pu ?? 0;
  const pGen = busRes?.p_gen_mw ?? gen?.p_gen_mw ?? 0;
  const qGen = busRes?.q_gen_mvar ?? gen?.q_gen_mvar ?? 0;
  const mainColor = isFaulted ? '#EF4444' : energized ? '#22C55E' : '#475569';

  // Choose neutral earth stub side so it avoids both outgoing line (genDir) and telemetry card
  const earthAngle = (() => {
    const blocked = new Set<string>([genDir]);
    if (telemetryPos === 'top') blocked.add('up');
    if (telemetryPos === 'bottom') blocked.add('down');
    if (telemetryPos === 'left') blocked.add('left');
    if (telemetryPos === 'right') blocked.add('right');
    if (!blocked.has('down')) return 'down';
    if (!blocked.has('left')) return 'left';
    if (!blocked.has('right')) return 'right';
    return 'up';
  })();

  const cardPos = telemetryPos || labelPos;
  const cardW = 128;
  const cardH = 42;
  const cardOffset = (() => {
    switch (cardPos) {
      case 'top':
        return { cx: 0, cy: -(28 + cardH / 2 + 4) };
      case 'bottom':
        return { cx: 0, cy: 28 + cardH / 2 + 4 };
      case 'left':
        return { cx: -(28 + cardW / 2 + 6), cy: 0 };
      case 'right':
        return { cx: 28 + cardW / 2 + 6, cy: 0 };
    }
  })();

  const earthTransform = (() => {
    switch (earthAngle) {
      case 'down':
        return 'translate(0, 22)';
      case 'up':
        return 'translate(0, -22) rotate(180)';
      case 'left':
        return 'translate(-22, 0) rotate(90)';
      case 'right':
        return 'translate(22, 0) rotate(-90)';
    }
  })();

  return (
    <g transform={`translate(${x}, ${y})`} className="cursor-pointer sld-interactive" onClick={onClick}>
      <title>
        {`Bus ${bus.bus_id} (${bus.name}) | ${bus.bus_type} ${bus.v_base_kv} kV | P=${pGen.toFixed(1)} MW, Q=${qGen.toFixed(1)} Mvar, V=${vPu.toFixed(4)} pu`}
      </title>

      {/* Subtle energized outer halo */}
      {energized && !isFaulted && (
        <circle r={28} fill="none" stroke="#22C55E" strokeWidth={1.2} strokeOpacity={0.28} />
      )}

      {/* Selection halo */}
      {isSelected && (
        <circle r={27} fill="none" stroke="#F8FAFC" strokeWidth={2} strokeDasharray="4 2.5" />
      )}

      {/* Fault halo */}
      {isFaulted && (
        <circle r={30} fill="none" stroke="#EF4444" strokeWidth={2.2} className="fault-pulse pointer-events-none" />
      )}

      {/* Neutral earth symbol (IEC 60617 protective earth 3-bar) */}
      <g transform={earthTransform} className="pointer-events-none">
        <line x1={0} y1={0} x2={0} y2={8} stroke="#64748B" strokeWidth={1.4} />
        <line x1={-7} y1={8} x2={7} y2={8} stroke="#64748B" strokeWidth={1.5} />
        <line x1={-4.5} y1={11} x2={4.5} y2={11} stroke="#64748B" strokeWidth={1.3} />
        <line x1={-2} y1={14} x2={2} y2={14} stroke="#64748B" strokeWidth={1.2} />
      </g>

      {/* Stator circle */}
      <circle
        r={22}
        fill="#071022"
        stroke={isSelected ? '#F8FAFC' : mainColor}
        strokeWidth={isSelected ? 2.8 : 2.3}
      />
      <circle r={17.5} fill="none" stroke={mainColor} strokeWidth={0.8} strokeOpacity={0.3} />

      {/* Crisp AC sine wave */}
      <path
        d="M -10 1 C -6.5 -9, -2.5 -9, 0 1 C 2.5 11, 6.5 11, 10 1"
        fill="none"
        stroke={mainColor}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
      {/* Tiny 3~ label */}
      <text
        x={0}
        y={-10}
        textAnchor="middle"
        fill="#94A3B8"
        fontSize="6.8"
        fontWeight={600}
        className="font-mono-num pointer-events-none"
      >
        3~
      </text>

      {/* Telemetry pill */}
      <g transform={`translate(${cardOffset.cx}, ${cardOffset.cy})`} className="pointer-events-none">
        <rect
          x={-cardW / 2}
          y={-cardH / 2}
          width={cardW}
          height={cardH}
          rx={5}
          fill="#0B1325"
          fillOpacity={0.94}
          stroke={isSelected ? '#F8FAFC' : isFaulted ? '#EF4444' : '#334155'}
          strokeWidth={isSelected ? 1.4 : 1}
        />
        {/* Left status accent bar */}
        <rect
          x={-cardW / 2}
          y={-cardH / 2 + 3}
          width={3}
          height={cardH - 6}
          rx={1.5}
          fill={mainColor}
        />
        <text
          x={-cardW / 2 + 9}
          y={-7.5}
          fill="#F8FAFC"
          fontSize="9.5"
          fontWeight={600}
        >
          B{bus.bus_id} · {bus.name}
        </text>
        <text
          x={cardW / 2 - 6}
          y={-7.5}
          textAnchor="end"
          fill={energized ? '#38BDF8' : '#64748B'}
          fontSize="8.2"
          fontWeight={600}
          className="font-mono-num"
        >
          {energized ? `${vPu.toFixed(3)}pu` : 'OFF'}
        </text>
        <text
          x={-cardW / 2 + 9}
          y={5.2}
          fill={energized ? '#4ADE80' : '#64748B'}
          fontSize="8.6"
          fontWeight={600}
          className="font-mono-num"
        >
          {pGen.toFixed(1)} MW
        </text>
        <text
          x={cardW / 2 - 6}
          y={5.2}
          textAnchor="end"
          fill="#94A3B8"
          fontSize="8.1"
          className="font-mono-num"
        >
          {qGen >= 0 ? `+${qGen.toFixed(1)}` : qGen.toFixed(1)} Mvar
        </text>
        <text
          x={-cardW / 2 + 9}
          y={16.2}
          fill="#64748B"
          fontSize="7.4"
          className="font-mono-num"
        >
          {bus.v_base_kv.toFixed(2)} kV · {bus.bus_type}
        </text>
      </g>
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/*  2. IEC 60617 Two-Winding Power Transformer with YNd11 & OLTC Tap Arrow    */
/* -------------------------------------------------------------------------- */

export interface TransformerSymbolProps {
  x: number;
  y: number;
  branch: BranchInfo;
  branchRes?: BranchResult;
  angleDeg?: number;
  energized: boolean;
  isSelected: boolean;
  isFaulted: boolean;
  strokeColor: string;
  badgeOffset?: { dx: number; dy: number };
  onClick: () => void;
}

export function TransformerSymbol({
  x,
  y,
  branch,
  branchRes,
  angleDeg = 0,
  energized,
  isSelected,
  isFaulted,
  strokeColor,
  badgeOffset,
  onClick,
}: TransformerSymbolProps) {
  const rad = (angleDeg * Math.PI) / 180;
  const c1x = -Math.cos(rad) * 7.5;
  const c1y = -Math.sin(rad) * 7.5;
  const c2x = Math.cos(rad) * 7.5;
  const c2y = Math.sin(rad) * 7.5;

  const lvColor = isFaulted ? '#EF4444' : energized ? '#22C55E' : '#475569';
  const hvColor = isSelected ? '#F8FAFC' : strokeColor;
  const tapVal = branchRes?.tap ?? branch.tap;
  const tapChanged = Math.abs(tapVal - 1.0) > 0.001;

  // Default perpendicular offset for badge (extra air on vertical T1)
  const isMostlyVertical = Math.abs(Math.sin(rad)) > 0.7;
  const bOff = badgeOffset ?? (isMostlyVertical ? { dx: 52, dy: 0 } : { dx: 0, dy: -26 });

  return (
    <g transform={`translate(${x}, ${y})`} className="cursor-pointer sld-interactive" onClick={onClick}>
      <title>
        {`${branch.name} | ${branch.vector_group || 'YNd11'} | ${branch.rated_mva} MVA | uk=${branch.uk_pct}% | Tap=${tapVal.toFixed(3)} | Load=${(branchRes?.loading_pct ?? 0).toFixed(1)}%`}
      </title>

      {/* Transparent hit area */}
      <circle r={22} fill="transparent" />

      {/* Selection ring */}
      {isSelected && (
        <rect
          x={-22}
          y={-18}
          width={44}
          height={36}
          rx={14}
          transform={`rotate(${angleDeg})`}
          fill="none"
          stroke="#F8FAFC"
          strokeWidth={1.6}
          strokeDasharray="3.5 2"
        />
      )}

      {/* Dual overlapping winding circles */}
      <circle cx={c1x} cy={c1y} r={11.5} fill="#060D1E" stroke={lvColor} strokeWidth={2.1} />
      <circle cx={c2x} cy={c2y} r={11.5} fill="#060D1E" fillOpacity={0.82} stroke={hvColor} strokeWidth={2.1} />
      {/* Re-stroke LV arc subtly for clean overlap clarity */}
      <circle cx={c1x} cy={c1y} r={11.5} fill="none" stroke={lvColor} strokeWidth={1.5} strokeOpacity={0.75} />

      {/* Inner Delta glyph (LV side, c1) */}
      <g transform={`translate(${c1x}, ${c1y})`} className="pointer-events-none">
        <polygon
          points="0,-4.5 4.2,3.2 -4.2,3.2"
          fill="none"
          stroke={lvColor}
          strokeWidth={1.2}
          strokeLinejoin="round"
        />
      </g>

      {/* Inner Star YN glyph (HV side, c2) */}
      <g transform={`translate(${c2x}, ${c2y})`} className="pointer-events-none">
        <path
          d="M 0 0 L 0 4.5 M 0 0 L -3.8 -3.5 M 0 0 L 3.8 -3.5"
          fill="none"
          stroke={hvColor}
          strokeWidth={1.25}
          strokeLinecap="round"
        />
      </g>

      {/* OLTC diagonal variable-tap arrow */}
      {branch.oltc && (
        <g className="pointer-events-none">
          <line
            x1={-14}
            y1={14}
            x2={14}
            y2={-14}
            stroke={tapChanged ? '#F59E0B' : '#94A3B8'}
            strokeWidth={1.35}
          />
          <polygon
            points="15.5,-15.5 9.5,-13.5 13.5,-9.5"
            fill={tapChanged ? '#F59E0B' : '#94A3B8'}
          />
        </g>
      )}

      {/* Compact transformer ID & OLTC tap badge */}
      <g transform={`translate(${bOff.dx}, ${bOff.dy})`} className="pointer-events-none">
        <rect
          x={-34}
          y={-9.5}
          width={68}
          height={19}
          rx={3.5}
          fill="#0B1325"
          fillOpacity={0.94}
          stroke={tapChanged ? '#F59E0B' : '#334155'}
          strokeWidth={0.9}
        />
        <text
          x={-29}
          y={2.8}
          fill="#E2E8F0"
          fontSize="8.3"
          fontWeight={700}
          className="font-mono-num"
        >
          {branch.branch_id}
        </text>
        <text
          x={29}
          y={2.8}
          textAnchor="end"
          fill={tapChanged ? '#FBBF24' : '#38BDF8'}
          fontSize="8"
          fontWeight={600}
          className="font-mono-num"
        >
          {tapVal.toFixed(3)}
        </text>
      </g>
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/*  3. IEC 60617 Circuit Breaker with Isolator Ticks, 86, Earth & 50BF        */
/* -------------------------------------------------------------------------- */

export interface CircuitBreakerSymbolProps {
  x: number;
  y: number;
  breaker: BreakerInfo;
  orientation: 'horizontal' | 'vertical';
  isSelected: boolean;
  isTieSwitch?: boolean;
  compact?: boolean;
  showTag?: string;
  tagOffset?: { dx: number; dy: number };
  onSelect: (e: React.MouseEvent) => void;
  onToggle: (e: React.MouseEvent) => void;
}

export function CircuitBreakerSymbol({
  x,
  y,
  breaker,
  orientation,
  isSelected,
  isTieSwitch = false,
  compact = false,
  showTag,
  tagOffset,
  onSelect,
  onToggle,
}: CircuitBreakerSymbolProps) {
  const size = compact ? 12 : 15;
  const half = size / 2;
  const tickDist = half + (compact ? 4.5 : 5.5);
  const tickHalf = compact ? 3.5 : 4.5;
  const vis = getBreakerVisuals(breaker.status, isTieSwitch);
  const isHoriz = orientation === 'horizontal';

  const tickStroke =
    breaker.status === 'TRIPPED'
      ? '#EF4444'
      : breaker.status === 'LOCKOUT'
      ? '#F59E0B'
      : breaker.is_closed
      ? isTieSwitch
        ? '#C084FC'
        : '#64748B'
      : '#475569';

  return (
    <g
      transform={`translate(${x}, ${y})`}
      className="cursor-pointer sld-cb-group"
      onClick={onSelect}
      onDoubleClick={onToggle}
    >
      <title>
        {`${breaker.name} (${breaker.breaker_id}) | Status: ${breaker.status} | ${breaker.rated_kv} kV / ${breaker.rated_ka} kA${
          breaker.earthing_switch_closed ? ' | EARTHING CLOSED' : ''
        }${breaker.stuck_breaker ? ' | STUCK BREAKER (50BF ARMED)' : ''} — Click to inspect, double-click to toggle`}
      </title>

      {/* Generous click hit box */}
      <rect x={-14} y={-14} width={28} height={28} fill="transparent" />

      {/* Hover ring */}
      <rect
        x={-(half + 4)}
        y={-(half + 4)}
        width={size + 8}
        height={size + 8}
        rx={4}
        fill="none"
        stroke="#38BDF8"
        strokeWidth={1.3}
        className="sld-cb-hover-ring pointer-events-none"
      />

      {/* Active selection ring */}
      {isSelected && (
        <rect
          x={-(half + 4)}
          y={-(half + 4)}
          width={size + 8}
          height={size + 8}
          rx={4}
          fill="none"
          stroke="#F8FAFC"
          strokeWidth={1.8}
          className="pointer-events-none"
        />
      )}

      {/* Tripped / Lockout outer pulse ring */}
      {(breaker.status === 'TRIPPED' || breaker.status === 'LOCKOUT') && (
        <rect
          x={-(half + 3.5)}
          y={-(half + 3.5)}
          width={size + 7}
          height={size + 7}
          rx={3.5}
          fill="none"
          stroke={breaker.status === 'TRIPPED' ? '#EF4444' : '#F59E0B'}
          strokeWidth={1.6}
          className="fault-pulse pointer-events-none"
        />
      )}

      {/* Isolator / Disconnector end-ticks along conductor axis */}
      {isHoriz ? (
        <g className="pointer-events-none">
          <line x1={-tickDist} y1={-tickHalf} x2={-tickDist} y2={tickHalf} stroke={tickStroke} strokeWidth={1.5} />
          <line x1={tickDist} y1={-tickHalf} x2={tickDist} y2={tickHalf} stroke={tickStroke} strokeWidth={1.5} />
        </g>
      ) : (
        <g className="pointer-events-none">
          <line x1={-tickHalf} y1={-tickDist} x2={tickHalf} y2={-tickDist} stroke={tickStroke} strokeWidth={1.5} />
          <line x1={-tickHalf} y1={tickDist} x2={tickHalf} y2={tickDist} stroke={tickStroke} strokeWidth={1.5} />
        </g>
      )}

      {/* Dark backing mask behind breaker so conductor doesn't show through OPEN state */}
      <rect x={-half} y={-half} width={size} height={size} rx={2} fill="#040916" />

      {/* Main IEC square circuit breaker */}
      <rect
        x={-half}
        y={-half}
        width={size}
        height={size}
        rx={2}
        fill={vis.fill}
        stroke={isSelected ? '#FFFFFF' : vis.stroke}
        strokeWidth={1.7}
      />

      {/* CLOSED inner precision contact highlight */}
      {breaker.status === 'CLOSED' && (
        <rect
          x={-(half - 3.5)}
          y={-(half - 3.5)}
          width={size - 7}
          height={size - 7}
          rx={1}
          fill={isTieSwitch ? '#F3E8FF' : '#DCFCE7'}
          fillOpacity={0.35}
          className="pointer-events-none"
        />
      )}

      {/* OPEN diagonal contact-gap slash */}
      {breaker.status === 'OPEN' && (
        <line
          x1={-(half - 3)}
          y1={half - 3}
          x2={half - 3}
          y2={-(half - 3)}
          stroke={isTieSwitch ? '#C084FC' : '#94A3B8'}
          strokeWidth={1.6}
          strokeLinecap="round"
          className="pointer-events-none"
        />
      )}

      {/* TRIPPED crimson X */}
      {breaker.status === 'TRIPPED' && (
        <path
          d={`M ${-(half - 3)} ${-(half - 3)} L ${half - 3} ${half - 3} M ${half - 3} ${-(half - 3)} L ${-(half - 3)} ${half - 3}`}
          stroke="#FCA5A5"
          strokeWidth={1.8}
          strokeLinecap="round"
          className="pointer-events-none"
        />
      )}

      {/* LOCKOUT bold 86 badge */}
      {breaker.status === 'LOCKOUT' && (
        <text
          y={compact ? 2.8 : 3.2}
          textAnchor="middle"
          fill="#020617"
          fontSize={compact ? 7.2 : 8.2}
          fontWeight={800}
          className="font-mono-num pointer-events-none"
        >
          86
        </text>
      )}

      {/* Earthing Switch (IEC 60617 ground symbol perpendicular to breaker) */}
      {breaker.earthing_switch_closed && (
        <g
          transform={isHoriz ? `translate(0, ${half + 2})` : `translate(${half + 2}, 0) rotate(-90)`}
          className="pointer-events-none"
        >
          <line x1={0} y1={0} x2={0} y2={7} stroke="#F59E0B" strokeWidth={1.5} />
          <line x1={-5.5} y1={7} x2={5.5} y2={7} stroke="#F59E0B" strokeWidth={1.5} />
          <line x1={-3.5} y1={9.8} x2={3.5} y2={9.8} stroke="#F59E0B" strokeWidth={1.3} />
          <line x1={-1.5} y1={12.4} x2={1.5} y2={12.4} stroke="#F59E0B" strokeWidth={1.2} />
        </g>
      )}

      {/* Stuck breaker (50BF armed) warning indicator */}
      {breaker.stuck_breaker && (
        <g transform={`translate(${half + 2}, ${-(half + 2)})`} className="pointer-events-none">
          <circle r={4.5} fill="#EF4444" stroke="#020617" strokeWidth={1.2} className="fault-pulse" />
          <text y={2.2} textAnchor="middle" fill="#FFFFFF" fontSize="6" fontWeight={800}>
            !
          </text>
        </g>
      )}

      {/* Optional compact tie-switch or bay tag */}
      {showTag && (
        <g
          transform={`translate(${tagOffset?.dx ?? 0}, ${tagOffset?.dy ?? -(half + 10)})`}
          className="pointer-events-none"
        >
          <rect
            x={-17}
            y={-7}
            width={34}
            height={13}
            rx={3}
            fill="#090F20"
            fillOpacity={0.92}
            stroke={isTieSwitch ? (breaker.is_closed ? '#A855F7' : '#6B21A8') : '#334155'}
            strokeWidth={0.9}
          />
          <text
            y={2.4}
            textAnchor="middle"
            fill={isTieSwitch ? (breaker.is_closed ? '#E9D5FF' : '#C084FC') : '#CBD5E1'}
            fontSize="7.8"
            fontWeight={700}
            className="font-mono-num"
          >
            {showTag}
          </text>
        </g>
      )}
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/*  4. IEC 60617 Busbar Symbol + Structured Non-Overlapping Telemetry Card    */
/* -------------------------------------------------------------------------- */

export interface BusbarSymbolProps {
  x: number;
  y: number;
  bus: BusInfo;
  busRes?: BusResult;
  orientation: 'horizontal' | 'vertical';
  barLength: number;
  labelPos: CardinalPos;
  telemetryPos: CardinalPos;
  isSelected: boolean;
  isFaulted: boolean;
  onClick: () => void;
}

export function BusbarSymbol({
  x,
  y,
  bus,
  busRes,
  orientation,
  barLength,
  labelPos,
  telemetryPos,
  isSelected,
  isFaulted,
  onClick,
}: BusbarSymbolProps) {
  const energized = busRes?.energized ?? false;
  const vPu = busRes?.v_pu ?? 0;
  const vKv = busRes?.v_kv ?? 0;
  const angleDeg = busRes?.angle_deg ?? 0;
  const isHv = bus.v_base_kv >= 100;
  const color = isFaulted ? '#EF4444' : getVoltageColor(vPu, energized, isHv);
  const borderStatusColor = isFaulted ? '#EF4444' : getVoltageStatusBorder(vPu, energized);
  const isHoriz = orientation === 'horizontal';
  const halfLen = barLength / 2;
  const barThickness = 9;
  const halfThick = barThickness / 2;

  const sameSide = labelPos === telemetryPos;

  const computeOffset = (pos: CardinalPos, w: number, h: number, extraGap = 8) => {
    const edgeX = isHoriz ? halfLen : halfThick;
    const edgeY = isHoriz ? halfThick : halfLen;
    switch (pos) {
      case 'top':
        return { cx: 0, cy: -(edgeY + h / 2 + extraGap) };
      case 'bottom':
        return { cx: 0, cy: edgeY + h / 2 + extraGap };
      case 'left':
        return { cx: -(edgeX + w / 2 + extraGap), cy: 0 };
      case 'right':
        return { cx: edgeX + w / 2 + extraGap, cy: 0 };
    }
  };

  // Unified compact card when labelPos === telemetryPos, or split Header + Telemetry pills otherwise
  const unifiedW = 128;
  const unifiedH = 40;
  const unifiedOff = computeOffset(telemetryPos, unifiedW, unifiedH, 9);

  const labelW = 116;
  const labelH = 18;
  const labelOff = computeOffset(labelPos, labelW, labelH, 7);

  const teleW = 118;
  const teleH = 29;
  const teleOff = computeOffset(telemetryPos, teleW, teleH, 8);

  return (
    <g transform={`translate(${x}, ${y})`} className="cursor-pointer sld-interactive" onClick={onClick}>
      <title>
        {`Bus ${bus.bus_id} · ${bus.name} (${bus.v_base_kv} kV) | ${
          energized ? `${vKv.toFixed(2)} kV (${vPu.toFixed(4)} pu ∠${angleDeg.toFixed(2)}°)` : 'DE-ENERGIZED'
        }${bus.base_p_load_mw > 0 ? ` | Load: ${(busRes?.p_load_mw ?? bus.p_load_mw).toFixed(1)} MW` : ''}`}
      </title>

      {/* Transparent hit target over busbar */}
      <rect
        x={isHoriz ? -(halfLen + 6) : -14}
        y={isHoriz ? -14 : -(halfLen + 6)}
        width={isHoriz ? barLength + 12 : 28}
        height={isHoriz ? 28 : barLength + 12}
        fill="transparent"
      />

      {/* Energized glow strip */}
      {energized && (
        <rect
          x={isHoriz ? -(halfLen + 2) : -(halfThick + 3)}
          y={isHoriz ? -(halfThick + 3) : -(halfLen + 2)}
          width={isHoriz ? barLength + 4 : barThickness + 6}
          height={isHoriz ? barThickness + 6 : barLength + 4}
          rx={4}
          fill={color}
          fillOpacity={0.18}
          className="pointer-events-none"
        />
      )}

      {/* Selection halo */}
      {isSelected && (
        <rect
          x={isHoriz ? -(halfLen + 4) : -(halfThick + 4)}
          y={isHoriz ? -(halfThick + 4) : -(halfLen + 4)}
          width={isHoriz ? barLength + 8 : barThickness + 8}
          height={isHoriz ? barThickness + 8 : barLength + 8}
          rx={4}
          fill="none"
          stroke="#F8FAFC"
          strokeWidth={1.8}
          strokeDasharray="4 2"
          className="pointer-events-none"
        />
      )}

      {/* Fault pulse halo */}
      {isFaulted && (
        <rect
          x={isHoriz ? -(halfLen + 5) : -(halfThick + 5)}
          y={isHoriz ? -(halfThick + 5) : -(halfLen + 5)}
          width={isHoriz ? barLength + 10 : barThickness + 10}
          height={isHoriz ? barThickness + 10 : barLength + 10}
          rx={5}
          fill="none"
          stroke="#EF4444"
          strokeWidth={2}
          className="fault-pulse pointer-events-none"
        />
      )}

      {/* Thick IEC Busbar */}
      <rect
        x={isHoriz ? -halfLen : -halfThick}
        y={isHoriz ? -halfThick : -halfLen}
        width={isHoriz ? barLength : barThickness}
        height={isHoriz ? barThickness : barLength}
        rx={2.5}
        fill={color}
        stroke={isSelected ? '#FFFFFF' : '#020617'}
        strokeWidth={1.3}
      />

      {/* Specular center metallic sheen */}
      {energized && (
        <line
          x1={isHoriz ? -(halfLen - 4) : 0}
          y1={isHoriz ? -1.5 : -(halfLen - 4)}
          x2={isHoriz ? halfLen - 4 : 0}
          y2={isHoriz ? -1.5 : halfLen - 4}
          stroke="#FFFFFF"
          strokeOpacity={0.35}
          strokeWidth={1.2}
          strokeLinecap="round"
          className="pointer-events-none"
        />
      )}

      {/* Callout card(s) */}
      {sameSide ? (
        <g transform={`translate(${unifiedOff.cx}, ${unifiedOff.cy})`} className="pointer-events-none">
          <rect
            x={-unifiedW / 2}
            y={-unifiedH / 2}
            width={unifiedW}
            height={unifiedH}
            rx={4.5}
            fill="#0B1325"
            fillOpacity={0.94}
            stroke={isSelected ? '#F8FAFC' : borderStatusColor}
            strokeWidth={isSelected ? 1.4 : 1}
          />
          <rect
            x={-unifiedW / 2}
            y={-unifiedH / 2 + 3}
            width={3}
            height={unifiedH - 6}
            rx={1.5}
            fill={color}
          />
          <text
            x={-unifiedW / 2 + 8}
            y={-7}
            fill="#F8FAFC"
            fontSize="9.1"
            fontWeight={600}
          >
            B{bus.bus_id} · {bus.name}
          </text>
          <text
            x={-unifiedW / 2 + 8}
            y={4.5}
            fill={color}
            fontSize="8.6"
            fontWeight={700}
            className="font-mono-num"
          >
            {energized ? `${vKv.toFixed(1)} kV` : 'DEAD'}
          </text>
          <text
            x={unifiedW / 2 - 6}
            y={4.5}
            textAnchor="end"
            fill="#CBD5E1"
            fontSize="8.1"
            className="font-mono-num"
          >
            {energized ? `${vPu.toFixed(3)} pu` : '0.000 pu'}
          </text>
          <text
            x={-unifiedW / 2 + 8}
            y={15.8}
            fill="#94A3B8"
            fontSize="7.5"
            className="font-mono-num"
          >
            {energized ? `∠ ${angleDeg >= 0 ? '+' : ''}${angleDeg.toFixed(1)}°` : 'DE-ENERGIZED'}
          </text>
        </g>
      ) : (
        <>
          {/* Bus Title Tag at labelPos */}
          <g transform={`translate(${labelOff.cx}, ${labelOff.cy})`} className="pointer-events-none">
            <rect
              x={-labelW / 2}
              y={-labelH / 2}
              width={labelW}
              height={labelH}
              rx={3.5}
              fill="#0B1325"
              fillOpacity={0.92}
              stroke={isSelected ? '#F8FAFC' : '#334155'}
              strokeWidth={0.9}
            />
            <text
              y={3.2}
              textAnchor="middle"
              fill="#F8FAFC"
              fontSize="9.2"
              fontWeight={600}
            >
              B{bus.bus_id} · {bus.name}
            </text>
          </g>

          {/* Voltage / Angle Telemetry Card at telemetryPos */}
          <g transform={`translate(${teleOff.cx}, ${teleOff.cy})`} className="pointer-events-none">
            <rect
              x={-teleW / 2}
              y={-teleH / 2}
              width={teleW}
              height={teleH}
              rx={4}
              fill="#0B1325"
              fillOpacity={0.94}
              stroke={isSelected ? '#F8FAFC' : borderStatusColor}
              strokeWidth={1}
            />
            <rect
              x={-teleW / 2}
              y={-teleH / 2 + 3}
              width={2.8}
              height={teleH - 6}
              rx={1.4}
              fill={color}
            />
            <text
              x={-teleW / 2 + 8}
              y={-2}
              fill={color}
              fontSize="8.8"
              fontWeight={700}
              className="font-mono-num"
            >
              {energized ? `${vKv.toFixed(1)} kV` : 'DEAD'}
            </text>
            <text
              x={teleW / 2 - 5}
              y={-2}
              textAnchor="end"
              fill="#E2E8F0"
              fontSize="8.2"
              className="font-mono-num"
            >
              {energized ? `${vPu.toFixed(3)}pu` : '0.000'}
            </text>
            <text
              x={-teleW / 2 + 8}
              y={9.5}
              fill="#94A3B8"
              fontSize="7.8"
              className="font-mono-num"
            >
              {energized ? `∠ ${angleDeg >= 0 ? '+' : ''}${angleDeg.toFixed(1)}°` : 'OFFLINE'}
            </text>
          </g>
        </>
      )}
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/*  5. IEC 60617 Outward Load Feeder Symbol (Stub + Feeder CB + Arrow + Pill) */
/* -------------------------------------------------------------------------- */

export interface LoadFeederSymbolProps {
  x: number;
  y: number;
  busOrientation: 'horizontal' | 'vertical';
  barLength: number;
  dir: CardinalDir;
  bus: BusInfo;
  busRes?: BusResult;
  energized: boolean;
  feederBreaker?: BreakerInfo;
  feederIed?: SiprotecIED;
  showIeds: boolean;
  isBreakerSelected: boolean;
  onSelectBreaker: (e: React.MouseEvent) => void;
  onToggleBreaker: (e: React.MouseEvent) => void;
}

export function LoadFeederSymbol({
  x,
  y,
  busOrientation,
  barLength,
  dir,
  bus,
  busRes,
  energized,
  feederBreaker,
  feederIed,
  showIeds,
  isBreakerSelected,
  onSelectBreaker,
  onToggleBreaker,
}: LoadFeederSymbolProps) {
  const vx = dir === 'right' ? 1 : dir === 'left' ? -1 : 0;
  const vy = dir === 'down' ? 1 : dir === 'up' ? -1 : 0;
  const isHorizBus = busOrientation === 'horizontal';

  // Start exactly at the edge of the busbar in `dir`
  const startOffset =
    dir === 'left' || dir === 'right'
      ? isHorizBus
        ? barLength / 2
        : 5
      : isHorizBus
      ? 5
      : barLength / 2;

  const stubLen = 46;
  const sx = vx * startOffset;
  const sy = vy * startOffset;
  const ex = vx * (startOffset + stubLen);
  const ey = vy * (startOffset + stubLen);
  const cbX = vx * (startOffset + 22);
  const cbY = vy * (startOffset + 22);

  const isClosed = feederBreaker ? feederBreaker.is_closed : true;
  const active = energized && isClosed;
  const lineColor = active ? '#F59E0B' : '#475569';

  const pLoad = busRes?.p_load_mw ?? bus.p_load_mw;
  const qLoad = busRes?.q_load_mvar ?? bus.q_load_mvar;

  // Arrowhead polygon at (ex, ey) pointing in `dir`
  const arrowPoints = (() => {
    switch (dir) {
      case 'up':
        return `${ex - 5.5},${ey + 2} ${ex + 5.5},${ey + 2} ${ex},${ey - 9}`;
      case 'down':
        return `${ex - 5.5},${ey - 2} ${ex + 5.5},${ey - 2} ${ex},${ey + 9}`;
      case 'left':
        return `${ex + 2},${ey - 5.5} ${ex + 2},${ey + 5.5} ${ex - 9},${ey}`;
      case 'right':
        return `${ex - 2},${ey - 5.5} ${ex - 2},${ey + 5.5} ${ex + 9},${ey}`;
    }
  })();

  const pillW = 84;
  const pillH = 28;
  const pillPos = (() => {
    switch (dir) {
      case 'up':
        return { cx: ex, cy: ey - 9 - pillH / 2 - 4 };
      case 'down':
        return { cx: ex, cy: ey + 9 + pillH / 2 + 4 };
      case 'left':
        return { cx: ex - 9 - pillW / 2 - 5, cy: ey };
      case 'right':
        return { cx: ex + 9 + pillW / 2 + 5, cy: ey };
    }
  })();

  // Place compact feeder IED badge cleanly clear of both busbar and load pill
  const iedPos =
    dir === 'up' || dir === 'down'
      ? { cx: cbX + 42, cy: cbY }
      : { cx: cbX + vx * 12, cy: cbY + 23 };

  return (
    <g transform={`translate(${x}, ${y})`}>
      {/* Feeder stub */}
      <line
        x1={sx}
        y1={sy}
        x2={ex}
        y2={ey}
        stroke={lineColor}
        strokeWidth={2.2}
        strokeDasharray={!isClosed ? '4 3' : undefined}
        className="pointer-events-none"
      />

      {/* Outward IEC load arrow */}
      <polygon points={arrowPoints} fill={lineColor} className="pointer-events-none" />

      {/* Inline Feeder Circuit Breaker */}
      {feederBreaker && (
        <CircuitBreakerSymbol
          x={cbX}
          y={cbY}
          breaker={feederBreaker}
          orientation={dir === 'left' || dir === 'right' ? 'horizontal' : 'vertical'}
          isSelected={isBreakerSelected}
          compact
          onSelect={onSelectBreaker}
          onToggle={onToggleBreaker}
        />
      )}

      {/* Optional SIPROTEC 5 7SJ85 feeder IED tag */}
      {showIeds && feederIed && (
        <IedBadgeSymbol x={iedPos.cx} y={iedPos.cy} ied={feederIed} compact />
      )}

      {/* Load P / Q Telemetry Pill */}
      <g transform={`translate(${pillPos.cx}, ${pillPos.cy})`} className="pointer-events-none">
        <rect
          x={-pillW / 2}
          y={-pillH / 2}
          width={pillW}
          height={pillH}
          rx={4}
          fill="#0B1325"
          fillOpacity={0.94}
          stroke={active ? '#78350F' : '#334155'}
          strokeWidth={0.9}
        />
        <rect
          x={-pillW / 2}
          y={-pillH / 2 + 3}
          width={2.6}
          height={pillH - 6}
          rx={1.3}
          fill={lineColor}
        />
        <text
          x={-pillW / 2 + 8}
          y={-1.8}
          fill={active ? '#FBBF24' : '#64748B'}
          fontSize="8.8"
          fontWeight={700}
          className="font-mono-num"
        >
          {active ? `${pLoad.toFixed(1)} MW` : 'OPEN'}
        </text>
        <text
          x={-pillW / 2 + 8}
          y={9.2}
          fill={active ? '#94A3B8' : '#475569'}
          fontSize="7.8"
          className="font-mono-num"
        >
          {active ? `${qLoad.toFixed(1)} Mvar` : `${bus.base_p_load_mw.toFixed(0)} MW shed`}
        </text>
      </g>
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/*  6. Directional Power Flow Arrowhead Symbol                                */
/* -------------------------------------------------------------------------- */

export interface FlowArrowSymbolProps {
  x: number;
  y: number;
  angleDeg: number;
  reversed?: boolean;
  color: string;
  size?: number;
}

export function FlowArrowSymbol({
  x,
  y,
  angleDeg,
  reversed = false,
  color,
  size = 1,
}: FlowArrowSymbolProps) {
  const effectiveAngle = reversed ? angleDeg + 180 : angleDeg;
  return (
    <g
      transform={`translate(${x}, ${y}) rotate(${effectiveAngle}) scale(${size})`}
      className="pointer-events-none"
    >
      <path
        d="M -5.5 -4.2 L 6.5 0 L -5.5 4.2 L -2.8 0 Z"
        fill={color}
        stroke="#020617"
        strokeWidth={1}
        strokeLinejoin="round"
      />
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/*  7. SIPROTEC 5 IED Badge Symbol (Model Tag + Live Status LED)              */
/* -------------------------------------------------------------------------- */

export interface IedBadgeSymbolProps {
  x: number;
  y: number;
  ied: SiprotecIED;
  compact?: boolean;
  onClick?: (e: React.MouseEvent) => void;
}

export function IedBadgeSymbol({ x, y, ied, compact = false, onClick }: IedBadgeSymbolProps) {
  const isTrip = Boolean(ied.leds.trip || ied.leds.bf_trip || ied.leds.error);
  const isLockout = Boolean(ied.leds.lockout_86);
  const isPickup = Boolean(ied.leds.pickup);
  const isRun = Boolean(ied.leds.run);

  const ledColor = isTrip
    ? '#EF4444'
    : isLockout || isPickup
    ? '#F59E0B'
    : isRun
    ? '#22C55E'
    : '#475569';

  const borderColor = isTrip ? '#EF4444' : isLockout ? '#F59E0B' : '#334155';
  const textColor = isTrip ? '#FCA5A5' : isLockout ? '#FDE68A' : '#93C5FD';
  const w = compact ? 48 : 54;
  const h = compact ? 15 : 17;

  return (
    <g
      transform={`translate(${x}, ${y})`}
      className={onClick ? 'cursor-pointer' : 'pointer-events-none'}
      onClick={onClick}
    >
      <title>
        {`${ied.ied_id} · SIPROTEC 5 ${ied.model} (${ied.role}) | ${ied.bay_name} | ${ied.functions.join(', ')}${
          ied.last_trip_reason ? ` | Last Trip: ${ied.last_trip_reason}` : ''
        }`}
      </title>
      <rect
        x={-w / 2}
        y={-h / 2}
        width={w}
        height={h}
        rx={3}
        fill="#080F20"
        fillOpacity={0.94}
        stroke={borderColor}
        strokeWidth={isTrip || isLockout ? 1.25 : 0.85}
      />
      {/* Mini status LED */}
      <circle
        cx={-w / 2 + 7}
        cy={0}
        r={2.8}
        fill={ledColor}
        className={isTrip ? 'fault-pulse' : undefined}
      />
      {(isTrip || isLockout) && (
        <circle
          cx={-w / 2 + 7}
          cy={0}
          r={5}
          fill="none"
          stroke={ledColor}
          strokeOpacity={0.45}
          strokeWidth={1}
        />
      )}
      <text
        x={3.5}
        y={compact ? 2.6 : 3}
        textAnchor="middle"
        fill={textColor}
        fontSize={compact ? 7.4 : 8.2}
        fontWeight={700}
        className="font-mono-num"
      >
        {ied.model}
      </text>
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/*  8. Active Fault Lightning Marker Symbol                                   */
/* -------------------------------------------------------------------------- */

export interface FaultMarkerSymbolProps {
  x: number;
  y: number;
  fault: ActiveFault;
  compact?: boolean;
  calloutPos?: 'bottom' | 'top' | 'right';
}

export function FaultMarkerSymbol({
  x,
  y,
  fault,
  compact = false,
  calloutPos = 'bottom',
}: FaultMarkerSymbolProps) {
  const r = compact ? 9.5 : 12;
  const calloutOffset =
    calloutPos === 'top'
      ? { dx: 0, dy: -(r + 10) }
      : calloutPos === 'right'
      ? { dx: r + 34, dy: 0 }
      : { dx: 0, dy: r + 10 };

  return (
    <g transform={`translate(${x}, ${y})`} className="pointer-events-none">
      <title>
        {`ACTIVE FAULT: ${fault.fault_type} on ${fault.target_type} ${fault.target_id} | Ik'' = ${fault.fault_current_ka.toFixed(2)} kA | Rf = ${fault.rf_ohm} Ω`}
      </title>
      {/* Expanding ripple ring */}
      <circle
        r={r + 5}
        fill="none"
        stroke="#EF4444"
        strokeWidth={1.6}
        className="fault-ripple"
      />
      {/* Core crimson badge */}
      <circle
        r={r}
        fill="#450A0A"
        fillOpacity={0.92}
        stroke="#EF4444"
        strokeWidth={1.8}
        className="fault-pulse"
      />
      {/* High-contrast lightning bolt arc */}
      <path
        d={
          compact
            ? 'M 1.8 -5.8 L -3.4 0.6 L 0 0.6 L -1.8 5.8 L 3.4 -0.6 L 0 -0.6 Z'
            : 'M 2.2 -7.5 L -4.2 0.8 L 0 0.8 L -2.2 7.5 L 4.2 -0.8 L 0 -0.8 Z'
        }
        fill="#FEF08A"
        stroke="#F97316"
        strokeWidth={0.4}
      />
      {/* Fault Ik'' mini callout */}
      <g transform={`translate(${calloutOffset.dx}, ${calloutOffset.dy})`}>
        <rect
          x={-31}
          y={-6.5}
          width={62}
          height={13}
          rx={3}
          fill="#450A0A"
          fillOpacity={0.95}
          stroke="#EF4444"
          strokeWidth={0.9}
        />
        <text
          y={2.4}
          textAnchor="middle"
          fill="#FECACA"
          fontSize="7.4"
          fontWeight={700}
          className="font-mono-num"
        >
          {fault.fault_type} {fault.fault_current_ka.toFixed(1)}kA
        </text>
      </g>
    </g>
  );
}

/* -------------------------------------------------------------------------- */
/*  9. IEEE 33-Bus HV/MV Source Substation Incomer & Compact Radial Node      */
/* -------------------------------------------------------------------------- */

export interface DistributionSourceSymbolProps {
  x: number;
  y: number;
  bus: BusInfo;
  busRes?: BusResult;
  isSelected: boolean;
  isFaulted: boolean;
  labelPos?: CardinalPos;
  onClick: () => void;
}

export function DistributionSourceSymbol({
  x,
  y,
  bus,
  busRes,
  isSelected,
  isFaulted,
  labelPos = 'bottom',
  onClick,
}: DistributionSourceSymbolProps) {
  const energized = busRes?.energized ?? true;
  const vPu = busRes?.v_pu ?? 1.0;
  const pGen = busRes?.p_gen_mw ?? 0;
  const mainColor = isFaulted ? '#EF4444' : energized ? '#38BDF8' : '#475569';
  const pillY = labelPos === 'top' ? -44 : 42;

  return (
    <g transform={`translate(${x}, ${y})`} className="cursor-pointer sld-interactive" onClick={onClick}>
      <title>
        {`Bus 1 · SUB-1 HV/MV Source Substation (${bus.v_base_kv} kV) | V=${vPu.toFixed(4)} pu | Infeed=${pGen.toFixed(3)} MW`}
      </title>

      {/* Outer substation bay frame */}
      <rect
        x={-22}
        y={-22}
        width={44}
        height={44}
        rx={7}
        fill="#071022"
        stroke={isSelected ? '#F8FAFC' : mainColor}
        strokeWidth={isSelected ? 2.4 : 2}
      />

      {/* Compact HV/MV transformer twin rings inside */}
      <circle cx={-6} cy={0} r={9} fill="none" stroke="#38BDF8" strokeWidth={1.8} />
      <circle cx={6} cy={0} r={9} fill="none" stroke="#22C55E" strokeWidth={1.8} />
      <text y={-12} textAnchor="middle" fill="#94A3B8" fontSize="6.5" fontWeight={700} className="font-mono-num">
        HV/MV
      </text>
      <text y={17} textAnchor="middle" fill="#E2E8F0" fontSize="7.2" fontWeight={700} className="font-mono-num">
        B1
      </text>

      {isFaulted && (
        <rect
          x={-26}
          y={-26}
          width={52}
          height={52}
          rx={9}
          fill="none"
          stroke="#EF4444"
          strokeWidth={2}
          className="fault-pulse pointer-events-none"
        />
      )}

      {/* Telemetry pill */}
      <g transform={`translate(0, ${pillY})`} className="pointer-events-none">
        <rect
          x={-48}
          y={-15}
          width={96}
          height={30}
          rx={4}
          fill="#0B1325"
          fillOpacity={0.94}
          stroke="#334155"
          strokeWidth={0.9}
        />
        <text y={-3} textAnchor="middle" fill="#F8FAFC" fontSize="8.5" fontWeight={700}>
          SUB-1 ({bus.v_base_kv}kV)
        </text>
        <text y={8.5} textAnchor="middle" fill="#38BDF8" fontSize="8" fontWeight={600} className="font-mono-num">
          {vPu.toFixed(3)} pu · {pGen.toFixed(2)}MW
        </text>
      </g>
    </g>
  );
}

export interface RadialBusNodeProps {
  x: number;
  y: number;
  bus: BusInfo;
  busRes?: BusResult;
  labelPos: CardinalPos;
  isSelected: boolean;
  isFaulted: boolean;
  onClick: () => void;
}

export function RadialBusNode({
  x,
  y,
  bus,
  busRes,
  labelPos,
  isSelected,
  isFaulted,
  onClick,
}: RadialBusNodeProps) {
  const energized = busRes?.energized ?? false;
  const vPu = busRes?.v_pu ?? 0;
  const color = isFaulted ? '#EF4444' : getVoltageColor(vPu, energized, false);
  const pKw = Math.round((busRes?.p_load_mw ?? bus.p_load_mw) * 1000);

  const vOffset = (() => {
    switch (labelPos) {
      case 'top':
        return { dx: 0, dy: -20 };
      case 'bottom':
        return { dx: 0, dy: 21 };
      case 'left':
        return { dx: -30, dy: 0 };
      case 'right':
        return { dx: 30, dy: 0 };
    }
  })();

  return (
    <g transform={`translate(${x}, ${y})`} className="cursor-pointer sld-interactive" onClick={onClick}>
      <title>
        {`Bus ${bus.bus_id} (${bus.v_base_kv} kV) | ${
          energized ? `${vPu.toFixed(4)} pu (${(busRes?.v_kv ?? 0).toFixed(2)} kV)` : 'DE-ENERGIZED'
        } | Load: ${pKw} kW`}
      </title>

      {/* Hit area */}
      <circle r={16} fill="transparent" />

      {/* Subtle energized voltage heatmap halo */}
      {energized && (
        <circle r={15} fill={color} fillOpacity={vPu < 0.92 ? 0.22 : 0.12} className="pointer-events-none" />
      )}

      {/* Selection ring */}
      {isSelected && (
        <circle
          r={15.5}
          fill="none"
          stroke="#F8FAFC"
          strokeWidth={1.8}
          strokeDasharray="3 2"
          className="pointer-events-none"
        />
      )}

      {/* Fault halo */}
      {isFaulted && (
        <circle r={18} fill="none" stroke="#EF4444" strokeWidth={2} className="fault-pulse pointer-events-none" />
      )}

      {/* Crisp radial bus node */}
      <circle
        r={11.5}
        fill={isFaulted ? '#7F1D1D' : '#081022'}
        stroke={isSelected ? '#FFFFFF' : color}
        strokeWidth={isSelected ? 2.6 : 2.1}
      />

      <text
        y={3.2}
        textAnchor="middle"
        fill={energized ? '#F8FAFC' : '#64748B'}
        fontSize="8.6"
        fontWeight={700}
        className="font-mono-num pointer-events-none"
      >
        {bus.bus_id}
      </text>

      {/* Compact voltage readout pill */}
      <g transform={`translate(${vOffset.dx}, ${vOffset.dy})`} className="pointer-events-none">
        <rect
          x={-18}
          y={-6.5}
          width={36}
          height={13}
          rx={2.5}
          fill="#060D1E"
          fillOpacity={0.9}
          stroke={vPu < 0.92 && energized ? '#991B1B' : '#1E293B'}
          strokeWidth={0.8}
        />
        <text
          y={2.5}
          textAnchor="middle"
          fill={color}
          fontSize="7.6"
          fontWeight={600}
          className="font-mono-num"
        >
          {energized ? vPu.toFixed(3) : 'OFF'}
        </text>
      </g>
    </g>
  );
}
