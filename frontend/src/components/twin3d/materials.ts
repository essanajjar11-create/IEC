import * as THREE from 'three';

/**
 * Shared IEC / SCADA 3D Digital Twin color palette.
 */
export const TWIN3D_COLORS = {
  hvCyan: 0x38bdf8,
  energizedGreen: 0x22c55e,
  mvAmber: 0xf59e0b,
  faultCrimson: 0xef4444,
  flisrPurple: 0xa855f7,
  deadSlate: 0x475569,
  capCyan: 0x06b6d4,
  selectHighlight: 0x38bdf8,
  hoverHighlight: 0x7dd3fc,
} as const;

export interface MaterialLibrary {
  gravelGround: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  concreteDark: THREE.MeshStandardMaterial;
  asphaltRoad: THREE.MeshStandardMaterial;
  oilBundGrate: THREE.MeshStandardMaterial;
  galvanizedSteel: THREE.MeshStandardMaterial;
  galvanizedSteelDark: THREE.MeshStandardMaterial;
  transformerTank: THREE.MeshStandardMaterial;
  transformerRadiator: THREE.MeshStandardMaterial;
  generatorStator: THREE.MeshStandardMaterial;
  turbineCasing: THREE.MeshStandardMaterial;
  polishedShaft: THREE.MeshStandardMaterial;
  porcelainBrown: THREE.MeshPhysicalMaterial;
  porcelainGrey: THREE.MeshPhysicalMaterial;
  aluminumBusbar: THREE.MeshStandardMaterial;
  copperBusDuct: THREE.MeshStandardMaterial;
  earthingStripe: THREE.MeshStandardMaterial;
  hazardStripe: THREE.MeshStandardMaterial;
  cabinetDark: THREE.MeshStandardMaterial;
  cabinetLight: THREE.MeshStandardMaterial;
  darkRubber: THREE.MeshStandardMaterial;
  woodPole: THREE.MeshStandardMaterial;
  glassDark: THREE.MeshPhysicalMaterial;
  industrialWall: THREE.MeshStandardMaterial;
  residentialWall: THREE.MeshStandardMaterial;
  roofSlate: THREE.MeshStandardMaterial;
  silicaAmber: THREE.MeshPhysicalMaterial;
  statusHvCyan: THREE.MeshStandardMaterial;
  statusEnergizedGreen: THREE.MeshStandardMaterial;
  statusMvAmber: THREE.MeshStandardMaterial;
  statusFaultCrimson: THREE.MeshStandardMaterial;
  statusFlisrPurple: THREE.MeshStandardMaterial;
  statusDeadSlate: THREE.MeshStandardMaterial;
  statusCapCyan: THREE.MeshStandardMaterial;
}

interface CacheBucket {
  library: MaterialLibrary;
  textures: THREE.Texture[];
  materials: THREE.Material[];
}

let cache: CacheBucket | null = null;

/** Deterministic PRNG (Mulberry32) so procedural textures never flicker between mounts. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

function createGravelTextures(): { colorMap: THREE.CanvasTexture; bumpMap: THREE.CanvasTexture } {
  const size = 512;
  const colorCanvas = makeCanvas(size, size);
  const bumpCanvas = makeCanvas(size, size);
  const cCtx = colorCanvas.getContext('2d');
  const bCtx = bumpCanvas.getContext('2d');

  if (cCtx && bCtx) {
    cCtx.fillStyle = '#242b36';
    cCtx.fillRect(0, 0, size, size);
    bCtx.fillStyle = '#555555';
    bCtx.fillRect(0, 0, size, size);

    const rand = mulberry32(22050);
    const stonePalette = ['#1d232d', '#2b3340', '#384152', '#475569', '#525f73', '#303844', '#606d80'];

    // Base crushed-stone aggregate layer (wraps seamlessly at edges)
    for (let i = 0; i < 6500; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const rx = 1.6 + rand() * 3.8;
      const ry = 1.2 + rand() * 3.1;
      const rot = rand() * Math.PI;
      const shadeIdx = Math.floor(rand() * stonePalette.length);
      const bVal = Math.floor(90 + rand() * 140);

      const drawAt = (ox: number, oy: number) => {
        cCtx.save();
        cCtx.translate(x + ox, y + oy);
        cCtx.rotate(rot);
        cCtx.fillStyle = stonePalette[shadeIdx];
        cCtx.beginPath();
        cCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        cCtx.fill();
        cCtx.restore();

        bCtx.save();
        bCtx.translate(x + ox, y + oy);
        bCtx.rotate(rot);
        bCtx.fillStyle = `rgb(${bVal},${bVal},${bVal})`;
        bCtx.beginPath();
        bCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
        bCtx.fill();
        bCtx.restore();
      };

      drawAt(0, 0);
      if (x < 8) drawAt(size, 0);
      if (x > size - 8) drawAt(-size, 0);
      if (y < 8) drawAt(0, size);
      if (y > size - 8) drawAt(0, -size);
    }

    // Fine mineral dust specks & quartz glint
    for (let i = 0; i < 4000; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const bright = rand() > 0.72;
      cCtx.fillStyle = bright ? 'rgba(148,163,184,0.28)' : 'rgba(10,14,22,0.34)';
      cCtx.fillRect(x, y, 1.5, 1.5);
    }
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.wrapT = THREE.RepeatWrapping;
  colorMap.repeat.set(30, 30);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.anisotropy = 8;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(30, 30);
  bumpMap.anisotropy = 4;

  return { colorMap, bumpMap };
}

function createConcreteTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#6c7582';
    ctx.fillRect(0, 0, size, size);
    const rand = mulberry32(9001);

    for (let i = 0; i < 3200; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const v = Math.floor(88 + rand() * 52);
      ctx.fillStyle = `rgba(${v},${v + 4},${v + 10},0.35)`;
      ctx.fillRect(x, y, 2 + rand() * 3, 2 + rand() * 2);
    }

    // Subtle poured slab expansion joints
    ctx.strokeStyle = 'rgba(30,38,50,0.32)';
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 2, size - 4, size - 4);
    ctx.beginPath();
    ctx.moveTo(0, size / 2);
    ctx.lineTo(size, size / 2);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createOilBundGrateTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Deep recessed dark oil basin beneath galvanized grating bars
    ctx.fillStyle = '#090d14';
    ctx.fillRect(0, 0, size, size);

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 3;
    for (let x = 0; x <= size; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, size);
      ctx.stroke();
    }
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 2;
    for (let y = 0; y <= size; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(size, y);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createDiagonalStripeTexture(colorA: string, colorB: string, stripeWidth = 24): THREE.CanvasTexture {
  const size = 256;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = colorA;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = colorB;
    for (let offset = -size; offset < size * 2; offset += stripeWidth * 2) {
      ctx.beginPath();
      ctx.moveTo(offset, 0);
      ctx.lineTo(offset + stripeWidth, 0);
      ctx.lineTo(offset + stripeWidth - size, size);
      ctx.lineTo(offset - size, size);
      ctx.closePath();
      ctx.fill();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Create a standalone per-instance emissive status material so dynamic equipment
 * state transitions never mutate shared cached materials.
 */
export function createDynamicEmissiveMaterial(
  hex: number,
  emissiveIntensity = 1.1,
  roughness = 0.28,
  metalness = 0.2
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: hex,
    emissive: hex,
    emissiveIntensity,
    roughness,
    metalness,
  });
}

/**
 * Returns the shared cached PBR material library (lazily created once).
 */
export function getMaterials(): MaterialLibrary {
  if (cache) return cache.library;

  const { colorMap: gravelColor, bumpMap: gravelBump } = createGravelTextures();
  const concreteMap = createConcreteTexture();
  const grateMap = createOilBundGrateTexture();
  const earthingMap = createDiagonalStripeTexture('#facc15', '#16a34a', 26);
  const hazardMap = createDiagonalStripeTexture('#f59e0b', '#111827', 22);

  const textures: THREE.Texture[] = [
    gravelColor,
    gravelBump,
    concreteMap,
    grateMap,
    earthingMap,
    hazardMap,
  ];

  const library: MaterialLibrary = {
    gravelGround: new THREE.MeshStandardMaterial({
      map: gravelColor,
      bumpMap: gravelBump,
      bumpScale: 0.08,
      roughness: 0.94,
      metalness: 0.04,
    }),
    concrete: new THREE.MeshStandardMaterial({
      map: concreteMap,
      color: 0xaab4c2,
      roughness: 0.88,
      metalness: 0.04,
    }),
    concreteDark: new THREE.MeshStandardMaterial({
      map: concreteMap,
      color: 0x525d6d,
      roughness: 0.9,
      metalness: 0.06,
    }),
    asphaltRoad: new THREE.MeshStandardMaterial({
      color: 0x1d2430,
      roughness: 0.92,
      metalness: 0.04,
    }),
    oilBundGrate: new THREE.MeshStandardMaterial({
      map: grateMap,
      roughness: 0.62,
      metalness: 0.72,
    }),
    galvanizedSteel: new THREE.MeshStandardMaterial({
      color: 0x9aa8ba,
      roughness: 0.4,
      metalness: 0.78,
    }),
    galvanizedSteelDark: new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.48,
      metalness: 0.74,
    }),
    transformerTank: new THREE.MeshStandardMaterial({
      color: 0x3b4d63,
      roughness: 0.44,
      metalness: 0.54,
    }),
    transformerRadiator: new THREE.MeshStandardMaterial({
      color: 0x2d3c4f,
      roughness: 0.48,
      metalness: 0.58,
    }),
    generatorStator: new THREE.MeshStandardMaterial({
      color: 0x29526d,
      roughness: 0.36,
      metalness: 0.58,
    }),
    turbineCasing: new THREE.MeshStandardMaterial({
      color: 0x4b5c70,
      roughness: 0.42,
      metalness: 0.7,
    }),
    polishedShaft: new THREE.MeshStandardMaterial({
      color: 0xdbe6f2,
      roughness: 0.16,
      metalness: 0.92,
    }),
    porcelainBrown: new THREE.MeshPhysicalMaterial({
      color: 0x73371b,
      roughness: 0.18,
      metalness: 0.08,
      clearcoat: 0.88,
      clearcoatRoughness: 0.12,
    }),
    porcelainGrey: new THREE.MeshPhysicalMaterial({
      color: 0x96a3b3,
      roughness: 0.22,
      metalness: 0.08,
      clearcoat: 0.72,
      clearcoatRoughness: 0.16,
    }),
    aluminumBusbar: new THREE.MeshStandardMaterial({
      color: 0xd6e0eb,
      roughness: 0.24,
      metalness: 0.88,
    }),
    copperBusDuct: new THREE.MeshStandardMaterial({
      color: 0xc8703a,
      roughness: 0.28,
      metalness: 0.86,
    }),
    earthingStripe: new THREE.MeshStandardMaterial({
      map: earthingMap,
      roughness: 0.46,
      metalness: 0.18,
    }),
    hazardStripe: new THREE.MeshStandardMaterial({
      map: hazardMap,
      roughness: 0.55,
      metalness: 0.12,
    }),
    cabinetDark: new THREE.MeshStandardMaterial({
      color: 0x1d2635,
      roughness: 0.44,
      metalness: 0.55,
    }),
    cabinetLight: new THREE.MeshStandardMaterial({
      color: 0x8e9cab,
      roughness: 0.44,
      metalness: 0.45,
    }),
    darkRubber: new THREE.MeshStandardMaterial({
      color: 0x151a22,
      roughness: 0.84,
      metalness: 0.08,
    }),
    woodPole: new THREE.MeshStandardMaterial({
      color: 0x624631,
      roughness: 0.86,
      metalness: 0.05,
    }),
    glassDark: new THREE.MeshPhysicalMaterial({
      color: 0x122b46,
      roughness: 0.12,
      metalness: 0.18,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
      transparent: true,
      opacity: 0.88,
    }),
    industrialWall: new THREE.MeshStandardMaterial({
      color: 0x3b485c,
      roughness: 0.64,
      metalness: 0.34,
    }),
    residentialWall: new THREE.MeshStandardMaterial({
      color: 0x5b6778,
      roughness: 0.78,
      metalness: 0.12,
    }),
    roofSlate: new THREE.MeshStandardMaterial({
      color: 0x273244,
      roughness: 0.72,
      metalness: 0.24,
    }),
    silicaAmber: new THREE.MeshPhysicalMaterial({
      color: 0xf59e0b,
      emissive: 0x92400e,
      emissiveIntensity: 0.25,
      roughness: 0.18,
      metalness: 0.05,
      transmission: 0.25,
      transparent: true,
      opacity: 0.88,
    }),
    statusHvCyan: createDynamicEmissiveMaterial(TWIN3D_COLORS.hvCyan, 1.25),
    statusEnergizedGreen: createDynamicEmissiveMaterial(TWIN3D_COLORS.energizedGreen, 1.2),
    statusMvAmber: createDynamicEmissiveMaterial(TWIN3D_COLORS.mvAmber, 1.2),
    statusFaultCrimson: createDynamicEmissiveMaterial(TWIN3D_COLORS.faultCrimson, 1.5),
    statusFlisrPurple: createDynamicEmissiveMaterial(TWIN3D_COLORS.flisrPurple, 1.45),
    statusDeadSlate: createDynamicEmissiveMaterial(TWIN3D_COLORS.deadSlate, 0.12, 0.7, 0.3),
    statusCapCyan: createDynamicEmissiveMaterial(TWIN3D_COLORS.capCyan, 1.35),
  };

  cache = {
    library,
    textures,
    materials: Object.values(library),
  };

  return library;
}

/**
 * Releases all cached shared materials & procedural textures (call on full 3D unmount).
 */
export function disposeMaterialsCache(): void {
  if (!cache) return;
  for (const mat of cache.materials) {
    mat.dispose();
  }
  for (const tex of cache.textures) {
    tex.dispose();
  }
  cache = null;
}

/* ============================================================================
 * Siemens SIPROTEC 5 Live Front-Panel CanvasTexture
 * ============================================================================ */

interface SiprotecLedSpec {
  label: string;
  keys: string[];
  colorOn: string;
  glowColor: string;
  colorOff: string;
}

const SIPROTEC_LEDS: SiprotecLedSpec[] = [
  { label: 'RUN', keys: ['run', 'RUN'], colorOn: '#34d399', glowColor: 'rgba(52,211,153,0.9)', colorOff: '#123025' },
  { label: 'ERR', keys: ['error', 'ERR', 'err'], colorOn: '#ef4444', glowColor: 'rgba(239,68,68,0.9)', colorOff: '#361419' },
  { label: 'PU', keys: ['pickup', 'PU', 'pu'], colorOn: '#fbbf24', glowColor: 'rgba(251,191,36,0.9)', colorOff: '#3b2c12' },
  { label: 'TRIP', keys: ['trip', 'TRIP'], colorOn: '#ff3b3b', glowColor: 'rgba(255,59,59,0.95)', colorOff: '#3b1318' },
  { label: 'GSE', keys: ['goose_tx', 'GSE', 'GOOSE', 'goose'], colorOn: '#38bdf8', glowColor: 'rgba(56,189,248,0.9)', colorOff: '#11293a' },
  { label: '79', keys: ['ar_active', '79', 'AR', 'ar'], colorOn: '#22d3ee', glowColor: 'rgba(34,211,238,0.9)', colorOff: '#102d34' },
  { label: '50BF', keys: ['bf_trip', '50BF', '50bf', 'BF'], colorOn: '#fb923c', glowColor: 'rgba(251,146,60,0.95)', colorOff: '#3a2011' },
  { label: '86', keys: ['lockout_86', '86', 'LOCKOUT', 'lockout'], colorOn: '#f43f5e', glowColor: 'rgba(244,63,94,0.95)', colorOff: '#3a131f' },
];

export function resolveSiprotecLed(leds: Record<string, boolean>, keys: string[]): boolean {
  for (const k of keys) {
    if (leds[k] !== undefined) return Boolean(leds[k]);
  }
  return false;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export interface SiprotecFrontOptions {
  controlAuthority?: 'LOCAL' | 'REMOTE' | string;
  operatingMode?: 'ON' | 'TEST' | 'BLOCKED' | string;
  activeSettingGroup?: 'A' | 'B' | 'C' | 'D' | string;
  breakerStatus?: 'CLOSED' | 'OPEN' | 'TRIPPED' | 'LOCKOUT' | string;
  earthingSwitchClosed?: boolean;
  ledTestActive?: boolean;
}

function drawSiprotecFrontCanvas(
  canvas: HTMLCanvasElement,
  iedId: string,
  model: string,
  bayName: string,
  leds: Record<string, boolean>,
  lastReason?: string,
  options?: SiprotecFrontOptions
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;

  const ledTestActive = Boolean(options?.ledTestActive);
  const tripOn = resolveSiprotecLed(leds, ['trip', 'TRIP']);
  const lockoutOn = resolveSiprotecLed(leds, ['lockout_86', '86', 'LOCKOUT']);
  const bfOn = resolveSiprotecLed(leds, ['bf_trip', '50BF', '50bf']);
  const puOn = resolveSiprotecLed(leds, ['pickup', 'PU']);
  const gseOn = resolveSiprotecLed(leds, ['goose_tx', 'GSE', 'GOOSE']);
  const runOn = resolveSiprotecLed(leds, ['run', 'RUN']);

  const authority = (options?.controlAuthority || 'REMOTE').toUpperCase();
  const isLocal = authority === 'LOCAL';
  const opMode = (options?.operatingMode || 'ON').toUpperCase();
  const settingGroup = (options?.activeSettingGroup || 'A').toUpperCase();
  const breakerStatus = (
    options?.breakerStatus || (tripOn || lockoutOn ? 'LOCKOUT' : 'CLOSED')
  ).toUpperCase();
  const earthed = Boolean(options?.earthingSwitchClosed);

  // Outer industrial anthracite front faceplate
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 0, w, h);

  // Metallic outer chamfer bezel
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 8;
  ctx.strokeRect(6, 6, w - 12, h - 12);

  // Inner recessed dark panel
  drawRoundedRect(ctx, 18, 18, w - 36, h - 36, 12);
  ctx.fillStyle = '#161f2e';
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.stroke();

  // Corner mounting hex bolts
  const boltCoords = [
    [34, 34],
    [w - 34, 34],
    [34, h - 34],
    [w - 34, h - 34],
  ];
  for (const [bx, by] of boltCoords) {
    ctx.beginPath();
    ctx.arc(bx, by, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#64748b';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(bx, by, 3.2, 0, Math.PI * 2);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
  }

  // Siemens Petrol Header Strip
  drawRoundedRect(ctx, 28, 30, w - 56, 54, 6);
  ctx.fillStyle = '#0b1322';
  ctx.fill();
  ctx.fillStyle = '#009999';
  ctx.fillRect(28, 30, w - 56, 6);

  ctx.font = '700 24px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#e2e8f0';
  ctx.textAlign = 'left';
  ctx.fillText('SIEMENS', 44, 68);

  ctx.font = '600 13px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#00cccc';
  ctx.fillText('SIPROTEC 5', 166, 67);

  // Model badge on right
  drawRoundedRect(ctx, w - 144, 42, 104, 32, 5);
  ctx.fillStyle = '#0c4a6e';
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.font = '700 19px Consolas, "Courier New", monospace';
  ctx.fillStyle = '#7dd3fc';
  ctx.textAlign = 'center';
  ctx.fillText(model || '7SA87', w - 92, 65);

  // Backlit Graphical LCD Screen
  const lcdX = 32;
  const lcdY = 98;
  const lcdW = w - 64;
  const lcdH = 198;

  drawRoundedRect(ctx, lcdX - 4, lcdY - 4, lcdW + 8, lcdH + 8, 8);
  ctx.fillStyle = '#060c16';
  ctx.fill();
  ctx.strokeStyle = ledTestActive
    ? '#fbbf24'
    : tripOn || lockoutOn
      ? '#ef4444'
      : opMode === 'TEST'
        ? '#f59e0b'
        : '#38bdf8';
  ctx.lineWidth = 2;
  ctx.stroke();

  const lcdGrad = ctx.createLinearGradient(lcdX, lcdY, lcdX, lcdY + lcdH);
  if (tripOn || lockoutOn || bfOn) {
    lcdGrad.addColorStop(0, '#3b0b14');
    lcdGrad.addColorStop(1, '#1d0710');
  } else if (opMode === 'TEST') {
    lcdGrad.addColorStop(0, '#2c1f08');
    lcdGrad.addColorStop(1, '#181105');
  } else {
    lcdGrad.addColorStop(0, '#093452');
    lcdGrad.addColorStop(1, '#072238');
  }
  drawRoundedRect(ctx, lcdX, lcdY, lcdW, lcdH, 5);
  ctx.fillStyle = lcdGrad;
  ctx.fill();

  // LCD top status header bar
  ctx.fillStyle = tripOn || lockoutOn ? '#991b1b' : opMode === 'TEST' ? '#92400e' : '#0c4a6e';
  ctx.fillRect(lcdX + 2, lcdY + 2, lcdW - 4, 26);
  ctx.font = '700 13px Consolas, "Courier New", monospace';
  ctx.fillStyle = '#e0f2fe';
  ctx.textAlign = 'left';
  ctx.fillText('IEC 61850-8-1 · GOOSE', lcdX + 10, lcdY + 20);

  const statusText = ledTestActive
    ? 'LED LAMP TEST'
    : bfOn
      ? '50BF ALARM'
      : lockoutOn
        ? '86 LOCKOUT'
        : tripOn
          ? 'TRIPPED'
          : puOn
            ? 'PICKUP'
            : runOn
              ? 'IN SERVICE'
              : 'STANDBY';
  ctx.textAlign = 'right';
  ctx.fillStyle = ledTestActive
    ? '#fde68a'
    : bfOn || lockoutOn || tripOn
      ? '#fecaca'
      : puOn
        ? '#fde68a'
        : '#86efac';
  ctx.fillText(statusText, lcdX + lcdW - 10, lcdY + 20);

  // Live Status Badges Row inside LCD: [SG A] [LOCAL/REMOTE] [ON/TEST/BLOCKED]
  const pillY = lcdY + 35;
  const pillH = 22;

  // 1) Active Setting Group Pill
  drawRoundedRect(ctx, lcdX + 10, pillY, 62, pillH, 4);
  ctx.fillStyle = '#1e3a5f';
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.font = '700 12px Consolas, "Courier New", monospace';
  ctx.fillStyle = '#bae6fd';
  ctx.textAlign = 'center';
  ctx.fillText(`SG ${settingGroup}`, lcdX + 41, pillY + 15);

  // 2) Control Authority Badge (LOCAL amber vs REMOTE cyan)
  drawRoundedRect(ctx, lcdX + 78, pillY, 82, pillH, 4);
  ctx.fillStyle = isLocal ? '#78350f' : '#0c4a6e';
  ctx.fill();
  ctx.strokeStyle = isLocal ? '#f59e0b' : '#22d3ee';
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.fillStyle = isLocal ? '#fde68a' : '#a5f3fc';
  ctx.fillText(isLocal ? 'LOCAL' : 'REMOTE', lcdX + 119, pillY + 15);

  // 3) Operating Mode Badge (ON emerald / TEST amber / BLOCKED slate)
  const modeFill = opMode === 'TEST' ? '#78350f' : opMode === 'BLOCKED' ? '#1e293b' : '#064e3b';
  const modeStroke = opMode === 'TEST' ? '#fbbf24' : opMode === 'BLOCKED' ? '#94a3b8' : '#34d399';
  const modeText = opMode === 'TEST' ? '#fde68a' : opMode === 'BLOCKED' ? '#cbd5e1' : '#6ee7b7';
  drawRoundedRect(ctx, lcdX + 166, pillY, 86, pillH, 4);
  ctx.fillStyle = modeFill;
  ctx.fill();
  ctx.strokeStyle = modeStroke;
  ctx.lineWidth = 1.3;
  ctx.stroke();
  ctx.fillStyle = modeText;
  ctx.fillText(opMode.slice(0, 7), lcdX + 209, pillY + 15);

  // LCD main IED identification
  ctx.textAlign = 'left';
  ctx.font = '700 24px Consolas, "Courier New", monospace';
  ctx.fillStyle = '#f8fafc';
  ctx.fillText(iedId.slice(0, 16), lcdX + 12, lcdY + 87);

  ctx.font = '600 14px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#bae6fd';
  ctx.fillText((bayName || 'SUBSTATION BAY').slice(0, 26), lcdX + 12, lcdY + 110);

  // Live Bay Breaker Mimic on right side of LCD
  const mx = lcdX + lcdW - 56;
  const my = lcdY + 100;
  const isTrippedCb = breakerStatus === 'TRIPPED' || breakerStatus === 'LOCKOUT' || tripOn || lockoutOn;
  const isOpenCb = !isTrippedCb && breakerStatus === 'OPEN';

  // Busbar + feeder vertical lines
  ctx.strokeStyle = isTrippedCb ? '#fca5a5' : isOpenCb ? '#fbbf24' : '#38bdf8';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(mx - 24, my - 34);
  ctx.lineTo(mx + 24, my - 34);
  ctx.moveTo(mx, my - 34);
  ctx.lineTo(mx, my - 15);
  ctx.moveTo(mx, my + 15);
  ctx.lineTo(mx, my + 36);
  ctx.stroke();

  // Circuit breaker IEC symbol box
  ctx.strokeStyle = isTrippedCb ? '#ef4444' : isOpenCb ? '#f59e0b' : '#22c55e';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(mx - 15, my - 15, 30, 30);

  if (isTrippedCb) {
    ctx.fillStyle = 'rgba(239,68,68,0.22)';
    ctx.fillRect(mx - 13, my - 13, 26, 26);
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(mx - 10, my - 10);
    ctx.lineTo(mx + 10, my + 10);
    ctx.moveTo(mx + 10, my - 10);
    ctx.lineTo(mx - 10, my + 10);
    ctx.stroke();
  } else if (isOpenCb) {
    ctx.fillStyle = '#091526';
    ctx.fillRect(mx - 12, my - 12, 24, 24);
  } else {
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(mx - 10, my - 10, 20, 20);
  }

  // Earthing Switch closed indicator (CILO)
  if (earthed) {
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mx, my + 26);
    ctx.lineTo(mx + 22, my + 26);
    ctx.lineTo(mx + 22, my + 34);
    ctx.moveTo(mx + 13, my + 34);
    ctx.lineTo(mx + 31, my + 34);
    ctx.moveTo(mx + 16, my + 39);
    ctx.lineTo(mx + 28, my + 39);
    ctx.moveTo(mx + 19, my + 44);
    ctx.lineTo(mx + 25, my + 44);
    ctx.stroke();

    ctx.font = '700 10px Consolas, "Courier New", monospace';
    ctx.fillStyle = '#fde047';
    ctx.textAlign = 'center';
    ctx.fillText('EARTH', mx, my + 56);
  } else {
    ctx.font = '700 10px Consolas, "Courier New", monospace';
    ctx.fillStyle = isTrippedCb ? '#fca5a5' : isOpenCb ? '#fde68a' : '#86efac';
    ctx.textAlign = 'center';
    ctx.fillText(
      isTrippedCb ? 'TRIP/86' : isOpenCb ? 'OPEN' : 'CLOSED',
      mx,
      my + 52
    );
  }

  // Divider line inside LCD
  ctx.strokeStyle = 'rgba(125,211,252,0.28)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(lcdX + 10, lcdY + 126);
  ctx.lineTo(lcdX + lcdW - 110, lcdY + 126);
  ctx.stroke();

  // LCD bottom event / reason readout
  ctx.textAlign = 'left';
  ctx.font = '600 12px Consolas, "Courier New", monospace';
  ctx.fillStyle = '#7dd3fc';
  ctx.fillText(
    gseOn ? 'GSE TX: ACTIVE · 50.00 Hz' : 'PROTECTION READY · 50.00 Hz',
    lcdX + 12,
    lcdY + 148
  );

  const reasonStr = (
    lastReason && lastReason.trim().length > 0 ? lastReason : 'NO ACTIVE FAULT EVENTS'
  ).slice(0, 32);
  ctx.font = '700 13px Consolas, "Courier New", monospace';
  ctx.fillStyle = tripOn || lockoutOn || bfOn ? '#fca5a5' : '#94a3b8';
  ctx.fillText(reasonStr, lcdX + 12, lcdY + 174);

  // Live 8-Channel SIPROTEC LED Bank (2 columns x 4 rows)
  const bankX = 32;
  const bankY = 312;
  const bankW = w - 64;
  const bankH = 186;

  drawRoundedRect(ctx, bankX, bankY, bankW, bankH, 8);
  ctx.fillStyle = '#0d1421';
  ctx.fill();
  ctx.strokeStyle = ledTestActive ? '#fbbf24' : '#283548';
  ctx.lineWidth = ledTestActive ? 2 : 1.5;
  ctx.stroke();

  ctx.font = '700 12px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = ledTestActive ? '#fde68a' : '#64748b';
  ctx.textAlign = 'left';
  ctx.fillText(
    ledTestActive ? 'PROTECTION LEDS · LAMP TEST ACTIVE' : 'PROTECTION & BAY STATUS LEDS',
    bankX + 14,
    bankY + 20
  );

  const colW = (bankW - 28) / 2;
  const rowH = 38;
  SIPROTEC_LEDS.forEach((led, idx) => {
    const col = idx < 4 ? 0 : 1;
    const row = idx % 4;
    const lx = bankX + 18 + col * colW;
    const ly = bankY + 34 + row * rowH;
    const isOn = ledTestActive || resolveSiprotecLed(leds, led.keys);

    // Recessed label plate
    drawRoundedRect(ctx, lx + 28, ly, colW - 42, 26, 4);
    ctx.fillStyle = isOn ? '#1e293b' : '#111827';
    ctx.fill();
    ctx.strokeStyle = isOn ? led.colorOn : '#253143';
    ctx.lineWidth = isOn ? 1.5 : 1;
    ctx.stroke();

    // Label text
    ctx.font = '700 15px Consolas, "Courier New", monospace';
    ctx.fillStyle = isOn ? '#f8fafc' : '#64748b';
    ctx.textAlign = 'left';
    ctx.fillText(led.label, lx + 38, ly + 18);

    // State indicator pill on right of label
    ctx.font = '700 11px Consolas, "Courier New", monospace';
    ctx.fillStyle = isOn ? led.colorOn : '#334155';
    ctx.textAlign = 'right';
    ctx.fillText(isOn ? 'ON' : 'OFF', lx + colW - 22, ly + 17);

    // Physical LED lens + bloom halo
    const cx = lx + 12;
    const cy = ly + 13;
    if (isOn) {
      const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, 18);
      glow.addColorStop(0, led.glowColor);
      glow.addColorStop(0.55, led.glowColor.replace(/[\d.]+\)$/, '0.35)'));
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, 18, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.beginPath();
    ctx.arc(cx, cy, 8.5, 0, Math.PI * 2);
    ctx.fillStyle = '#090e17';
    ctx.fill();

    ctx.beginPath();
    ctx.arc(cx, cy, 6.8, 0, Math.PI * 2);
    ctx.fillStyle = isOn ? led.colorOn : led.colorOff;
    ctx.fill();

    // Specular highlight dot on LED lens
    ctx.beginPath();
    ctx.arc(cx - 2.2, cy - 2.2, 2.0, 0, Math.PI * 2);
    ctx.fillStyle = isOn ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.14)';
    ctx.fill();
  });

  // Lower Operator Keypad + D-Pad + Rotating LOCAL/REMOTE Keyswitch + Switching Buttons
  const padY = 512;
  const padH = 220;
  drawRoundedRect(ctx, 32, padY, w - 64, padH, 8);
  ctx.fillStyle = '#0f1726';
  ctx.fill();
  ctx.strokeStyle = '#253347';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Top Softkey Strip (F1 - F4)
  ['F1', 'F2', 'F3', 'F4'].forEach((fk, idx) => {
    const fx = 46 + idx * 66;
    drawRoundedRect(ctx, fx, padY + 12, 56, 22, 4);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.font = '700 11px Consolas, "Courier New", monospace';
    ctx.fillStyle = '#cbd5e1';
    ctx.textAlign = 'center';
    ctx.fillText(fk, fx + 28, padY + 27);
  });

  // Left: Compact Numeric Keypad (3 x 4)
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'ESC', '0', 'OK'];
  for (let i = 0; i < keys.length; i++) {
    const c = i % 3;
    const r = Math.floor(i / 3);
    const kx = 46 + c * 46;
    const ky = padY + 44 + r * 41;
    drawRoundedRect(ctx, kx, ky, 40, 34, 4);
    ctx.fillStyle = keys[i] === 'OK' ? '#0e7490' : keys[i] === 'ESC' ? '#334155' : '#1e293b';
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.font = '700 12px Consolas, "Courier New", monospace';
    ctx.fillStyle = '#e2e8f0';
    ctx.textAlign = 'center';
    ctx.fillText(keys[i], kx + 20, ky + 21);
  }

  // Center: SIPROTEC 5 D-Pad Navigation Ring
  const dcx = 248;
  const dcy = padY + 104;
  ctx.beginPath();
  ctx.arc(dcx, dcy, 46, 0, Math.PI * 2);
  ctx.fillStyle = '#172133';
  ctx.fill();
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 2;
  ctx.stroke();

  // D-Pad directional triangles
  ctx.fillStyle = '#94a3b8';
  // Up
  ctx.beginPath();
  ctx.moveTo(dcx, dcy - 38);
  ctx.lineTo(dcx - 8, dcy - 26);
  ctx.lineTo(dcx + 8, dcy - 26);
  ctx.closePath();
  ctx.fill();
  // Down
  ctx.beginPath();
  ctx.moveTo(dcx, dcy + 38);
  ctx.lineTo(dcx - 8, dcy + 26);
  ctx.lineTo(dcx + 8, dcy + 26);
  ctx.closePath();
  ctx.fill();
  // Left
  ctx.beginPath();
  ctx.moveTo(dcx - 38, dcy);
  ctx.lineTo(dcx - 26, dcy - 8);
  ctx.lineTo(dcx - 26, dcy + 8);
  ctx.closePath();
  ctx.fill();
  // Right
  ctx.beginPath();
  ctx.moveTo(dcx + 38, dcy);
  ctx.lineTo(dcx + 26, dcy - 8);
  ctx.lineTo(dcx + 26, dcy + 8);
  ctx.closePath();
  ctx.fill();

  // D-Pad center OK button
  ctx.beginPath();
  ctx.arc(dcx, dcy, 17, 0, Math.PI * 2);
  ctx.fillStyle = '#0e7490';
  ctx.fill();
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.font = '700 11px Consolas, "Courier New", monospace';
  ctx.fillStyle = '#f8fafc';
  ctx.textAlign = 'center';
  ctx.fillText('OK', dcx, dcy + 4);

  // Center-bottom: USB DIGSI 5 & FO IEC 61850 ports
  drawRoundedRect(ctx, 194, padY + 164, 52, 42, 4);
  ctx.fillStyle = '#0b1120';
  ctx.fill();
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#475569';
  ctx.fillRect(209, padY + 172, 22, 14);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(214, padY + 176, 12, 6);
  ctx.font = '600 9px Consolas, "Courier New", monospace';
  ctx.fillStyle = '#94a3b8';
  ctx.textAlign = 'center';
  ctx.fillText('DIGSI 5', 220, padY + 200);

  drawRoundedRect(ctx, 252, padY + 164, 54, 42, 4);
  ctx.fillStyle = '#0b1120';
  ctx.fill();
  ctx.strokeStyle = '#0284c7';
  ctx.stroke();
  ctx.fillStyle = gseOn ? '#38bdf8' : '#22c55e';
  ctx.beginPath();
  ctx.arc(269, padY + 179, 4.2, 0, Math.PI * 2);
  ctx.arc(289, padY + 179, 4.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = '600 9px Consolas, "Courier New", monospace';
  ctx.fillStyle = '#7dd3fc';
  ctx.fillText('FO 61850', 279, padY + 200);

  // Right-top: Red O (OPEN) & Green I (CLOSE) Local Switching Pushbuttons
  const swX = 318;
  drawRoundedRect(ctx, swX, padY + 12, 70, 58, 6);
  ctx.fillStyle = '#7f1d1d';
  ctx.fill();
  ctx.strokeStyle = '#ef4444';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = '700 22px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#fecaca';
  ctx.textAlign = 'center';
  ctx.fillText('O', swX + 35, padY + 41);
  ctx.font = '600 10px "Segoe UI", Arial, sans-serif';
  ctx.fillText('OPEN', swX + 35, padY + 59);

  drawRoundedRect(ctx, swX + 78, padY + 12, 70, 58, 6);
  ctx.fillStyle = '#14532d';
  ctx.fill();
  ctx.strokeStyle = '#22c55e';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.font = '700 22px "Segoe UI", Arial, sans-serif';
  ctx.fillStyle = '#bbf7d0';
  ctx.fillText('I', swX + 113, padY + 41);
  ctx.font = '600 10px "Segoe UI", Arial, sans-serif';
  ctx.fillText('CLOSE', swX + 113, padY + 59);

  // Right-bottom: Rotating LOCAL / REMOTE Physical Keyswitch
  drawRoundedRect(ctx, swX, padY + 80, 148, 126, 7);
  ctx.fillStyle = '#0b1220';
  ctx.fill();
  ctx.strokeStyle = isLocal ? '#f59e0b' : '#0284c7';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  ctx.font = '700 10px Consolas, "Courier New", monospace';
  ctx.fillStyle = isLocal ? '#fde68a' : '#7dd3fc';
  ctx.textAlign = 'center';
  ctx.fillText('CONTROL AUTHORITY', swX + 74, padY + 96);

  // LOC / REM position labels around cylinder
  ctx.font = '700 11px Consolas, "Courier New", monospace';
  ctx.fillStyle = isLocal ? '#fbbf24' : '#475569';
  ctx.textAlign = 'left';
  ctx.fillText('LOC', swX + 14, padY + 120);

  ctx.fillStyle = !isLocal ? '#38bdf8' : '#475569';
  ctx.textAlign = 'right';
  ctx.fillText('REM', swX + 134, padY + 120);

  // Metallic keyswitch cylinder
  const kcx = swX + 74;
  const kcy = padY + 148;
  ctx.beginPath();
  ctx.arc(kcx, kcy, 30, 0, Math.PI * 2);
  ctx.fillStyle = '#334155';
  ctx.fill();
  ctx.strokeStyle = isLocal ? '#f59e0b' : '#38bdf8';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(kcx, kcy, 21, 0, Math.PI * 2);
  ctx.fillStyle = '#1e293b';
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Rotated key blade/slot (-40 deg for LOCAL, +40 deg for REMOTE)
  ctx.save();
  ctx.translate(kcx, kcy);
  ctx.rotate(isLocal ? -Math.PI / 4 : Math.PI / 4);
  drawRoundedRect(ctx, -4, -18, 8, 36, 2);
  ctx.fillStyle = isLocal ? '#fbbf24' : '#38bdf8';
  ctx.fill();
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(-1.5, -13, 3, 26);
  ctx.restore();

  ctx.font = '700 11px Consolas, "Courier New", monospace';
  ctx.fillStyle = isLocal ? '#fde68a' : '#a5f3fc';
  ctx.textAlign = 'center';
  ctx.fillText(isLocal ? '● LOCAL ACTIVE' : '● REMOTE SCADA', kcx, padY + 196);
}

/**
 * Generates a high-DPI Siemens SIPROTEC 5 front-panel CanvasTexture with backlit LCD,
 * keypad, rotating LOCAL/REMOTE keyswitch, and live-colored LED indicators.
 */
export function createSiprotecFrontTexture(
  iedId: string,
  model: string,
  bayName: string,
  leds: Record<string, boolean>,
  lastReason?: string,
  options?: SiprotecFrontOptions
): THREE.CanvasTexture {
  const canvas = makeCanvas(512, 768);
  drawSiprotecFrontCanvas(canvas, iedId, model, bayName, leds, lastReason, options);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/**
 * Redraws an existing SIPROTEC 5 CanvasTexture in-place when LEDs, mode, authority,
 * setting group, breaker mimic, or fault reasons change
 * (avoids allocating new WebGL textures during live simulation updates).
 */
export function updateSiprotecFrontTexture(
  texture: THREE.CanvasTexture,
  iedId: string,
  model: string,
  bayName: string,
  leds: Record<string, boolean>,
  lastReason?: string,
  options?: SiprotecFrontOptions
): void {
  const img = texture.image as HTMLCanvasElement | undefined;
  if (!img || typeof img.getContext !== 'function') return;
  drawSiprotecFrontCanvas(img, iedId, model, bayName, leds, lastReason, options);
  texture.needsUpdate = true;
}

/**
 * Generates an industrial brushed-metal-bordered substation nameplate texture
 * for bays, transformers, generators, and capacitor banks.
 */
export function createVoltageSignTexture(
  label: string,
  sublabel: string,
  accentHex: string
): THREE.CanvasTexture {
  const canvas = makeCanvas(512, 192);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // Dark anodized aluminum plate
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, 512, 192);

    // Metallic border frame
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 8;
    ctx.strokeRect(6, 6, 500, 180);

    // Accent bar along top
    ctx.fillStyle = accentHex || '#38BDF8';
    ctx.fillRect(10, 10, 492, 16);

    // Corner rivets
    const rivets = [
      [26, 42],
      [486, 42],
      [26, 166],
      [486, 166],
    ];
    for (const [rx, ry] of rivets) {
      ctx.beginPath();
      ctx.arc(rx, ry, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = '#94a3b8';
      ctx.fill();
    }

    // Main title
    ctx.textAlign = 'center';
    ctx.font = '700 42px "Segoe UI", Arial, sans-serif';
    ctx.fillStyle = '#f8fafc';
    ctx.fillText(label.slice(0, 22), 256, 102);

    // Subtitle
    ctx.font = '600 22px Consolas, "Courier New", monospace';
    ctx.fillStyle = accentHex || '#38BDF8';
    ctx.fillText(sublabel.slice(0, 34), 256, 148);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
