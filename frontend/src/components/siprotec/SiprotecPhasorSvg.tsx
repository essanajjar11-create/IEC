import type { IedPhasor, SiprotecTelemetry } from '../../types/scada';

export interface SiprotecPhasorSvgProps {
  telemetry: SiprotecTelemetry | null;
  secondaryMode?: boolean;
}

const DEFAULT_PHASORS: SiprotecTelemetry['phasors'] = {
  va: { mag: 127.0, angle_deg: 0 },
  vb: { mag: 127.0, angle_deg: -120 },
  vc: { mag: 127.0, angle_deg: 120 },
  ia: { mag: 220.0, angle_deg: -18 },
  ib: { mag: 220.0, angle_deg: -138 },
  ic: { mag: 220.0, angle_deg: 102 },
};

function polarToXY(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy - r * Math.sin(rad),
  };
}

function fmt(v: number | undefined | null, digits = 1): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '0.0';
  return v.toFixed(digits);
}

export function SiprotecPhasorSvg({ telemetry, secondaryMode = false }: SiprotecPhasorSvgProps) {
  const phasors = telemetry?.phasors ?? DEFAULT_PHASORS;
  const sym = telemetry?.symmetrical;

  const vList: Array<{ key: 'va' | 'vb' | 'vc'; label: string; color: string; p: IedPhasor }> = [
    { key: 'va', label: 'Va', color: '#38BDF8', p: phasors.va ?? DEFAULT_PHASORS.va },
    { key: 'vb', label: 'Vb', color: '#7DD3FC', p: phasors.vb ?? DEFAULT_PHASORS.vb },
    { key: 'vc', label: 'Vc', color: '#BAE6FD', p: phasors.vc ?? DEFAULT_PHASORS.vc },
  ];

  const iList: Array<{ key: 'ia' | 'ib' | 'ic'; label: string; color: string; p: IedPhasor }> = [
    { key: 'ia', label: 'Ia', color: '#F59E0B', p: phasors.ia ?? DEFAULT_PHASORS.ia },
    { key: 'ib', label: 'Ib', color: '#FBBF24', p: phasors.ib ?? DEFAULT_PHASORS.ib },
    { key: 'ic', label: 'Ic', color: '#FDE68A', p: phasors.ic ?? DEFAULT_PHASORS.ic },
  ];

  const vMax = Math.max(0.001, ...vList.map((v) => Math.abs(v.p.mag || 0)));
  const iMax = Math.max(0.001, ...iList.map((i) => Math.abs(i.p.mag || 0)));

  const cx = 86;
  const cy = 78;
  const rOuter = 58;
  const rInner = 37;

  return (
    <div className="flex h-full w-full items-center gap-2 font-mono-num">
      <svg
        viewBox="0 0 172 156"
        className="h-[154px] w-[172px] shrink-0 select-none"
        role="img"
        aria-label="SIPROTEC 5 3-Phase Phasor Diagram"
      >
        <defs>
          <marker id="sip-arr-v" viewBox="0 0 8 8" refX="6.5" refY="4" markerWidth="5" markerHeight="5" orient="auto">
            <path d="M 0 1 L 7 4 L 0 7 z" fill="#38BDF8" />
          </marker>
          <marker id="sip-arr-i" viewBox="0 0 8 8" refX="6.5" refY="4" markerWidth="5" markerHeight="5" orient="auto">
            <path d="M 0 1 L 7 4 L 0 7 z" fill="#F59E0B" />
          </marker>
        </defs>

        {/* Polar grid circles */}
        <circle cx={cx} cy={cy} r={rOuter} fill="#061421" stroke="#1E4663" strokeWidth="1" />
        <circle cx={cx} cy={cy} r={rInner} fill="none" stroke="#16354B" strokeWidth="0.8" strokeDasharray="2.5 2.5" />
        <circle cx={cx} cy={cy} r={18} fill="none" stroke="#10293B" strokeWidth="0.7" />

        {/* Crosshair & 30-deg ticks */}
        <line x1={cx - rOuter - 4} y1={cy} x2={cx + rOuter + 4} y2={cy} stroke="#1B425E" strokeWidth="0.8" />
        <line x1={cx} y1={cy - rOuter - 4} x2={cx} y2={cy + rOuter + 4} stroke="#1B425E" strokeWidth="0.8" />
        {[30, 60, 120, 150, 210, 240, 300, 330].map((deg) => {
          const p1 = polarToXY(cx, cy, rOuter - 3, deg);
          const p2 = polarToXY(cx, cy, rOuter, deg);
          return <line key={deg} x1={p1.x} y1={p1.y} x2={p2.x} y2={p2.y} stroke="#285C80" strokeWidth="0.8" />;
        })}

        {/* Angle labels */}
        <text x={cx + rOuter + 6} y={cy + 3} fill="#67B7DC" fontSize="7.5" fontFamily="monospace">0°</text>
        <text x={cx - 8} y={cy - rOuter - 6} fill="#67B7DC" fontSize="7.5" fontFamily="monospace">90°</text>
        <text x={cx - rOuter - 22} y={cy + 3} fill="#67B7DC" fontSize="7.5" fontFamily="monospace">180°</text>
        <text x={cx - 10} y={cy + rOuter + 11} fill="#67B7DC" fontSize="7.5" fontFamily="monospace">270°</text>

        {/* Voltage phasors */}
        {vList.map((v) => {
          const ratio = Math.min(1, Math.max(0.15, Math.abs(v.p.mag || 0) / vMax));
          const len = (v.p.mag || 0) < 0.01 ? 0 : ratio * (rOuter - 4);
          const tip = polarToXY(cx, cy, len, v.p.angle_deg || 0);
          const lbl = polarToXY(cx, cy, Math.min(rOuter + 10, len + 10), v.p.angle_deg || 0);
          if (len <= 0) return null;
          return (
            <g key={v.key}>
              <line
                x1={cx}
                y1={cy}
                x2={tip.x}
                y2={tip.y}
                stroke={v.color}
                strokeWidth="1.7"
                markerEnd="url(#sip-arr-v)"
              />
              <text
                x={lbl.x - 5}
                y={lbl.y + 2.5}
                fill={v.color}
                fontSize="7.5"
                fontWeight="700"
                fontFamily="monospace"
              >
                {v.label}
              </text>
            </g>
          );
        })}

        {/* Current phasors */}
        {iList.map((c) => {
          const ratio = Math.min(1, Math.max(0.18, Math.abs(c.p.mag || 0) / iMax));
          const len = (c.p.mag || 0) < 0.01 ? 0 : ratio * rInner;
          const tip = polarToXY(cx, cy, len, c.p.angle_deg || 0);
          const lbl = polarToXY(cx, cy, len + 9, c.p.angle_deg || 0);
          if (len <= 0) return null;
          return (
            <g key={c.key}>
              <line
                x1={cx}
                y1={cy}
                x2={tip.x}
                y2={tip.y}
                stroke={c.color}
                strokeWidth="1.4"
                strokeDasharray="3 1.5"
                markerEnd="url(#sip-arr-i)"
              />
              <text
                x={lbl.x - 4}
                y={lbl.y + 2.5}
                fill={c.color}
                fontSize="7"
                fontWeight="700"
                fontFamily="monospace"
              >
                {c.label}
              </text>
            </g>
          );
        })}

        <circle cx={cx} cy={cy} r="2.2" fill="#E0F2FE" />
      </svg>

      {/* Symmetrical Components & Vector Table */}
      <div className="flex flex-1 flex-col justify-between gap-1 text-[9.5px] leading-tight text-sky-100">
        <div className="rounded border border-cyan-800/70 bg-[#061826]/90 px-1.5 py-1">
          <div className="mb-0.5 flex items-center justify-between text-[8.5px] font-bold uppercase tracking-wider text-cyan-300">
            <span>V Phasors ({secondaryMode ? 'V' : 'kV'})</span>
            <span className="text-sky-400">ANG</span>
          </div>
          {vList.map((v) => {
            const val = secondaryMode
              ? telemetry?.secondary?.[(`${v.key}_v` as 'va_v' | 'vb_v' | 'vc_v')] ?? v.p.mag
              : v.p.mag;
            return (
              <div key={v.key} className="flex items-center justify-between">
                <span className="text-sky-300">{v.label}</span>
                <span>
                  {fmt(val, 1)} <span className="text-cyan-400">{fmt(v.p.angle_deg, 0)}°</span>
                </span>
              </div>
            );
          })}
        </div>

        <div className="rounded border border-amber-700/60 bg-[#061826]/90 px-1.5 py-1">
          <div className="mb-0.5 flex items-center justify-between text-[8.5px] font-bold uppercase tracking-wider text-amber-300">
            <span>I Phasors (A)</span>
            <span className="text-amber-400">ANG</span>
          </div>
          {iList.map((c) => {
            const val = secondaryMode
              ? telemetry?.secondary?.[(`${c.key}_a` as 'ia_a' | 'ib_a' | 'ic_a')] ?? c.p.mag
              : c.p.mag;
            return (
              <div key={c.key} className="flex items-center justify-between">
                <span className="text-amber-300">{c.label}</span>
                <span>
                  {fmt(val, secondaryMode ? 2 : 1)}{' '}
                  <span className="text-amber-400">{fmt(c.p.angle_deg, 0)}°</span>
                </span>
              </div>
            );
          })}
        </div>

        <div className="rounded border border-cyan-800/60 bg-[#04121d] px-1.5 py-1 text-[8.5px]">
          <div className="flex justify-between text-cyan-200">
            <span>V1:{fmt(sym?.v1_kv, 1)}kV</span>
            <span>V2:{fmt(sym?.v2_kv, 2)}</span>
            <span>V0:{fmt(sym?.v0_kv, 2)}</span>
          </div>
          <div className="flex justify-between text-amber-200">
            <span>I1:{fmt(sym?.i1_a, 0)}A</span>
            <span>I2:{fmt(sym?.i2_a, 1)}</span>
            <span>I0:{fmt(sym?.i0_a, 1)}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
