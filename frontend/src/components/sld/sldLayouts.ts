/**
 * Authoritative IEC 60617 Single-Line Diagram (SLD) topology layouts & orthogonal routing
 * for the IEEE 9-Bus (220 kV HV transmission ring) and IEEE 33-Bus (12.66 kV radial + FLISR)
 * benchmark grids.
 *
 * Coordinate guarantees:
 *  - Every conductor uses strictly orthogonal (horizontal/vertical) waypoints ordered
 *    from `from_bus` -> `to_bus` so SVG dash animation and `arrowAngleDeg` stay aligned
 *    with active-power sign (`p_from_mw >= 0` forward, `< 0` reversed +180°).
 *  - All busbars, telemetry cards, load feeders, transformers, circuit breakers,
 *    SIPROTEC 5 IED badges, and power-flow pills are collision-verified with clear margins.
 */

export interface Point {
  x: number;
  y: number;
}

export interface BusLayout {
  x: number;
  y: number;
  orientation: 'horizontal' | 'vertical';
  barLength: number;
  labelPos: 'top' | 'bottom' | 'left' | 'right';
  telemetryPos: 'top' | 'bottom' | 'left' | 'right';
  loadDir?: 'up' | 'down' | 'left' | 'right';
  genDir?: 'up' | 'down' | 'left' | 'right';
}

export interface BranchLayout {
  points: Point[];
  breakerPos: Point;
  breakerOrientation: 'horizontal' | 'vertical';
  labelPos: Point;
  transformerPos?: Point;
  transformerAngle?: number;
  iedTagPos?: Point;
  arrowPos: Point;
  arrowAngleDeg: number;
}

export interface SubstationZone {
  name: string;
  x: number;
  y: number;
  w: number;
  h: number;
  voltageLabel: string;
}

export interface NetworkSldLayout {
  width: number;
  height: number;
  buses: Record<number, BusLayout>;
  branches: Record<string, BranchLayout>;
  substations?: Array<{
    name: string;
    x: number;
    y: number;
    w: number;
    h: number;
    voltageLabel: string;
  }>;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Number(n.toFixed(2)));
}

/**
 * Convert a polyline of orthogonal waypoints into a crisp SVG path string
 * using quadratic Bezier rounded corners (`M ... L ... Q ...`).
 */
export function buildOrthogonalSvgPath(points: Point[], cornerRadius = 10): string {
  if (points.length === 0) return '';
  if (points.length === 1) return `M ${fmt(points[0].x)} ${fmt(points[0].y)}`;
  if (points.length === 2 || cornerRadius <= 0) {
    return points
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${fmt(p.x)} ${fmt(p.y)}`)
      .join(' ');
  }

  const cmds: string[] = [`M ${fmt(points[0].x)} ${fmt(points[0].y)}`];

  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const next = points[i + 1];

    const dx1 = curr.x - prev.x;
    const dy1 = curr.y - prev.y;
    const len1 = Math.hypot(dx1, dy1);

    const dx2 = next.x - curr.x;
    const dy2 = next.y - curr.y;
    const len2 = Math.hypot(dx2, dy2);

    if (len1 < 1e-6 || len2 < 1e-6) {
      continue;
    }

    const ux1 = dx1 / len1;
    const uy1 = dy1 / len1;
    const ux2 = dx2 / len2;
    const uy2 = dy2 / len2;

    // Collinear segments need no arc
    if (Math.abs(ux1 * uy2 - uy1 * ux2) < 1e-6) {
      cmds.push(`L ${fmt(curr.x)} ${fmt(curr.y)}`);
      continue;
    }

    const r = Math.min(cornerRadius, len1 / 2, len2 / 2);
    const sx = curr.x - ux1 * r;
    const sy = curr.y - uy1 * r;
    const ex = curr.x + ux2 * r;
    const ey = curr.y + uy2 * r;

    cmds.push(`L ${fmt(sx)} ${fmt(sy)} Q ${fmt(curr.x)} ${fmt(curr.y)} ${fmt(ex)} ${fmt(ey)}`);
  }

  const last = points[points.length - 1];
  cmds.push(`L ${fmt(last.x)} ${fmt(last.y)}`);
  return cmds.join(' ');
}

/* ============================================================================
 * 1. IEEE 9-BUS (WSCC / IEC 220 kV, 50 Hz) — 1200 x 680 Symmetrical Ring
 * ============================================================================ */

const IEEE9_LAYOUT: NetworkSldLayout = {
  width: 1200,
  height: 680,
  substations: [
    {
      name: 'GEN-3 BAY',
      x: 16,
      y: 118,
      w: 140,
      h: 138,
      voltageLabel: '11.0 kV',
    },
    {
      name: 'GEN-2 BAY',
      x: 1044,
      y: 118,
      w: 140,
      h: 138,
      voltageLabel: '18.0 kV',
    },
    {
      name: '220 kV HV TRANSMISSION RING',
      x: 214,
      y: 86,
      w: 772,
      h: 438,
      voltageLabel: '220 kV · 50 Hz',
    },
    {
      name: 'GEN-1 SLACK BAY',
      x: 560,
      y: 590,
      w: 214,
      h: 76,
      voltageLabel: '15.75 kV',
    },
  ],
  buses: {
    // Generators (radial outward step-up via T1, T2, T3)
    1: {
      x: 600,
      y: 624,
      orientation: 'horizontal',
      barLength: 44,
      labelPos: 'right',
      telemetryPos: 'right',
      genDir: 'up',
    },
    2: {
      x: 1112,
      y: 166,
      orientation: 'horizontal',
      barLength: 44,
      labelPos: 'bottom',
      telemetryPos: 'bottom',
      genDir: 'left',
    },
    3: {
      x: 88,
      y: 166,
      orientation: 'horizontal',
      barLength: 44,
      labelPos: 'bottom',
      telemetryPos: 'bottom',
      genDir: 'right',
    },
    // 220 kV HV Transmission Ring (symmetrical around x = 600)
    4: {
      x: 600,
      y: 456,
      orientation: 'horizontal',
      barLength: 88,
      labelPos: 'top',
      telemetryPos: 'top',
    },
    5: {
      x: 852,
      y: 336,
      orientation: 'vertical',
      barLength: 72,
      labelPos: 'left',
      telemetryPos: 'left',
      loadDir: 'right',
    },
    6: {
      x: 348,
      y: 336,
      orientation: 'vertical',
      barLength: 72,
      labelPos: 'right',
      telemetryPos: 'right',
      loadDir: 'left',
    },
    7: {
      x: 852,
      y: 166,
      orientation: 'horizontal',
      barLength: 72,
      labelPos: 'top',
      telemetryPos: 'top',
    },
    8: {
      x: 600,
      y: 166,
      orientation: 'horizontal',
      barLength: 76,
      labelPos: 'bottom',
      telemetryPos: 'bottom',
      loadDir: 'up',
    },
    9: {
      x: 348,
      y: 166,
      orientation: 'horizontal',
      barLength: 72,
      labelPos: 'top',
      telemetryPos: 'top',
    },
  },
  branches: {
    // Step-up Transformers (LV generator -> HV ring busbar)
    T1: {
      points: [
        { x: 600, y: 624 },
        { x: 600, y: 456 },
      ],
      transformerPos: { x: 600, y: 562 },
      transformerAngle: -90,
      breakerPos: { x: 600, y: 496 },
      breakerOrientation: 'vertical',
      arrowPos: { x: 600, y: 526 },
      arrowAngleDeg: -90,
      iedTagPos: { x: 542, y: 498 },
      labelPos: { x: 524, y: 562 },
    },
    T2: {
      points: [
        { x: 1112, y: 166 },
        { x: 852, y: 166 },
      ],
      transformerPos: { x: 1026, y: 166 },
      transformerAngle: 180,
      breakerPos: { x: 948, y: 166 },
      breakerOrientation: 'horizontal',
      arrowPos: { x: 987, y: 166 },
      arrowAngleDeg: 180,
      iedTagPos: { x: 952, y: 130 },
      labelPos: { x: 982, y: 206 },
    },
    T3: {
      points: [
        { x: 88, y: 166 },
        { x: 348, y: 166 },
      ],
      transformerPos: { x: 174, y: 166 },
      transformerAngle: 0,
      breakerPos: { x: 252, y: 166 },
      breakerOrientation: 'horizontal',
      arrowPos: { x: 213, y: 166 },
      arrowAngleDeg: 0,
      iedTagPos: { x: 248, y: 130 },
      labelPos: { x: 218, y: 206 },
    },
    // 220 kV Overhead Transmission Lines (strict orthogonal routing)
    'L4-5': {
      points: [
        { x: 600, y: 456 },
        { x: 852, y: 456 },
        { x: 852, y: 336 },
      ],
      breakerPos: { x: 736, y: 456 },
      breakerOrientation: 'horizontal',
      arrowPos: { x: 798, y: 456 },
      arrowAngleDeg: 0,
      iedTagPos: { x: 736, y: 424 },
      labelPos: { x: 756, y: 494 },
    },
    'L4-6': {
      points: [
        { x: 600, y: 456 },
        { x: 348, y: 456 },
        { x: 348, y: 336 },
      ],
      breakerPos: { x: 464, y: 456 },
      breakerOrientation: 'horizontal',
      arrowPos: { x: 402, y: 456 },
      arrowAngleDeg: 180,
      iedTagPos: { x: 464, y: 424 },
      labelPos: { x: 444, y: 494 },
    },
    'L5-7': {
      points: [
        { x: 852, y: 336 },
        { x: 852, y: 166 },
      ],
      breakerPos: { x: 852, y: 248 },
      breakerOrientation: 'vertical',
      arrowPos: { x: 852, y: 206 },
      arrowAngleDeg: -90,
      iedTagPos: { x: 798, y: 250 },
      labelPos: { x: 926, y: 252 },
    },
    'L6-9': {
      points: [
        { x: 348, y: 336 },
        { x: 348, y: 166 },
      ],
      breakerPos: { x: 348, y: 248 },
      breakerOrientation: 'vertical',
      arrowPos: { x: 348, y: 206 },
      arrowAngleDeg: -90,
      iedTagPos: { x: 402, y: 250 },
      labelPos: { x: 274, y: 252 },
    },
    'L7-8': {
      points: [
        { x: 852, y: 166 },
        { x: 600, y: 166 },
      ],
      breakerPos: { x: 712, y: 166 },
      breakerOrientation: 'horizontal',
      arrowPos: { x: 770, y: 166 },
      arrowAngleDeg: 180,
      iedTagPos: { x: 726, y: 130 },
      labelPos: { x: 736, y: 206 },
    },
    'L8-9': {
      points: [
        { x: 600, y: 166 },
        { x: 348, y: 166 },
      ],
      breakerPos: { x: 488, y: 166 },
      breakerOrientation: 'horizontal',
      arrowPos: { x: 430, y: 166 },
      arrowAngleDeg: 180,
      iedTagPos: { x: 474, y: 130 },
      labelPos: { x: 464, y: 206 },
    },
  },
};

/* ============================================================================
 * 2. IEEE 33-BUS (Baran & Wu 12.66 kV Radial + FLISR) — 1420 x 760
 * ============================================================================ */

const Y33_TRUNK = 390;
const Y33_LAT1 = 126;
const Y33_LAT2 = 258;
const Y33_LAT3 = 604;

const IEEE33_BUSES: Record<number, BusLayout> = {
  // Main trunk B1..B18 (74 px pitch from B2..B18; generous 84 px incomer bay B1->B2)
  1: { x: 86, y: Y33_TRUNK, orientation: 'horizontal', barLength: 44, labelPos: 'bottom', telemetryPos: 'bottom', genDir: 'right' },
  2: { x: 170, y: Y33_TRUNK, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  3: { x: 244, y: Y33_TRUNK, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  4: { x: 318, y: Y33_TRUNK, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  5: { x: 392, y: Y33_TRUNK, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  6: { x: 466, y: Y33_TRUNK, orientation: 'horizontal', barLength: 24, labelPos: 'top', telemetryPos: 'top' },
  7: { x: 540, y: Y33_TRUNK, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  8: { x: 614, y: Y33_TRUNK, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  9: { x: 688, y: Y33_TRUNK, orientation: 'horizontal', barLength: 24, labelPos: 'top', telemetryPos: 'top' },
  10: { x: 762, y: Y33_TRUNK, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  11: { x: 836, y: Y33_TRUNK, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  12: { x: 910, y: Y33_TRUNK, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  13: { x: 984, y: Y33_TRUNK, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  14: { x: 1058, y: Y33_TRUNK, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  15: { x: 1132, y: Y33_TRUNK, orientation: 'horizontal', barLength: 24, labelPos: 'top', telemetryPos: 'top' },
  16: { x: 1206, y: Y33_TRUNK, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  17: { x: 1280, y: Y33_TRUNK, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  18: { x: 1354, y: Y33_TRUNK, orientation: 'horizontal', barLength: 24, labelPos: 'top', telemetryPos: 'top' },

  // Lateral 1: B19..B22 (upper-left from B2)
  19: { x: 170, y: Y33_LAT1, orientation: 'horizontal', barLength: 24, labelPos: 'top', telemetryPos: 'top' },
  20: { x: 296, y: Y33_LAT1, orientation: 'horizontal', barLength: 24, labelPos: 'top', telemetryPos: 'top' },
  21: { x: 422, y: Y33_LAT1, orientation: 'horizontal', barLength: 24, labelPos: 'top', telemetryPos: 'top' },
  22: { x: 548, y: Y33_LAT1, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },

  // Lateral 2: B23..B25 (upper-mid from B3, cleanly staggered below B19..B22)
  23: { x: 244, y: Y33_LAT2, orientation: 'horizontal', barLength: 24, labelPos: 'top', telemetryPos: 'top' },
  24: { x: 336, y: Y33_LAT2, orientation: 'horizontal', barLength: 24, labelPos: 'top', telemetryPos: 'top' },
  25: { x: 429, y: Y33_LAT2, orientation: 'horizontal', barLength: 24, labelPos: 'top', telemetryPos: 'top' },

  // Lateral 3: B26..B33 (lower feeder branch from B6)
  26: { x: 466, y: Y33_LAT3, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  27: { x: 578, y: Y33_LAT3, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  28: { x: 690, y: Y33_LAT3, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  29: { x: 802, y: Y33_LAT3, orientation: 'horizontal', barLength: 24, labelPos: 'top', telemetryPos: 'top' },
  30: { x: 914, y: Y33_LAT3, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  31: { x: 1026, y: Y33_LAT3, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  32: { x: 1138, y: Y33_LAT3, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
  33: { x: 1250, y: Y33_LAT3, orientation: 'horizontal', barLength: 24, labelPos: 'bottom', telemetryPos: 'bottom' },
};

function makeStraightRadialBranch(
  fromBus: number,
  toBus: number,
  overrides: Partial<BranchLayout> = {}
): BranchLayout {
  const f = IEEE33_BUSES[fromBus];
  const t = IEEE33_BUSES[toBus];
  const mx = (f.x + t.x) / 2;
  const my = (f.y + t.y) / 2;
  const horiz = Math.abs(f.y - t.y) < 1e-6;
  const arrowAngleDeg = horiz ? (t.x >= f.x ? 0 : 180) : t.y >= f.y ? 90 : -90;
  const defaultLabelPos: Point = horiz
    ? { x: mx, y: my === Y33_LAT1 || my === Y33_LAT2 ? my + 18 : my - 18 }
    : { x: mx + 36, y: my };

  return {
    points: [
      { x: f.x, y: f.y },
      { x: t.x, y: t.y },
    ],
    breakerPos: { x: mx, y: my },
    breakerOrientation: horiz ? 'horizontal' : 'vertical',
    labelPos: defaultLabelPos,
    arrowPos: { x: mx, y: my },
    arrowAngleDeg,
    ...overrides,
  };
}

const IEEE33_BRANCHES: Record<string, BranchLayout> = {
  // Main trunk radial segments B1-2 .. B17-18
  'B1-2': makeStraightRadialBranch(1, 2, {
    breakerPos: { x: 136, y: Y33_TRUNK },
    arrowPos: { x: 118, y: Y33_TRUNK },
    iedTagPos: { x: 114, y: Y33_TRUNK - 42 },
    labelPos: { x: 116, y: Y33_TRUNK - 72 },
  }),
  'B2-3': makeStraightRadialBranch(2, 3, {
    breakerPos: { x: 210, y: Y33_TRUNK },
    arrowPos: { x: 191, y: Y33_TRUNK },
    iedTagPos: { x: 207, y: Y33_TRUNK + 46 },
    labelPos: { x: 207, y: Y33_TRUNK - 28 },
  }),
  'B3-4': makeStraightRadialBranch(3, 4),
  'B4-5': makeStraightRadialBranch(4, 5),
  'B5-6': makeStraightRadialBranch(5, 6),
  'B6-7': makeStraightRadialBranch(6, 7, {
    breakerPos: { x: 506, y: Y33_TRUNK },
    arrowPos: { x: 487, y: Y33_TRUNK },
    iedTagPos: { x: 503, y: Y33_TRUNK - 52 },
    labelPos: { x: 503, y: Y33_TRUNK + 48 },
  }),
  'B7-8': makeStraightRadialBranch(7, 8),
  'B8-9': makeStraightRadialBranch(8, 9),
  'B9-10': makeStraightRadialBranch(9, 10),
  'B10-11': makeStraightRadialBranch(10, 11),
  'B11-12': makeStraightRadialBranch(11, 12),
  'B12-13': makeStraightRadialBranch(12, 13),
  'B13-14': makeStraightRadialBranch(13, 14),
  'B14-15': makeStraightRadialBranch(14, 15),
  'B15-16': makeStraightRadialBranch(15, 16),
  'B16-17': makeStraightRadialBranch(16, 17),
  'B17-18': makeStraightRadialBranch(17, 18),

  // Lateral 1 (B2 -> B19..B22)
  'B2-19': makeStraightRadialBranch(2, 19, {
    breakerPos: { x: 170, y: 264 },
    arrowPos: { x: 170, y: 206 },
    iedTagPos: { x: 116, y: 264 },
    labelPos: { x: 116, y: 236 },
  }),
  'B19-20': makeStraightRadialBranch(19, 20),
  'B20-21': makeStraightRadialBranch(20, 21),
  'B21-22': makeStraightRadialBranch(21, 22),

  // Lateral 2 (B3 -> B23..B25)
  'B3-23': makeStraightRadialBranch(3, 23, {
    breakerPos: { x: 244, y: 322 },
    arrowPos: { x: 244, y: 290 },
    iedTagPos: { x: 298, y: 318 },
    labelPos: { x: 298, y: 342 },
  }),
  'B23-24': makeStraightRadialBranch(23, 24),
  'B24-25': makeStraightRadialBranch(24, 25),

  // Lateral 3 (B6 -> B26..B33)
  'B6-26': makeStraightRadialBranch(6, 26, {
    breakerPos: { x: 466, y: 496 },
    arrowPos: { x: 466, y: 444 },
    iedTagPos: { x: 520, y: 496 },
    labelPos: { x: 520, y: 524 },
  }),
  'B26-27': makeStraightRadialBranch(26, 27),
  'B27-28': makeStraightRadialBranch(27, 28),
  'B28-29': makeStraightRadialBranch(28, 29),
  'B29-30': makeStraightRadialBranch(29, 30),
  'B30-31': makeStraightRadialBranch(30, 31),
  'B31-32': makeStraightRadialBranch(31, 32),
  'B32-33': makeStraightRadialBranch(32, 33),

  // 5 Normally-Open FLISR Tie Switches (clean orthogonal channel/perimeter routing)
  TS1: {
    // Bus 8 -> Bus 21 via clean upper-mid channel (y = 192, between Lateral 1 & Lateral 2)
    points: [
      { x: 614, y: Y33_TRUNK },
      { x: 614, y: 192 },
      { x: 422, y: 192 },
      { x: 422, y: Y33_LAT1 },
    ],
    breakerPos: { x: 520, y: 192 },
    breakerOrientation: 'horizontal',
    arrowPos: { x: 468, y: 192 },
    arrowAngleDeg: 180,
    iedTagPos: { x: 664, y: 276 },
    labelPos: { x: 520, y: 218 },
  },
  TS2: {
    // Bus 9 -> Bus 15 via clean lower-mid channel (y = 496, between Main Trunk & Lateral 3)
    points: [
      { x: 688, y: Y33_TRUNK },
      { x: 688, y: 496 },
      { x: 1132, y: 496 },
      { x: 1132, y: Y33_TRUNK },
    ],
    breakerPos: { x: 910, y: 496 },
    breakerOrientation: 'horizontal',
    arrowPos: { x: 846, y: 496 },
    arrowAngleDeg: 0,
    labelPos: { x: 910, y: 522 },
  },
  TS3: {
    // Bus 12 -> Bus 22 via clean top perimeter highway (y = 54, above Lateral 1)
    points: [
      { x: 910, y: Y33_TRUNK },
      { x: 910, y: 54 },
      { x: 548, y: 54 },
      { x: 548, y: Y33_LAT1 },
    ],
    breakerPos: { x: 730, y: 54 },
    breakerOrientation: 'horizontal',
    arrowPos: { x: 792, y: 54 },
    arrowAngleDeg: 180,
    labelPos: { x: 730, y: 28 },
  },
  TS4: {
    // Bus 18 -> Bus 33 via clean right perimeter drop (x = 1354)
    points: [
      { x: 1354, y: Y33_TRUNK },
      { x: 1354, y: Y33_LAT3 },
      { x: 1250, y: Y33_LAT3 },
    ],
    breakerPos: { x: 1354, y: 496 },
    breakerOrientation: 'vertical',
    arrowPos: { x: 1354, y: 444 },
    arrowAngleDeg: 90,
    labelPos: { x: 1304, y: 496 },
  },
  TS5: {
    // Bus 25 -> Bus 29 via clean bottom perimeter highway (y = 706, perpendicular pass at x = 429)
    points: [
      { x: 429, y: Y33_LAT2 },
      { x: 429, y: 706 },
      { x: 802, y: 706 },
      { x: 802, y: Y33_LAT3 },
    ],
    breakerPos: { x: 616, y: 706 },
    breakerOrientation: 'horizontal',
    arrowPos: { x: 678, y: 706 },
    arrowAngleDeg: 0,
    labelPos: { x: 616, y: 680 },
  },
};

const IEEE33_LAYOUT: NetworkSldLayout = {
  width: 1420,
  height: 760,
  substations: [
    {
      name: 'SUB-1 HV/MV INCOMER',
      x: 20,
      y: 326,
      w: 132,
      h: 134,
      voltageLabel: '110/12.66 kV',
    },
    {
      name: 'LATERAL A (B19–B22)',
      x: 140,
      y: 80,
      w: 440,
      h: 88,
      voltageLabel: '12.66 kV',
    },
    {
      name: 'LATERAL B (B23–B25)',
      x: 214,
      y: 216,
      w: 248,
      h: 68,
      voltageLabel: '12.66 kV',
    },
    {
      name: 'LATERAL C (B26–B33)',
      x: 442,
      y: 562,
      w: 840,
      h: 88,
      voltageLabel: '12.66 kV',
    },
  ],
  buses: IEEE33_BUSES,
  branches: IEEE33_BRANCHES,
};

export const SLD_LAYOUTS: Record<string, NetworkSldLayout> = {
  ieee9_iec: IEEE9_LAYOUT,
  ieee33_iec: IEEE33_LAYOUT,
};
