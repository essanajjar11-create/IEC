import * as THREE from 'three';
import type { LoadClass, SiprotecIED } from '../../types/scada';
import {
  TWIN3D_COLORS,
  createDynamicEmissiveMaterial,
  createSiprotecFrontTexture,
  createVoltageSignTexture,
  getMaterials,
  resolveSiprotecLed,
  updateSiprotecFrontTexture,
} from './materials';

/* ============================================================================
 * Public Handle & State Interfaces
 * ============================================================================ */

export type EquipmentKind =
  | 'generator'
  | 'transformer'
  | 'breaker'
  | 'ctvt'
  | 'busbar'
  | 'line'
  | 'capacitor'
  | 'load'
  | 'siprotec'
  | 'pylon'
  | 'fault_arc';

export type PickEntityType = 'bus' | 'branch' | 'breaker' | 'ied' | 'showcase';

export interface PickTarget {
  type: PickEntityType;
  id: string;
  label: string;
  kind?: EquipmentKind;
}

export interface EquipmentHotspot {
  label: string;
  detail: string;
  localPos: [number, number, number];
}

export interface EquipmentLiveState {
  // Common telemetry
  energized?: boolean;
  faulted?: boolean;
  v_pu?: number;
  v_kv?: number;
  frequency_hz?: number;

  // Generator
  p_gen_mw?: number;
  q_gen_mvar?: number;

  // Transformer / Branch / Overhead line
  loading_pct?: number;
  tap?: number;
  p_from_mw?: number;
  q_from_mvar?: number;
  i_from_ka?: number;
  is_closed?: boolean;
  is_tie_switch?: boolean;
  flisr_active?: boolean;
  showPulses?: boolean;

  // Circuit breaker
  status?: 'CLOSED' | 'OPEN' | 'TRIPPED' | 'LOCKOUT' | string;
  earthing_switch_closed?: boolean;
  stuck_breaker?: boolean;

  // Shunt capacitor bank
  shunt_enabled?: boolean;
  rated_mvar?: number;

  // Load substation
  p_load_mw?: number;
  base_p_load_mw?: number;

  // SIPROTEC 5 IED cabinet
  ied_id?: string;
  model?: string;
  bay_name?: string;
  leds?: Record<string, boolean>;
  last_trip_reason?: string;
  control_authority?: 'LOCAL' | 'REMOTE' | string;
  operating_mode?: 'ON' | 'TEST' | 'BLOCKED' | string;
  active_setting_group?: 'A' | 'B' | 'C' | 'D' | string;
  breaker_status?: 'CLOSED' | 'OPEN' | 'TRIPPED' | 'LOCKOUT' | string;
  led_test_active?: boolean;

  // Fault arc
  active?: boolean;
  intensity?: number;
  fault_current_ka?: number;
}

export interface EquipmentHandle {
  group: THREE.Group;
  type: EquipmentKind;
  id: string;
  label: string;
  update: (dt: number, liveState?: EquipmentLiveState) => void;
  setHighlighted: (selected: boolean, hovered: boolean) => void;
  hotspots: EquipmentHotspot[];
  dispose: () => void;
}

export interface OverheadLineHandle extends EquipmentHandle {
  /** Evaluates the center-phase catenary conductor at normalized t in [0, 1]. */
  getPointAt: (t: number) => THREE.Vector3;
  spanLength: number;
}

export interface FaultArcHandle extends EquipmentHandle {
  setActive: (active: boolean) => void;
  setPosition: (pos: THREE.Vector3 | [number, number, number]) => void;
}

export type SiprotecCabinetInput = Pick<SiprotecIED, 'ied_id'> & {
  model: string;
  bay_name?: string;
  leds?: Record<string, boolean>;
  last_trip_reason?: string;
  control_authority?: 'LOCAL' | 'REMOTE' | string;
  operating_mode?: 'ON' | 'TEST' | 'BLOCKED' | string;
  active_setting_group?: 'A' | 'B' | 'C' | 'D' | string;
  breaker_status?: 'CLOSED' | 'OPEN' | 'TRIPPED' | 'LOCKOUT' | string;
  earthing_switch_closed?: boolean;
  led_test_active?: boolean;
};

export type ShowcasePieceId =
  | 'generator'
  | 'transformer'
  | 'breaker'
  | 'ctvt'
  | 'capacitor'
  | 'pylon'
  | 'siprotec';

export interface ShowcasePieceMeta {
  id: ShowcasePieceId;
  title: string;
  shortLabel: string;
  standard: string;
  voltageClass: string;
  description: string;
  cameraDistance: number;
  cameraTargetY: number;
  specs: Array<{ label: string; value: string }>;
}

export const SHOWCASE_PIECES: ShowcasePieceMeta[] = [
  {
    id: 'transformer',
    title: '250 MVA YNd11 Power Transformer',
    shortLabel: 'YNd11 TX',
    standard: 'IEC 60076-1 / -2',
    voltageClass: '15.75 / 220 kV · ONAN/ONAF',
    description:
      'Oil-immersed step-up power transformer with 220 kV porcelain bushings, ONAF cooling fans, Buchholz conservator, and motor-driven OLTC.',
    cameraDistance: 8.6,
    cameraTargetY: 2.3,
    specs: [
      { label: 'Rated Power', value: '250 MVA (ONAN/ONAF)' },
      { label: 'Vector Group', value: 'YNd11 · uk = 12.5%' },
      { label: 'OLTC Range', value: '±10% (17 steps)' },
      { label: 'Protection', value: 'SIPROTEC 7UT85 (87T / 63)' },
    ],
  },
  {
    id: 'breaker',
    title: 'SF6 Live-Tank Circuit Breaker',
    shortLabel: 'SF6 CB',
    standard: 'IEC 62271-100 / -102',
    voltageClass: '245 kV · 40 kA · 3150 A',
    description:
      'Three-pole T-head SF6 live-tank breaker with spring operating mechanism, motorized earthing knife switch, and 50BF lockout diagnostics.',
    cameraDistance: 7.4,
    cameraTargetY: 2.1,
    specs: [
      { label: 'Interrupting Medium', value: 'SF6 Gas (0.65 MPa)' },
      { label: 'Breaking Capacity', value: '40 kA sym / 100 kA peak' },
      { label: 'Operating Time', value: '≤ 40 ms (2 cycles @ 50 Hz)' },
      { label: 'Interlocking', value: 'IEC 61850 CILO + ANSI 25' },
    ],
  },
  {
    id: 'generator',
    title: 'Synchronous Turbine-Generator',
    shortLabel: 'Turbine Gen',
    standard: 'IEC 60034-3',
    voltageClass: '15.75–18 kV · 50 Hz · 3000 RPM',
    description:
      'Two-pole cylindrical-rotor synchronous generator coupled to steam/gas turbine with brushless exciter and isolated-phase bus ducts.',
    cameraDistance: 8.8,
    cameraTargetY: 1.65,
    specs: [
      { label: 'Rated Speed', value: '3000 RPM (50.00 Hz)' },
      { label: 'Excitation', value: 'Brushless AVR + PSS' },
      { label: 'Cooling', value: 'Air-to-Water Closed Loop' },
      { label: 'Terminal Bus', value: '3-Phase Isolated Phase Duct' },
    ],
  },
  {
    id: 'ctvt',
    title: 'IEC 61869 CT & CVT Instrument Bay',
    shortLabel: 'CT / CVT',
    standard: 'IEC 61869-2 / -5',
    voltageClass: '220 kV · 5P20 / 0.2S',
    description:
      'Paired oil-immersed hairpin Current Transformer and Capacitive Voltage Transformer feeding an IEC 61850-9-2 Merging Unit marshalling box.',
    cameraDistance: 7.2,
    cameraTargetY: 2.1,
    specs: [
      { label: 'CT Ratio / Class', value: '1200/1 A · 5P20 & 0.2S' },
      { label: 'CVT Ratio / Class', value: '220 kV / 110 V · 3P / 0.2' },
      { label: 'BIL Withstand', value: '1050 kV (1.2/50 µs)' },
      { label: 'Process Bus', value: 'IEC 61850-9-2LE Sampled Values' },
    ],
  },
  {
    id: 'capacitor',
    title: 'HV Shunt Capacitor Bank',
    shortLabel: 'Shunt Cap',
    standard: 'IEC 60871-1',
    voltageClass: '220 kV · 25 Mvar Reactive',
    description:
      'Insulator-elevated double-star HV shunt capacitor rack with fused porcelain-bushing cans and series air-core damping reactors.',
    cameraDistance: 6.8,
    cameraTargetY: 1.55,
    specs: [
      { label: 'Reactive Output', value: '25.0 Mvar @ 1.00 pu' },
      { label: 'Bank Topology', value: 'Double-Wye Ungrounded' },
      { label: 'Inrush Damping', value: '6% Air-Core Series Reactor' },
      { label: 'Switching', value: 'Auto Volt-VAR / SCADA Control' },
    ],
  },
  {
    id: 'pylon',
    title: '220 kV Lattice Transmission Pylon',
    shortLabel: 'HV Pylon',
    standard: 'EN 50341 / IEC 60826',
    voltageClass: '220 kV · ACSR 300/50 mm²',
    description:
      'Galvanized steel self-supporting suspension pylon carrying 3-phase sagged ACSR conductors on porcelain insulator strings and peak OPGW.',
    cameraDistance: 12.2,
    cameraTargetY: 3.9,
    specs: [
      { label: 'Conductor Spec', value: 'ACSR 300/50 mm² (Twin)' },
      { label: 'Insulation', value: '14-Disc Porcelain Suspension' },
      { label: 'Shield Wire', value: '48-Fiber OPGW Lightning Peak' },
      { label: 'Protection', value: '7SA87 Distance (21) / 87L' },
    ],
  },
  {
    id: 'siprotec',
    title: 'Siemens SIPROTEC 5 Relay Cabinet',
    shortLabel: 'SIPROTEC 5',
    standard: 'IEC 61850 Ed.2.1',
    voltageClass: '19" Protection & Bay Control',
    description:
      '19-inch substation protection cabinet housing a Siemens SIPROTEC 5 modular IED with live HMI LCD, status LEDs, GOOSE fiber port, and Andon beacon.',
    cameraDistance: 4.4,
    cameraTargetY: 1.25,
    specs: [
      { label: 'IED Hardware', value: 'SIPROTEC 5 (7SA87 / 7UT85)' },
      { label: 'Protocols', value: 'IEC 61850 MMS + GOOSE (<4 ms)' },
      { label: 'Functions', value: '21 / 87T / 50BF / 79 / 86 / CILO' },
      { label: 'Oscillography', value: 'COMTRADE IEEE C37.111' },
    ],
  },
];

/* ============================================================================
 * Internal Geometry, Resource Tracking & Sub-Assembly Helpers
 * ============================================================================ */

interface OwnedResources {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  trackTex: <T extends THREE.Texture>(t: T) => T;
  dispose: () => void;
}

function createOwnedResources(): OwnedResources {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  return {
    geometries,
    materials,
    textures,
    trackGeo<T extends THREE.BufferGeometry>(g: T): T {
      geometries.push(g);
      return g;
    },
    trackMat<T extends THREE.Material>(m: T): T {
      materials.push(m);
      return m;
    },
    trackTex<T extends THREE.Texture>(t: T): T {
      textures.push(t);
      return t;
    },
    dispose() {
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
      geometries.length = 0;
      materials.length = 0;
      textures.length = 0;
    },
  };
}

function toVec3(v: THREE.Vector3 | [number, number, number]): THREE.Vector3 {
  return v instanceof THREE.Vector3 ? v.clone() : new THREE.Vector3(v[0], v[1], v[2]);
}

function finalizePickAndShadows(group: THREE.Group, target: PickTarget): void {
  group.userData.pickTarget = target;
  group.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.userData.pickTarget = target;
      if (!obj.userData.noShadow) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    }
  });
}

/**
 * Creates a crisp CAD-style glowing perimeter selection/hover frame on the base pad
 * without mutating any shared cached PBR materials.
 */
function createHighlightFrame(
  width: number,
  depth: number,
  res: OwnedResources,
  y = 0.04
): { group: THREE.Group; setHighlighted: (selected: boolean, hovered: boolean) => void } {
  const frameGroup = new THREE.Group();
  frameGroup.visible = false;

  const mat = res.trackMat(
    new THREE.MeshBasicMaterial({
      color: TWIN3D_COLORS.selectHighlight,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    })
  );

  const barThickness = 0.08;
  const hw = width / 2 + 0.14;
  const hd = depth / 2 + 0.14;

  const geoX = res.trackGeo(new THREE.BoxGeometry(hw * 2 + barThickness, 0.04, barThickness));
  const geoZ = res.trackGeo(new THREE.BoxGeometry(barThickness, 0.04, hd * 2 - barThickness));
  const postGeo = res.trackGeo(new THREE.BoxGeometry(0.07, 0.42, 0.07));

  const front = new THREE.Mesh(geoX, mat);
  front.position.set(0, y, hd);
  const back = new THREE.Mesh(geoX, mat);
  back.position.set(0, y, -hd);
  const left = new THREE.Mesh(geoZ, mat);
  left.position.set(-hw, y, 0);
  const right = new THREE.Mesh(geoZ, mat);
  right.position.set(hw, y, 0);

  const corners: Array<[number, number]> = [
    [-hw, -hd],
    [hw, -hd],
    [-hw, hd],
    [hw, hd],
  ];
  for (const [cx, cz] of corners) {
    const post = new THREE.Mesh(postGeo, mat);
    post.position.set(cx, y + 0.2, cz);
    post.userData.noShadow = true;
    frameGroup.add(post);
  }

  for (const m of [front, back, left, right]) {
    m.userData.noShadow = true;
    frameGroup.add(m);
  }

  return {
    group: frameGroup,
    setHighlighted(selected: boolean, hovered: boolean) {
      if (!selected && !hovered) {
        frameGroup.visible = false;
        return;
      }
      frameGroup.visible = true;
      mat.color.setHex(selected ? TWIN3D_COLORS.selectHighlight : TWIN3D_COLORS.hoverHighlight);
      mat.opacity = selected ? 0.92 : 0.48;
    },
  };
}

/**
 * Builds an oriented structural steel strut / pipe cylinder between exact 3D endpoints.
 */
function buildStrutBetween(
  p1: THREE.Vector3,
  p2: THREE.Vector3,
  radius: number,
  material: THREE.Material,
  res: OwnedResources,
  radialSegments = 6
): THREE.Mesh {
  const delta = new THREE.Vector3().subVectors(p2, p1);
  const len = Math.max(delta.length(), 0.001);
  const geo = res.trackGeo(new THREE.CylinderGeometry(radius, radius, len, radialSegments));
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.copy(p1).addScaledVector(delta, 0.5);
  const up = new THREE.Vector3(0, 1, 0);
  const dir = delta.clone().normalize();
  if (Math.abs(dir.y) > 0.9999) {
    if (dir.y < 0) mesh.rotation.x = Math.PI;
  } else {
    mesh.quaternion.setFromUnitVectors(up, dir);
  }
  return mesh;
}

/**
 * Builds an authentic IEC shedded porcelain insulator column as a single smooth LatheGeometry
 * with alternating major/minor weather sheds, cast mounting flange, top terminal cap,
 * and optional 220 kV aluminum corona grading ring.
 */
function buildPorcelainInsulator(
  options: {
    height: number;
    coreRadius: number;
    shedRadius: number;
    shedCount: number;
    material: THREE.Material;
    flangeRadius?: number;
    withCoronaRing?: boolean;
    coronaRadius?: number;
  },
  res: OwnedResources
): THREE.Group {
  const mats = getMaterials();
  const group = new THREE.Group();
  const {
    height,
    coreRadius,
    shedRadius,
    shedCount,
    material,
    flangeRadius = shedRadius * 0.92,
    withCoronaRing = false,
    coronaRadius = shedRadius * 1.65,
  } = options;

  const flangeH = Math.min(0.11, height * 0.08);
  const capH = Math.min(0.12, height * 0.08);
  const bodyBottom = flangeH;
  const bodyTop = Math.max(bodyBottom + 0.1, height - capH);
  const bodyH = bodyTop - bodyBottom;

  // Base cast-aluminum mounting flange
  const flangeGeo = res.trackGeo(new THREE.CylinderGeometry(flangeRadius * 0.86, flangeRadius, flangeH, 16));
  const flange = new THREE.Mesh(flangeGeo, mats.galvanizedSteelDark);
  flange.position.y = flangeH / 2;
  group.add(flange);

  // Shedded porcelain body using LatheGeometry (1 draw call for all weather sheds!)
  const pts: THREE.Vector2[] = [new THREE.Vector2(coreRadius * 0.95, bodyBottom)];
  const step = bodyH / Math.max(shedCount, 2);
  for (let i = 0; i < shedCount; i++) {
    const y0 = bodyBottom + i * step;
    const isMajor = i % 2 === 0;
    const rOuter = isMajor ? shedRadius : coreRadius + (shedRadius - coreRadius) * 0.72;
    pts.push(new THREE.Vector2(coreRadius, y0 + step * 0.12));
    pts.push(new THREE.Vector2(rOuter * 0.92, y0 + step * 0.3));
    pts.push(new THREE.Vector2(rOuter, y0 + step * 0.44));
    pts.push(new THREE.Vector2(rOuter * 0.96, y0 + step * 0.6));
    pts.push(new THREE.Vector2(coreRadius * 1.06, y0 + step * 0.78));
    pts.push(new THREE.Vector2(coreRadius, y0 + step * 0.95));
  }
  pts.push(new THREE.Vector2(coreRadius * 0.92, bodyTop));

  const latheGeo = res.trackGeo(new THREE.LatheGeometry(pts, 18));
  const porcelain = new THREE.Mesh(latheGeo, material);
  group.add(porcelain);

  // Top metallic terminal dome / stem cap
  const capGeo = res.trackGeo(new THREE.CylinderGeometry(coreRadius * 0.72, coreRadius * 1.08, capH, 14));
  const cap = new THREE.Mesh(capGeo, mats.aluminumBusbar);
  cap.position.y = bodyTop + capH / 2;
  group.add(cap);

  const stemGeo = res.trackGeo(new THREE.CylinderGeometry(coreRadius * 0.24, coreRadius * 0.24, capH * 1.25, 10));
  const stem = new THREE.Mesh(stemGeo, mats.copperBusDuct);
  stem.position.y = bodyTop + capH + capH * 0.55;
  group.add(stem);

  // Optional 220 kV HV corona grading torus ring + 3 radial spokes
  if (withCoronaRing) {
    const ringY = bodyTop + capH * 0.45;
    const torusGeo = res.trackGeo(new THREE.TorusGeometry(coronaRadius, Math.max(0.022, coreRadius * 0.19), 10, 24));
    const ring = new THREE.Mesh(torusGeo, mats.aluminumBusbar);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = ringY;
    group.add(ring);

    const spokeGeo = res.trackGeo(new THREE.CylinderGeometry(0.014, 0.014, coronaRadius, 6));
    for (let s = 0; s < 3; s++) {
      const ang = (s * Math.PI * 2) / 3;
      const spoke = new THREE.Mesh(spokeGeo, mats.aluminumBusbar);
      spoke.rotation.z = Math.PI / 2;
      spoke.rotation.y = ang;
      spoke.position.set(
        Math.cos(ang) * (coronaRadius * 0.5),
        ringY,
        -Math.sin(ang) * (coronaRadius * 0.5)
      );
      group.add(spoke);
    }
  }

  return group;
}

/**
 * Builds an industrial aluminum-framed nameplate sign mesh with CanvasTexture.
 */
function buildNameplateSign(
  label: string,
  sublabel: string,
  accentHex: string,
  width: number,
  height: number,
  res: OwnedResources
): THREE.Mesh {
  const tex = res.trackTex(createVoltageSignTexture(label, sublabel, accentHex));
  const mat = res.trackMat(
    new THREE.MeshStandardMaterial({
      map: tex,
      emissive: 0xffffff,
      emissiveMap: tex,
      emissiveIntensity: 0.24,
      roughness: 0.4,
      metalness: 0.2,
    })
  );
  const geo = res.trackGeo(new THREE.PlaneGeometry(width, height));
  const mesh = new THREE.Mesh(geo, mat);
  mesh.userData.noShadow = true;
  return mesh;
}

/**
 * Builds a realistic galvanized steel 220 kV lattice transmission tower grounded at y = 0,
 * returning the tower Group and exact attachment tip points (left, center, right, peak).
 */
function buildLatticePylonAssembly(
  height: number,
  phaseSpacing: number,
  res: OwnedResources
): {
  group: THREE.Group;
  phaseAttachY: number;
  insulatorBottomY: number;
  peakY: number;
} {
  const mats = getMaterials();
  const tower = new THREE.Group();

  const baseHalf = Math.max(0.85, height * 0.14);
  const waistHalf = Math.max(0.32, height * 0.052);
  const topHalf = Math.max(0.18, height * 0.028);
  const waistY = height * 0.68;
  const crossarmY = height * 0.78;
  const peakY = height;

  // 4 Poured concrete foundation piers
  const pierGeo = res.trackGeo(new THREE.BoxGeometry(0.46, 0.42, 0.46));
  const cornersSign: Array<[number, number]> = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  for (const [sx, sz] of cornersSign) {
    const pier = new THREE.Mesh(pierGeo, mats.concrete);
    pier.position.set(sx * baseHalf, 0.21, sz * baseHalf);
    tower.add(pier);
  }

  // Compute tier elevation ring corners (6 tiers from base -> waist -> top)
  const tiers = [
    { y: 0.35, h: baseHalf },
    { y: height * 0.18, h: THREE.MathUtils.lerp(baseHalf, waistHalf, 0.32) },
    { y: height * 0.36, h: THREE.MathUtils.lerp(baseHalf, waistHalf, 0.62) },
    { y: height * 0.53, h: THREE.MathUtils.lerp(baseHalf, waistHalf, 0.85) },
    { y: waistY, h: waistHalf },
    { y: crossarmY, h: THREE.MathUtils.lerp(waistHalf, topHalf, 0.45) },
    { y: height * 0.9, h: topHalf },
  ];

  const legRadius = Math.max(0.045, height * 0.0075);
  const braceRadius = legRadius * 0.58;

  for (let t = 0; t < tiers.length - 1; t++) {
    const low = tiers[t];
    const high = tiers[t + 1];

    for (let c = 0; c < 4; c++) {
      const [sx, sz] = cornersSign[c];
      const [nx, nz] = cornersSign[(c + 1) % 4];

      const pLow = new THREE.Vector3(sx * low.h, low.y, sz * low.h);
      const pHigh = new THREE.Vector3(sx * high.h, high.y, sz * high.h);
      const pLowNext = new THREE.Vector3(nx * low.h, low.y, nz * low.h);
      const pHighNext = new THREE.Vector3(nx * high.h, high.y, nz * high.h);

      // Corner main leg angle-iron
      tower.add(buildStrutBetween(pLow, pHigh, legRadius, mats.galvanizedSteel, res, 5));
      // Horizontal perimeter girt
      tower.add(buildStrutBetween(pHigh, pHighNext, braceRadius * 0.9, mats.galvanizedSteel, res, 4));
      // X-bracing diagonals on each tower face
      tower.add(buildStrutBetween(pLow, pHighNext, braceRadius, mats.galvanizedSteelDark, res, 4));
      tower.add(buildStrutBetween(pLowNext, pHigh, braceRadius, mats.galvanizedSteelDark, res, 4));
    }
  }

  // Peak lightning / OPGW ground-wire horn pyramid
  const peakPt = new THREE.Vector3(0, peakY, 0);
  const topTier = tiers[tiers.length - 1];
  for (const [sx, sz] of cornersSign) {
    const pTop = new THREE.Vector3(sx * topTier.h, topTier.y, sz * topTier.h);
    tower.add(buildStrutBetween(pTop, peakPt, legRadius * 0.82, mats.galvanizedSteel, res, 5));
  }

  // Aviation obstruction red beacon at peak tip
  const peakBeaconGeo = res.trackGeo(new THREE.SphereGeometry(0.09, 10, 10));
  const peakBeacon = new THREE.Mesh(peakBeaconGeo, mats.statusFaultCrimson);
  peakBeacon.position.set(0, peakY + 0.1, 0);
  peakBeacon.userData.noShadow = true;
  tower.add(peakBeacon);

  // Horizontal Trussed Crossarm along local Z axis (perpendicular to conductor run along local X)
  const armSpan = phaseSpacing + 0.35;
  const armDepth = topHalf * 1.45;
  const armTopY = crossarmY + height * 0.085;

  // Lower main crossarm chords + upper tie-back chords
  const armChordGeo = res.trackGeo(new THREE.BoxGeometry(armDepth * 1.35, 0.09, armSpan * 2));
  const armChord = new THREE.Mesh(armChordGeo, mats.galvanizedSteel);
  armChord.position.set(0, crossarmY, 0);
  tower.add(armChord);

  for (const side of [-1, 1]) {
    const tip = new THREE.Vector3(0, crossarmY, side * armSpan);
    const upperAnchorFront = new THREE.Vector3(armDepth * 0.55, armTopY, side * waistHalf * 0.65);
    const upperAnchorBack = new THREE.Vector3(-armDepth * 0.55, armTopY, side * waistHalf * 0.65);
    const lowerBraceFront = new THREE.Vector3(armDepth * 0.6, crossarmY - 0.55, side * waistHalf * 0.7);
    const lowerBraceBack = new THREE.Vector3(-armDepth * 0.6, crossarmY - 0.55, side * waistHalf * 0.7);
    const midPt = new THREE.Vector3(0, crossarmY, side * armSpan * 0.52);

    tower.add(buildStrutBetween(upperAnchorFront, tip, braceRadius * 1.15, mats.galvanizedSteel, res, 5));
    tower.add(buildStrutBetween(upperAnchorBack, tip, braceRadius * 1.15, mats.galvanizedSteel, res, 5));
    tower.add(buildStrutBetween(lowerBraceFront, midPt, braceRadius, mats.galvanizedSteelDark, res, 4));
    tower.add(buildStrutBetween(lowerBraceBack, midPt, braceRadius, mats.galvanizedSteelDark, res, 4));
  }

  // 3 Hanging Suspension Porcelain Insulator Strings (L1 at -phaseSpacing, L2 at 0, L3 at +phaseSpacing)
  const insLen = Math.min(1.05, height * 0.13);
  const phaseOffsets = [-phaseSpacing, 0, phaseSpacing];
  for (const pz of phaseOffsets) {
    const ins = buildPorcelainInsulator(
      {
        height: insLen,
        coreRadius: 0.055,
        shedRadius: 0.125,
        shedCount: 7,
        material: mats.porcelainBrown,
        withCoronaRing: false,
      },
      res
    );
    // Hang downward from crossarmY
    ins.rotation.x = Math.PI;
    ins.position.set(0, crossarmY - 0.04, pz);
    tower.add(ins);

    // Conductor suspension clamp shoe at bottom of string
    const shoeGeo = res.trackGeo(new THREE.BoxGeometry(0.28, 0.09, 0.1));
    const shoe = new THREE.Mesh(shoeGeo, mats.aluminumBusbar);
    shoe.position.set(0, crossarmY - 0.04 - insLen, pz);
    tower.add(shoe);
  }

  return {
    group: tower,
    phaseAttachY: crossarmY,
    insulatorBottomY: crossarmY - 0.04 - insLen,
    peakY,
  };
}

/**
 * Builds a realistic 12.66 kV MV concrete/treated-wood distribution pole with steel crossarm,
 * V-braces, 3 glazed porcelain pin insulators, and lightning arresters.
 */
function buildDistributionPoleAssembly(
  height: number,
  phaseSpacing: number,
  res: OwnedResources
): { group: THREE.Group; conductorY: number } {
  const mats = getMaterials();
  const poleGroup = new THREE.Group();

  // Concrete collar footing
  const footingGeo = res.trackGeo(new THREE.CylinderGeometry(0.26, 0.32, 0.3, 10));
  const footing = new THREE.Mesh(footingGeo, mats.concrete);
  footing.position.y = 0.15;
  poleGroup.add(footing);

  // Tapered distribution pole shaft
  const shaftGeo = res.trackGeo(new THREE.CylinderGeometry(0.11, 0.18, height, 12));
  const shaft = new THREE.Mesh(shaftGeo, mats.woodPole);
  shaft.position.y = height / 2;
  poleGroup.add(shaft);

  // Galvanized steel crossarm along local Z axis
  const armY = height - 0.55;
  const armLen = phaseSpacing * 2 + 0.55;
  const armGeo = res.trackGeo(new THREE.BoxGeometry(0.12, 0.13, armLen));
  const arm = new THREE.Mesh(armGeo, mats.galvanizedSteel);
  arm.position.set(0.08, armY, 0);
  poleGroup.add(arm);

  // Flat-bar V-braces supporting crossarm
  for (const side of [-1, 1]) {
    poleGroup.add(
      buildStrutBetween(
        new THREE.Vector3(0.08, armY - 0.72, 0),
        new THREE.Vector3(0.08, armY - 0.04, side * phaseSpacing * 0.72),
        0.022,
        mats.galvanizedSteelDark,
        res,
        4
      )
    );
  }

  // 3 Porcelain pin insulators + surge arresters
  const insH = 0.28;
  for (const pz of [-phaseSpacing, 0, phaseSpacing]) {
    const pinIns = buildPorcelainInsulator(
      {
        height: insH,
        coreRadius: 0.04,
        shedRadius: 0.085,
        shedCount: 3,
        material: mats.porcelainGrey,
      },
      res
    );
    pinIns.position.set(0.08, armY + 0.06, pz);
    poleGroup.add(pinIns);
  }

  return { group: poleGroup, conductorY: armY + 0.06 + insH };
}

/* ============================================================================
 * 1. SYNCHRONOUS TURBINE-GENERATOR (createGenerator3D)
 * ============================================================================ */

export function createGenerator3D(busId: number, name: string): EquipmentHandle {
  const mats = getMaterials();
  const res = createOwnedResources();
  const group = new THREE.Group();
  group.name = `generator_${busId}`;

  // Stepped concrete foundation pad (grounded at y = 0)
  const padGeo = res.trackGeo(new THREE.BoxGeometry(6.0, 0.34, 3.0));
  const pad = new THREE.Mesh(padGeo, mats.concrete);
  pad.position.y = 0.17;
  group.add(pad);

  const curbGeo = res.trackGeo(new THREE.BoxGeometry(5.6, 0.12, 2.62));
  const curb = new THREE.Mesh(curbGeo, mats.concreteDark);
  curb.position.y = 0.4;
  group.add(curb);

  // Safety hazard kick-strip on front pad edge
  const kickGeo = res.trackGeo(new THREE.BoxGeometry(5.96, 0.08, 0.05));
  const kick = new THREE.Mesh(kickGeo, mats.hazardStripe);
  kick.position.set(0, 0.31, 1.5);
  group.add(kick);

  const shaftY = 1.48;

  // Heavy cast-steel bedplate pedestals supporting stator, turbine, and exciter
  const pedGeo = res.trackGeo(new THREE.BoxGeometry(5.2, 0.22, 1.85));
  const ped = new THREE.Mesh(pedGeo, mats.galvanizedSteelDark);
  ped.position.y = 0.56;
  group.add(ped);

  // Ribbed Cylindrical Stator Barrel (center x = 0.15)
  const statorLen = 2.45;
  const statorRadius = 0.96;
  const statorBarrelGeo = res.trackGeo(new THREE.CylinderGeometry(statorRadius, statorRadius, statorLen, 28));
  const statorBarrel = new THREE.Mesh(statorBarrelGeo, mats.generatorStator);
  statorBarrel.rotation.z = Math.PI / 2;
  statorBarrel.position.set(0.15, shaftY, 0);
  group.add(statorBarrel);

  // 10 circumferential stator cooling ribs
  const ribGeo = res.trackGeo(new THREE.TorusGeometry(statorRadius + 0.03, 0.036, 8, 28));
  for (let i = 0; i < 10; i++) {
    const rx = 0.15 - statorLen * 0.42 + (i * statorLen * 0.84) / 9;
    const rib = new THREE.Mesh(ribGeo, mats.galvanizedSteelDark);
    rib.rotation.y = Math.PI / 2;
    rib.position.set(rx, shaftY, 0);
    group.add(rib);
  }

  // Bolted stator end-shields (left & right)
  const shieldGeo = res.trackGeo(new THREE.CylinderGeometry(statorRadius * 0.72, statorRadius * 0.98, 0.22, 24));
  const shieldL = new THREE.Mesh(shieldGeo, mats.turbineCasing);
  shieldL.rotation.z = Math.PI / 2;
  shieldL.position.set(0.15 - statorLen / 2 - 0.1, shaftY, 0);
  group.add(shieldL);

  const shieldR = new THREE.Mesh(shieldGeo, mats.turbineCasing);
  shieldR.rotation.z = -Math.PI / 2;
  shieldR.position.set(0.15 + statorLen / 2 + 0.1, shaftY, 0);
  group.add(shieldR);

  // Top Air-to-Water Cooler Hood & Louver Acoustic Enclosure
  const hoodGeo = res.trackGeo(new THREE.BoxGeometry(2.1, 0.62, 1.56));
  const hood = new THREE.Mesh(hoodGeo, mats.generatorStator);
  hood.position.set(0.15, shaftY + statorRadius + 0.18, 0);
  group.add(hood);

  // Side louver vent grilles on top hood
  const louverGeo = res.trackGeo(new THREE.BoxGeometry(1.72, 0.06, 1.62));
  for (let l = 0; l < 4; l++) {
    const louver = new THREE.Mesh(louverGeo, mats.cabinetDark);
    louver.position.set(0.15, shaftY + statorRadius + 0.02 + l * 0.12, 0);
    group.add(louver);
  }

  // Top Energized Beacon Ring around cooler crown
  const beaconMat = res.trackMat(createDynamicEmissiveMaterial(TWIN3D_COLORS.hvCyan, 1.35));
  const beaconGeo = res.trackGeo(new THREE.TorusGeometry(0.54, 0.048, 12, 32));
  const beaconRing = new THREE.Mesh(beaconGeo, beaconMat);
  beaconRing.rotation.x = Math.PI / 2;
  beaconRing.position.set(0.15, shaftY + statorRadius + 0.54, 0);
  beaconRing.userData.noShadow = true;
  group.add(beaconRing);

  const crownCapGeo = res.trackGeo(new THREE.CylinderGeometry(0.48, 0.52, 0.1, 24));
  const crownCap = new THREE.Mesh(crownCapGeo, mats.cabinetDark);
  crownCap.position.set(0.15, shaftY + statorRadius + 0.52, 0);
  group.add(crownCap);

  // Steam / Gas Turbine Casing (-X side) + Vertical Exhaust Stack
  const turbineGeo = res.trackGeo(new THREE.CylinderGeometry(0.68, 0.92, 1.15, 24));
  const turbine = new THREE.Mesh(turbineGeo, mats.turbineCasing);
  turbine.rotation.z = Math.PI / 2;
  turbine.position.set(-2.12, shaftY, 0);
  group.add(turbine);

  const turbineEndGeo = res.trackGeo(new THREE.CylinderGeometry(0.42, 0.68, 0.28, 20));
  const turbineEnd = new THREE.Mesh(turbineEndGeo, mats.galvanizedSteelDark);
  turbineEnd.rotation.z = Math.PI / 2;
  turbineEnd.position.set(-2.78, shaftY, 0);
  group.add(turbineEnd);

  // Tall flanged exhaust stack rising from turbine casing
  const stackGeo = res.trackGeo(new THREE.CylinderGeometry(0.28, 0.34, 1.65, 16));
  const stack = new THREE.Mesh(stackGeo, mats.galvanizedSteel);
  stack.position.set(-2.22, shaftY + 1.25, -0.15);
  group.add(stack);

  const stackFlangeGeo = res.trackGeo(new THREE.CylinderGeometry(0.38, 0.38, 0.08, 16));
  const stackFlange = new THREE.Mesh(stackFlangeGeo, mats.galvanizedSteelDark);
  stackFlange.position.set(-2.22, shaftY + 1.98, -0.15);
  group.add(stackFlange);

  const stackCapGeo = res.trackGeo(new THREE.ConeGeometry(0.4, 0.18, 16));
  const stackCap = new THREE.Mesh(stackCapGeo, mats.cabinetDark);
  stackCap.position.set(-2.22, shaftY + 2.24, -0.15);
  group.add(stackCap);

  // Brushless Exciter Housing (+X side)
  const exciterGeo = res.trackGeo(new THREE.CylinderGeometry(0.56, 0.56, 0.92, 20));
  const exciter = new THREE.Mesh(exciterGeo, mats.generatorStator);
  exciter.rotation.z = Math.PI / 2;
  exciter.position.set(2.34, shaftY, 0);
  group.add(exciter);

  const exciterCapGeo = res.trackGeo(new THREE.CylinderGeometry(0.46, 0.56, 0.16, 20));
  const exciterCap = new THREE.Mesh(exciterCapGeo, mats.cabinetDark);
  exciterCap.rotation.z = -Math.PI / 2;
  exciterCap.position.set(2.86, shaftY, 0);
  group.add(exciterCap);

  // Bearing Pedestals cradling exposed rotating shafts
  const bearingGeo = res.trackGeo(new THREE.BoxGeometry(0.24, 0.88, 0.62));
  for (const bx of [-1.42, 1.68]) {
    const bearing = new THREE.Mesh(bearingGeo, mats.galvanizedSteelDark);
    bearing.position.set(bx, 1.02, 0);
    group.add(bearing);
  }

  // ROTATING STEEL SHAFT & BOLTED COUPLING ASSEMBLY (rotates proportional to frequency_hz!)
  const shaftGroup = new THREE.Group();
  shaftGroup.position.set(0, shaftY, 0);
  group.add(shaftGroup);

  const mainShaftGeo = res.trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 4.9, 18));
  const mainShaft = new THREE.Mesh(mainShaftGeo, mats.polishedShaft);
  mainShaft.rotation.z = Math.PI / 2;
  shaftGroup.add(mainShaft);

  // High-visibility bolted flange couplings at turbine-stator gap (-1.35) & stator-exciter gap (+1.65)
  const discGeo = res.trackGeo(new THREE.CylinderGeometry(0.38, 0.38, 0.14, 20));
  const boltGeo = res.trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 0.22, 8));
  const stripeGeo = res.trackGeo(new THREE.BoxGeometry(0.16, 0.09, 0.78));
  for (const cx of [-1.36, 1.68]) {
    const disc = new THREE.Mesh(discGeo, mats.polishedShaft);
    disc.rotation.z = Math.PI / 2;
    disc.position.x = cx;
    shaftGroup.add(disc);

    // Painted stroboscopic safety stripe across coupling so spin is unmistakable
    const stripe = new THREE.Mesh(stripeGeo, mats.hazardStripe);
    stripe.position.x = cx;
    shaftGroup.add(stripe);

    for (let b = 0; b < 6; b++) {
      const ang = (b * Math.PI * 2) / 6;
      const bolt = new THREE.Mesh(boltGeo, mats.copperBusDuct);
      bolt.rotation.z = Math.PI / 2;
      bolt.position.set(cx, Math.cos(ang) * 0.28, Math.sin(ang) * 0.28);
      shaftGroup.add(bolt);
    }
  }

  // 3-Phase Insulated Terminal Risers (Isolated Phase Bus Ducts exiting rear/top of stator)
  const ductVertGeo = res.trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 1.35, 14));
  const ductHorizGeo = res.trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.65, 14));
  for (let p = -1; p <= 1; p++) {
    const px = 0.15 + p * 0.56;
    const horiz = new THREE.Mesh(ductHorizGeo, mats.aluminumBusbar);
    horiz.rotation.x = Math.PI / 2;
    horiz.position.set(px, shaftY + 0.32, -1.06);
    group.add(horiz);

    const vert = new THREE.Mesh(ductVertGeo, mats.aluminumBusbar);
    vert.position.set(px, shaftY + 0.94, -1.32);
    group.add(vert);

    const terminalIns = buildPorcelainInsulator(
      {
        height: 0.56,
        coreRadius: 0.06,
        shedRadius: 0.115,
        shedCount: 4,
        material: mats.porcelainGrey,
      },
      res
    );
    terminalIns.position.set(px, shaftY + 1.56, -1.32);
    group.add(terminalIns);
  }

  // Front Nameplate Sign
  const nameplate = buildNameplateSign(name, 'SYNCHRONOUS GEN · 50 Hz', '#38BDF8', 1.55, 0.54, res);
  nameplate.position.set(0.15, 1.46, 1.02);
  group.add(nameplate);

  // Selection / Hover Highlight Frame
  const highlight = createHighlightFrame(6.0, 3.0, res);
  group.add(highlight.group);

  finalizePickAndShadows(group, {
    type: 'bus',
    id: String(busId),
    label: name,
    kind: 'generator',
  });

  let elapsed = 0;
  let currentOmega = 6.0;

  return {
    group,
    type: 'generator',
    id: String(busId),
    label: name,
    hotspots: [
      {
        label: 'Stator Barrel',
        detail: '2-pole laminated stator core with ribbed air-to-water cooler hood',
        localPos: [0.15, 2.35, 0.6],
      },
      {
        label: 'Rotating Shaft Coupling',
        detail: 'Forged turbine-generator shaft rotating synchronously at 50 Hz (3000 RPM)',
        localPos: [-1.36, 1.58, 0.35],
      },
      {
        label: 'Brushless Exciter',
        detail: 'Rotating-diode AVR excitation system with automatic voltage regulation',
        localPos: [2.36, 1.65, 0.45],
      },
      {
        label: '3-Phase Terminal Duct',
        detail: 'Isolated-phase aluminum bus duct (IPB) feeding step-up transformer LV',
        localPos: [0.15, 3.15, -1.32],
      },
    ],
    update(dt: number, liveState?: EquipmentLiveState) {
      elapsed += dt;
      const energized = liveState?.energized ?? true;
      const faulted = Boolean(liveState?.faulted);
      const freq = liveState?.frequency_hz ?? (energized ? 50 : 0);

      // Smoothly track angular velocity proportional to frequency_hz
      const targetOmega = energized ? Math.max(0, (freq / 50) * 7.5) : 0;
      currentOmega += (targetOmega - currentOmega) * Math.min(1, dt * 4);
      shaftGroup.rotation.x += currentOmega * dt;

      if (faulted) {
        const pulse = 0.9 + 0.9 * Math.abs(Math.sin(elapsed * 12));
        beaconMat.color.setHex(TWIN3D_COLORS.faultCrimson);
        beaconMat.emissive.setHex(TWIN3D_COLORS.faultCrimson);
        beaconMat.emissiveIntensity = pulse;
      } else if (energized) {
        const breathe = 1.05 + 0.25 * Math.sin(elapsed * 2.4);
        beaconMat.color.setHex(TWIN3D_COLORS.hvCyan);
        beaconMat.emissive.setHex(TWIN3D_COLORS.hvCyan);
        beaconMat.emissiveIntensity = breathe;
      } else {
        beaconMat.color.setHex(TWIN3D_COLORS.deadSlate);
        beaconMat.emissive.setHex(TWIN3D_COLORS.deadSlate);
        beaconMat.emissiveIntensity = 0.08;
      }
    },
    setHighlighted: highlight.setHighlighted,
    dispose: res.dispose,
  };
}

/* ============================================================================
 * 2. YNd11 POWER TRANSFORMER (createTransformer3D)
 * ============================================================================ */

export function createTransformer3D(
  branchId: string,
  name: string,
  ratedMva = 250
): EquipmentHandle {
  const mats = getMaterials();
  const res = createOwnedResources();
  const group = new THREE.Group();
  group.name = `transformer_${branchId}`;

  // Concrete oil-containment bund pit with perimeter curb + recessed steel grate
  const bundOuterGeo = res.trackGeo(new THREE.BoxGeometry(4.8, 0.28, 3.5));
  const bundOuter = new THREE.Mesh(bundOuterGeo, mats.concrete);
  bundOuter.position.y = 0.14;
  group.add(bundOuter);

  const grateGeo = res.trackGeo(new THREE.BoxGeometry(4.36, 0.06, 3.06));
  const grate = new THREE.Mesh(grateGeo, mats.oilBundGrate);
  grate.position.y = 0.29;
  group.add(grate);

  // Hazard border strips on bund curb
  const curbStripX = res.trackGeo(new THREE.BoxGeometry(4.78, 0.06, 0.06));
  const stripFront = new THREE.Mesh(curbStripX, mats.hazardStripe);
  stripFront.position.set(0, 0.28, 1.72);
  group.add(stripFront);

  // Skid I-beam rails supporting main tank
  const railGeo = res.trackGeo(new THREE.BoxGeometry(2.7, 0.14, 0.18));
  for (const rz of [-0.62, 0.62]) {
    const rail = new THREE.Mesh(railGeo, mats.galvanizedSteelDark);
    rail.position.set(0, 0.38, rz);
    group.add(rail);
  }

  // Welded Steel Main Tank (RAL 7031 grey-blue)
  const tankW = 2.62;
  const tankH = 2.15;
  const tankD = 1.78;
  const tankBaseY = 0.45;
  const tankTopY = tankBaseY + tankH;

  const tankGeo = res.trackGeo(new THREE.BoxGeometry(tankW, tankH, tankD));
  const tank = new THREE.Mesh(tankGeo, mats.transformerTank);
  tank.position.set(0, tankBaseY + tankH / 2, 0);
  group.add(tank);

  // Bolted top cover rim flange
  const coverGeo = res.trackGeo(new THREE.BoxGeometry(tankW + 0.16, 0.11, tankD + 0.16));
  const cover = new THREE.Mesh(coverGeo, mats.galvanizedSteelDark);
  cover.position.set(0, tankTopY + 0.05, 0);
  group.add(cover);

  // Structural vertical tank stiffener ribs on front & rear faces
  const stiffenerGeo = res.trackGeo(new THREE.BoxGeometry(0.08, tankH - 0.12, 0.09));
  for (const sx of [-0.95, -0.32, 0.32, 0.95]) {
    const fRib = new THREE.Mesh(stiffenerGeo, mats.transformerRadiator);
    fRib.position.set(sx, tankBaseY + tankH / 2, tankD / 2 + 0.03);
    group.add(fRib);
    const bRib = new THREE.Mesh(stiffenerGeo, mats.transformerRadiator);
    bRib.position.set(sx, tankBaseY + tankH / 2, -tankD / 2 - 0.03);
    group.add(bRib);
  }

  // Front industrial nameplate
  const nameplate = buildNameplateSign(
    name,
    `${ratedMva} MVA · YNd11 · ONAN/ONAF`,
    '#38BDF8',
    1.42,
    0.48,
    res
  );
  nameplate.position.set(-0.22, tankBaseY + 1.18, tankD / 2 + 0.09);
  group.add(nameplate);

  // Left & Right Multi-Fin Radiator Cooling Banks + Spinning ONAF Cooling Fans
  const fanRotors: THREE.Group[] = [];
  const finGeo = res.trackGeo(new THREE.BoxGeometry(0.68, 1.68, 0.035));
  const headerGeo = res.trackGeo(new THREE.CylinderGeometry(0.075, 0.075, 0.56, 10));
  const shroudGeo = res.trackGeo(new THREE.TorusGeometry(0.32, 0.032, 8, 20));
  const hubGeo = res.trackGeo(new THREE.CylinderGeometry(0.075, 0.075, 0.09, 12));
  const bladeGeo = res.trackGeo(new THREE.BoxGeometry(0.02, 0.27, 0.075));

  for (const side of [-1, 1]) {
    const bankX = side * (tankW / 2 + 0.44);
    const pipeX = side * (tankW / 2 + 0.18);

    // Upper & lower oil header manifolds connecting radiator bank to tank
    for (const pz of [-0.46, 0.46]) {
      for (const py of [tankBaseY + 0.35, tankTopY - 0.28]) {
        const pipe = new THREE.Mesh(headerGeo, mats.transformerRadiator);
        pipe.rotation.z = Math.PI / 2;
        pipe.position.set(pipeX, py, pz);
        group.add(pipe);
      }
    }

    // 9 pressed-steel vertical cooling fins per side
    for (let f = 0; f < 9; f++) {
      const fz = -0.68 + (f * 1.36) / 8;
      const fin = new THREE.Mesh(finGeo, mats.transformerRadiator);
      fin.position.set(bankX, tankBaseY + tankH * 0.52, fz);
      group.add(fin);
    }

    // 2 Circular ONAF Fan Shrouds + 5-Blade Pitched Fan Rotors per side (4 fans total)
    for (const fz of [-0.36, 0.36]) {
      const fanX = side * (tankW / 2 + 0.84);
      const fanY = tankBaseY + 0.72;

      const shroud = new THREE.Mesh(shroudGeo, mats.galvanizedSteelDark);
      shroud.rotation.y = Math.PI / 2;
      shroud.position.set(fanX, fanY, fz);
      group.add(shroud);

      const rotor = new THREE.Group();
      rotor.position.set(fanX + side * 0.02, fanY, fz);

      const hub = new THREE.Mesh(hubGeo, mats.cabinetDark);
      hub.rotation.z = Math.PI / 2;
      rotor.add(hub);

      for (let b = 0; b < 5; b++) {
        const ang = (b * Math.PI * 2) / 5;
        const bladeHolder = new THREE.Group();
        bladeHolder.rotation.x = ang;
        const blade = new THREE.Mesh(bladeGeo, mats.aluminumBusbar);
        blade.position.y = 0.16;
        blade.rotation.y = 0.38; // realistic aerodynamic pitch
        bladeHolder.add(blade);
        rotor.add(bladeHolder);
      }

      group.add(rotor);
      fanRotors.push(rotor);
    }
  }

  // Elevated Cylindrical Oil Conservator Drum on angled steel brackets (mounted cleanly at rear-top)
  const consY = tankTopY + 1.05;
  const consZ = -0.82;
  const consLen = 1.92;
  const consRadius = 0.34;

  const consGeo = res.trackGeo(new THREE.CylinderGeometry(consRadius, consRadius, consLen, 20));
  const conservator = new THREE.Mesh(consGeo, mats.transformerTank);
  conservator.rotation.z = Math.PI / 2;
  conservator.position.set(0, consY, consZ);
  group.add(conservator);

  // Magnetic oil-level gauge dial on +X end of conservator
  const dialRimGeo = res.trackGeo(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 16));
  const dialRim = new THREE.Mesh(dialRimGeo, mats.cabinetLight);
  dialRim.rotation.z = Math.PI / 2;
  dialRim.position.set(consLen / 2 + 0.03, consY, consZ);
  group.add(dialRim);

  // Steel A-frame support brackets for conservator
  for (const bx of [-0.66, 0.66]) {
    group.add(
      buildStrutBetween(
        new THREE.Vector3(bx, tankTopY + 0.06, -0.58),
        new THREE.Vector3(bx, consY - consRadius * 0.85, consZ),
        0.04,
        mats.galvanizedSteel,
        res,
        6
      )
    );
    group.add(
      buildStrutBetween(
        new THREE.Vector3(bx, tankTopY + 0.06, -0.18),
        new THREE.Vector3(bx, consY - consRadius * 0.72, consZ + 0.14),
        0.035,
        mats.galvanizedSteel,
        res,
        6
      )
    );
  }

  // Inclined Buchholz feed pipe + Buchholz gas relay chamber
  const buchP1 = new THREE.Vector3(-0.18, tankTopY + 0.08, -0.32);
  const buchP2 = new THREE.Vector3(-0.18, consY - 0.18, consZ + 0.15);
  group.add(buildStrutBetween(buchP1, buchP2, 0.05, mats.galvanizedSteelDark, res, 8));

  const buchRelayGeo = res.trackGeo(new THREE.BoxGeometry(0.24, 0.2, 0.22));
  const buchRelay = new THREE.Mesh(buchRelayGeo, mats.cabinetLight);
  buchRelay.position.copy(buchP1).lerp(buchP2, 0.5);
  group.add(buchRelay);

  // Silica-Gel Dehydrating Breather pipe + translucent amber crystal cylinder
  const breatherX = -consLen / 2 + 0.18;
  group.add(
    buildStrutBetween(
      new THREE.Vector3(breatherX, consY - consRadius * 0.8, consZ + 0.12),
      new THREE.Vector3(breatherX, tankBaseY + 1.28, consZ + 0.12),
      0.022,
      mats.galvanizedSteel,
      res,
      6
    )
  );
  const silicaGeo = res.trackGeo(new THREE.CylinderGeometry(0.065, 0.065, 0.28, 12));
  const silica = new THREE.Mesh(silicaGeo, mats.silicaAmber);
  silica.position.set(breatherX, tankBaseY + 1.15, consZ + 0.12);
  group.add(silica);

  // Side OLTC Tap-Changer Motor-Drive Cabinet (front-right) with animated tap position bar
  const oltcW = 0.58;
  const oltcH = 1.02;
  const oltcD = 0.42;
  const oltcX = 0.92;
  const oltcY = tankBaseY + 0.98;
  const oltcZ = tankD / 2 + oltcD / 2;

  const oltcBoxGeo = res.trackGeo(new THREE.BoxGeometry(oltcW, oltcH, oltcD));
  const oltcBox = new THREE.Mesh(oltcBoxGeo, mats.cabinetLight);
  oltcBox.position.set(oltcX, oltcY, oltcZ);
  group.add(oltcBox);

  // Recessed tap indicator gauge window + animated sliding tap indicator bar
  const oltcWinGeo = res.trackGeo(new THREE.BoxGeometry(0.38, 0.52, 0.04));
  const oltcWin = new THREE.Mesh(oltcWinGeo, mats.cabinetDark);
  oltcWin.position.set(oltcX, oltcY + 0.1, oltcZ + oltcD / 2 + 0.01);
  group.add(oltcWin);

  const tapMarkerMat = res.trackMat(createDynamicEmissiveMaterial(TWIN3D_COLORS.hvCyan, 1.4));
  const tapMarkerGeo = res.trackGeo(new THREE.BoxGeometry(0.3, 0.065, 0.04));
  const tapMarker = new THREE.Mesh(tapMarkerGeo, tapMarkerMat);
  tapMarker.position.set(oltcX, oltcY + 0.1, oltcZ + oltcD / 2 + 0.032);
  tapMarker.userData.noShadow = true;
  group.add(tapMarker);

  // Vertical OLTC drive shaft rising from cabinet to diverter head on tank roof
  group.add(
    buildStrutBetween(
      new THREE.Vector3(oltcX, oltcY + oltcH / 2, oltcZ - 0.06),
      new THREE.Vector3(oltcX, tankTopY + 0.25, oltcZ - 0.16),
      0.035,
      mats.galvanizedSteel,
      res,
      8
    )
  );
  const diverterGeo = res.trackGeo(new THREE.CylinderGeometry(0.24, 0.26, 0.34, 14));
  const diverter = new THREE.Mesh(diverterGeo, mats.transformerTank);
  diverter.position.set(oltcX, tankTopY + 0.2, tankD / 2 - 0.28);
  group.add(diverter);

  // 3 Tall Tilted Shedded Porcelain HV Bushings (220 kV) with Corona Grading Rings
  const turretGeo = res.trackGeo(new THREE.CylinderGeometry(0.19, 0.24, 0.36, 14));
  const hvPhaseXs = [-0.82, 0, 0.82];
  for (let i = 0; i < 3; i++) {
    const px = hvPhaseXs[i];
    const hvMount = new THREE.Group();
    hvMount.position.set(px, tankTopY + 0.08, -0.18);
    // Subtle authentic outward phase splay + slight forward/back tilt for clearance
    hvMount.rotation.z = (1 - i) * 0.14;
    hvMount.rotation.x = 0.08;

    const turret = new THREE.Mesh(turretGeo, mats.transformerTank);
    turret.position.y = 0.16;
    hvMount.add(turret);

    const bushing = buildPorcelainInsulator(
      {
        height: 2.15,
        coreRadius: 0.085,
        shedRadius: 0.185,
        shedCount: 11,
        material: mats.porcelainBrown,
        withCoronaRing: true,
        coronaRadius: 0.29,
      },
      res
    );
    bushing.position.y = 0.32;
    hvMount.add(bushing);
    group.add(hvMount);
  }

  // 3 Shorter LV Porcelain Bushings + 1 Neutral (N) Bushing with Earthing Strap
  const lvPhaseXs = [-0.74, -0.18, 0.38];
  for (const px of lvPhaseXs) {
    const lvBushing = buildPorcelainInsulator(
      {
        height: 0.92,
        coreRadius: 0.06,
        shedRadius: 0.125,
        shedCount: 5,
        material: mats.porcelainGrey,
      },
      res
    );
    lvBushing.position.set(px, tankTopY + 0.08, 0.56);
    lvBushing.rotation.x = 0.14;
    group.add(lvBushing);
  }

  // Neutral (N) bushing + yellow-green earthing copper strap down tank face
  const neutralBushing = buildPorcelainInsulator(
    {
      height: 0.62,
      coreRadius: 0.048,
      shedRadius: 0.095,
      shedCount: 4,
      material: mats.porcelainGrey,
    },
    res
  );
  neutralBushing.position.set(-1.12, tankTopY + 0.08, 0.52);
  group.add(neutralBushing);

  const earthStrapGeo = res.trackGeo(new THREE.BoxGeometry(0.06, tankH + 0.35, 0.04));
  const earthStrap = new THREE.Mesh(earthStrapGeo, mats.earthingStripe);
  earthStrap.position.set(-1.12, tankBaseY + tankH / 2 + 0.12, tankD / 2 + 0.05);
  group.add(earthStrap);

  // Subtle status LED strip along front cover edge
  const statusMat = res.trackMat(createDynamicEmissiveMaterial(TWIN3D_COLORS.hvCyan, 1.25));
  const statusBarGeo = res.trackGeo(new THREE.BoxGeometry(2.35, 0.06, 0.06));
  const statusBar = new THREE.Mesh(statusBarGeo, statusMat);
  statusBar.position.set(0, tankTopY + 0.06, tankD / 2 + 0.09);
  statusBar.userData.noShadow = true;
  group.add(statusBar);

  // Selection / Hover Highlight Frame
  const highlight = createHighlightFrame(4.8, 3.5, res);
  group.add(highlight.group);

  finalizePickAndShadows(group, {
    type: 'branch',
    id: branchId,
    label: name,
    kind: 'transformer',
  });

  let elapsed = 0;
  let currentFanOmega = 4.0;
  let currentTapOffset = 0;

  return {
    group,
    type: 'transformer',
    id: branchId,
    label: name,
    hotspots: [
      {
        label: '220 kV Porcelain Bushings',
        detail: 'Oil-impregnated paper (OIP) condenser bushings with aluminum corona grading rings',
        localPos: [0, 4.35, -0.05],
      },
      {
        label: 'Oil Conservator & Buchholz',
        detail: 'Nitrogen-cushioned expansion drum, Buchholz gas relay (63), and silica breather',
        localPos: [0, 3.72, -0.82],
      },
      {
        label: 'ONAF Radiator Fans',
        detail: 'Forced-air cooling banks scaling fan speed dynamically with transformer loading %',
        localPos: [2.15, 1.25, 0.25],
      },
      {
        label: 'OLTC Motor Drive Cabinet',
        detail: 'On-load tap changer (±10% voltage regulation) with live tap position indicator',
        localPos: [0.95, 1.5, 1.15],
      },
      {
        label: 'YNd11 Main Tank',
        detail: `${ratedMva} MVA grain-oriented silicon steel core inside oil-containment bund`,
        localPos: [-0.25, 1.55, 0.95],
      },
    ],
    update(dt: number, liveState?: EquipmentLiveState) {
      elapsed += dt;
      const energized = liveState?.energized ?? true;
      const faulted = Boolean(liveState?.faulted);
      const loadingPct = Math.max(0, liveState?.loading_pct ?? 48);
      const tap = liveState?.tap ?? 1.0;

      // Spin ONAF cooling fans proportionally to loading %
      const targetOmega = energized ? 1.8 + (Math.min(loadingPct, 140) / 100) * 14.0 : 0;
      currentFanOmega += (targetOmega - currentFanOmega) * Math.min(1, dt * 4);
      for (const rotor of fanRotors) {
        rotor.rotation.x += currentFanOmega * dt;
      }

      // Smoothly move OLTC tap-position indicator bar (tap 0.90..1.10 -> -0.20..+0.20)
      const normTap = THREE.MathUtils.clamp((tap - 1.0) / 0.1, -1, 1);
      const targetTapY = normTap * 0.2;
      currentTapOffset += (targetTapY - currentTapOffset) * Math.min(1, dt * 6);
      tapMarker.position.y = oltcY + 0.1 + currentTapOffset;

      // Thermal / Fault / Energized status bar color
      if (faulted) {
        statusMat.color.setHex(TWIN3D_COLORS.faultCrimson);
        statusMat.emissive.setHex(TWIN3D_COLORS.faultCrimson);
        statusMat.emissiveIntensity = 1.0 + 0.9 * Math.abs(Math.sin(elapsed * 12));
      } else if (!energized) {
        statusMat.color.setHex(TWIN3D_COLORS.deadSlate);
        statusMat.emissive.setHex(TWIN3D_COLORS.deadSlate);
        statusMat.emissiveIntensity = 0.1;
      } else if (loadingPct >= 100) {
        statusMat.color.setHex(TWIN3D_COLORS.faultCrimson);
        statusMat.emissive.setHex(TWIN3D_COLORS.faultCrimson);
        statusMat.emissiveIntensity = 1.4;
      } else if (loadingPct >= 80) {
        statusMat.color.setHex(TWIN3D_COLORS.mvAmber);
        statusMat.emissive.setHex(TWIN3D_COLORS.mvAmber);
        statusMat.emissiveIntensity = 1.3;
      } else {
        statusMat.color.setHex(TWIN3D_COLORS.hvCyan);
        statusMat.emissive.setHex(TWIN3D_COLORS.hvCyan);
        statusMat.emissiveIntensity = 1.15;
      }

      tapMarkerMat.color.setHex(energized ? TWIN3D_COLORS.hvCyan : TWIN3D_COLORS.deadSlate);
      tapMarkerMat.emissive.setHex(energized ? TWIN3D_COLORS.hvCyan : TWIN3D_COLORS.deadSlate);
      tapMarkerMat.emissiveIntensity = energized ? 1.3 : 0.1;
    },
    setHighlighted: highlight.setHighlighted,
    dispose: res.dispose,
  };
}

/* ============================================================================
 * 3. SF6 LIVE-TANK CIRCUIT BREAKER (createBreaker3D)
 * ============================================================================ */

export function createBreaker3D(
  breakerId: string,
  name: string,
  isTieSwitch = false
): EquipmentHandle {
  const mats = getMaterials();
  const res = createOwnedResources();
  const group = new THREE.Group();
  group.name = `breaker_${breakerId}`;

  // Concrete equipment plinth (grounded at y = 0)
  const plinthGeo = res.trackGeo(new THREE.BoxGeometry(3.8, 0.24, 1.95));
  const plinth = new THREE.Mesh(plinthGeo, mats.concrete);
  plinth.position.y = 0.12;
  group.add(plinth);

  // Galvanized steel H-frame support structure
  const frameH = 1.18;
  const beamY = 0.24 + frameH;
  const legGeo = res.trackGeo(new THREE.BoxGeometry(0.14, frameH, 0.14));
  for (const lx of [-1.45, 0, 1.45]) {
    for (const lz of [-0.46, 0.46]) {
      const leg = new THREE.Mesh(legGeo, mats.galvanizedSteel);
      leg.position.set(lx, 0.24 + frameH / 2, lz);
      group.add(leg);
    }
  }
  const topBeamGeo = res.trackGeo(new THREE.BoxGeometry(3.26, 0.16, 1.1));
  const topBeam = new THREE.Mesh(topBeamGeo, mats.galvanizedSteel);
  topBeam.position.set(0, beamY, 0);
  group.add(topBeam);

  // Diagonal bracing struts on frame
  for (const side of [-1, 1]) {
    group.add(
      buildStrutBetween(
        new THREE.Vector3(side * 1.45, 0.34, 0.46),
        new THREE.Vector3(side * 0.4, beamY - 0.08, 0.46),
        0.028,
        mats.galvanizedSteelDark,
        res,
        4
      )
    );
  }

  // 3-Pole Shedded Porcelain Support Columns + Horizontal T-Head SF6 Live-Tank Interrupters
  const poleXs = [-1.14, 0, 1.14];
  const colH = 1.92;
  const headY = beamY + 0.08 + colH + 0.24;
  const chamberHalfLen = 0.86;

  const tBoxGeo = res.trackGeo(new THREE.BoxGeometry(0.42, 0.46, 0.48));
  const endCapGeo = res.trackGeo(new THREE.CylinderGeometry(0.19, 0.19, 0.14, 16));
  const termFlagGeo = res.trackGeo(new THREE.BoxGeometry(0.16, 0.24, 0.24));
  const gasPipeGeo = res.trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 2.35, 8));

  // Common SF6 gas density manifold connecting all 3 pole bases
  const gasManifold = new THREE.Mesh(gasPipeGeo, mats.copperBusDuct);
  gasManifold.rotation.z = Math.PI / 2;
  gasManifold.position.set(0, beamY + 0.18, -0.32);
  group.add(gasManifold);

  for (const px of poleXs) {
    // Vertical shedded porcelain support column
    const supportCol = buildPorcelainInsulator(
      {
        height: colH,
        coreRadius: 0.11,
        shedRadius: 0.21,
        shedCount: 10,
        material: mats.porcelainBrown,
      },
      res
    );
    supportCol.position.set(px, beamY + 0.08, 0);
    group.add(supportCol);

    // Central T-head cast-aluminum gearbox housing
    const tBox = new THREE.Mesh(tBoxGeo, mats.aluminumBusbar);
    tBox.position.set(px, headY, 0);
    group.add(tBox);

    // Twin horizontal SF6 interrupter chambers (-Z and +Z)
    for (const dir of [-1, 1]) {
      const chamber = buildPorcelainInsulator(
        {
          height: chamberHalfLen,
          coreRadius: 0.105,
          shedRadius: 0.185,
          shedCount: 5,
          material: mats.porcelainBrown,
          withCoronaRing: true,
          coronaRadius: 0.25,
        },
        res
      );
      chamber.rotation.x = dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      chamber.position.set(px, headY, dir * 0.2);
      group.add(chamber);

      const cap = new THREE.Mesh(endCapGeo, mats.aluminumBusbar);
      cap.rotation.x = Math.PI / 2;
      cap.position.set(px, headY, dir * (0.2 + chamberHalfLen + 0.04));
      group.add(cap);

      const flag = new THREE.Mesh(termFlagGeo, mats.copperBusDuct);
      flag.position.set(px, headY + 0.08, dir * (0.2 + chamberHalfLen + 0.18));
      group.add(flag);
    }
  }

  // Base Spring-Mechanism Control Cabinet (front center)
  const cabW = 0.96;
  const cabH = 1.05;
  const cabD = 0.56;
  const cabY = 0.24 + cabH / 2 + 0.08;
  const cabZ = 0.66;

  const cabGeo = res.trackGeo(new THREE.BoxGeometry(cabW, cabH, cabD));
  const cab = new THREE.Mesh(cabGeo, mats.cabinetLight);
  cab.position.set(0, cabY, cabZ);
  group.add(cab);

  const doorInsetGeo = res.trackGeo(new THREE.BoxGeometry(cabW - 0.12, cabH - 0.14, 0.04));
  const doorInset = new THREE.Mesh(doorInsetGeo, mats.cabinetDark);
  doorInset.position.set(0, cabY, cabZ + cabD / 2 + 0.01);
  group.add(doorInset);

  const nameplate = buildNameplateSign(
    name,
    isTieSwitch ? 'FLISR TIE SWITCH · SF6' : '245 kV SF6 LIVE-TANK CB',
    isTieSwitch ? '#A855F7' : '#22C55E',
    0.82,
    0.26,
    res
  );
  nameplate.position.set(0, cabY - 0.26, cabZ + cabD / 2 + 0.036);
  group.add(nameplate);

  // Status LED strip across mechanism cabinet crown
  const statusMat = res.trackMat(createDynamicEmissiveMaterial(TWIN3D_COLORS.energizedGreen, 1.35));
  const statusBarGeo = res.trackGeo(new THREE.BoxGeometry(cabW - 0.08, 0.075, 0.08));
  const statusBar = new THREE.Mesh(statusBarGeo, statusMat);
  statusBar.position.set(0, cabY + cabH / 2 - 0.07, cabZ + cabD / 2 + 0.02);
  statusBar.userData.noShadow = true;
  group.add(statusBar);

  // ANIMATED MECHANICAL OPERATING ROD + PIVOTING OPEN/CLOSED/TRIPPED/86 SEMAPHORE FLAG
  const linkageGroup = new THREE.Group();
  linkageGroup.position.set(0, beamY - 0.02, 0.56);
  group.add(linkageGroup);

  const driveShaftGeo = res.trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 2.55, 10));
  const driveShaft = new THREE.Mesh(driveShaftGeo, mats.polishedShaft);
  driveShaft.rotation.z = Math.PI / 2;
  linkageGroup.add(driveShaft);

  const pullRodGeo = res.trackGeo(new THREE.CylinderGeometry(0.024, 0.024, 0.65, 8));
  const pullRod = new THREE.Mesh(pullRodGeo, mats.polishedShaft);
  pullRod.position.set(0.32, -0.32, 0.1);
  linkageGroup.add(pullRod);

  // Pivoting Mechanical Status Flag (mounted prominently on front of mechanism cabinet)
  const flagPivot = new THREE.Group();
  flagPivot.position.set(0, cabY + 0.14, cabZ + cabD / 2 + 0.055);
  group.add(flagPivot);

  const flagHubGeo = res.trackGeo(new THREE.CylinderGeometry(0.06, 0.06, 0.05, 12));
  const flagHub = new THREE.Mesh(flagHubGeo, mats.polishedShaft);
  flagHub.rotation.x = Math.PI / 2;
  flagPivot.add(flagHub);

  const flagBladeMat = res.trackMat(createDynamicEmissiveMaterial(TWIN3D_COLORS.energizedGreen, 1.3));
  const flagBladeGeo = res.trackGeo(new THREE.BoxGeometry(0.56, 0.11, 0.04));
  const flagBlade = new THREE.Mesh(flagBladeGeo, flagBladeMat);
  flagBlade.userData.noShadow = true;
  flagPivot.add(flagBlade);

  // MOTORIZED KNIFE-BLADE EARTHING SWITCH (yellow-green striped blades pivoting up to +Z HV jaws!)
  const earthPivotY = beamY + 0.14;
  const earthPivotZ = 1.06;
  const earthBladeLen = headY - earthPivotY - 0.05;

  // Common earthing switch torsion shaft & support brackets on +Z side
  const earthTorsionGeo = res.trackGeo(new THREE.CylinderGeometry(0.036, 0.036, 2.68, 10));
  const earthTorsion = new THREE.Mesh(earthTorsionGeo, mats.galvanizedSteel);
  earthTorsion.rotation.z = Math.PI / 2;
  earthTorsion.position.set(0, earthPivotY, earthPivotZ);
  group.add(earthTorsion);

  for (const px of poleXs) {
    group.add(
      buildStrutBetween(
        new THREE.Vector3(px, beamY, 0.48),
        new THREE.Vector3(px, earthPivotY, earthPivotZ),
        0.034,
        mats.galvanizedSteelDark,
        res,
        5
      )
    );
  }

  // Animated 3-pole Earthing Switch Blade Group (rotates around X axis at earthPivotY, earthPivotZ)
  const earthSwitchPivot = new THREE.Group();
  earthSwitchPivot.position.set(0, earthPivotY, earthPivotZ);
  group.add(earthSwitchPivot);

  const earthBladeGeo = res.trackGeo(new THREE.BoxGeometry(0.075, earthBladeLen, 0.055));
  const earthTipGeo = res.trackGeo(new THREE.BoxGeometry(0.11, 0.24, 0.09));
  for (const px of poleXs) {
    const blade = new THREE.Mesh(earthBladeGeo, mats.earthingStripe);
    blade.position.set(px, earthBladeLen / 2, 0);
    earthSwitchPivot.add(blade);

    const tip = new THREE.Mesh(earthTipGeo, mats.copperBusDuct);
    tip.position.set(px, earthBladeLen, 0);
    earthSwitchPivot.add(tip);
  }
  // Start parked open (folded outward ~82° from vertical HV contact)
  earthSwitchPivot.rotation.x = 1.42;

  // FLASHING CRIMSON 50BF STUCK BREAKER WARNING BEACON (on mast atop mechanism cabinet)
  const beaconMastGeo = res.trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.42, 8));
  const beaconMast = new THREE.Mesh(beaconMastGeo, mats.galvanizedSteelDark);
  beaconMast.position.set(-0.36, cabY + cabH / 2 + 0.2, cabZ);
  group.add(beaconMast);

  const bfBeaconMat = res.trackMat(createDynamicEmissiveMaterial(TWIN3D_COLORS.deadSlate, 0.08));
  const bfDomeGeo = res.trackGeo(new THREE.CylinderGeometry(0.095, 0.11, 0.2, 14));
  const bfDome = new THREE.Mesh(bfDomeGeo, bfBeaconMat);
  bfDome.position.set(-0.36, cabY + cabH / 2 + 0.48, cabZ);
  bfDome.userData.noShadow = true;
  group.add(bfDome);

  // Selection / Hover Highlight Frame
  const highlight = createHighlightFrame(3.8, 2.35, res);
  group.add(highlight.group);

  finalizePickAndShadows(group, {
    type: 'breaker',
    id: breakerId,
    label: name,
    kind: 'breaker',
  });

  let elapsed = 0;
  let currentFlagAngle = 0;
  let currentEarthAngle = 1.42; // 1.42 rad = open (parked out), 0.02 rad = closed up into HV jaw
  let currentRodY = 0;

  return {
    group,
    type: 'breaker',
    id: breakerId,
    label: name,
    hotspots: [
      {
        label: 'SF6 Interrupter Chambers',
        detail: 'Horizontal T-head live-tank SF6 puffer interrupters (245 kV / 40 kA)',
        localPos: [0, headY + 0.28, 0.45],
      },
      {
        label: 'Porcelain Support Columns',
        detail: 'Hollow shedded brown porcelain columns pressurized with SF6 insulating gas',
        localPos: [-1.14, beamY + colH * 0.55, 0.2],
      },
      {
        label: 'Spring Operating Mechanism',
        detail: 'Motor-wound closing/tripping spring cabinet with mechanical bell-crank shaft',
        localPos: [0.25, cabY, cabZ + 0.34],
      },
      {
        label: 'Earthing Knife Switch',
        detail: 'Motorized yellow-green 3-pole earthing blade interlocked via IEC 61850 CILO',
        localPos: [1.14, earthPivotY + 0.85, earthPivotZ + 0.25],
      },
      {
        label: 'Status Flag & 86 Lockout',
        detail: 'Pivoting mechanical position semaphore + 50BF stuck-breaker strobe beacon',
        localPos: [-0.36, cabY + cabH / 2 + 0.52, cabZ + 0.15],
      },
    ],
    update(dt: number, liveState?: EquipmentLiveState) {
      elapsed += dt;
      const statusStr = (liveState?.status || (liveState?.is_closed === false ? 'OPEN' : 'CLOSED')).toUpperCase();
      const isClosed = liveState?.is_closed !== undefined ? liveState.is_closed : statusStr === 'CLOSED';
      const isTripped = statusStr === 'TRIPPED' || statusStr === 'LOCKOUT';
      const isLockout = statusStr === 'LOCKOUT';
      const earthingClosed = Boolean(liveState?.earthing_switch_closed);
      const stuckBreaker = Boolean(liveState?.stuck_breaker);
      const tieActive = Boolean(liveState?.is_tie_switch ?? isTieSwitch);

      // 1. Mechanical flag angle & operating rod stroke
      // CLOSED = 0 rad (horizontal inline), OPEN = 1.15 rad (~66°), TRIPPED/86 = 1.48 rad (~85° vertical)
      const targetFlagAngle = isClosed ? 0 : isTripped ? 1.48 : 1.15;
      currentFlagAngle += (targetFlagAngle - currentFlagAngle) * Math.min(1, dt * 10);
      flagPivot.rotation.z = currentFlagAngle;

      const targetRodY = isClosed ? 0 : -0.14;
      currentRodY += (targetRodY - currentRodY) * Math.min(1, dt * 10);
      pullRod.position.y = -0.32 + currentRodY;
      driveShaft.rotation.x = currentFlagAngle * 0.55;

      // 2. Earthing switch knife blade physical pivot
      // Closed = ~0.04 rad (raised up firmly into HV terminal jaw), Open = 1.42 rad (folded down)
      const targetEarthAngle = earthingClosed ? 0.04 : 1.42;
      currentEarthAngle += (targetEarthAngle - currentEarthAngle) * Math.min(1, dt * 7);
      earthSwitchPivot.rotation.x = currentEarthAngle;

      // 3. Status color & lockout pulse
      if (isTripped) {
        const pulse = isLockout ? 1.1 + 0.85 * Math.abs(Math.sin(elapsed * 8)) : 1.45;
        statusMat.color.setHex(TWIN3D_COLORS.faultCrimson);
        statusMat.emissive.setHex(TWIN3D_COLORS.faultCrimson);
        statusMat.emissiveIntensity = pulse;
        flagBladeMat.color.setHex(TWIN3D_COLORS.faultCrimson);
        flagBladeMat.emissive.setHex(TWIN3D_COLORS.faultCrimson);
        flagBladeMat.emissiveIntensity = pulse;
      } else if (isClosed) {
        const closedHex = tieActive ? TWIN3D_COLORS.flisrPurple : TWIN3D_COLORS.energizedGreen;
        statusMat.color.setHex(closedHex);
        statusMat.emissive.setHex(closedHex);
        statusMat.emissiveIntensity = 1.35;
        flagBladeMat.color.setHex(closedHex);
        flagBladeMat.emissive.setHex(closedHex);
        flagBladeMat.emissiveIntensity = 1.25;
      } else {
        const openHex = earthingClosed ? TWIN3D_COLORS.mvAmber : TWIN3D_COLORS.deadSlate;
        statusMat.color.setHex(openHex);
        statusMat.emissive.setHex(openHex);
        statusMat.emissiveIntensity = earthingClosed ? 1.05 : 0.25;
        flagBladeMat.color.setHex(earthingClosed ? TWIN3D_COLORS.mvAmber : 0x94a3b8);
        flagBladeMat.emissive.setHex(earthingClosed ? TWIN3D_COLORS.mvAmber : 0x64748b);
        flagBladeMat.emissiveIntensity = earthingClosed ? 0.95 : 0.3;
      }

      // 4. 50BF STUCK BREAKER flashing crimson strobe beacon
      if (stuckBreaker) {
        const strobe = Math.sin(elapsed * 18) > 0 ? 2.4 : 0.3;
        bfBeaconMat.color.setHex(TWIN3D_COLORS.faultCrimson);
        bfBeaconMat.emissive.setHex(TWIN3D_COLORS.faultCrimson);
        bfBeaconMat.emissiveIntensity = strobe;
      } else {
        bfBeaconMat.color.setHex(TWIN3D_COLORS.deadSlate);
        bfBeaconMat.emissive.setHex(TWIN3D_COLORS.deadSlate);
        bfBeaconMat.emissiveIntensity = 0.08;
      }
    },
    setHighlighted: highlight.setHighlighted,
    dispose: res.dispose,
  };
}

/* ============================================================================
 * 4. IEC 61869 CT & CVT INSTRUMENT BAY (createInstrumentBay3D)
 * ============================================================================ */

export function createInstrumentBay3D(bayId: string): EquipmentHandle {
  const mats = getMaterials();
  const res = createOwnedResources();
  const group = new THREE.Group();
  group.name = `ctvt_${bayId}`;

  // Concrete equipment pad
  const padGeo = res.trackGeo(new THREE.BoxGeometry(3.4, 0.22, 1.8));
  const pad = new THREE.Mesh(padGeo, mats.concrete);
  pad.position.y = 0.11;
  group.add(pad);

  // Twin galvanized steel tubular pedestals (-X = CT, +X = CVT)
  const standH = 1.15;
  const standTopY = 0.22 + standH;
  const standGeo = res.trackGeo(new THREE.CylinderGeometry(0.16, 0.22, standH, 12));
  for (const sx of [-1.0, 1.0]) {
    const stand = new THREE.Mesh(standGeo, mats.galvanizedSteel);
    stand.position.set(sx, 0.22 + standH / 2, 0);
    group.add(stand);

    const plateGeo = res.trackGeo(new THREE.BoxGeometry(0.68, 0.08, 0.68));
    const plate = new THREE.Mesh(plateGeo, mats.galvanizedSteelDark);
    plate.position.set(sx, standTopY, 0);
    group.add(plate);
  }

  // Horizontal steel tie cross-frame holding the central Secondary Marshalling Box
  const tieBeamGeo = res.trackGeo(new THREE.BoxGeometry(2.05, 0.1, 0.24));
  const tieBeam = new THREE.Mesh(tieBeamGeo, mats.galvanizedSteel);
  tieBeam.position.set(0, 0.96, 0);
  group.add(tieBeam);

  // LEFT (-1.0): IEC 61869-2 OIL-IMMERSED CURRENT TRANSFORMER (CT)
  const ctBaseGeo = res.trackGeo(new THREE.BoxGeometry(0.56, 0.34, 0.56));
  const ctBase = new THREE.Mesh(ctBaseGeo, mats.transformerTank);
  ctBase.position.set(-1.0, standTopY + 0.2, 0);
  group.add(ctBase);

  const ctColH = 1.82;
  const ctCol = buildPorcelainInsulator(
    {
      height: ctColH,
      coreRadius: 0.125,
      shedRadius: 0.23,
      shedCount: 10,
      material: mats.porcelainBrown,
    },
    res
  );
  ctCol.position.set(-1.0, standTopY + 0.37, 0);
  group.add(ctCol);

  // Massive top metallic oil-immersed CT head tank (toroidal core chamber)
  const ctHeadY = standTopY + 0.37 + ctColH + 0.26;
  const ctHeadGeo = res.trackGeo(new THREE.CylinderGeometry(0.36, 0.36, 0.64, 20));
  const ctHead = new THREE.Mesh(ctHeadGeo, mats.aluminumBusbar);
  ctHead.rotation.x = Math.PI / 2;
  ctHead.position.set(-1.0, ctHeadY, 0);
  group.add(ctHead);

  // Top bellows expansion dome on CT head
  const bellowsGeo = res.trackGeo(new THREE.CylinderGeometry(0.24, 0.28, 0.22, 16));
  const bellows = new THREE.Mesh(bellowsGeo, mats.galvanizedSteelDark);
  bellows.position.set(-1.0, ctHeadY + 0.4, 0);
  group.add(bellows);

  // P1 & P2 Primary HV bar terminals protruding -Z and +Z from CT head
  const primaryBarGeo = res.trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 1.05, 12));
  const primaryBar = new THREE.Mesh(primaryBarGeo, mats.copperBusDuct);
  primaryBar.rotation.x = Math.PI / 2;
  primaryBar.position.set(-1.0, ctHeadY, 0);
  group.add(primaryBar);

  // Corona ring on CT head
  const ctCoronaGeo = res.trackGeo(new THREE.TorusGeometry(0.42, 0.025, 8, 22));
  const ctCorona = new THREE.Mesh(ctCoronaGeo, mats.aluminumBusbar);
  ctCorona.rotation.x = Math.PI / 2;
  ctCorona.position.set(-1.0, ctHeadY - 0.16, 0);
  group.add(ctCorona);

  // RIGHT (+1.0): IEC 61869-5 CAPACITIVE VOLTAGE TRANSFORMER (CVT)
  const emuTankGeo = res.trackGeo(new THREE.BoxGeometry(0.62, 0.52, 0.58));
  const emuTank = new THREE.Mesh(emuTankGeo, mats.transformerTank);
  emuTank.position.set(1.0, standTopY + 0.28, 0);
  group.add(emuTank);

  // Two-section tall shedded ceramic capacitor divider stack with intermediate metallic flange
  const cvtLower = buildPorcelainInsulator(
    {
      height: 1.08,
      coreRadius: 0.1,
      shedRadius: 0.19,
      shedCount: 6,
      material: mats.porcelainBrown,
    },
    res
  );
  cvtLower.position.set(1.0, standTopY + 0.54, 0);
  group.add(cvtLower);

  const cvtUpper = buildPorcelainInsulator(
    {
      height: 1.06,
      coreRadius: 0.095,
      shedRadius: 0.185,
      shedCount: 6,
      material: mats.porcelainBrown,
      withCoronaRing: true,
      coronaRadius: 0.28,
    },
    res
  );
  cvtUpper.position.set(1.0, standTopY + 0.54 + 1.04, 0);
  group.add(cvtUpper);

  // Top hemispherical aluminum potential dome on CVT
  const cvtDomeY = standTopY + 0.54 + 2.12;
  const cvtDomeGeo = res.trackGeo(new THREE.SphereGeometry(0.24, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.65));
  const cvtDome = new THREE.Mesh(cvtDomeGeo, mats.aluminumBusbar);
  cvtDome.position.set(1.0, cvtDomeY, 0);
  group.add(cvtDome);

  // CENTER (0): Secondary Marshalling & IEC 61850 Merging Unit Box + Shielded Conduits
  const boxGeo = res.trackGeo(new THREE.BoxGeometry(0.68, 0.78, 0.44));
  const marshBox = new THREE.Mesh(boxGeo, mats.cabinetLight);
  marshBox.position.set(0, 1.05, 0.12);
  group.add(marshBox);

  const sign = buildNameplateSign(`CT / CVT ${bayId}`, 'IEC 61869 · 5P20 / 0.2S', '#38BDF8', 0.58, 0.24, res);
  sign.position.set(0, 1.02, 0.35);
  group.add(sign);

  // Live Merging Unit SV telemetry bar
  const muLedMat = res.trackMat(createDynamicEmissiveMaterial(TWIN3D_COLORS.hvCyan, 1.3));
  const muLedGeo = res.trackGeo(new THREE.BoxGeometry(0.52, 0.06, 0.04));
  const muLed = new THREE.Mesh(muLedGeo, muLedMat);
  muLed.position.set(0, 1.32, 0.35);
  muLed.userData.noShadow = true;
  group.add(muLed);

  // Shielded secondary conduit tubes connecting CT & CVT bases to central box
  group.add(
    buildStrutBetween(
      new THREE.Vector3(-0.74, standTopY + 0.15, 0.12),
      new THREE.Vector3(-0.34, 1.18, 0.12),
      0.03,
      mats.galvanizedSteelDark,
      res,
      6
    )
  );
  group.add(
    buildStrutBetween(
      new THREE.Vector3(0.72, standTopY + 0.2, 0.12),
      new THREE.Vector3(0.34, 1.18, 0.12),
      0.03,
      mats.galvanizedSteelDark,
      res,
      6
    )
  );

  const highlight = createHighlightFrame(3.4, 1.8, res);
  group.add(highlight.group);

  finalizePickAndShadows(group, {
    type: 'branch',
    id: bayId,
    label: `CT/VT Bay ${bayId}`,
    kind: 'ctvt',
  });

  let elapsed = 0;

  return {
    group,
    type: 'ctvt',
    id: bayId,
    label: `CT/VT Bay ${bayId}`,
    hotspots: [
      {
        label: 'CT Head Tank (5P20 / 0.2S)',
        detail: 'Oil-immersed toroidal measurement & protection cores with P1/P2 primary bar',
        localPos: [-1.0, ctHeadY + 0.25, 0.25],
      },
      {
        label: 'CVT Ceramic Stack',
        detail: 'Capacitive voltage divider ceramic column + top aluminum corona dome',
        localPos: [1.0, standTopY + 1.85, 0.2],
      },
      {
        label: 'Secondary Marshalling Box',
        detail: 'IEC 61850-9-2LE Merging Unit transmitting digitized 4 kHz Sampled Values',
        localPos: [0, 1.18, 0.4],
      },
    ],
    update(dt: number, liveState?: EquipmentLiveState) {
      elapsed += dt;
      const energized = liveState?.energized ?? true;
      const faulted = Boolean(liveState?.faulted);
      if (faulted) {
        muLedMat.color.setHex(TWIN3D_COLORS.faultCrimson);
        muLedMat.emissive.setHex(TWIN3D_COLORS.faultCrimson);
        muLedMat.emissiveIntensity = 1.0 + 0.9 * Math.abs(Math.sin(elapsed * 12));
      } else if (energized) {
        muLedMat.color.setHex(TWIN3D_COLORS.hvCyan);
        muLedMat.emissive.setHex(TWIN3D_COLORS.hvCyan);
        muLedMat.emissiveIntensity = 1.05 + 0.25 * Math.sin(elapsed * 3.5);
      } else {
        muLedMat.color.setHex(TWIN3D_COLORS.deadSlate);
        muLedMat.emissive.setHex(TWIN3D_COLORS.deadSlate);
        muLedMat.emissiveIntensity = 0.08;
      }
    },
    setHighlighted: highlight.setHighlighted,
    dispose: res.dispose,
  };
}

/* ============================================================================
 * 5. RIGID TUBULAR BUSBAR BAY & GANTRY (createBusbarBay3D)
 * ============================================================================ */

export function createBusbarBay3D(
  busId: number,
  name: string,
  length: number,
  isHv: boolean
): EquipmentHandle {
  const mats = getMaterials();
  const res = createOwnedResources();
  const group = new THREE.Group();
  group.name = `busbar_${busId}`;

  const spanLen = Math.max(isHv ? 5.5 : 2.2, length);
  const halfLen = spanLen / 2;
  const gantryH = isHv ? 5.2 : 3.2;
  const busY = isHv ? 3.35 : 2.35;
  const phaseZ = isHv ? 0.85 : 0.44;
  const padDepth = isHv ? 2.75 : 1.55;

  // Concrete busbar bay foundation strip
  const padGeo = res.trackGeo(new THREE.BoxGeometry(spanLen + 1.0, 0.22, padDepth));
  const pad = new THREE.Mesh(padGeo, mats.concrete);
  pad.position.y = 0.11;
  group.add(pad);

  // Twin Galvanized Steel H-Frame Gantry Towers at x = ±halfLen
  const legSpreadZ = isHv ? 1.15 : 0.62;
  const legR = isHv ? 0.11 : 0.07;

  for (const gx of [-halfLen, halfLen]) {
    // 2 vertical lattice portal legs per gantry tower
    for (const sz of [-1, 1]) {
      const legGeo = res.trackGeo(new THREE.CylinderGeometry(legR * 0.82, legR, gantryH, 8));
      const leg = new THREE.Mesh(legGeo, mats.galvanizedSteel);
      leg.position.set(gx, 0.22 + gantryH / 2, sz * legSpreadZ);
      group.add(leg);

      // Lightning finial spire atop each gantry leg
      if (isHv) {
        const spireGeo = res.trackGeo(new THREE.ConeGeometry(0.055, 0.9, 6));
        const spire = new THREE.Mesh(spireGeo, mats.galvanizedSteel);
        spire.position.set(gx, 0.22 + gantryH + 0.45, sz * legSpreadZ);
        group.add(spire);
      }
    }

    // Gantry top crossbeam spanning Z
    const crossGeo = res.trackGeo(new THREE.BoxGeometry(isHv ? 0.28 : 0.16, isHv ? 0.26 : 0.16, legSpreadZ * 2 + 0.5));
    const cross = new THREE.Mesh(crossGeo, mats.galvanizedSteel);
    cross.position.set(gx, 0.22 + gantryH - 0.15, 0);
    group.add(cross);

    // Gantry X-braces between the two legs (for HV)
    if (isHv) {
      group.add(
        buildStrutBetween(
          new THREE.Vector3(gx, 0.65, -legSpreadZ),
          new THREE.Vector3(gx, gantryH * 0.55, legSpreadZ),
          0.032,
          mats.galvanizedSteelDark,
          res,
          4
        )
      );
      group.add(
        buildStrutBetween(
          new THREE.Vector3(gx, 0.65, legSpreadZ),
          new THREE.Vector3(gx, gantryH * 0.55, -legSpreadZ),
          0.032,
          mats.galvanizedSteelDark,
          res,
          4
        )
      );
    }
  }

  // Overhead longitudinal tie beam joining the twin gantries (for HV stability)
  if (isHv) {
    const tieGeo = res.trackGeo(new THREE.BoxGeometry(spanLen, 0.16, 0.16));
    for (const sz of [-1, 1]) {
      const tie = new THREE.Mesh(tieGeo, mats.galvanizedSteelDark);
      tie.position.set(0, 0.22 + gantryH - 0.15, sz * legSpreadZ);
      group.add(tie);
    }
  }

  // Post Porcelain Insulator Support Rows along the busbar span
  const supportCount = Math.max(2, Math.round(spanLen / (isHv ? 3.8 : 2.2)));
  const postStandH = isHv ? 1.55 : 1.15;
  const postInsH = Math.max(0.5, busY - (0.22 + postStandH));
  const standGeo = res.trackGeo(new THREE.CylinderGeometry(0.065, 0.085, postStandH, 8));

  for (let s = 0; s < supportCount; s++) {
    const frac = supportCount === 1 ? 0.5 : s / (supportCount - 1);
    const sx = THREE.MathUtils.lerp(-halfLen + 0.85, halfLen - 0.85, frac);

    // Cross-channel beam tying the 3 phase post bases
    const chGeo = res.trackGeo(new THREE.BoxGeometry(0.14, 0.12, phaseZ * 2 + 0.35));
    const ch = new THREE.Mesh(chGeo, mats.galvanizedSteelDark);
    ch.position.set(sx, 0.22 + postStandH, 0);
    group.add(ch);

    for (const pz of [-phaseZ, 0, phaseZ]) {
      const st = new THREE.Mesh(standGeo, mats.galvanizedSteel);
      st.position.set(sx, 0.22 + postStandH / 2, pz);
      group.add(st);

      const ins = buildPorcelainInsulator(
        {
          height: postInsH,
          coreRadius: isHv ? 0.075 : 0.048,
          shedRadius: isHv ? 0.145 : 0.092,
          shedCount: isHv ? 8 : 4,
          material: isHv ? mats.porcelainBrown : mats.porcelainGrey,
        },
        res
      );
      ins.position.set(sx, 0.22 + postStandH + 0.06, pz);
      group.add(ins);
    }
  }

  // 3-Phase Horizontal Rigid Tubular Aluminum Busbars (L1, L2, L3) + Corona End Spheres
  const tubeRadius = isHv ? 0.078 : 0.048;
  const barGeo = res.trackGeo(new THREE.CylinderGeometry(tubeRadius, tubeRadius, spanLen + 0.3, 14));
  const endSphereGeo = res.trackGeo(new THREE.SphereGeometry(tubeRadius * 1.55, 12, 10));

  for (const pz of [-phaseZ, 0, phaseZ]) {
    const tube = new THREE.Mesh(barGeo, mats.aluminumBusbar);
    tube.rotation.z = Math.PI / 2;
    tube.position.set(0, busY + 0.1, pz);
    group.add(tube);

    for (const ex of [-halfLen - 0.15, halfLen + 0.15]) {
      const cap = new THREE.Mesh(endSphereGeo, mats.aluminumBusbar);
      cap.position.set(ex, busY + 0.1, pz);
      group.add(cap);
    }
  }

  // Emissive Voltage-Status Underbar (vividly shows 220 kV cyan / normal emerald / UV amber / critical red / dead slate)
  const statusMat = res.trackMat(
    createDynamicEmissiveMaterial(isHv ? TWIN3D_COLORS.hvCyan : TWIN3D_COLORS.energizedGreen, 1.35)
  );
  const underbarGeo = res.trackGeo(new THREE.BoxGeometry(spanLen - 0.1, isHv ? 0.12 : 0.14, isHv ? 0.14 : 0.16));
  const underbar = new THREE.Mesh(underbarGeo, statusMat);
  underbar.position.set(0, 0.28, padDepth / 2 - 0.1);
  underbar.userData.noShadow = true;
  group.add(underbar);

  // Secondary elevated voltage beacon bar right below busbars so voltage heatmap reads cleanly from aerial overview!
  const topStatusGeo = res.trackGeo(new THREE.BoxGeometry(spanLen - 0.4, 0.07, 0.07));
  const topStatus = new THREE.Mesh(topStatusGeo, statusMat);
  topStatus.position.set(0, busY - 0.24, 0);
  topStatus.userData.noShadow = true;
  group.add(topStatus);

  // Nameplate sign on front gantry beam (for HV) or plinth
  if (isHv) {
    const sign = buildNameplateSign(name, '220 kV RIGID BUSBAR', '#38BDF8', 1.7, 0.52, res);
    sign.position.set(0, 0.22 + gantryH - 0.15, legSpreadZ + 0.12);
    group.add(sign);
  }

  const highlight = createHighlightFrame(spanLen + 1.0, padDepth, res);
  group.add(highlight.group);

  finalizePickAndShadows(group, {
    type: 'bus',
    id: String(busId),
    label: name,
    kind: 'busbar',
  });

  let elapsed = 0;

  return {
    group,
    type: 'busbar',
    id: String(busId),
    label: name,
    hotspots: [
      {
        label: '3-Phase Tubular Busbars',
        detail: isHv
          ? '220 kV rigid aluminum tubular conductors (L1/L2/L3) with corona end-spheres'
          : '12.66 kV rigid distribution busbars with live voltage-heatmap telemetry bar',
        localPos: [0, busY + 0.22, 0],
      },
      {
        label: 'Post Porcelain Insulators',
        detail: 'High-cantilever shedded post insulators elevating live phases above steel stands',
        localPos: [-halfLen * 0.45, busY - 0.75, phaseZ],
      },
      {
        label: 'Galvanized Steel Gantry',
        detail: 'H-frame steel portal towers with overhead lightning finial spires',
        localPos: [halfLen, gantryH * 0.75, legSpreadZ],
      },
    ],
    update(dt: number, liveState?: EquipmentLiveState) {
      elapsed += dt;
      const energized = liveState?.energized ?? true;
      const faulted = Boolean(liveState?.faulted);
      const vPu = liveState?.v_pu ?? 1.0;

      if (faulted) {
        statusMat.color.setHex(TWIN3D_COLORS.faultCrimson);
        statusMat.emissive.setHex(TWIN3D_COLORS.faultCrimson);
        statusMat.emissiveIntensity = 1.1 + 1.0 * Math.abs(Math.sin(elapsed * 13));
      } else if (!energized) {
        statusMat.color.setHex(TWIN3D_COLORS.deadSlate);
        statusMat.emissive.setHex(TWIN3D_COLORS.deadSlate);
        statusMat.emissiveIntensity = 0.08;
      } else if (vPu < 0.9) {
        statusMat.color.setHex(TWIN3D_COLORS.faultCrimson);
        statusMat.emissive.setHex(TWIN3D_COLORS.faultCrimson);
        statusMat.emissiveIntensity = 1.45;
      } else if (vPu < 0.95 || vPu > 1.05) {
        statusMat.color.setHex(TWIN3D_COLORS.mvAmber);
        statusMat.emissive.setHex(TWIN3D_COLORS.mvAmber);
        statusMat.emissiveIntensity = 1.3;
      } else {
        const hex = isHv ? TWIN3D_COLORS.hvCyan : TWIN3D_COLORS.energizedGreen;
        statusMat.color.setHex(hex);
        statusMat.emissive.setHex(hex);
        statusMat.emissiveIntensity = 1.25;
      }
    },
    setHighlighted: highlight.setHighlighted,
    dispose: res.dispose,
  };
}

/* ============================================================================
 * 6. 3-PHASE CATENARY OVERHEAD LINE + PYLON/POLE + FLOW PULSES (createOverheadLine3D)
 * ============================================================================ */

export function createOverheadLine3D(
  branchId: string,
  p1: THREE.Vector3 | [number, number, number],
  p2: THREE.Vector3 | [number, number, number],
  isHv: boolean,
  isTieSwitch = false
): OverheadLineHandle {
  const mats = getMaterials();
  const res = createOwnedResources();
  const group = new THREE.Group();
  group.name = `line_${branchId}`;

  const v1 = toVec3(p1);
  const v2 = toVec3(p2);

  // Determine ground-plane span direction & perpendicular phase axis
  const horizDelta = new THREE.Vector3(v2.x - v1.x, 0, v2.z - v1.z);
  const spanLength = Math.max(horizDelta.length(), 0.5);
  const dir = horizDelta.clone().normalize();
  const perp = new THREE.Vector3(-dir.z, 0, dir.x); // right-hand horizontal normal
  const yawAngle = Math.atan2(-dir.z, dir.x);

  // Support either ground-level points (auto-elevated) or explicit conductor attachment elevations
  const endY1 = v1.y > 1.0 ? v1.y : isHv ? 3.5 : 2.5;
  const endY2 = v2.y > 1.0 ? v2.y : isHv ? 3.5 : 2.5;
  const towerHeight = isHv ? 8.8 : 5.1;
  const phaseSpacing = isHv ? 1.45 : 0.62;

  // Decide mid-span support structure(s)
  const towerFracs: number[] = [];
  if (isHv && spanLength >= 26) {
    towerFracs.push(1 / 3, 2 / 3);
  } else if ((isHv && spanLength >= 7.5) || (!isHv && spanLength >= 4.5)) {
    towerFracs.push(0.5);
  }

  let towerAttachY = (endY1 + endY2) * 0.5;
  const towerPeaks: THREE.Vector3[] = [];

  for (const frac of towerFracs) {
    const tx = THREE.MathUtils.lerp(v1.x, v2.x, frac);
    const tz = THREE.MathUtils.lerp(v1.z, v2.z, frac);
    if (isHv) {
      const pylon = buildLatticePylonAssembly(towerHeight, phaseSpacing, res);
      pylon.group.position.set(tx, 0, tz);
      pylon.group.rotation.y = yawAngle;
      group.add(pylon.group);
      towerAttachY = pylon.insulatorBottomY;
      towerPeaks.push(new THREE.Vector3(tx, pylon.peakY, tz));
    } else {
      const pole = buildDistributionPoleAssembly(towerHeight, phaseSpacing, res);
      pole.group.position.set(tx, 0, tz);
      pole.group.rotation.y = yawAngle;
      group.add(pole.group);
      towerAttachY = pole.conductorY;
    }
  }

  // Owned per-line conductor material so FLISR purple / overload / de-energized / highlight work per-branch
  const conductorMat = res.trackMat(
    new THREE.MeshStandardMaterial({
      color: isTieSwitch ? TWIN3D_COLORS.deadSlate : 0xd0dce8,
      emissive: isHv ? TWIN3D_COLORS.hvCyan : TWIN3D_COLORS.energizedGreen,
      emissiveIntensity: isTieSwitch ? 0.12 : 0.25,
      roughness: 0.28,
      metalness: 0.82,
      transparent: isTieSwitch,
      opacity: isTieSwitch ? 0.45 : 1.0,
    })
  );

  // Build parabolic catenary curves for L1, L2, L3 across all sub-spans
  const waypointFracs = [0, ...towerFracs, 1];
  const tubeRadius = isHv ? 0.048 : 0.032;
  const phaseOffsets = [-phaseSpacing, 0, phaseSpacing];
  const phaseCurves: THREE.CatmullRomCurve3[] = [];

  for (const pOff of phaseOffsets) {
    const curvePts: THREE.Vector3[] = [];
    for (let s = 0; s < waypointFracs.length - 1; s++) {
      const fA = waypointFracs[s];
      const fB = waypointFracs[s + 1];
      const yA = s === 0 ? endY1 : towerAttachY;
      const yB = s === waypointFracs.length - 2 ? endY2 : towerAttachY;
      const subSpanLen = spanLength * (fB - fA);
      const sag = Math.min(subSpanLen * 0.058, isHv ? 1.55 : 0.55);

      const subSteps = 6;
      for (let k = 0; k < subSteps; k++) {
        const u = k / subSteps;
        const f = THREE.MathUtils.lerp(fA, fB, u);
        const x = THREE.MathUtils.lerp(v1.x, v2.x, f) + perp.x * pOff;
        const z = THREE.MathUtils.lerp(v1.z, v2.z, f) + perp.z * pOff;
        const parabolicSag = 4 * u * (1 - u) * sag;
        const y = THREE.MathUtils.lerp(yA, yB, u) - parabolicSag;
        curvePts.push(new THREE.Vector3(x, Math.max(0.6, y), z));
      }
    }
    // Exact final endpoint
    curvePts.push(new THREE.Vector3(v2.x + perp.x * pOff, endY2, v2.z + perp.z * pOff));

    const curve = new THREE.CatmullRomCurve3(curvePts);
    phaseCurves.push(curve);

    const tubularSegs = Math.max(20, Math.min(56, Math.round(spanLength * 1.4)));
    const tubeGeo = res.trackGeo(new THREE.TubeGeometry(curve, tubularSegs, tubeRadius, 6, false));
    const tubeMesh = new THREE.Mesh(tubeGeo, conductorMat);
    group.add(tubeMesh);
  }

  // OPGW ground wire connecting HV pylon peaks
  if (isHv && towerPeaks.length > 0) {
    const opgwPts: THREE.Vector3[] = [
      new THREE.Vector3(v1.x, endY1 + 1.8, v1.z),
      ...towerPeaks,
      new THREE.Vector3(v2.x, endY2 + 1.8, v2.z),
    ];
    const opgwCurve = new THREE.CatmullRomCurve3(opgwPts);
    const opgwGeo = res.trackGeo(new THREE.TubeGeometry(opgwCurve, 24, 0.018, 5, false));
    const opgwMesh = new THREE.Mesh(opgwGeo, mats.galvanizedSteelDark);
    opgwMesh.userData.noShadow = true;
    group.add(opgwMesh);
  }

  // Animated Glowing Power-Flow Energy Pulses traveling along conductors in actual p_from_mw direction
  const pulseMat = res.trackMat(
    createDynamicEmissiveMaterial(isHv ? TWIN3D_COLORS.hvCyan : TWIN3D_COLORS.energizedGreen, 2.0)
  );
  const pulseRadius = isHv ? 0.14 : 0.095;
  const pulseGeo = res.trackGeo(new THREE.SphereGeometry(pulseRadius, 10, 8));
  const pulsesPerPhase = Math.max(2, Math.min(5, Math.round(spanLength / (isHv ? 9 : 5))));

  interface FlowPulse {
    mesh: THREE.Mesh;
    curve: THREE.CatmullRomCurve3;
    phaseOffset: number;
  }
  const pulses: FlowPulse[] = [];
  // Put pulses along center phase (and outer phases on HV lines) for rich motion
  const pulsePhaseIndices = isHv ? [0, 1, 2] : [1];
  for (const pIdx of pulsePhaseIndices) {
    const c = phaseCurves[pIdx];
    for (let k = 0; k < pulsesPerPhase; k++) {
      const m = new THREE.Mesh(pulseGeo, pulseMat);
      m.userData.noShadow = true;
      group.add(m);
      pulses.push({
        mesh: m,
        curve: c,
        phaseOffset: (k + pIdx * 0.27) / pulsesPerPhase,
      });
    }
  }

  const centerCurve = phaseCurves[1];
  const midPt = centerCurve.getPoint(0.5);

  finalizePickAndShadows(group, {
    type: 'branch',
    id: branchId,
    label: branchId,
    kind: 'line',
  });

  let flowPhase = 0;
  let isSelected = false;
  let isHovered = false;
  let elapsed = 0;

  return {
    group,
    type: 'line',
    id: branchId,
    label: branchId,
    spanLength,
    getPointAt(t: number): THREE.Vector3 {
      return centerCurve.getPoint(THREE.MathUtils.clamp(t, 0, 1));
    },
    hotspots: [
      {
        label: isHv ? '220 kV Lattice Pylon' : 'MV Distribution Pole',
        detail: isHv
          ? 'Self-supporting galvanized steel lattice suspension tower with OPGW peak'
          : '12.66 kV radial distribution pole with steel crossarm & pin insulators',
        localPos: [midPt.x, isHv ? towerHeight * 0.65 : towerHeight * 0.72, midPt.z],
      },
      {
        label: '3-Phase ACSR Catenary Conductors',
        detail: isTieSwitch
          ? 'FLISR tie-switch interconnection line — glows purple on automated restoration'
          : 'Sagged 3-phase overhead aluminum conductors with real-time active power pulses',
        localPos: [midPt.x, midPt.y + 0.3, midPt.z],
      },
      {
        label: 'Suspension Insulator Strings',
        detail: isHv
          ? 'Porcelain disc suspension insulator strings rated 1050 kV BIL'
          : 'Glazed porcelain pin insulators on crossarm',
        localPos: [midPt.x, towerAttachY + 0.35, midPt.z],
      },
    ],
    update(dt: number, liveState?: EquipmentLiveState) {
      elapsed += dt;
      const closed = liveState?.is_closed ?? !isTieSwitch;
      const energized = (liveState?.energized ?? closed) && closed;
      const faulted = Boolean(liveState?.faulted);
      const pFrom = liveState?.p_from_mw ?? (energized ? (isHv ? 45 : 2.5) : 0);
      const loadingPct = liveState?.loading_pct ?? 40;
      const tieFlag = Boolean(liveState?.is_tie_switch ?? isTieSwitch);
      const flisrGlow = Boolean(liveState?.flisr_active) || (tieFlag && closed && energized);
      const showPulses = liveState?.showPulses ?? true;

      // Update conductor visual appearance
      if (faulted) {
        conductorMat.color.setHex(TWIN3D_COLORS.faultCrimson);
        conductorMat.emissive.setHex(TWIN3D_COLORS.faultCrimson);
        conductorMat.emissiveIntensity = 1.1 + 0.8 * Math.abs(Math.sin(elapsed * 12));
        conductorMat.opacity = 1.0;
        conductorMat.transparent = false;
      } else if (flisrGlow) {
        conductorMat.color.setHex(0xd8b4fe);
        conductorMat.emissive.setHex(TWIN3D_COLORS.flisrPurple);
        conductorMat.emissiveIntensity = 1.25 + 0.35 * Math.sin(elapsed * 4);
        conductorMat.opacity = 1.0;
        conductorMat.transparent = false;
      } else if (!energized) {
        conductorMat.color.setHex(TWIN3D_COLORS.deadSlate);
        conductorMat.emissive.setHex(isSelected || isHovered ? TWIN3D_COLORS.hoverHighlight : TWIN3D_COLORS.deadSlate);
        conductorMat.emissiveIntensity = isSelected ? 0.65 : isHovered ? 0.35 : 0.06;
        conductorMat.opacity = tieFlag ? 0.32 : 0.85;
        conductorMat.transparent = tieFlag;
      } else {
        let emissiveHex: number = isHv ? TWIN3D_COLORS.hvCyan : TWIN3D_COLORS.energizedGreen;
        let emissiveInt = 0.28;
        if (loadingPct >= 100) {
          emissiveHex = TWIN3D_COLORS.faultCrimson;
          emissiveInt = 0.95;
        } else if (loadingPct >= 80) {
          emissiveHex = TWIN3D_COLORS.mvAmber;
          emissiveInt = 0.72;
        }
        if (isSelected) {
          emissiveHex = TWIN3D_COLORS.selectHighlight;
          emissiveInt = 1.05;
        } else if (isHovered) {
          emissiveInt = Math.max(emissiveInt, 0.7);
        }
        conductorMat.color.setHex(0xd6e2ee);
        conductorMat.emissive.setHex(emissiveHex);
        conductorMat.emissiveIntensity = emissiveInt;
        conductorMat.opacity = 1.0;
        conductorMat.transparent = false;
      }

      // Animate glowing energy pulses along conductors in real p_from_mw direction
      const absP = Math.abs(pFrom);
      const pulsesVisible = showPulses && energized && absP > 0.005;
      if (pulsesVisible) {
        const direction = pFrom >= 0 ? 1 : -1;
        const speed = 0.14 + Math.min(loadingPct / 100, 1.5) * 0.28;
        flowPhase = (flowPhase + direction * speed * dt + 10) % 1;

        const pColor = flisrGlow
          ? TWIN3D_COLORS.flisrPurple
          : loadingPct >= 100
            ? TWIN3D_COLORS.faultCrimson
            : loadingPct >= 80
              ? TWIN3D_COLORS.mvAmber
              : isHv
                ? TWIN3D_COLORS.hvCyan
                : TWIN3D_COLORS.energizedGreen;
        pulseMat.color.setHex(pColor);
        pulseMat.emissive.setHex(pColor);
        pulseMat.emissiveIntensity = 1.9;

        for (const p of pulses) {
          const t = (flowPhase + p.phaseOffset) % 1;
          p.mesh.position.copy(p.curve.getPoint(t));
          p.mesh.visible = true;
        }
      } else {
        for (const p of pulses) {
          p.mesh.visible = false;
        }
      }
    },
    setHighlighted(selected: boolean, hovered: boolean) {
      isSelected = selected;
      isHovered = hovered;
    },
    dispose: res.dispose,
  };
}

/* ============================================================================
 * 7. HV SHUNT CAPACITOR BANK (createCapacitorBank3D)
 * ============================================================================ */

export function createCapacitorBank3D(busId: number, ratedMvar = 25): EquipmentHandle {
  const mats = getMaterials();
  const res = createOwnedResources();
  const group = new THREE.Group();
  group.name = `capacitor_${busId}`;

  // Concrete foundation pad
  const padGeo = res.trackGeo(new THREE.BoxGeometry(3.4, 0.22, 2.2));
  const pad = new THREE.Mesh(padGeo, mats.concrete);
  pad.position.y = 0.11;
  group.add(pad);

  // 4 Shedded Post Porcelain Insulators elevating the rack off ground potential
  const postInsH = 0.88;
  const rackY = 0.22 + postInsH;
  const postCoords: Array<[number, number]> = [
    [-1.32, -0.78],
    [1.32, -0.78],
    [-1.32, 0.78],
    [1.32, 0.78],
  ];
  for (const [px, pz] of postCoords) {
    const ins = buildPorcelainInsulator(
      {
        height: postInsH,
        coreRadius: 0.068,
        shedRadius: 0.135,
        shedCount: 5,
        material: mats.porcelainBrown,
      },
      res
    );
    ins.position.set(px, 0.22, pz);
    group.add(ins);
  }

  // Insulated Galvanized Steel Rack Frame (2 tiers)
  const rackW = 2.95;
  const rackD = 1.72;
  const rackH = 1.56;

  const baseTrayGeo = res.trackGeo(new THREE.BoxGeometry(rackW, 0.1, rackD));
  const baseTray = new THREE.Mesh(baseTrayGeo, mats.galvanizedSteel);
  baseTray.position.set(0, rackY + 0.05, 0);
  group.add(baseTray);

  const midTray = new THREE.Mesh(baseTrayGeo, mats.galvanizedSteelDark);
  midTray.position.set(0, rackY + rackH * 0.52, 0);
  group.add(midTray);

  // 4 Vertical corner posts of the capacitor rack
  const cornerPostGeo = res.trackGeo(new THREE.BoxGeometry(0.09, rackH, 0.09));
  for (const [px, pz] of postCoords) {
    const post = new THREE.Mesh(cornerPostGeo, mats.galvanizedSteel);
    post.position.set(px, rackY + rackH / 2, pz);
    group.add(post);
  }

  // Rows of HV Porcelain-Bushing Capacitor Cans (2 tiers x 6 cans = 12 detailed cans)
  const canGeo = res.trackGeo(new THREE.BoxGeometry(0.36, 0.56, 0.64));
  const miniBushGeo = res.trackGeo(new THREE.CylinderGeometry(0.032, 0.042, 0.22, 8));
  const tierYs = [rackY + 0.38, rackY + rackH * 0.52 + 0.34];

  for (const ty of tierYs) {
    for (let i = 0; i < 6; i++) {
      const cx = -1.1 + i * 0.44;
      const can = new THREE.Mesh(canGeo, mats.cabinetLight);
      can.position.set(cx, ty, -0.18);
      group.add(can);

      // Twin miniature porcelain bushings + expulsion fuse link on top of each can
      for (const bz of [-0.34, -0.02]) {
        const mb = new THREE.Mesh(miniBushGeo, mats.porcelainGrey);
        mb.position.set(cx, ty + 0.38, bz);
        group.add(mb);
      }
    }

    // Horizontal aluminum phase jumper bus across the tier
    const busGeo = res.trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 2.55, 8));
    const bus = new THREE.Mesh(busGeo, mats.aluminumBusbar);
    bus.rotation.z = Math.PI / 2;
    bus.position.set(0, ty + 0.52, -0.18);
    group.add(bus);
  }

  // 3 Series Air-Core Damping Reactors (helical copper/aluminum coils on front deck)
  const coilGeo = res.trackGeo(new THREE.CylinderGeometry(0.18, 0.18, 0.44, 14));
  const coilRingGeo = res.trackGeo(new THREE.TorusGeometry(0.185, 0.022, 6, 16));
  for (const rx of [-0.88, 0, 0.88]) {
    const core = new THREE.Mesh(coilGeo, mats.aluminumBusbar);
    core.position.set(rx, rackY + 0.34, 0.56);
    group.add(core);

    for (let w = 0; w < 5; w++) {
      const turn = new THREE.Mesh(coilRingGeo, mats.copperBusDuct);
      turn.rotation.x = Math.PI / 2;
      turn.position.set(rx, rackY + 0.18 + w * 0.08, 0.56);
      group.add(turn);
    }
  }

  // Glowing Cyan/Blue Status Light Bars (ON when shunt_enabled === true)
  const capStatusMat = res.trackMat(createDynamicEmissiveMaterial(TWIN3D_COLORS.capCyan, 1.45));
  const barGeo = res.trackGeo(new THREE.BoxGeometry(rackW - 0.16, 0.08, 0.08));
  const lowerBar = new THREE.Mesh(barGeo, capStatusMat);
  lowerBar.position.set(0, rackY + 0.06, rackD / 2 + 0.04);
  lowerBar.userData.noShadow = true;
  group.add(lowerBar);

  const upperBar = new THREE.Mesh(barGeo, capStatusMat);
  upperBar.position.set(0, rackY + rackH + 0.02, rackD / 2 + 0.04);
  upperBar.userData.noShadow = true;
  group.add(upperBar);

  const sign = buildNameplateSign(
    `CAP BANK B${busId}`,
    `${ratedMvar} Mvar · SHUNT VAR`,
    '#06B6D4',
    1.28,
    0.4,
    res
  );
  sign.position.set(0, 0.62, 1.08);
  group.add(sign);

  const highlight = createHighlightFrame(3.4, 2.2, res);
  group.add(highlight.group);

  finalizePickAndShadows(group, {
    type: 'bus',
    id: String(busId),
    label: `Shunt Cap B${busId} (${ratedMvar} Mvar)`,
    kind: 'capacitor',
  });

  let elapsed = 0;

  return {
    group,
    type: 'capacitor',
    id: String(busId),
    label: `Shunt Cap B${busId} (${ratedMvar} Mvar)`,
    hotspots: [
      {
        label: 'HV Capacitor Can Units',
        detail: `${ratedMvar} Mvar all-film polypropylene dielectric cans with external expulsion fuses`,
        localPos: [0, rackY + rackH * 0.72, -0.18],
      },
      {
        label: 'Insulated Steel Rack',
        detail: 'Galvanized steel rack elevated on 4 shedded porcelain post insulators',
        localPos: [-1.32, 0.7, 0.78],
      },
      {
        label: 'Series Damping Reactors',
        detail: '3-phase air-core copper inrush-current & harmonic damping coils',
        localPos: [0.88, rackY + 0.4, 0.58],
      },
    ],
    update(dt: number, liveState?: EquipmentLiveState) {
      elapsed += dt;
      const energized = liveState?.energized ?? true;
      const enabled = liveState?.shunt_enabled ?? true;
      const active = energized && enabled;

      if (active) {
        capStatusMat.color.setHex(TWIN3D_COLORS.capCyan);
        capStatusMat.emissive.setHex(TWIN3D_COLORS.capCyan);
        capStatusMat.emissiveIntensity = 1.25 + 0.35 * Math.sin(elapsed * 3.0);
      } else {
        capStatusMat.color.setHex(TWIN3D_COLORS.deadSlate);
        capStatusMat.emissive.setHex(TWIN3D_COLORS.deadSlate);
        capStatusMat.emissiveIntensity = 0.08;
      }
    },
    setHighlighted: highlight.setHighlighted,
    dispose: res.dispose,
  };
}

/* ============================================================================
 * 8. LOAD SUBSTATION ARCHITECTURE BY LOAD CLASS (createLoadSubstation3D)
 * ============================================================================ */

export function createLoadSubstation3D(
  busId: number,
  name: string,
  loadClass: LoadClass | string
): EquipmentHandle {
  const mats = getMaterials();
  const res = createOwnedResources();
  const group = new THREE.Group();
  group.name = `load_${busId}`;

  const cls = (loadClass || 'industrial').toLowerCase();

  // Dynamic warm amber architectural window / beacon illumination material (owned per-instance)
  const lightMat = res.trackMat(createDynamicEmissiveMaterial(TWIN3D_COLORS.mvAmber, 1.15, 0.25, 0.1));

  // Concrete yard base pad
  const padGeo = res.trackGeo(new THREE.BoxGeometry(5.6, 0.22, 4.2));
  const pad = new THREE.Mesh(padGeo, mats.concrete);
  pad.position.y = 0.11;
  group.add(pad);

  let hotspots: EquipmentHotspot[];

  if (cls === 'commercial') {
    // COMMERCIAL: Dark glass modern office tower + illuminated multi-floor amber window strips + rooftop HVAC
    const bldgW = 3.6;
    const bldgH = 4.4;
    const bldgD = 2.6;

    const coreGeo = res.trackGeo(new THREE.BoxGeometry(bldgW, bldgH, bldgD));
    const core = new THREE.Mesh(coreGeo, mats.glassDark);
    core.position.set(0, 0.22 + bldgH / 2, -0.15);
    group.add(core);

    // Brushed aluminum vertical architectural mullions
    const mullionGeo = res.trackGeo(new THREE.BoxGeometry(0.08, bldgH + 0.06, bldgD + 0.08));
    for (const mx of [-1.76, -0.88, 0, 0.88, 1.76]) {
      const m = new THREE.Mesh(mullionGeo, mats.galvanizedSteel);
      m.position.set(mx, 0.22 + bldgH / 2, -0.15);
      group.add(m);
    }

    // 4 Floors of illuminated amber window strips wrapping front & sides
    const winFrontGeo = res.trackGeo(new THREE.BoxGeometry(bldgW - 0.22, 0.34, bldgD + 0.04));
    for (let floor = 0; floor < 4; floor++) {
      const wy = 0.92 + floor * 0.96;
      const strip = new THREE.Mesh(winFrontGeo, lightMat);
      strip.position.set(0, wy, -0.15);
      strip.userData.noShadow = true;
      group.add(strip);
    }

    // Rooftop HVAC penthouse & telecom mast
    const hvacGeo = res.trackGeo(new THREE.BoxGeometry(1.6, 0.56, 1.15));
    const hvac = new THREE.Mesh(hvacGeo, mats.cabinetLight);
    hvac.position.set(-0.4, 0.22 + bldgH + 0.28, -0.2);
    group.add(hvac);

    const mastGeo = res.trackGeo(new THREE.CylinderGeometry(0.03, 0.06, 1.2, 8));
    const mast = new THREE.Mesh(mastGeo, mats.galvanizedSteel);
    mast.position.set(1.0, 0.22 + bldgH + 0.6, -0.2);
    group.add(mast);

    // Architectural entrance canopy
    const canopyGeo = res.trackGeo(new THREE.BoxGeometry(1.5, 0.1, 0.72));
    const canopy = new THREE.Mesh(canopyGeo, mats.galvanizedSteelDark);
    canopy.position.set(0, 1.15, 1.48);
    group.add(canopy);

    hotspots = [
      { label: 'Commercial Curtain Wall', detail: 'HVAC & commercial lighting ZIP load scaling dynamically with MW demand', localPos: [0, 2.8, 1.25] },
      { label: 'Rooftop HVAC Penthouse', detail: 'Variable-speed chillers & commercial power-factor load center', localPos: [-0.4, 5.0, -0.2] },
    ];
  } else if (cls === 'residential') {
    // RESIDENTIAL: Compact MV/LV kiosk substation + 3 pitched-roof neighborhood houses
    const kioskGeo = res.trackGeo(new THREE.BoxGeometry(1.45, 1.22, 1.18));
    const kiosk = new THREE.Mesh(kioskGeo, mats.transformerTank);
    kiosk.position.set(-1.72, 0.22 + 0.61, 0.85);
    group.add(kiosk);

    const kioskRoofGeo = res.trackGeo(new THREE.BoxGeometry(1.62, 0.14, 1.32));
    const kioskRoof = new THREE.Mesh(kioskRoofGeo, mats.roofSlate);
    kioskRoof.position.set(-1.72, 0.22 + 1.28, 0.85);
    group.add(kioskRoof);

    // 3 Pitched-roof neighborhood houses with warm glowing windows
    const houseConfigs: Array<{ x: number; z: number; w: number; h: number; d: number }> = [
      { x: -0.95, z: -0.92, w: 1.55, h: 1.35, d: 1.45 },
      { x: 1.15, z: -0.88, w: 1.75, h: 1.5, d: 1.55 },
      { x: 0.95, z: 0.95, w: 1.65, h: 1.28, d: 1.38 },
    ];
    for (const hc of houseConfigs) {
      const bodyGeo = res.trackGeo(new THREE.BoxGeometry(hc.w, hc.h, hc.d));
      const body = new THREE.Mesh(bodyGeo, mats.residentialWall);
      body.position.set(hc.x, 0.22 + hc.h / 2, hc.z);
      group.add(body);

      const roofGeo = res.trackGeo(new THREE.ConeGeometry(Math.max(hc.w, hc.d) * 0.78, 0.78, 4));
      const roof = new THREE.Mesh(roofGeo, mats.roofSlate);
      roof.rotation.y = Math.PI / 4;
      roof.position.set(hc.x, 0.22 + hc.h + 0.39, hc.z);
      group.add(roof);

      // Glowing front & side windows
      const winGeo = res.trackGeo(new THREE.BoxGeometry(hc.w * 0.66, 0.34, hc.d + 0.04));
      const win = new THREE.Mesh(winGeo, lightMat);
      win.position.set(hc.x, 0.22 + hc.h * 0.56, hc.z);
      win.userData.noShadow = true;
      group.add(win);
    }

    hotspots = [
      { label: 'MV/LV Kiosk Substation', detail: 'Compact 12.66/0.4 kV neighborhood ring-main unit & pad transformer', localPos: [-1.72, 1.55, 0.85] },
      { label: 'Residential Feeder District', detail: 'Residential ZIP load cluster whose illumination reflects live feeder MW', localPos: [1.05, 1.9, 0.2] },
    ];
  } else {
    // INDUSTRIAL (default & mixed): Heavy process hall + twin cooling chimneys + pad step-down transformer
    const hallW = 3.5;
    const hallH = 2.35;
    const hallD = 2.5;

    const hallGeo = res.trackGeo(new THREE.BoxGeometry(hallW, hallH, hallD));
    const hall = new THREE.Mesh(hallGeo, mats.industrialWall);
    hall.position.set(-0.55, 0.22 + hallH / 2, -0.15);
    group.add(hall);

    // Sawtooth industrial roof monitor ridges
    const ridgeGeo = res.trackGeo(new THREE.CylinderGeometry(0.02, 0.62, hallD, 3));
    for (const rx of [-1.45, -0.55, 0.35]) {
      const ridge = new THREE.Mesh(ridgeGeo, mats.roofSlate);
      ridge.rotation.x = Math.PI / 2;
      ridge.position.set(rx, 0.22 + hallH + 0.32, -0.15);
      group.add(ridge);
    }

    // Horizontal glowing industrial clerestory window ribbons (front & back)
    const ribbonGeo = res.trackGeo(new THREE.BoxGeometry(hallW - 0.3, 0.36, hallD + 0.05));
    const ribbon = new THREE.Mesh(ribbonGeo, lightMat);
    ribbon.position.set(-0.55, 0.22 + hallH - 0.5, -0.15);
    ribbon.userData.noShadow = true;
    group.add(ribbon);

    // Twin tall industrial cooling chimneys on +X rear corner
    const stackGeo = res.trackGeo(new THREE.CylinderGeometry(0.24, 0.34, 4.3, 14));
    const bandGeo = res.trackGeo(new THREE.CylinderGeometry(0.265, 0.275, 0.28, 14));
    for (const sz of [-0.75, 0.32]) {
      const ch = new THREE.Mesh(stackGeo, mats.concrete);
      ch.position.set(1.85, 0.22 + 2.15, sz);
      group.add(ch);

      const band = new THREE.Mesh(bandGeo, mats.statusFaultCrimson);
      band.position.set(1.85, 3.85, sz);
      band.userData.noShadow = true;
      group.add(band);
    }

    // External step-down pad transformer with mini fins & bushings
    const padTxGeo = res.trackGeo(new THREE.BoxGeometry(1.1, 1.05, 0.85));
    const padTx = new THREE.Mesh(padTxGeo, mats.transformerTank);
    padTx.position.set(1.75, 0.22 + 0.525, 1.3);
    group.add(padTx);

    for (const bx of [1.48, 1.75, 2.02]) {
      const mb = buildPorcelainInsulator(
        { height: 0.42, coreRadius: 0.035, shedRadius: 0.072, shedCount: 3, material: mats.porcelainBrown },
        res
      );
      mb.position.set(bx, 0.22 + 1.05, 1.3);
      group.add(mb);
    }

    hotspots = [
      { label: 'Industrial Process Hall', detail: 'Heavy induction-motor & process plant load scaling with active MW', localPos: [-0.55, 2.6, 0.8] },
      { label: 'Cooling Stacks', detail: 'Twin thermal exhaust chimneys for industrial load center', localPos: [1.85, 4.4, -0.2] },
      { label: 'Step-Down Pad Transformer', detail: 'Dedicated industrial feeder step-down unit', localPos: [1.75, 1.55, 1.3] },
    ];
  }

  // Front load class nameplate
  const sign = buildNameplateSign(name, `${cls.toUpperCase()} LOAD CENTER`, '#F59E0B', 1.65, 0.48, res);
  sign.position.set(-0.6, 0.54, 2.05);
  group.add(sign);

  const highlight = createHighlightFrame(5.6, 4.2, res);
  group.add(highlight.group);

  finalizePickAndShadows(group, {
    type: 'bus',
    id: String(busId),
    label: name,
    kind: 'load',
  });

  return {
    group,
    type: 'load',
    id: String(busId),
    label: name,
    hotspots,
    update(_dt: number, liveState?: EquipmentLiveState) {
      const energized = liveState?.energized ?? true;
      const pLoad = liveState?.p_load_mw ?? 50;
      const baseP = Math.max(liveState?.base_p_load_mw ?? 80, 0.5);

      if (!energized || pLoad <= 0.005) {
        lightMat.color.setHex(0x1e293b);
        lightMat.emissive.setHex(0x0f172a);
        lightMat.emissiveIntensity = 0.02;
      } else {
        const ratio = THREE.MathUtils.clamp(pLoad / baseP, 0.15, 1.5);
        lightMat.color.setHex(0xfbbf24);
        lightMat.emissive.setHex(TWIN3D_COLORS.mvAmber);
        lightMat.emissiveIntensity = 0.35 + ratio * 1.15;
      }
    },
    setHighlighted: highlight.setHighlighted,
    dispose: res.dispose,
  };
}

/* ============================================================================
 * 9. SIEMENS SIPROTEC 5 PROTECTION & CONTROL CABINET (createSiprotecCabinet3D)
 * ============================================================================ */

export function createSiprotecCabinet3D(ied: SiprotecCabinetInput): EquipmentHandle {
  const mats = getMaterials();
  const res = createOwnedResources();
  const group = new THREE.Group();
  group.name = `siprotec_${ied.ied_id}`;

  const cabW = 0.92;
  const cabH = 2.04;
  const cabD = 0.84;
  const plinthH = 0.16;

  // Slotted dark steel floor plinth (grounded at y = 0)
  const plinthGeo = res.trackGeo(new THREE.BoxGeometry(cabW, plinthH, cabD));
  const plinth = new THREE.Mesh(plinthGeo, mats.darkRubber);
  plinth.position.y = plinthH / 2;
  group.add(plinth);

  // Main 19-inch Steel Enclosure
  const bodyGeo = res.trackGeo(new THREE.BoxGeometry(cabW, cabH, cabD));
  const body = new THREE.Mesh(bodyGeo, mats.cabinetDark);
  body.position.y = plinthH + cabH / 2;
  group.add(body);

  // Beveled front anodized aluminum door trim frame
  const trimThickness = 0.045;
  const trimTopGeo = res.trackGeo(new THREE.BoxGeometry(cabW + 0.02, trimThickness, 0.06));
  const trimSideGeo = res.trackGeo(new THREE.BoxGeometry(trimThickness, cabH, 0.06));

  const tTop = new THREE.Mesh(trimTopGeo, mats.galvanizedSteel);
  tTop.position.set(0, plinthH + cabH - trimThickness / 2, cabD / 2 + 0.01);
  group.add(tTop);

  const tBot = new THREE.Mesh(trimTopGeo, mats.galvanizedSteel);
  tBot.position.set(0, plinthH + trimThickness / 2, cabD / 2 + 0.01);
  group.add(tBot);

  for (const sx of [-1, 1]) {
    const tSide = new THREE.Mesh(trimSideGeo, mats.galvanizedSteel);
    tSide.position.set(sx * (cabW / 2 - trimThickness / 2 + 0.01), plinthH + cabH / 2, cabD / 2 + 0.01);
    group.add(tSide);
  }

  // Chrome vertical door swing-handle on right edge
  const handleGeo = res.trackGeo(new THREE.BoxGeometry(0.036, 0.24, 0.05));
  const handle = new THREE.Mesh(handleGeo, mats.polishedShaft);
  handle.position.set(cabW / 2 - 0.06, plinthH + 1.02, cabD / 2 + 0.045);
  group.add(handle);

  // Live Siemens SIPROTEC 5 Front Panel Module (with redrawable CanvasTexture!)
  let curIedId: string = ied.ied_id;
  let curModel: string = ied.model || '7SA87';
  let curBay: string = ied.bay_name || 'SUBSTATION BAY';
  let curLeds: Record<string, boolean> = ied.leds ? { ...ied.leds } : { run: true };
  let curReason = ied.last_trip_reason || '';
  let curAuthority: string = ied.control_authority || 'REMOTE';
  let curMode: string = ied.operating_mode || 'ON';
  let curSg: string = ied.active_setting_group || 'A';
  let curBreakerStatus: string = ied.breaker_status || 'CLOSED';
  let curEarthed = Boolean(ied.earthing_switch_closed);
  let curLedTest = Boolean(ied.led_test_active);

  const frontTex = res.trackTex(
    createSiprotecFrontTexture(curIedId, curModel, curBay, curLeds, curReason, {
      controlAuthority: curAuthority,
      operatingMode: curMode,
      activeSettingGroup: curSg,
      breakerStatus: curBreakerStatus,
      earthingSwitchClosed: curEarthed,
      ledTestActive: curLedTest,
    })
  );
  const frontMat = res.trackMat(
    new THREE.MeshStandardMaterial({
      map: frontTex,
      emissive: 0xffffff,
      emissiveMap: frontTex,
      emissiveIntensity: 0.72,
      roughness: 0.34,
      metalness: 0.12,
    })
  );

  // Recessed SIPROTEC relay chassis bezel
  const relayW = 0.72;
  const relayH = 1.08;
  const relayY = plinthH + 1.38;
  const relayBezelGeo = res.trackGeo(new THREE.BoxGeometry(relayW + 0.05, relayH + 0.05, 0.045));
  const relayBezel = new THREE.Mesh(relayBezelGeo, mats.galvanizedSteelDark);
  relayBezel.position.set(0, relayY, cabD / 2 + 0.012);
  group.add(relayBezel);

  const frontPlaneGeo = res.trackGeo(new THREE.PlaneGeometry(relayW, relayH));
  const frontPlane = new THREE.Mesh(frontPlaneGeo, frontMat);
  frontPlane.position.set(0, relayY, cabD / 2 + 0.038);
  frontPlane.userData.noShadow = true;
  group.add(frontPlane);

  // Lower 19-inch Bay: FT-14 Test Switch Block + IEC 61850 Optical Patch Panel
  const patchY = plinthH + 0.58;
  const patchGeo = res.trackGeo(new THREE.BoxGeometry(0.74, 0.16, 0.04));
  const patchPanel = new THREE.Mesh(patchGeo, mats.galvanizedSteelDark);
  patchPanel.position.set(0, patchY, cabD / 2 + 0.015);
  group.add(patchPanel);

  // Glowing cyan optical transceiver LEDs on IEC 61850 patch panel
  const foLedMat = res.trackMat(createDynamicEmissiveMaterial(TWIN3D_COLORS.hvCyan, 1.4));
  const foLedGeo = res.trackGeo(new THREE.BoxGeometry(0.05, 0.04, 0.03));
  for (let p = 0; p < 6; p++) {
    const port = new THREE.Mesh(foLedGeo, foLedMat);
    port.position.set(-0.25 + p * 0.1, patchY, cabD / 2 + 0.04);
    port.userData.noShadow = true;
    group.add(port);
  }

  // Test switch row below patch panel
  const testBarGeo = res.trackGeo(new THREE.BoxGeometry(0.74, 0.22, 0.04));
  const testBar = new THREE.Mesh(testBarGeo, mats.cabinetLight);
  testBar.position.set(0, plinthH + 0.32, cabD / 2 + 0.015);
  group.add(testBar);

  // Top Fiber-Optic Cable Riser Gland + 3-Tier Industrial Status Tower Light
  const topY = plinthH + cabH;
  const riserGeo = res.trackGeo(new THREE.BoxGeometry(0.32, 0.1, 0.28));
  const riser = new THREE.Mesh(riserGeo, mats.galvanizedSteelDark);
  riser.position.set(-0.18, topY + 0.05, -0.1);
  group.add(riser);

  // Status Tower Light mast + 3 lenses (Green RUN / Amber WARN / Red TRIP-86-50BF)
  const towerX = 0.22;
  const towerZ = 0.18;
  const stemGeo = res.trackGeo(new THREE.CylinderGeometry(0.025, 0.032, 0.14, 10));
  const stem = new THREE.Mesh(stemGeo, mats.galvanizedSteel);
  stem.position.set(towerX, topY + 0.07, towerZ);
  group.add(stem);

  const lensGeo = res.trackGeo(new THREE.CylinderGeometry(0.068, 0.068, 0.095, 14));
  const greenLensMat = res.trackMat(createDynamicEmissiveMaterial(TWIN3D_COLORS.energizedGreen, 1.4));
  const amberLensMat = res.trackMat(createDynamicEmissiveMaterial(TWIN3D_COLORS.deadSlate, 0.08));
  const redLensMat = res.trackMat(createDynamicEmissiveMaterial(TWIN3D_COLORS.deadSlate, 0.08));

  const lensGreen = new THREE.Mesh(lensGeo, greenLensMat);
  lensGreen.position.set(towerX, topY + 0.18, towerZ);
  lensGreen.userData.noShadow = true;
  group.add(lensGreen);

  const lensAmber = new THREE.Mesh(lensGeo, amberLensMat);
  lensAmber.position.set(towerX, topY + 0.28, towerZ);
  lensAmber.userData.noShadow = true;
  group.add(lensAmber);

  const lensRed = new THREE.Mesh(lensGeo, redLensMat);
  lensRed.position.set(towerX, topY + 0.38, towerZ);
  lensRed.userData.noShadow = true;
  group.add(lensRed);

  const capGeo = res.trackGeo(new THREE.CylinderGeometry(0.062, 0.072, 0.04, 14));
  const towerCap = new THREE.Mesh(capGeo, mats.cabinetDark);
  towerCap.position.set(towerX, topY + 0.445, towerZ);
  group.add(towerCap);

  const highlight = createHighlightFrame(cabW + 0.14, cabD + 0.14, res);
  group.add(highlight.group);

  finalizePickAndShadows(group, {
    type: 'ied',
    id: ied.ied_id,
    label: `${ied.ied_id} (${curModel})`,
    kind: 'siprotec',
  });

  const makeFingerprint = (
    id: string,
    mdl: string,
    bay: string,
    leds: Record<string, boolean>,
    reason: string,
    authority: string,
    mode: string,
    sg: string,
    cbStatus: string,
    earthed: boolean,
    ledTest: boolean
  ): string => {
    const keys = Object.keys(leds).sort();
    return `${id}|${mdl}|${bay}|${reason}|${authority}|${mode}|${sg}|${cbStatus}|${earthed ? 1 : 0}|${ledTest ? 1 : 0}|${keys.map((k) => `${k}:${leds[k] ? 1 : 0}`).join(',')}`;
  };

  let lastFingerprint = makeFingerprint(
    curIedId,
    curModel,
    curBay,
    curLeds,
    curReason,
    curAuthority,
    curMode,
    curSg,
    curBreakerStatus,
    curEarthed,
    curLedTest
  );
  let elapsed = 0;

  return {
    group,
    type: 'siprotec',
    id: ied.ied_id,
    label: `${ied.ied_id} (${curModel})`,
    hotspots: [
      {
        label: 'SIPROTEC 5 HMI & LCD',
        detail: `${curModel} backlit graphical HMI displaying bay status, IEC 61850 GOOSE & fault events`,
        localPos: [0, relayY + 0.24, cabD / 2 + 0.08],
      },
      {
        label: 'Live Protection LEDs',
        detail: '8-channel status bank: RUN, ERR, PU, TRIP, GSE, 79, 50BF, and 86 Lockout',
        localPos: [-0.24, relayY - 0.04, cabD / 2 + 0.08],
      },
      {
        label: 'IEC 61850 Optical Port',
        detail: 'Redundant HSR/PRP duplex LC fiber patch bay for GOOSE & MMS traffic',
        localPos: [0, patchY, cabD / 2 + 0.08],
      },
      {
        label: 'Cabinet Status Beacon',
        detail: '3-tier Andon stack light flashing crimson on TRIP / 86 Lockout / 50BF',
        localPos: [towerX, topY + 0.36, towerZ],
      },
    ],
    update(dt: number, liveState?: EquipmentLiveState) {
      elapsed += dt;

      if (liveState) {
        const nextId = liveState.ied_id ?? curIedId;
        const nextModel = liveState.model ?? curModel;
        const nextBay = liveState.bay_name ?? curBay;
        const nextLeds = liveState.leds ?? curLeds;
        const nextReason = liveState.last_trip_reason ?? curReason;
        const nextAuthority = liveState.control_authority ?? curAuthority;
        const nextMode = liveState.operating_mode ?? curMode;
        const nextSg = liveState.active_setting_group ?? curSg;
        const nextBreakerStatus = liveState.breaker_status ?? curBreakerStatus;
        const nextEarthed = liveState.earthing_switch_closed ?? curEarthed;
        const nextLedTest = liveState.led_test_active ?? curLedTest;

        const fp = makeFingerprint(
          nextId,
          nextModel,
          nextBay,
          nextLeds,
          nextReason,
          nextAuthority,
          nextMode,
          nextSg,
          nextBreakerStatus,
          nextEarthed,
          nextLedTest
        );
        if (fp !== lastFingerprint) {
          curIedId = nextId;
          curModel = nextModel;
          curBay = nextBay;
          curLeds = { ...nextLeds };
          curReason = nextReason;
          curAuthority = nextAuthority;
          curMode = nextMode;
          curSg = nextSg;
          curBreakerStatus = nextBreakerStatus;
          curEarthed = nextEarthed;
          curLedTest = nextLedTest;
          lastFingerprint = fp;
          updateSiprotecFrontTexture(frontTex, curIedId, curModel, curBay, curLeds, curReason, {
            controlAuthority: curAuthority,
            operatingMode: curMode,
            activeSettingGroup: curSg,
            breakerStatus: curBreakerStatus,
            earthingSwitchClosed: curEarthed,
            ledTestActive: curLedTest,
          });
        }
      }

      const runOn = curLedTest || resolveSiprotecLed(curLeds, ['run', 'RUN']);
      const tripOn = curLedTest || resolveSiprotecLed(curLeds, ['trip', 'TRIP']);
      const lockoutOn = curLedTest || resolveSiprotecLed(curLeds, ['lockout_86', '86', 'LOCKOUT']);
      const bfOn = curLedTest || resolveSiprotecLed(curLeds, ['bf_trip', '50BF', '50bf']);
      const puOn = curLedTest || resolveSiprotecLed(curLeds, ['pickup', 'PU']);
      const arOn = curLedTest || resolveSiprotecLed(curLeds, ['ar_active', '79', 'AR']);
      const gseOn = curLedTest || resolveSiprotecLed(curLeds, ['goose_tx', 'GSE', 'GOOSE']);

      // Update top 3-tier Andon status tower light
      greenLensMat.color.setHex(runOn ? TWIN3D_COLORS.energizedGreen : TWIN3D_COLORS.deadSlate);
      greenLensMat.emissive.setHex(runOn ? TWIN3D_COLORS.energizedGreen : TWIN3D_COLORS.deadSlate);
      greenLensMat.emissiveIntensity = runOn ? 1.3 : 0.08;

      const amberActive = puOn || arOn || curMode === 'TEST' || curAuthority === 'LOCAL';
      amberLensMat.color.setHex(amberActive ? TWIN3D_COLORS.mvAmber : TWIN3D_COLORS.deadSlate);
      amberLensMat.emissive.setHex(amberActive ? TWIN3D_COLORS.mvAmber : TWIN3D_COLORS.deadSlate);
      amberLensMat.emissiveIntensity = amberActive ? 1.1 + 0.6 * Math.abs(Math.sin(elapsed * 6)) : 0.08;

      const redActive = tripOn || lockoutOn || bfOn;
      if (redActive) {
        const flashRate = bfOn ? 16 : 9;
        redLensMat.color.setHex(TWIN3D_COLORS.faultCrimson);
        redLensMat.emissive.setHex(TWIN3D_COLORS.faultCrimson);
        redLensMat.emissiveIntensity = 0.8 + 1.5 * Math.abs(Math.sin(elapsed * flashRate));
      } else {
        redLensMat.color.setHex(TWIN3D_COLORS.deadSlate);
        redLensMat.emissive.setHex(TWIN3D_COLORS.deadSlate);
        redLensMat.emissiveIntensity = 0.08;
      }

      // Optical patch panel GOOSE link flicker
      foLedMat.emissiveIntensity = gseOn ? 1.2 + 0.9 * Math.abs(Math.sin(elapsed * 14)) : 0.95;
    },
    setHighlighted: highlight.setHighlighted,
    dispose: res.dispose,
  };
}

/* ============================================================================
 * 10. ANIMATED 3D FAULT ELECTRIC PLASMA ARC (createFaultArc3D)
 * ============================================================================ */

export function createFaultArc3D(): FaultArcHandle {
  const res = createOwnedResources();
  const group = new THREE.Group();
  group.name = 'fault_plasma_arc';
  group.visible = false;

  // Pulsing ionized plasma core fireball
  const coreMat = res.trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const coreGeo = res.trackGeo(new THREE.SphereGeometry(0.32, 14, 12));
  const coreMesh = new THREE.Mesh(coreGeo, coreMat);
  coreMesh.userData.noShadow = true;
  group.add(coreMesh);

  const haloMat = res.trackMat(
    new THREE.MeshBasicMaterial({
      color: 0xff3b30,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const haloGeo = res.trackGeo(new THREE.SphereGeometry(0.82, 14, 12));
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.userData.noShadow = true;
  group.add(haloMesh);

  // 4 Jagged Shifting Multi-Bolt Lightning Geometries (electric plasma bolts radiating from fault)
  const boltCount = 4;
  const boltSegs = 12;
  const boltGeos: THREE.BufferGeometry[] = [];
  const boltColors = [0xe0f2fe, 0x38bdf8, 0xfef08a, 0xff453a];

  for (let b = 0; b < boltCount; b++) {
    const positions = new Float32Array((boltSegs + 1) * 3);
    const geo = res.trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = res.trackMat(
      new THREE.LineBasicMaterial({
        color: boltColors[b % boltColors.length],
        transparent: true,
        opacity: 0.95,
        blending: THREE.AdditiveBlending,
      })
    );
    const line = new THREE.Line(geo, mat);
    line.frustumCulled = false;
    group.add(line);
    boltGeos.push(geo);
  }

  // Pulsing Crimson-Orange PointLight illuminating surrounding hardware during faults
  const arcLight = new THREE.PointLight(0xff3b30, 12, 22, 1.5);
  group.add(arcLight);

  // Rising Glowing Spark Particles (48 ballistic sparks erupting from arc)
  const sparkCount = 48;
  const sparkPositions = new Float32Array(sparkCount * 3);
  const sparkVelocities: Array<{ vx: number; vy: number; vz: number; age: number; life: number }> = [];

  const resetSpark = (idx: number, randomAge = false) => {
    const theta = Math.random() * Math.PI * 2;
    const speed = 1.4 + Math.random() * 2.8;
    sparkPositions[idx * 3] = (Math.random() - 0.5) * 0.25;
    sparkPositions[idx * 3 + 1] = (Math.random() - 0.5) * 0.25;
    sparkPositions[idx * 3 + 2] = (Math.random() - 0.5) * 0.25;
    const life = 0.45 + Math.random() * 0.75;
    sparkVelocities[idx] = {
      vx: Math.cos(theta) * speed,
      vy: 2.2 + Math.random() * 3.8,
      vz: Math.sin(theta) * speed,
      age: randomAge ? Math.random() * life : 0,
      life,
    };
  };

  for (let i = 0; i < sparkCount; i++) {
    resetSpark(i, true);
  }

  const sparkGeo = res.trackGeo(new THREE.BufferGeometry());
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
  const sparkMat = res.trackMat(
    new THREE.PointsMaterial({
      color: 0xfdba74,
      size: 0.22,
      transparent: true,
      opacity: 0.95,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    })
  );
  const sparkPoints = new THREE.Points(sparkGeo, sparkMat);
  sparkPoints.frustumCulled = false;
  group.add(sparkPoints);

  let isActive = false;
  let elapsed = 0;
  let jitterAccum = 0;

  const regenerateBolts = (scale: number) => {
    for (let b = 0; b < boltCount; b++) {
      const attr = boltGeos[b].getAttribute('position') as THREE.BufferAttribute;
      const arr = attr.array as Float32Array;
      const baseAngle = (b * Math.PI * 2) / boltCount + elapsed * 2.5;
      const reach = (1.55 + Math.random() * 1.15) * scale;
      const endX = Math.cos(baseAngle + (Math.random() - 0.5) * 0.8) * reach;
      const endY = ((b % 2 === 0 ? 1 : -0.7) * (0.9 + Math.random() * 1.1)) * scale;
      const endZ = Math.sin(baseAngle + (Math.random() - 0.5) * 0.8) * reach;

      for (let s = 0; s <= boltSegs; s++) {
        const u = s / boltSegs;
        const envelope = Math.sin(u * Math.PI);
        const jitter = 0.45 * envelope * scale;
        arr[s * 3] = endX * u + (Math.random() - 0.5) * jitter;
        arr[s * 3 + 1] = endY * u + (Math.random() - 0.5) * jitter;
        arr[s * 3 + 2] = endZ * u + (Math.random() - 0.5) * jitter;
      }
      attr.needsUpdate = true;
    }
  };

  regenerateBolts(1.0);

  return {
    group,
    type: 'fault_arc',
    id: 'fault_arc',
    label: 'High-Voltage Fault Plasma Arc',
    hotspots: [],
    setActive(active: boolean) {
      isActive = active;
      group.visible = active;
    },
    setPosition(pos: THREE.Vector3 | [number, number, number]) {
      const v = toVec3(pos);
      group.position.copy(v);
    },
    update(dt: number, liveState?: EquipmentLiveState) {
      if (liveState?.active !== undefined) {
        isActive = liveState.active;
        group.visible = isActive;
      }
      if (!isActive) return;

      elapsed += dt;
      jitterAccum += dt;

      const intensityScale = liveState?.intensity ?? (liveState?.fault_current_ka ? THREE.MathUtils.clamp(liveState.fault_current_ka / 10, 0.75, 1.8) : 1.0);

      // Flickering plasma fireball & dynamic crimson PointLight
      const flicker = 0.72 + 0.55 * Math.abs(Math.sin(elapsed * 42)) + 0.35 * Math.random();
      const coreScale = (0.75 + 0.38 * flicker) * Math.min(intensityScale, 1.45);
      coreMesh.scale.setScalar(coreScale);
      haloMesh.scale.setScalar(coreScale * 1.15);
      arcLight.intensity = 9.0 * flicker * intensityScale;

      // Regenerate jagged lightning bolts at ~25 Hz for crackling AC arc energy
      if (jitterAccum >= 0.04) {
        jitterAccum = 0;
        regenerateBolts(intensityScale);
      }

      // Advance ballistic sparks
      const posAttr = sparkGeo.getAttribute('position') as THREE.BufferAttribute;
      const posArr = posAttr.array as Float32Array;
      for (let i = 0; i < sparkCount; i++) {
        const sp = sparkVelocities[i];
        sp.age += dt;
        if (sp.age >= sp.life) {
          resetSpark(i, false);
        } else {
          sp.vy -= 5.8 * dt; // gravity
          posArr[i * 3] += sp.vx * dt;
          posArr[i * 3 + 1] += sp.vy * dt;
          posArr[i * 3 + 2] += sp.vz * dt;
        }
      }
      posAttr.needsUpdate = true;
    },
    setHighlighted() {
      // Fault arcs are non-selectable visual FX
    },
    dispose: res.dispose,
  };
}

/* ============================================================================
 * 11. INTERACTIVE TURNTABLE SHOWCASE BUILDER (createShowcasePiece)
 * ============================================================================ */

function createShowcasePylon3D(): EquipmentHandle {
  const res = createOwnedResources();
  const group = new THREE.Group();
  group.name = 'showcase_pylon';

  // Build centered 220 kV lattice pylon + twin half-span catenary lines with live power-flow pulses
  const lineHandle = createOverheadLine3D(
    'L4-5',
    [-6.2, 4.4, 0],
    [6.2, 4.4, 0],
    true,
    false
  );
  // Scale gently to frame cleanly on circular turntable pedestal
  lineHandle.group.scale.setScalar(0.84);
  group.add(lineHandle.group);

  const highlight = createHighlightFrame(3.8, 3.8, res);
  group.add(highlight.group);

  return {
    group,
    type: 'pylon',
    id: 'showcase_pylon',
    label: '220 kV Lattice Transmission Pylon',
    hotspots: [
      {
        label: 'Galvanized Steel Lattice Body',
        detail: 'Tapered angle-iron main legs with X-bracing across 6 structural tiers',
        localPos: [0, 3.6, 0.85],
      },
      {
        label: 'Suspension Insulator Strings',
        detail: 'Porcelain weather-shed suspension strings holding 3-phase ACSR conductors',
        localPos: [0, 5.1, 1.25],
      },
      {
        label: 'OPGW Lightning Shield Peak',
        detail: '48-fiber optical ground wire horn with red aviation obstruction beacon',
        localPos: [0, 7.45, 0],
      },
      {
        label: '3-Phase Catenary Conductors',
        detail: 'Sagged ACSR 300/50 conductors with animated live active-power flow pulses',
        localPos: [2.8, 4.15, 0],
      },
    ],
    update(dt: number, liveState?: EquipmentLiveState) {
      lineHandle.update(dt, {
        energized: true,
        is_closed: true,
        p_from_mw: 68,
        loading_pct: 55,
        showPulses: true,
        ...liveState,
      });
    },
    setHighlighted(selected: boolean, hovered: boolean) {
      lineHandle.setHighlighted(selected, hovered);
      highlight.setHighlighted(selected, hovered);
    },
    dispose() {
      lineHandle.dispose();
      res.dispose();
    },
  };
}

/**
 * Creates a centered (0, 0, 0), grounded (y = 0) standalone equipment assembly
 * for the Interactive 3D Equipment Showcase / Turntable mode.
 */
export function createShowcasePiece(pieceId: ShowcasePieceId): EquipmentHandle {
  switch (pieceId) {
    case 'generator':
      return createGenerator3D(1, 'GEN-1 · 247.5 MVA');
    case 'transformer':
      return createTransformer3D('T1', 'T1 · 250 MVA YNd11', 250);
    case 'breaker':
      return createBreaker3D('CB_L45', 'CB L4-5 · 245 kV SF6', false);
    case 'ctvt':
      return createInstrumentBay3D('BAY L4-5');
    case 'capacitor':
      return createCapacitorBank3D(5, 25);
    case 'pylon':
      return createShowcasePylon3D();
    case 'siprotec':
      return createSiprotecCabinet3D({
        ied_id: 'IED_L45',
        model: '7SA87',
        bay_name: 'BAY L4-5 DISTANCE 21',
        leds: {
          run: true,
          error: false,
          pickup: false,
          trip: false,
          goose_tx: true,
          ar_active: false,
          bf_trip: false,
          lockout_86: false,
        },
        last_trip_reason: 'IEC 61850 GOOSE ONLINE',
      });
  }
}
