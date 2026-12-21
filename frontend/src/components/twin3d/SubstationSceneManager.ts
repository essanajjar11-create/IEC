import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type {
  ActiveFault,
  BranchInfo,
  BranchResult,
  BreakerInfo,
  BusInfo,
  BusResult,
  ScadaState,
  SelectionTarget,
  SiprotecIED,
} from '../../types/scada';
import { SLD_LAYOUTS } from '../sld/sldLayouts';
import {
  SHOWCASE_PIECES,
  createBreaker3D,
  createBusbarBay3D,
  createCapacitorBank3D,
  createFaultArc3D,
  createGenerator3D,
  createInstrumentBay3D,
  createLoadSubstation3D,
  createOverheadLine3D,
  createShowcasePiece,
  createSiprotecCabinet3D,
  createTransformer3D,
  type EquipmentHandle,
  type EquipmentLiveState,
  type FaultArcHandle,
  type OverheadLineHandle,
  type PickTarget,
  type ShowcasePieceId,
} from './equipmentModels';
import {
  TWIN3D_COLORS,
  createVoltageSignTexture,
  disposeMaterialsCache,
  getMaterials,
} from './materials';

/* ============================================================================
 * Public Types
 * ============================================================================ */

export type SceneMode = 'yard' | 'showcase';
export type LightingMode = 'night' | 'day';
export type CameraPreset = 'overview' | 'gen_tx' | 'switchyard' | 'siprotec' | 'focus';

export interface ShowcaseControlState {
  energized: boolean;
  breakerStatus: 'CLOSED' | 'OPEN' | 'TRIPPED' | 'LOCKOUT';
  earthingClosed: boolean;
  stuckBreaker: boolean;
  faultArcActive: boolean;
  loadingPct: number;
  tap: number;
  frequencyHz: number;
  shuntEnabled: boolean;
  flowDirection: 1 | -1;
  siprotecTrip: boolean;
  siprotec50bf: boolean;
  showcaseIedId?: string | null;
  showcaseLedTest?: boolean;
  autoRotate: boolean;
}

export const DEFAULT_SHOWCASE_CONTROLS: ShowcaseControlState = {
  energized: true,
  breakerStatus: 'CLOSED',
  earthingClosed: false,
  stuckBreaker: false,
  faultArcActive: false,
  loadingPct: 62,
  tap: 1.0,
  frequencyHz: 50.0,
  shuntEnabled: true,
  flowDirection: 1,
  siprotecTrip: false,
  siprotec50bf: false,
  showcaseIedId: null,
  showcaseLedTest: false,
  autoRotate: true,
};

export interface HoverInfo {
  x: number;
  y: number;
  pick: PickTarget;
  subtitle: string;
  badge: string;
  accent: string;
}

export interface OverlayMarkerMeta {
  id: string;
  label: string;
  detail?: string;
  badge?: string;
  accent: string;
  kind: 'yard' | 'hotspot';
}

export interface ProjectedMarkerPos {
  id: string;
  x: number;
  y: number;
  visible: boolean;
}

export interface SceneManagerCallbacks {
  onSelect?: (target: SelectionTarget) => void;
  onSelectIed?: (iedId: string | null) => void;
  onOpenIed?: (iedId: string) => void;
  onQuickToggleBreaker?: (breakerId: string) => void;
  onHoverChange?: (hover: HoverInfo | null) => void;
  onMarkersListChange?: (markers: OverlayMarkerMeta[]) => void;
  onMarkersProject?: (positions: ProjectedMarkerPos[]) => void;
  onWebGLError?: (message: string) => void;
}

/* ============================================================================
 * Internal Helper Types & Structures
 * ============================================================================ */

interface YardResourceTracker {
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];
  textures: THREE.Texture[];
  handles: EquipmentHandle[];
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  trackTex: <T extends THREE.Texture>(t: T) => T;
  trackHandle: <T extends EquipmentHandle>(h: T) => T;
  dispose: () => void;
}

function createTracker(): YardResourceTracker {
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const handles: EquipmentHandle[] = [];
  return {
    geometries,
    materials,
    textures,
    handles,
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
    trackHandle<T extends EquipmentHandle>(h: T): T {
      handles.push(h);
      return h;
    },
    dispose() {
      for (const h of handles) h.dispose();
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
      handles.length = 0;
      geometries.length = 0;
      materials.length = 0;
      textures.length = 0;
    },
  };
}

interface AnchorMarker {
  id: string;
  meta: OverlayMarkerMeta;
  worldPos: THREE.Vector3;
}

interface CameraTween {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  elapsed: number;
  duration: number;
}

interface YardEquipmentRegistry {
  generators: Map<number, EquipmentHandle>;
  busbars: Map<number, EquipmentHandle>;
  transformers: Map<string, EquipmentHandle>;
  lines: Map<string, OverheadLineHandle[]>;
  breakers: Map<string, EquipmentHandle>;
  ctvts: Array<{ branchId: string; handle: EquipmentHandle }>;
  capacitors: Map<number, EquipmentHandle>;
  loads: Map<number, EquipmentHandle>;
  siprotecs: Map<string, EquipmentHandle>;
  busWorldPos: Map<number, THREE.Vector3>;
  branchWorldPos: Map<string, THREE.Vector3>;
  breakerWorldPos: Map<string, THREE.Vector3>;
  iedWorldPos: Map<string, THREE.Vector3>;
  sub1Transformer?: EquipmentHandle;
  floodLights: THREE.PointLight[];
  floodFixtures: THREE.MeshStandardMaterial[];
  relayHouseLight: THREE.PointLight | null;
  outerGroundMat: THREE.MeshStandardMaterial | null;
  relayHouseCenter: THREE.Vector3;
  interactiveRoots: THREE.Object3D[];
}

function createEmptyRegistry(): YardEquipmentRegistry {
  return {
    generators: new Map(),
    busbars: new Map(),
    transformers: new Map(),
    lines: new Map(),
    breakers: new Map(),
    ctvts: [],
    capacitors: new Map(),
    loads: new Map(),
    siprotecs: new Map(),
    busWorldPos: new Map(),
    branchWorldPos: new Map(),
    breakerWorldPos: new Map(),
    iedWorldPos: new Map(),
    floodLights: [],
    floodFixtures: [],
    relayHouseLight: null,
    outerGroundMat: null,
    relayHouseCenter: new THREE.Vector3(-25.5, 1.6, 24.5),
    interactiveRoots: [],
  };
}

/* ============================================================================
 * SubstationSceneManager
 * ============================================================================ */

export class SubstationSceneManager {
  private static activeInstances = 0;

  private container: HTMLElement;
  private callbacks: SceneManagerCallbacks;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls | null = null;
  private resizeObserver: ResizeObserver | null = null;

  // Lighting rigs
  private hemiLight: THREE.HemisphereLight;
  private keyDirLight: THREE.DirectionalLight;
  private fillDirLight: THREE.DirectionalLight;
  private rimDirLight: THREE.DirectionalLight;

  // Scene roots
  private yardGroup = new THREE.Group();
  private yardTracker: YardResourceTracker | null = null;
  private yardReg: YardEquipmentRegistry = createEmptyRegistry();
  private faultArcPool: FaultArcHandle[] = [];

  private showcaseGroup = new THREE.Group();
  private showcasePedestalTracker: YardResourceTracker | null = null;
  private showcaseFloorMat: THREE.MeshStandardMaterial | null = null;
  private showcasePieceHandle: EquipmentHandle | null = null;
  private showcaseFaultArc: FaultArcHandle | null = null;
  private showcasePieceId: ShowcasePieceId = 'transformer';
  private showcaseControls: ShowcaseControlState = { ...DEFAULT_SHOWCASE_CONTROLS };

  // State
  private mode: SceneMode = 'yard';
  private lightingMode: LightingMode = 'night';
  private showFlowPulses = true;
  private show3DLabels = true;
  private currentNetworkId: 'ieee9_iec' | 'ieee33_iec' | null = null;
  private latestState: ScadaState | null = null;
  private selection: SelectionTarget | null = null;
  private hoveredPick: PickTarget | null = null;

  // Cached O(1) live lookups updated on updateState()
  private busMap = new Map<number, BusInfo>();
  private busResMap = new Map<number, BusResult>();
  private branchMap = new Map<string, BranchInfo>();
  private branchResMap = new Map<string, BranchResult>();
  private breakerMap = new Map<string, BreakerInfo>();
  private iedMap = new Map<string, SiprotecIED>();
  private ledTestIedId: string | null = null;
  private faultByBranch = new Map<string, ActiveFault>();
  private faultByBus = new Map<number, ActiveFault>();

  // Raycasting & pointer interaction
  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private pointerDownPos = { x: 0, y: 0 };
  private isPointerDown = false;
  private lastHoverKey = '';
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerUp: (e: PointerEvent) => void;
  private boundPointerLeave: () => void;
  private boundDblClick: (e: MouseEvent) => void;

  // Camera fly-to tween
  private cameraTween: CameraTween | null = null;

  // 2D projected overlay markers
  private yardMarkers: AnchorMarker[] = [];
  private showcaseMarkers: AnchorMarker[] = [];
  private projVec = new THREE.Vector3();

  // Render loop
  private rafId: number | null = null;
  private clock = new THREE.Clock();
  private disposed = false;

  constructor(container: HTMLElement, callbacks: SceneManagerCallbacks = {}) {
    this.container = container;
    this.callbacks = callbacks;
    SubstationSceneManager.activeInstances += 1;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x060d1f);
    this.scene.fog = new THREE.FogExp2(0x060d1f, 0.0036);

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);
    this.camera = new THREE.PerspectiveCamera(44, width / height, 0.25, 360);
    this.camera.position.set(0, 50, 74);

    // Lights
    this.hemiLight = new THREE.HemisphereLight(0x4b7cb8, 0x0f172a, 1.0);
    this.scene.add(this.hemiLight);

    this.keyDirLight = new THREE.DirectionalLight(0xcbe2ff, 1.55);
    this.keyDirLight.position.set(38, 56, 42);
    this.keyDirLight.castShadow = true;
    this.keyDirLight.shadow.mapSize.set(2048, 2048);
    this.keyDirLight.shadow.camera.near = 6;
    this.keyDirLight.shadow.camera.far = 170;
    this.keyDirLight.shadow.camera.left = -64;
    this.keyDirLight.shadow.camera.right = 64;
    this.keyDirLight.shadow.camera.top = 52;
    this.keyDirLight.shadow.camera.bottom = -52;
    this.keyDirLight.shadow.bias = -0.0005;
    this.keyDirLight.shadow.normalBias = 0.04;
    this.scene.add(this.keyDirLight);

    this.fillDirLight = new THREE.DirectionalLight(0xffdca8, 0.48);
    this.fillDirLight.position.set(-40, 26, -32);
    this.scene.add(this.fillDirLight);

    this.rimDirLight = new THREE.DirectionalLight(0x38bdf8, 0.0);
    this.rimDirLight.position.set(-9, 7, -10);
    this.scene.add(this.rimDirLight);

    this.yardGroup.name = 'substation_yard_root';
    this.showcaseGroup.name = 'equipment_showcase_root';
    this.showcaseGroup.visible = false;
    this.scene.add(this.yardGroup);
    this.scene.add(this.showcaseGroup);

    // Event bindings
    this.boundPointerMove = (e) => this.handlePointerMove(e);
    this.boundPointerDown = (e) => this.handlePointerDown(e);
    this.boundPointerUp = (e) => this.handlePointerUp(e);
    this.boundPointerLeave = () => this.handlePointerLeave();
    this.boundDblClick = (e) => this.handleDoubleClick(e);

    // Initialize WebGLRenderer safely with graceful fallback
    try {
      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(width, height);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.2;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.domElement.style.outline = 'none';
      container.appendChild(renderer.domElement);
      this.renderer = renderer;

      const controls = new OrbitControls(this.camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.07;
      controls.maxPolarAngle = Math.PI / 2 - 0.04;
      controls.minPolarAngle = 0.08;
      controls.minDistance = 5;
      controls.maxDistance = 155;
      controls.target.set(0, 2, 2);
      controls.addEventListener('start', () => {
        this.cameraTween = null;
      });
      controls.update();
      this.controls = controls;

      // Listeners on canvas
      const dom = renderer.domElement;
      dom.addEventListener('pointermove', this.boundPointerMove);
      dom.addEventListener('pointerdown', this.boundPointerDown);
      dom.addEventListener('pointerup', this.boundPointerUp);
      dom.addEventListener('pointerleave', this.boundPointerLeave);
      dom.addEventListener('dblclick', this.boundDblClick);

      // Resize observer
      this.resizeObserver = new ResizeObserver(() => this.handleResize());
      this.resizeObserver.observe(container);

      // Build studio pedestal once & initialize showcase piece lazily when entered
      this.buildShowcasePedestal();
      this.applyLighting();

      // Start render loop
      this.clock.start();
      this.animate();
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'WebGL context could not be initialized on this browser/GPU.';
      this.callbacks.onWebGLError?.(msg);
    }
  }

  /* ============================================================================
   * Public Control API
   * ============================================================================ */

  public updateState(state: ScadaState): void {
    this.latestState = state;
    this.rebuildLookupMaps(state);

    if (this.currentNetworkId !== state.network.network_id) {
      this.currentNetworkId = state.network.network_id;
      this.buildYardForNetwork(state);
      if (this.mode === 'yard') {
        this.flyToPreset('overview', true);
      }
    } else {
      this.refreshYardMarkerBadges();
    }

    this.syncFaultArcs(state);
    this.refreshHighlights();
  }

  public setSelection(selection: SelectionTarget | null): void {
    this.selection = selection;
    this.refreshHighlights();
  }

  public setMode(mode: SceneMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    this.clearHover();

    const isShowcase = mode === 'showcase';
    this.yardGroup.visible = !isShowcase;
    this.showcaseGroup.visible = isShowcase;

    if (this.controls) {
      this.controls.minDistance = isShowcase ? 2.4 : 5;
      this.controls.maxDistance = isShowcase ? 24 : 155;
      this.controls.autoRotate = isShowcase && this.showcaseControls.autoRotate;
      this.controls.autoRotateSpeed = 1.35;
    }

    if (isShowcase) {
      this.loadShowcasePiece(this.showcasePieceId, false);
    } else {
      this.emitMarkerList();
      this.flyToPreset('overview', false);
    }

    this.applyLighting();
  }

  public setLightingMode(mode: LightingMode): void {
    if (this.lightingMode === mode) return;
    this.lightingMode = mode;
    this.applyLighting();
  }

  public setShowFlowPulses(show: boolean): void {
    this.showFlowPulses = show;
  }

  public setShow3DLabels(show: boolean): void {
    this.show3DLabels = show;
    this.emitMarkerList();
  }

  public setShowcasePiece(pieceId: ShowcasePieceId): void {
    this.showcasePieceId = pieceId;
    if (this.mode === 'showcase') {
      this.loadShowcasePiece(pieceId, false);
    }
  }

  public setShowcaseControls(ctrl: ShowcaseControlState): void {
    this.showcaseControls = { ...ctrl };
    if (this.controls && this.mode === 'showcase') {
      this.controls.autoRotate = ctrl.autoRotate;
    }
  }

  public setLedTestIed(iedId: string | null): void {
    this.ledTestIedId = iedId;
  }

  public focusIed(iedId: string): void {
    if (this.mode !== 'yard') return;
    const handle = this.yardReg.siprotecs.get(iedId);
    if (!handle) return;
    const worldPos = new THREE.Vector3();
    handle.group.getWorldPosition(worldPos);
    const target = new THREE.Vector3(worldPos.x, worldPos.y + 1.28, worldPos.z);
    const pos = new THREE.Vector3(worldPos.x, worldPos.y + 1.48, worldPos.z + 3.6);
    this.startCameraTween(pos, target, false);
  }

  public flyToPreset(preset: CameraPreset, instant = false): void {
    if (this.mode === 'showcase') {
      const meta = SHOWCASE_PIECES.find((p) => p.id === this.showcasePieceId) ?? SHOWCASE_PIECES[0];
      const d = meta.cameraDistance;
      const target = new THREE.Vector3(0, meta.cameraTargetY, 0);
      const pos = new THREE.Vector3(d * 0.72, meta.cameraTargetY + d * 0.34, d * 0.76);
      this.startCameraTween(pos, target, instant);
      return;
    }

    const is9 = this.currentNetworkId !== 'ieee33_iec';
    let pos: THREE.Vector3;
    let target: THREE.Vector3;

    switch (preset) {
      case 'overview':
        if (is9) {
          pos = new THREE.Vector3(0, 50, 74);
          target = new THREE.Vector3(0, 2, 1);
        } else {
          pos = new THREE.Vector3(0, 52, 74);
          target = new THREE.Vector3(0, 1.5, 1);
        }
        break;
      case 'gen_tx':
        if (is9) {
          pos = new THREE.Vector3(14.5, 13.5, 41.5);
          target = new THREE.Vector3(0, 2.4, 24.5);
        } else {
          pos = new THREE.Vector3(-40, 13, 17);
          target = new THREE.Vector3(-52, 2.2, 1.0);
        }
        break;
      case 'switchyard':
        if (is9) {
          pos = new THREE.Vector3(26, 20, 23);
          target = new THREE.Vector3(0, 3.0, -4);
        } else {
          pos = new THREE.Vector3(14, 22, 34);
          target = new THREE.Vector3(4, 1.8, -1);
        }
        break;
      case 'siprotec': {
        const c = this.yardReg.relayHouseCenter;
        pos = new THREE.Vector3(c.x, 3.8, c.z + 18.0);
        target = new THREE.Vector3(c.x, 2.05, c.z);
        break;
      }
      case 'focus': {
        const focusPt = this.resolveFocusTarget();
        if (focusPt) {
          target = focusPt.clone();
          pos = focusPt.clone().add(new THREE.Vector3(9.5, 8.2, 11.5));
        } else {
          pos = new THREE.Vector3(0, 50, 74);
          target = new THREE.Vector3(0, 2, 1);
        }
        break;
      }
    }

    this.startCameraTween(pos, target, instant);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;

    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }

    this.resizeObserver?.disconnect();
    this.resizeObserver = null;

    if (this.renderer) {
      const dom = this.renderer.domElement;
      dom.removeEventListener('pointermove', this.boundPointerMove);
      dom.removeEventListener('pointerdown', this.boundPointerDown);
      dom.removeEventListener('pointerup', this.boundPointerUp);
      dom.removeEventListener('pointerleave', this.boundPointerLeave);
      dom.removeEventListener('dblclick', this.boundDblClick);
    }

    this.controls?.dispose();
    this.controls = null;

    this.disposeYard();
    this.disposeFaultPool();

    if (this.showcasePieceHandle) {
      this.showcaseGroup.remove(this.showcasePieceHandle.group);
      this.showcasePieceHandle.dispose();
      this.showcasePieceHandle = null;
    }
    if (this.showcaseFaultArc) {
      this.showcaseGroup.remove(this.showcaseFaultArc.group);
      this.showcaseFaultArc.dispose();
      this.showcaseFaultArc = null;
    }
    this.showcasePedestalTracker?.dispose();
    this.showcasePedestalTracker = null;

    if (this.renderer) {
      const dom = this.renderer.domElement;
      this.renderer.dispose();
      if (dom.parentElement === this.container) {
        this.container.removeChild(dom);
      }
      this.renderer = null;
    }

    SubstationSceneManager.activeInstances = Math.max(0, SubstationSceneManager.activeInstances - 1);
    if (SubstationSceneManager.activeInstances === 0) {
      disposeMaterialsCache();
    }
  }

  /* ============================================================================
   * Lookup Maps & Lighting Rig
   * ============================================================================ */

  private rebuildLookupMaps(state: ScadaState): void {
    this.busMap.clear();
    for (const b of state.network.buses) this.busMap.set(b.bus_id, b);

    this.busResMap.clear();
    for (const b of state.power_flow?.buses ?? []) this.busResMap.set(b.bus_id, b);

    this.branchMap.clear();
    for (const br of state.network.branches) this.branchMap.set(br.branch_id, br);

    this.branchResMap.clear();
    for (const br of state.power_flow?.branches ?? []) this.branchResMap.set(br.branch_id, br);

    this.breakerMap.clear();
    for (const cb of state.network.breakers) this.breakerMap.set(cb.breaker_id, cb);

    this.iedMap.clear();
    for (const ied of state.ieds) this.iedMap.set(ied.ied_id, ied);

    this.faultByBranch.clear();
    this.faultByBus.clear();
    for (const f of state.active_faults) {
      if (f.target_type === 'branch') this.faultByBranch.set(f.target_id, f);
      else if (f.target_type === 'bus') this.faultByBus.set(Number(f.target_id), f);
    }
  }

  private applyLighting(): void {
    const isNight = this.lightingMode === 'night';
    const isShowcase = this.mode === 'showcase';

    if (isShowcase) {
      const bg = isNight ? 0x050b18 : 0xdbeafe;
      this.scene.background = new THREE.Color(bg);
      this.scene.fog = new THREE.FogExp2(bg, isNight ? 0.015 : 0.007);
      if (this.showcaseFloorMat) {
        this.showcaseFloorMat.color.setHex(isNight ? 0x091121 : 0xb8c7d9);
      }

      this.hemiLight.color.setHex(isNight ? 0x6ba6e6 : 0xf8fafc);
      this.hemiLight.groundColor.setHex(isNight ? 0x111a2e : 0x94a3b8);
      this.hemiLight.intensity = isNight ? 1.1 : 1.75;

      this.keyDirLight.color.setHex(isNight ? 0xe6f2ff : 0xfffdf5);
      this.keyDirLight.intensity = isNight ? 2.15 : 2.85;
      this.keyDirLight.position.set(10, 14, 10);
      this.keyDirLight.shadow.camera.left = -10;
      this.keyDirLight.shadow.camera.right = 10;
      this.keyDirLight.shadow.camera.top = 10;
      this.keyDirLight.shadow.camera.bottom = -10;
      this.keyDirLight.shadow.camera.near = 1;
      this.keyDirLight.shadow.camera.far = 42;
      this.keyDirLight.shadow.camera.updateProjectionMatrix();

      this.fillDirLight.color.setHex(0xffd8a8);
      this.fillDirLight.intensity = isNight ? 0.85 : 0.95;
      this.fillDirLight.position.set(-9, 6, 8);

      this.rimDirLight.color.setHex(0x38bdf8);
      this.rimDirLight.intensity = isNight ? 1.25 : 0.5;
      this.rimDirLight.position.set(-8, 8, -11);

      if (this.renderer) {
        this.renderer.toneMappingExposure = isNight ? 1.18 : 1.24;
      }
      return;
    }

    // Yard mode
    const bg = isNight ? 0x060d1f : 0xdbeafe;
    this.scene.background = new THREE.Color(bg);
    this.scene.fog = new THREE.FogExp2(bg, isNight ? 0.0036 : 0.0018);

    if (this.yardReg.outerGroundMat) {
      this.yardReg.outerGroundMat.color.setHex(isNight ? 0x0b1324 : 0x94a7b8);
    }

    this.hemiLight.color.setHex(isNight ? 0x4b7cb8 : 0xf0f9ff);
    this.hemiLight.groundColor.setHex(isNight ? 0x111827 : 0x94a3b8);
    this.hemiLight.intensity = isNight ? 1.05 : 1.75;

    this.keyDirLight.color.setHex(isNight ? 0xcbe2ff : 0xfffdf5);
    this.keyDirLight.intensity = isNight ? 1.55 : 2.95;
    this.keyDirLight.position.set(38, 56, 42);
    this.keyDirLight.shadow.camera.left = -66;
    this.keyDirLight.shadow.camera.right = 66;
    this.keyDirLight.shadow.camera.top = 52;
    this.keyDirLight.shadow.camera.bottom = -52;
    this.keyDirLight.shadow.camera.near = 6;
    this.keyDirLight.shadow.camera.far = 175;
    this.keyDirLight.shadow.camera.updateProjectionMatrix();

    this.fillDirLight.color.setHex(isNight ? 0xffdca8 : 0xe0f2fe);
    this.fillDirLight.intensity = isNight ? 0.5 : 0.95;
    this.fillDirLight.position.set(-42, 26, -34);

    this.rimDirLight.intensity = 0;

    for (const fl of this.yardReg.floodLights) {
      fl.intensity = isNight ? 18 : 0;
    }
    for (const fm of this.yardReg.floodFixtures) {
      fm.emissiveIntensity = isNight ? 2.4 : 0.15;
    }
    if (this.yardReg.relayHouseLight) {
      this.yardReg.relayHouseLight.intensity = isNight ? 12 : 6.0;
    }

    if (this.renderer) {
      this.renderer.toneMappingExposure = isNight ? 1.18 : 1.3;
    }
  }

  /* ============================================================================
   * Yard Environment & Builders (IEEE 9-Bus & IEEE 33-Bus)
   * ============================================================================ */

  private disposeYard(): void {
    this.yardGroup.clear();
    this.yardTracker?.dispose();
    this.yardTracker = null;
    this.yardReg = createEmptyRegistry();
    this.yardMarkers = [];
  }

  private disposeFaultPool(): void {
    for (const arc of this.faultArcPool) {
      this.yardGroup.remove(arc.group);
      arc.dispose();
    }
    this.faultArcPool = [];
  }

  private buildYardForNetwork(state: ScadaState): void {
    this.disposeYard();
    this.disposeFaultPool();

    const tracker = createTracker();
    this.yardTracker = tracker;
    const reg = createEmptyRegistry();
    this.yardReg = reg;

    const is9Bus = state.network.network_id === 'ieee9_iec';
    const yardW = is9Bus ? 108 : 124;
    const yardD = is9Bus ? 82 : 76;

    this.buildSubstationGroundAndPerimeter(yardW, yardD, tracker, reg, is9Bus);

    if (is9Bus) {
      this.buildIeee9Yard(state, tracker, reg);
    } else {
      this.buildIeee33Yard(state, tracker, reg);
    }

    // Re-attach fresh fault arc pool into yardGroup
    for (let i = 0; i < 4; i++) {
      const arc = createFaultArc3D();
      arc.setActive(false);
      this.yardGroup.add(arc.group);
      this.faultArcPool.push(arc);
    }

    this.applyLighting();
    this.emitMarkerList();
  }

  private buildSubstationGroundAndPerimeter(
    yardW: number,
    yardD: number,
    tracker: YardResourceTracker,
    reg: YardEquipmentRegistry,
    is9Bus: boolean
  ): void {
    const mats = getMaterials();

    // Outer terrain skirt so ground extends cleanly into fog (updates between Night & Day)
    const outerGeo = tracker.trackGeo(new THREE.PlaneGeometry(340, 340));
    const outerMat = tracker.trackMat(
      new THREE.MeshStandardMaterial({
        color: this.lightingMode === 'night' ? 0x0b1324 : 0x94a7b8,
        roughness: 0.96,
        metalness: 0.04,
      })
    );
    reg.outerGroundMat = outerMat;
    const outerGround = new THREE.Mesh(outerGeo, outerMat);
    outerGround.rotation.x = -Math.PI / 2;
    outerGround.position.y = -0.14;
    outerGround.receiveShadow = true;
    this.yardGroup.add(outerGround);

    // Main crushed-gravel substation yard slab
    const yardGeo = tracker.trackGeo(new THREE.BoxGeometry(yardW, 0.24, yardD));
    const yardMesh = new THREE.Mesh(yardGeo, mats.gravelGround);
    yardMesh.position.y = -0.12;
    yardMesh.receiveShadow = true;
    this.yardGroup.add(yardMesh);

    // Concrete curb border around gravel pad
    const curbH = 0.22;
    const curbT = 0.55;
    const curbXGeo = tracker.trackGeo(new THREE.BoxGeometry(yardW + curbT * 2, curbH, curbT));
    const curbZGeo = tracker.trackGeo(new THREE.BoxGeometry(curbT, curbH, yardD));
    for (const sz of [-1, 1]) {
      const m = new THREE.Mesh(curbXGeo, mats.concrete);
      m.position.set(0, 0.03, sz * (yardD / 2 + curbT / 2));
      m.receiveShadow = true;
      this.yardGroup.add(m);
    }
    for (const sx of [-1, 1]) {
      const m = new THREE.Mesh(curbZGeo, mats.concrete);
      m.position.set(sx * (yardW / 2 + curbT / 2), 0.03, 0);
      m.receiveShadow = true;
      this.yardGroup.add(m);
    }

    // Perimeter asphalt service road inside fence + central access lane
    const roadW = 3.2;
    const roadInset = 2.6;
    const rw = yardW - roadInset * 2;
    const rd = yardD - roadInset * 2;
    const roadHGeo = tracker.trackGeo(new THREE.PlaneGeometry(rw, roadW));
    const roadVGeo = tracker.trackGeo(new THREE.PlaneGeometry(roadW, rd));
    for (const sz of [-1, 1]) {
      const r = new THREE.Mesh(roadHGeo, mats.asphaltRoad);
      r.rotation.x = -Math.PI / 2;
      r.position.set(0, 0.015, sz * (rd / 2 - roadW / 2));
      r.receiveShadow = true;
      this.yardGroup.add(r);
    }
    for (const sx of [-1, 1]) {
      const r = new THREE.Mesh(roadVGeo, mats.asphaltRoad);
      r.rotation.x = -Math.PI / 2;
      r.position.set(sx * (rw / 2 - roadW / 2), 0.015, 0);
      r.receiveShadow = true;
      this.yardGroup.add(r);
    }

    // Galvanized perimeter security fence (instanced posts + continuous rails)
    const fx = yardW / 2 - 0.35;
    const fz = yardD / 2 - 0.35;
    const fenceH = 2.4;
    const postGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.055, 0.055, fenceH, 6));
    const postPositions: Array<[number, number]> = [];
    const step = 4.5;
    for (let x = -fx; x <= fx + 0.01; x += step) {
      const cx = Math.min(x, fx);
      postPositions.push([cx, -fz], [cx, fz]);
    }
    for (let z = -fz + step; z < fz - 0.5; z += step) {
      postPositions.push([-fx, z], [fx, z]);
    }
    const postInst = new THREE.InstancedMesh(postGeo, mats.galvanizedSteelDark, postPositions.length);
    const dummy = new THREE.Object3D();
    postPositions.forEach(([px, pz], idx) => {
      dummy.position.set(px, fenceH / 2, pz);
      dummy.updateMatrix();
      postInst.setMatrixAt(idx, dummy.matrix);
    });
    postInst.instanceMatrix.needsUpdate = true;
    this.yardGroup.add(postInst);

    // Horizontal rails along 4 fence edges
    const railXGeo = tracker.trackGeo(new THREE.BoxGeometry(fx * 2, 0.05, 0.05));
    const railZGeo = tracker.trackGeo(new THREE.BoxGeometry(0.05, 0.05, fz * 2));
    for (const ry of [0.55, 1.35, 2.2]) {
      for (const sz of [-1, 1]) {
        const rail = new THREE.Mesh(railXGeo, mats.galvanizedSteel);
        rail.position.set(0, ry, sz * fz);
        this.yardGroup.add(rail);
      }
      for (const sx of [-1, 1]) {
        const rail = new THREE.Mesh(railZGeo, mats.galvanizedSteel);
        rail.position.set(sx * fx, ry, 0);
        this.yardGroup.add(rail);
      }
    }

    // 4 Corner Substation Lighting Masts with Warm Floodlight Pools
    const mastH = 12.5;
    const mastPoleGeo = tracker.trackGeo(new THREE.CylinderGeometry(0.11, 0.24, mastH, 8));
    const mastBaseGeo = tracker.trackGeo(new THREE.BoxGeometry(0.9, 0.45, 0.9));
    const crossBarGeo = tracker.trackGeo(new THREE.BoxGeometry(2.0, 0.14, 0.14));
    const lampBodyGeo = tracker.trackGeo(new THREE.BoxGeometry(0.46, 0.24, 0.3));
    const lampLensGeo = tracker.trackGeo(new THREE.PlaneGeometry(0.38, 0.18));

    const mastCorners: Array<[number, number]> = [
      [-fx + 2.2, -fz + 2.2],
      [fx - 2.2, -fz + 2.2],
      [-fx + 2.2, fz - 2.2],
      [fx - 2.2, fz - 2.2],
    ];

    for (const [mx, mz] of mastCorners) {
      const mastGroup = new THREE.Group();
      mastGroup.position.set(mx, 0, mz);
      // Aim fixtures inward toward yard center
      mastGroup.rotation.y = Math.atan2(-mx, -mz);

      const base = new THREE.Mesh(mastBaseGeo, mats.concrete);
      base.position.y = 0.225;
      mastGroup.add(base);

      const pole = new THREE.Mesh(mastPoleGeo, mats.galvanizedSteel);
      pole.position.y = mastH / 2 + 0.35;
      pole.castShadow = true;
      mastGroup.add(pole);

      const bar = new THREE.Mesh(crossBarGeo, mats.galvanizedSteelDark);
      bar.position.set(0, mastH + 0.2, 0);
      mastGroup.add(bar);

      const lensMat = tracker.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfff3d1,
          emissive: 0xffd599,
          emissiveIntensity: 2.2,
          roughness: 0.2,
          metalness: 0.1,
        })
      );
      reg.floodFixtures.push(lensMat);

      for (const lx of [-0.65, 0, 0.65]) {
        const lamp = new THREE.Mesh(lampBodyGeo, mats.cabinetDark);
        lamp.position.set(lx, mastH + 0.3, 0.12);
        lamp.rotation.x = 0.35;
        mastGroup.add(lamp);

        const lens = new THREE.Mesh(lampLensGeo, lensMat);
        lens.position.set(lx, mastH + 0.24, 0.28);
        lens.rotation.x = 0.35;
        mastGroup.add(lens);
      }

      const ptLight = new THREE.PointLight(0xffddb0, 18, 62, 1.45);
      ptLight.position.set(0, mastH - 0.3, 1.4);
      mastGroup.add(ptLight);
      reg.floodLights.push(ptLight);

      this.yardGroup.add(mastGroup);
    }

    // Substation Entrance Monument Sign (South-East front yard, exact 512:192 = 2.667:1 ratio)
    const signX = is9Bus ? 26 : 32;
    const signZ = yardD / 2 - 7.5;
    const signTex = tracker.trackTex(
      createVoltageSignTexture(
        is9Bus ? '220 kV HV SUBSTATION' : '12.66 kV MV SUBSTATION',
        is9Bus ? 'IEEE 9-BUS · IEC 61850 TWIN' : 'IEEE 33-BUS · FLISR GRID TWIN',
        is9Bus ? '#38BDF8' : '#22C55E'
      )
    );
    const signMat = tracker.trackMat(
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissiveMap: signTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.45,
        roughness: 0.35,
        metalness: 0.2,
      })
    );
    const monGroup = new THREE.Group();
    monGroup.position.set(signX, 0, signZ);
    const monBase = new THREE.Mesh(
      tracker.trackGeo(new THREE.BoxGeometry(6.0, 0.42, 1.2)),
      mats.concrete
    );
    monBase.position.y = 0.21;
    monGroup.add(monBase);

    const monBoard = new THREE.Mesh(
      tracker.trackGeo(new THREE.BoxGeometry(5.36, 2.12, 0.28)),
      mats.cabinetDark
    );
    monBoard.position.y = 1.48;
    monBoard.castShadow = true;
    monGroup.add(monBoard);

    const monFace = new THREE.Mesh(tracker.trackGeo(new THREE.PlaneGeometry(5.12, 1.92)), signMat);
    monFace.position.set(0, 1.48, 0.155);
    monGroup.add(monFace);

    this.yardGroup.add(monGroup);
  }

  /**
   * Open-front Control & Protection Relay House containing live 19-inch
   * Siemens SIPROTEC 5 relay cabinets lined up cleanly along the interior wall.
   */
  private buildControlRelayHouse(
    center: THREE.Vector3,
    ieds: SiprotecIED[],
    tracker: YardResourceTracker,
    reg: YardEquipmentRegistry
  ): void {
    const mats = getMaterials();
    const count = Math.max(ieds.length, 1);
    const pitch = 1.18;
    const rowSpan = (count - 1) * pitch;
    const houseW = Math.max(12.2, rowSpan + 3.4);
    const houseD = 5.0;
    const houseH = 3.85;
    const floorH = 0.26;

    const houseGroup = new THREE.Group();
    houseGroup.name = 'siprotec_relay_house';
    houseGroup.position.set(center.x, 0, center.z);
    reg.relayHouseCenter.set(center.x, 1.6, center.z);

    // Concrete floor slab + front entrance apron
    const floorMesh = new THREE.Mesh(
      tracker.trackGeo(new THREE.BoxGeometry(houseW + 0.8, floorH, houseD + 1.6)),
      mats.concrete
    );
    floorMesh.position.set(0, floorH / 2, 0.5);
    floorMesh.receiveShadow = true;
    houseGroup.add(floorMesh);

    // Anti-static dark control-room floor mat
    const matMesh = new THREE.Mesh(
      tracker.trackGeo(new THREE.BoxGeometry(houseW - 0.5, 0.03, houseD - 0.4)),
      mats.cabinetDark
    );
    matMesh.position.set(0, floorH + 0.015, 0);
    matMesh.receiveShadow = true;
    houseGroup.add(matMesh);

    // Back wall & side walls (open front so all SIPROTEC 5 panels are clearly visible!)
    const wallT = 0.28;
    const backWall = new THREE.Mesh(
      tracker.trackGeo(new THREE.BoxGeometry(houseW, houseH, wallT)),
      mats.industrialWall
    );
    backWall.position.set(0, floorH + houseH / 2, -houseD / 2 + wallT / 2);
    backWall.castShadow = true;
    backWall.receiveShadow = true;
    houseGroup.add(backWall);

    const sideWallGeo = tracker.trackGeo(new THREE.BoxGeometry(wallT, houseH, houseD));
    for (const sx of [-1, 1]) {
      const sw = new THREE.Mesh(sideWallGeo, mats.industrialWall);
      sw.position.set(sx * (houseW / 2 - wallT / 2), floorH + houseH / 2, 0);
      sw.castShadow = true;
      sw.receiveShadow = true;
      houseGroup.add(sw);
    }

    // Slender front steel corner columns & low safety glass wing panels
    const colGeo = tracker.trackGeo(new THREE.BoxGeometry(0.24, houseH, 0.24));
    for (const sx of [-1, 1]) {
      const col = new THREE.Mesh(colGeo, mats.galvanizedSteelDark);
      col.position.set(sx * (houseW / 2 - 0.14), floorH + houseH / 2, houseD / 2 - 0.14);
      col.castShadow = true;
      houseGroup.add(col);
    }

    // Overhanging roof slab + roof fascia header
    const roofMesh = new THREE.Mesh(
      tracker.trackGeo(new THREE.BoxGeometry(houseW + 1.1, 0.32, houseD + 1.4)),
      mats.roofSlate
    );
    roofMesh.position.set(0, floorH + houseH + 0.16, 0.25);
    roofMesh.castShadow = true;
    roofMesh.receiveShadow = true;
    houseGroup.add(roofMesh);

    // Cyan architectural accent bar across roof fascia
    const fasciaGlowMat = tracker.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x38bdf8,
        emissiveIntensity: 1.4,
        roughness: 0.25,
        metalness: 0.2,
      })
    );
    const fascia = new THREE.Mesh(
      tracker.trackGeo(new THREE.BoxGeometry(houseW + 0.9, 0.08, 0.08)),
      fasciaGlowMat
    );
    fascia.position.set(0, floorH + houseH + 0.05, houseD / 2 + 0.96);
    houseGroup.add(fascia);

    // Illuminated Overhead Relay House Signboard (exact 512:192 = 2.667:1 texture aspect ratio)
    const signTex = tracker.trackTex(
      createVoltageSignTexture(
        'SIPROTEC 5 RELAY ROOM',
        `${ieds.length} IEC 61850 PROTECTION BAYS`,
        '#38BDF8'
      )
    );
    const signMat = tracker.trackMat(
      new THREE.MeshStandardMaterial({
        map: signTex,
        emissiveMap: signTex,
        emissive: 0xffffff,
        emissiveIntensity: 0.55,
        roughness: 0.3,
      })
    );
    const signW = 3.84;
    const signH = 1.44;
    const signCenterY = floorH + houseH + 1.06;
    const signBack = new THREE.Mesh(
      tracker.trackGeo(new THREE.BoxGeometry(signW + 0.22, signH + 0.16, 0.16)),
      mats.cabinetDark
    );
    signBack.position.set(0, signCenterY, houseD / 2 + 0.65);
    houseGroup.add(signBack);

    const signPlane = new THREE.Mesh(
      tracker.trackGeo(new THREE.PlaneGeometry(signW, signH)),
      signMat
    );
    signPlane.position.set(0, signCenterY, houseD / 2 + 0.74);
    houseGroup.add(signPlane);

    // Overhead galvanized fiber-optic cable tray above cabinets
    const tray = new THREE.Mesh(
      tracker.trackGeo(new THREE.BoxGeometry(houseW - 1.2, 0.12, 0.65)),
      mats.galvanizedSteel
    );
    tray.position.set(0, floorH + 2.85, -0.55);
    houseGroup.add(tray);

    // Interior ceiling LED strip & crisp interior illumination
    const ledStripMat = tracker.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xe0f2fe,
        emissive: 0xbae6fd,
        emissiveIntensity: 2.0,
        roughness: 0.2,
      })
    );
    const ledStrip = new THREE.Mesh(
      tracker.trackGeo(new THREE.BoxGeometry(houseW - 2.0, 0.06, 0.26)),
      ledStripMat
    );
    ledStrip.position.set(0, floorH + houseH - 0.06, 0.85);
    houseGroup.add(ledStrip);

    const interiorLight = new THREE.PointLight(0xdbeafe, 12, 22, 1.2);
    interiorLight.position.set(0, floorH + houseH - 0.45, 1.3);
    houseGroup.add(interiorLight);
    reg.relayHouseLight = interiorLight;

    // Place every live SIPROTEC 5 19-inch Relay Cabinet facing +Z (out of the open front!)
    const cabZ = -0.65;
    ieds.forEach((ied, idx) => {
      const localX = -rowSpan / 2 + idx * pitch;
      const cab = tracker.trackHandle(createSiprotecCabinet3D(ied));
      cab.group.position.set(localX, floorH, cabZ);
      houseGroup.add(cab.group);
      reg.siprotecs.set(ied.ied_id, cab);
      reg.iedWorldPos.set(ied.ied_id, new THREE.Vector3(center.x + localX, floorH + 1.3, center.z + cabZ));
      reg.interactiveRoots.push(cab.group);
    });

    this.yardGroup.add(houseGroup);

    // Add single clean room-level label marker above Relay House
    this.yardMarkers.push({
      id: 'relay_house',
      worldPos: new THREE.Vector3(center.x, floorH + houseH + 2.4, center.z + 1.0),
      meta: {
        id: 'relay_house',
        label: 'SIPROTEC 5 Relay House',
        badge: `${ieds.length} IEDs`,
        accent: '#38BDF8',
        kind: 'yard',
      },
    });
  }

  /**
   * Builds the full IEEE 9-Bus 220 kV HV Transmission Switchyard (~108 x 82 units)
   */
  private buildIeee9Yard(
    state: ScadaState,
    tracker: YardResourceTracker,
    reg: YardEquipmentRegistry
  ): void {
    const { buses, branches, breakers, ieds } = state.network.buses.length
      ? {
          buses: state.network.buses,
          branches: state.network.branches,
          breakers: state.network.breakers,
          ieds: state.ieds,
        }
      : { buses: [], branches: [], breakers: [], ieds: [] };

    const busById = new Map(buses.map((b) => [b.bus_id, b]));
    const cbByBranch = new Map<string, BreakerInfo>();
    const feederCbByBus = new Map<number, BreakerInfo>();
    for (const cb of breakers) {
      if (cb.branch_id) cbByBranch.set(cb.branch_id, cb);
      if (cb.is_load_feeder && cb.bus_id !== null) feederCbByBus.set(cb.bus_id, cb);
    }

    // 1. Six 220 kV HV Tubular Busbar Bays (B4..B9)
    const hvBusSpecs: Record<number, { x: number; z: number; rotY: number; len: number }> = {
      4: { x: 0, z: 14, rotY: 0, len: 9.0 },
      5: { x: 25, z: 0, rotY: Math.PI / 2, len: 8.4 },
      6: { x: -25, z: 0, rotY: Math.PI / 2, len: 8.4 },
      7: { x: 25, z: -20, rotY: 0, len: 7.8 },
      8: { x: 0, z: -20, rotY: 0, len: 8.2 },
      9: { x: -25, z: -20, rotY: 0, len: 7.8 },
    };

    for (const [idStr, spec] of Object.entries(hvBusSpecs)) {
      const busId = Number(idStr);
      const bus = busById.get(busId);
      const name = bus ? `B${busId} · ${bus.name}` : `Bus ${busId}`;
      const bay = tracker.trackHandle(createBusbarBay3D(busId, name, spec.len, true));
      bay.group.position.set(spec.x, 0, spec.z);
      bay.group.rotation.y = spec.rotY;
      this.yardGroup.add(bay.group);
      reg.busbars.set(busId, bay);
      reg.busWorldPos.set(busId, new THREE.Vector3(spec.x, 3.45, spec.z));
      reg.interactiveRoots.push(bay.group);

      this.yardMarkers.push({
        id: `bus-${busId}`,
        worldPos: new THREE.Vector3(spec.x, 6.2, spec.z),
        meta: {
          id: `bus-${busId}`,
          label: `B${busId} ${bus?.name ?? ''}`.trim(),
          badge: '220 kV',
          accent: '#38BDF8',
          kind: 'yard',
        },
      });
    }

    // 2. Three Generator + YNd11 Step-Up Transformer + CT/VT + SF6 Breaker Bays (G1/T1, G2/T2, G3/T3)
    const genBaySpecs: Array<{
      busId: number;
      txId: string;
      genPos: [number, number];
      txPos: [number, number];
      cbPos: [number, number];
      ctvtPos: [number, number];
      rotY: number;
      hvBusPoint: [number, number, number];
    }> = [
      {
        busId: 1,
        txId: 'T1',
        genPos: [0, 31.5],
        txPos: [0, 24.4],
        cbPos: [0, 18.4],
        ctvtPos: [4.6, 18.4],
        rotY: 0,
        hvBusPoint: [0, 3.45, 14.9],
      },
      {
        busId: 2,
        txId: 'T2',
        genPos: [44.2, -20],
        txPos: [37.4, -20],
        cbPos: [31.6, -20],
        ctvtPos: [31.6, -15.4],
        rotY: Math.PI / 2,
        hvBusPoint: [28.6, 3.45, -20],
      },
      {
        busId: 3,
        txId: 'T3',
        genPos: [-44.2, -20],
        txPos: [-37.4, -20],
        cbPos: [-31.6, -20],
        ctvtPos: [-31.6, -15.4],
        rotY: -Math.PI / 2,
        hvBusPoint: [-28.6, 3.45, -20],
      },
    ];

    for (const gb of genBaySpecs) {
      const bus = busById.get(gb.busId);
      const txBr = branches.find((b) => b.branch_id === gb.txId);
      const cb = cbByBranch.get(gb.txId);

      // Turbine-Generator
      const gen = tracker.trackHandle(
        createGenerator3D(gb.busId, bus ? `G${gb.busId} · ${bus.name}` : `GEN-${gb.busId}`)
      );
      gen.group.position.set(gb.genPos[0], 0, gb.genPos[1]);
      gen.group.rotation.y = gb.rotY;
      this.yardGroup.add(gen.group);
      reg.generators.set(gb.busId, gen);
      reg.busWorldPos.set(gb.busId, new THREE.Vector3(gb.genPos[0], 2.8, gb.genPos[1]));
      reg.interactiveRoots.push(gen.group);

      this.yardMarkers.push({
        id: `bus-${gb.busId}`,
        worldPos: new THREE.Vector3(gb.genPos[0], 5.1, gb.genPos[1]),
        meta: {
          id: `bus-${gb.busId}`,
          label: `G${gb.busId} ${bus?.bus_type ?? 'GEN'}`,
          badge: `${bus?.v_base_kv ?? 16.5} kV`,
          accent: '#22C55E',
          kind: 'yard',
        },
      });

      // YNd11 Power Transformer
      const tx = tracker.trackHandle(
        createTransformer3D(
          gb.txId,
          txBr?.name ?? `${gb.txId} YNd11`,
          txBr?.rated_mva ?? 250
        )
      );
      tx.group.position.set(gb.txPos[0], 0, gb.txPos[1]);
      tx.group.rotation.y = gb.rotY;
      this.yardGroup.add(tx.group);
      reg.transformers.set(gb.txId, tx);
      reg.branchWorldPos.set(gb.txId, new THREE.Vector3(gb.txPos[0], 3.3, gb.txPos[1]));
      reg.interactiveRoots.push(tx.group);

      // SF6 Breaker for Transformer HV Bay
      if (cb) {
        const brk = tracker.trackHandle(createBreaker3D(cb.breaker_id, cb.name, false));
        brk.group.position.set(gb.cbPos[0], 0, gb.cbPos[1]);
        brk.group.rotation.y = gb.rotY;
        this.yardGroup.add(brk.group);
        reg.breakers.set(cb.breaker_id, brk);
        reg.breakerWorldPos.set(cb.breaker_id, new THREE.Vector3(gb.cbPos[0], 2.5, gb.cbPos[1]));
        reg.interactiveRoots.push(brk.group);
      }

      // IEC 61869 CT/VT Instrument Bay alongside Transformer HV Breaker
      const ctvt = tracker.trackHandle(createInstrumentBay3D(gb.txId));
      ctvt.group.position.set(gb.ctvtPos[0], 0, gb.ctvtPos[1]);
      ctvt.group.rotation.y = gb.rotY;
      this.yardGroup.add(ctvt.group);
      reg.ctvts.push({ branchId: gb.txId, handle: ctvt });
      reg.interactiveRoots.push(ctvt.group);

      // Generator -> Transformer LV bus-duct tie (short span < 7.5 => no pylon)
      const lvEndFrom = [
        THREE.MathUtils.lerp(gb.genPos[0], gb.txPos[0], 0.25),
        2.6,
        THREE.MathUtils.lerp(gb.genPos[1], gb.txPos[1], 0.25),
      ] as [number, number, number];
      const lvEndTo = [
        THREE.MathUtils.lerp(gb.genPos[0], gb.txPos[0], 0.78),
        2.9,
        THREE.MathUtils.lerp(gb.genPos[1], gb.txPos[1], 0.78),
      ] as [number, number, number];
      const lvTie = tracker.trackHandle(
        createOverheadLine3D(gb.txId, lvEndFrom, lvEndTo, true, false)
      );
      this.yardGroup.add(lvTie.group);

      // Split HV TX -> CB -> HV Busbar into two short jumper spans (< 7.5 => zero colliding pylon)
      const cbTop: [number, number, number] = [gb.cbPos[0], 3.45, gb.cbPos[1]];
      const hvTie1 = tracker.trackHandle(
        createOverheadLine3D(
          gb.txId,
          [gb.txPos[0], 3.7, gb.txPos[1]],
          cbTop,
          true,
          false
        )
      );
      const hvTie2 = tracker.trackHandle(
        createOverheadLine3D(gb.txId, cbTop, gb.hvBusPoint, true, false)
      );
      this.yardGroup.add(hvTie1.group);
      this.yardGroup.add(hvTie2.group);
      reg.lines.set(gb.txId, [lvTie, hvTie1, hvTie2]);
      reg.interactiveRoots.push(lvTie.group, hvTie1.group, hvTie2.group);
    }

    // 3. Six 220 kV Overhead Catenary Transmission Lines with Steel Lattice Pylons & Inline SF6 Breakers
    const hvLineSpans: Record<
      string,
      { p1: [number, number, number]; p2: [number, number, number]; cbFrac: number }
    > = {
      'L4-5': { p1: [4.2, 3.45, 13.0], p2: [23.6, 3.45, 3.5], cbFrac: 0.22 },
      'L4-6': { p1: [-4.2, 3.45, 13.0], p2: [-23.6, 3.45, 3.5], cbFrac: 0.22 },
      'L5-7': { p1: [25.0, 3.45, -4.2], p2: [25.0, 3.45, -18.5], cbFrac: 0.21 },
      'L6-9': { p1: [-25.0, 3.45, -4.2], p2: [-25.0, 3.45, -18.5], cbFrac: 0.21 },
      'L7-8': { p1: [21.1, 3.45, -20.0], p2: [4.1, 3.45, -20.0], cbFrac: 0.22 },
      'L8-9': { p1: [-4.1, 3.45, -20.0], p2: [-21.1, 3.45, -20.0], cbFrac: 0.22 },
    };

    for (const [brId, span] of Object.entries(hvLineSpans)) {
      const lineHandle = tracker.trackHandle(
        createOverheadLine3D(brId, span.p1, span.p2, true, false)
      );
      this.yardGroup.add(lineHandle.group);
      reg.lines.set(brId, [lineHandle]);
      reg.branchWorldPos.set(brId, lineHandle.getPointAt(0.5));
      reg.interactiveRoots.push(lineHandle.group);

      // Inline SF6 breaker cleanly offset at cbFrac (well clear of mid-span lattice pylon at 0.5)
      const cb = cbByBranch.get(brId);
      if (cb) {
        const dx = span.p2[0] - span.p1[0];
        const dz = span.p2[2] - span.p1[2];
        const cx = THREE.MathUtils.lerp(span.p1[0], span.p2[0], span.cbFrac);
        const cz = THREE.MathUtils.lerp(span.p1[2], span.p2[2], span.cbFrac);
        const rotY = Math.atan2(dx, dz);

        const brk = tracker.trackHandle(createBreaker3D(cb.breaker_id, cb.name, false));
        brk.group.position.set(cx, 0, cz);
        brk.group.rotation.y = rotY;
        this.yardGroup.add(brk.group);
        reg.breakers.set(cb.breaker_id, brk);
        reg.breakerWorldPos.set(cb.breaker_id, new THREE.Vector3(cx, 2.4, cz));
        reg.interactiveRoots.push(brk.group);
      }
    }

    // 4. Three Outward Load Substations (B5 Industrial, B6 Residential, B8 Commercial)
    //    + Feeder Breakers (CB_F5/F6/F8) + Switchable Shunt Capacitor Banks
    const loadBaySpecs: Array<{
      busId: number;
      cbPos: [number, number];
      cbRotY: number;
      loadPos: [number, number];
      loadRotY: number;
      capPos: [number, number];
      capRotY: number;
      busEdge: [number, number, number];
      loadEdge: [number, number, number];
    }> = [
      {
        busId: 5,
        cbPos: [30.4, 0],
        cbRotY: Math.PI / 2,
        loadPos: [39.5, 0],
        loadRotY: -Math.PI / 2,
        capPos: [30.6, 6.2],
        capRotY: 0,
        busEdge: [26.4, 3.45, 0],
        loadEdge: [36.5, 3.1, 0],
      },
      {
        busId: 6,
        cbPos: [-30.4, 0],
        cbRotY: Math.PI / 2,
        loadPos: [-39.5, 0],
        loadRotY: Math.PI / 2,
        capPos: [-30.6, 6.2],
        capRotY: 0,
        busEdge: [-26.4, 3.45, 0],
        loadEdge: [-36.5, 3.1, 0],
      },
      {
        busId: 8,
        cbPos: [0, -25.4],
        cbRotY: 0,
        loadPos: [0, -33.2],
        loadRotY: 0,
        capPos: [6.8, -25.4],
        capRotY: 0,
        busEdge: [0, 3.45, -21.4],
        loadEdge: [0, 3.1, -30.5],
      },
    ];

    for (const lb of loadBaySpecs) {
      const bus = busById.get(lb.busId);
      const feederCb = feederCbByBus.get(lb.busId);

      // Feeder SF6 Breaker
      if (feederCb) {
        const fBrk = tracker.trackHandle(createBreaker3D(feederCb.breaker_id, feederCb.name, false));
        fBrk.group.position.set(lb.cbPos[0], 0, lb.cbPos[1]);
        fBrk.group.rotation.y = lb.cbRotY;
        this.yardGroup.add(fBrk.group);
        reg.breakers.set(feederCb.breaker_id, fBrk);
        reg.breakerWorldPos.set(
          feederCb.breaker_id,
          new THREE.Vector3(lb.cbPos[0], 2.4, lb.cbPos[1])
        );
        reg.interactiveRoots.push(fBrk.group);
      }

      // Split feeder drop around CB_F into short spans (< 4.5 => no colliding pole on breaker)
      const fCbTop: [number, number, number] = [lb.cbPos[0], 3.3, lb.cbPos[1]];
      const fDrop1 = tracker.trackHandle(
        createOverheadLine3D(`FEEDER_B${lb.busId}`, lb.busEdge, fCbTop, false, false)
      );
      const fCbExit: [number, number, number] = [
        THREE.MathUtils.lerp(lb.cbPos[0], lb.loadEdge[0], 0.32),
        3.25,
        THREE.MathUtils.lerp(lb.cbPos[1], lb.loadEdge[2], 0.32),
      ];
      const fDrop2 = tracker.trackHandle(
        createOverheadLine3D(`FEEDER_B${lb.busId}`, fCbExit, lb.loadEdge, false, false)
      );
      this.yardGroup.add(fDrop1.group);
      this.yardGroup.add(fDrop2.group);
      // Tie feeder drop animation to virtual branch key updated in tick()
      reg.lines.set(`__FEEDER_${lb.busId}`, [fDrop1, fDrop2]);

      // Architectural Load Substation (Industrial / Residential / Commercial)
      const loadHandle = tracker.trackHandle(
        createLoadSubstation3D(
          lb.busId,
          bus ? `B${lb.busId} ${bus.name}` : `Load B${lb.busId}`,
          bus?.load_class ?? 'mixed'
        )
      );
      loadHandle.group.position.set(lb.loadPos[0], 0, lb.loadPos[1]);
      loadHandle.group.rotation.y = lb.loadRotY;
      this.yardGroup.add(loadHandle.group);
      reg.loads.set(lb.busId, loadHandle);
      reg.interactiveRoots.push(loadHandle.group);

      // Switchable Shunt Capacitor Bank
      if ((bus?.shunt_rated_mvar ?? 0) > 0) {
        const cap = tracker.trackHandle(
          createCapacitorBank3D(lb.busId, bus?.shunt_rated_mvar ?? 20)
        );
        cap.group.position.set(lb.capPos[0], 0, lb.capPos[1]);
        cap.group.rotation.y = lb.capRotY;
        this.yardGroup.add(cap.group);
        reg.capacitors.set(lb.busId, cap);
        reg.interactiveRoots.push(cap.group);
      }
    }

    // 5. Open-Front Control & Protection Relay House (South-West Foreground) with all 12 SIPROTEC 5 Cabinets
    this.buildControlRelayHouse(new THREE.Vector3(-25.5, 0, 24.5), ieds, tracker, reg);
  }

  /**
   * Builds the full IEEE 33-Bus 12.66 kV Radial Distribution Yard + 5 FLISR Perimeter Tie Lines
   */
  private buildIeee33Yard(
    state: ScadaState,
    tracker: YardResourceTracker,
    reg: YardEquipmentRegistry
  ): void {
    const layout = SLD_LAYOUTS.ieee33_iec;
    const { buses, branches, breakers, ieds } = {
      buses: state.network.buses,
      branches: state.network.branches,
      breakers: state.network.breakers,
      ieds: state.ieds,
    };

    const mapX = (sx: number) => (sx - 720) * 0.078;
    const mapZ = (sy: number) => (sy - 380) * 0.086;

    const cbByBranch = new Map<string, BreakerInfo>();
    for (const cb of breakers) {
      if (cb.branch_id) cbByBranch.set(cb.branch_id, cb);
    }

    // 1. SUB-1 HV/MV 110/12.66 kV Step-Down Transformer West of Bus 1
    const b1Lay = layout.buses[1] ?? { x: 86, y: 390 };
    const b1X = mapX(b1Lay.x);
    const b1Z = mapZ(b1Lay.y);

    const subTx = tracker.trackHandle(createTransformer3D('B1-2', 'SUB-1 110/12.66 kV', 10));
    subTx.group.position.set(b1X - 5.6, 0, b1Z);
    subTx.group.rotation.y = -Math.PI / 2;
    subTx.group.scale.setScalar(0.84);
    this.yardGroup.add(subTx.group);
    reg.sub1Transformer = subTx;
    reg.interactiveRoots.push(subTx.group);

    // Short incomer jumper connecting SUB-1 step-down transformer to Bus 1
    const subIncomerTie = tracker.trackHandle(
      createOverheadLine3D('B1-2', [b1X - 3.9, 2.75, b1Z], [b1X - 0.6, 2.35, b1Z], false, false)
    );
    this.yardGroup.add(subIncomerTie.group);

    this.yardMarkers.push({
      id: 'sub1-tx',
      worldPos: new THREE.Vector3(b1X - 5.6, 5.2, b1Z),
      meta: {
        id: 'sub1-tx',
        label: 'SUB-1 HV/MV Incomer',
        badge: '110/12.66 kV',
        accent: '#38BDF8',
        kind: 'yard',
      },
    });

    // 2. All 33 MV Distribution Bus Nodes (voltage-heatmap busbar bays)
    const featuredLoadBuses = new Map<number, [number, number]>([
      [8, [0, 4.6]],
      [14, [0, -4.6]],
      [21, [0, -4.6]],
      [25, [4.6, 0]],
      [30, [0, 4.8]],
      [32, [0, 4.8]],
    ]);

    const keyLabelBuses = new Set([1, 6, 12, 18, 22, 25, 30, 33]);

    for (const bus of buses) {
      const bLay = layout.buses[bus.bus_id];
      const bx = bLay ? mapX(bLay.x) : mapX(bus.x);
      const bz = bLay ? mapZ(bLay.y) : mapZ(bus.y);

      const bay = tracker.trackHandle(
        createBusbarBay3D(bus.bus_id, `B${bus.bus_id} · ${bus.name}`, 2.2, false)
      );
      bay.group.position.set(bx, 0, bz);
      bay.group.rotation.y = Math.PI / 2;
      bay.group.scale.setScalar(bus.bus_id === 1 ? 1.05 : 0.82);
      this.yardGroup.add(bay.group);
      reg.busbars.set(bus.bus_id, bay);
      reg.busWorldPos.set(bus.bus_id, new THREE.Vector3(bx, 2.35, bz));
      reg.interactiveRoots.push(bay.group);

      // MV Shunt Capacitor Banks (B18, B30, B33)
      if (bus.shunt_rated_mvar > 0) {
        const capOffset: [number, number] =
          bus.bus_id === 18 ? [0, -3.9] : bus.bus_id === 33 ? [0, -3.9] : [0, -3.8];
        const cap = tracker.trackHandle(createCapacitorBank3D(bus.bus_id, bus.shunt_rated_mvar));
        cap.group.position.set(bx + capOffset[0], 0, bz + capOffset[1]);
        cap.group.scale.setScalar(0.72);
        this.yardGroup.add(cap.group);
        reg.capacitors.set(bus.bus_id, cap);
        reg.interactiveRoots.push(cap.group);
      }

      // Representative compact distribution load silhouettes
      const loadOff = featuredLoadBuses.get(bus.bus_id);
      if (loadOff) {
        const load = tracker.trackHandle(
          createLoadSubstation3D(bus.bus_id, `B${bus.bus_id} Load`, bus.load_class)
        );
        load.group.position.set(bx + loadOff[0], 0, bz + loadOff[1]);
        load.group.scale.setScalar(0.56);
        this.yardGroup.add(load.group);
        reg.loads.set(bus.bus_id, load);
        reg.interactiveRoots.push(load.group);
      }

      if (keyLabelBuses.has(bus.bus_id)) {
        this.yardMarkers.push({
          id: `bus-${bus.bus_id}`,
          worldPos: new THREE.Vector3(bx, 4.3, bz),
          meta: {
            id: `bus-${bus.bus_id}`,
            label: bus.bus_id === 1 ? 'B1 Slack' : `B${bus.bus_id}`,
            badge: bus.shunt_rated_mvar > 0 ? `Cap` : '12.66 kV',
            accent: bus.shunt_rated_mvar > 0 ? '#06B6D4' : '#22C55E',
            kind: 'yard',
          },
        });
      }
    }

    // 3. All 32 Radial MV Lines + 5 Orthogonal Perimeter FLISR Tie Switches (TS1..TS5)
    for (const br of branches) {
      const brLay = layout.branches[br.branch_id];
      const pts: Array<[number, number, number]> = [];
      const lineY = br.is_tie_switch ? 2.75 : 2.35;

      if (brLay && brLay.points.length >= 2) {
        for (const p of brLay.points) {
          pts.push([mapX(p.x), lineY, mapZ(p.y)]);
        }
      } else {
        const fPos = reg.busWorldPos.get(br.from_bus);
        const tPos = reg.busWorldPos.get(br.to_bus);
        if (fPos && tPos) {
          pts.push([fPos.x, lineY, fPos.z], [tPos.x, lineY, tPos.z]);
        }
      }

      // Split any segment containing an inline breaker at the breaker point so mid-span
      // distribution poles never collide with the SF6 circuit breaker / tie switch.
      const cb = cbByBranch.get(br.branch_id);
      const cbWorldPt: [number, number, number] | null =
        cb && brLay ? [mapX(brLay.breakerPos.x), lineY, mapZ(brLay.breakerPos.y)] : null;

      const segHandles: OverheadLineHandle[] = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i];
        const b = pts[i + 1];
        let splitAtCb = false;
        if (cbWorldPt) {
          const abx = b[0] - a[0];
          const abz = b[2] - a[2];
          const lenSq = abx * abx + abz * abz;
          if (lenSq > 1.0) {
            const projT = ((cbWorldPt[0] - a[0]) * abx + (cbWorldPt[2] - a[2]) * abz) / lenSq;
            if (projT > 0.12 && projT < 0.88) {
              const px = a[0] + abx * projT;
              const pz = a[2] + abz * projT;
              if (Math.hypot(px - cbWorldPt[0], pz - cbWorldPt[2]) < 0.75) {
                splitAtCb = true;
              }
            }
          }
        }

        if (splitAtCb && cbWorldPt) {
          const s1 = tracker.trackHandle(
            createOverheadLine3D(br.branch_id, a, cbWorldPt, false, br.is_tie_switch)
          );
          const s2 = tracker.trackHandle(
            createOverheadLine3D(br.branch_id, cbWorldPt, b, false, br.is_tie_switch)
          );
          this.yardGroup.add(s1.group);
          this.yardGroup.add(s2.group);
          segHandles.push(s1, s2);
          reg.interactiveRoots.push(s1.group, s2.group);
        } else {
          const seg = tracker.trackHandle(
            createOverheadLine3D(br.branch_id, a, b, false, br.is_tie_switch)
          );
          this.yardGroup.add(seg.group);
          segHandles.push(seg);
          reg.interactiveRoots.push(seg.group);
        }
      }

      if (br.branch_id === 'B1-2') {
        segHandles.unshift(subIncomerTie);
      }

      if (segHandles.length > 0) {
        reg.lines.set(br.branch_id, segHandles);
        const midSeg = segHandles[Math.floor(segHandles.length / 2)];
        reg.branchWorldPos.set(br.branch_id, midSeg.getPointAt(0.5));
      }

      // Section / Recloser / Tie-Switch Circuit Breakers
      if (cb && brLay) {
        const cbx = mapX(brLay.breakerPos.x);
        const cbz = mapZ(brLay.breakerPos.y);
        const rotY = brLay.breakerOrientation === 'horizontal' ? Math.PI / 2 : 0;

        const brk = tracker.trackHandle(
          createBreaker3D(cb.breaker_id, cb.name, br.is_tie_switch)
        );
        brk.group.position.set(cbx, 0, cbz);
        brk.group.rotation.y = rotY;
        brk.group.scale.setScalar(0.68);
        this.yardGroup.add(brk.group);
        reg.breakers.set(cb.breaker_id, brk);
        reg.breakerWorldPos.set(cb.breaker_id, new THREE.Vector3(cbx, 2.0, cbz));
        reg.interactiveRoots.push(brk.group);

        if (br.is_tie_switch) {
          this.yardMarkers.push({
            id: `tie-${br.branch_id}`,
            worldPos: new THREE.Vector3(cbx, 3.9, cbz),
            meta: {
              id: `tie-${br.branch_id}`,
              label: br.branch_id,
              badge: 'FLISR Tie',
              accent: '#A855F7',
              kind: 'yard',
            },
          });
        }
      }
    }

    // 4. Open-Front Control & Protection Relay House (South-West Open Quadrant) with all 7 SIPROTEC 5 7SJ85 Cabinets
    this.buildControlRelayHouse(new THREE.Vector3(-40.5, 0, 21.5), ieds, tracker, reg);
  }

  private refreshYardMarkerBadges(): void {
    if (!this.latestState) return;
    for (const m of this.yardMarkers) {
      if (m.id.startsWith('bus-')) {
        const busId = Number(m.id.slice(4));
        const res = this.busResMap.get(busId);
        if (res) {
          m.meta.badge = res.energized ? `${res.v_pu.toFixed(3)} pu` : 'DEAD';
          m.meta.accent = !res.energized
            ? '#64748B'
            : res.v_pu < 0.92
            ? '#EF4444'
            : res.v_pu < 0.95
            ? '#F59E0B'
            : this.currentNetworkId === 'ieee9_iec'
            ? '#38BDF8'
            : '#22C55E';
        }
      } else if (m.id.startsWith('tie-')) {
        const brId = m.id.slice(4);
        const brRes = this.branchResMap.get(brId);
        const active = Boolean(brRes?.is_closed && brRes?.energized);
        m.meta.badge = active ? 'CLOSED (FLISR)' : 'NO Tie';
        m.meta.accent = active ? '#C084FC' : '#7E22CE';
      }
    }
    this.emitMarkerList();
  }

  /* ============================================================================
   * Fault Plasma Arc Positioning
   * ============================================================================ */

  private syncFaultArcs(state: ScadaState): void {
    const faults = state.active_faults;

    // Expand pool if more simultaneous faults than pool size
    while (this.faultArcPool.length < faults.length) {
      const arc = createFaultArc3D();
      arc.setActive(false);
      this.yardGroup.add(arc.group);
      this.faultArcPool.push(arc);
    }

    for (let i = 0; i < this.faultArcPool.length; i++) {
      const arc = this.faultArcPool[i];
      if (i >= faults.length) {
        arc.setActive(false);
        continue;
      }
      const f = faults[i];
      const pos = this.computeFaultWorldPos(f);
      if (pos) {
        arc.setPosition(pos);
        arc.setActive(true);
      } else {
        arc.setActive(false);
      }
    }
  }

  private computeFaultWorldPos(fault: ActiveFault): THREE.Vector3 | null {
    if (fault.target_type === 'branch') {
      const txPos = this.yardReg.transformers.get(fault.target_id)?.group.position;
      if (txPos) {
        return new THREE.Vector3(txPos.x, 3.6, txPos.z);
      }
      const segs = this.yardReg.lines.get(fault.target_id);
      if (segs && segs.length > 0) {
        const frac = THREE.MathUtils.clamp((fault.distance_pct || 50) / 100, 0.08, 0.92);
        const scaled = frac * segs.length;
        const idx = Math.min(segs.length - 1, Math.floor(scaled));
        const localT = scaled - idx;
        return segs[idx].getPointAt(localT);
      }
      return this.yardReg.branchWorldPos.get(fault.target_id)?.clone() ?? null;
    }

    const busPos = this.yardReg.busWorldPos.get(Number(fault.target_id));
    if (busPos) {
      return new THREE.Vector3(busPos.x, busPos.y + 0.5, busPos.z);
    }
    return null;
  }

  /* ============================================================================
   * Mode 2: Interactive Equipment Showcase Studio
   * ============================================================================ */

  private buildShowcasePedestal(): void {
    const tracker = createTracker();
    this.showcasePedestalTracker = tracker;
    const mats = getMaterials();

    // Subtle studio floor plane receiving soft shadows (updates between Night & Day)
    const floorMat = tracker.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x091121,
        roughness: 0.85,
        metalness: 0.25,
      })
    );
    this.showcaseFloorMat = floorMat;
    const floor = new THREE.Mesh(tracker.trackGeo(new THREE.CircleGeometry(28, 64)), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.56;
    floor.receiveShadow = true;
    this.showcaseGroup.add(floor);

    // Tiered circular turntable plinth (top surface sits cleanly at y = 0)
    const lowerBase = new THREE.Mesh(
      tracker.trackGeo(new THREE.CylinderGeometry(5.1, 5.45, 0.26, 64)),
      mats.cabinetDark
    );
    lowerBase.position.y = -0.43;
    lowerBase.receiveShadow = true;
    this.showcaseGroup.add(lowerBase);

    const upperDeck = new THREE.Mesh(
      tracker.trackGeo(new THREE.CylinderGeometry(4.65, 4.82, 0.3, 64)),
      mats.concreteDark
    );
    upperDeck.position.y = -0.15;
    upperDeck.receiveShadow = true;
    this.showcaseGroup.add(upperDeck);

    // Glowing cyan architectural halo ring around turntable bevel
    const ringMat = tracker.trackMat(
      new THREE.MeshStandardMaterial({
        color: TWIN3D_COLORS.hvCyan,
        emissive: TWIN3D_COLORS.hvCyan,
        emissiveIntensity: 1.8,
        roughness: 0.2,
        metalness: 0.3,
      })
    );
    const haloRing = new THREE.Mesh(
      tracker.trackGeo(new THREE.TorusGeometry(4.78, 0.045, 12, 72)),
      ringMat
    );
    haloRing.rotation.x = Math.PI / 2;
    haloRing.position.y = -0.02;
    this.showcaseGroup.add(haloRing);

    const outerRing = new THREE.Mesh(
      tracker.trackGeo(new THREE.TorusGeometry(5.55, 0.025, 8, 72)),
      mats.galvanizedSteelDark
    );
    outerRing.rotation.x = Math.PI / 2;
    outerRing.position.y = -0.54;
    this.showcaseGroup.add(outerRing);

    // Reusable studio fault arc for live "Simulate Fault Arc" demo button
    const arc = createFaultArc3D();
    arc.setActive(false);
    this.showcaseGroup.add(arc.group);
    this.showcaseFaultArc = arc;
  }

  private loadShowcasePiece(pieceId: ShowcasePieceId, instant = false): void {
    this.showcasePieceId = pieceId;

    if (this.showcasePieceHandle) {
      this.showcaseGroup.remove(this.showcasePieceHandle.group);
      this.showcasePieceHandle.dispose();
      this.showcasePieceHandle = null;
    }

    const handle = createShowcasePiece(pieceId);
    handle.group.position.set(0, 0, 0);
    this.showcaseGroup.add(handle.group);
    this.showcasePieceHandle = handle;

    // Position showcase fault arc cleanly at HV terminal zone of this piece
    const arcPosMap: Record<ShowcasePieceId, [number, number, number]> = {
      transformer: [0, 3.85, -0.55],
      breaker: [0, 3.45, 0],
      generator: [0, 2.8, -1.2],
      ctvt: [-0.95, 3.6, 0],
      capacitor: [0, 2.35, 0],
      pylon: [0, 4.4, 0],
      siprotec: [0, 1.8, 0.55],
    };
    this.showcaseFaultArc?.setPosition(arcPosMap[pieceId]);

    // Convert piece hotspots into projected 2D callout pin anchors
    this.showcaseMarkers = handle.hotspots.map((hs, idx) => ({
      id: `hs-${pieceId}-${idx}`,
      worldPos: new THREE.Vector3(hs.localPos[0], hs.localPos[1], hs.localPos[2]),
      meta: {
        id: `hs-${pieceId}-${idx}`,
        label: hs.label,
        detail: hs.detail,
        badge: String(idx + 1),
        accent: '#38BDF8',
        kind: 'hotspot',
      },
    }));

    this.emitMarkerList();
    this.flyToPreset('overview', instant);
  }

  /* ============================================================================
   * Live Frame Sync & Render Loop
   * ============================================================================ */

  private animate = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.animate);

    const dt = Math.min(this.clock.getDelta(), 0.08);

    // Smooth camera fly-to interpolation
    if (this.cameraTween && this.controls) {
      const tw = this.cameraTween;
      tw.elapsed += dt;
      const t = Math.min(1, tw.elapsed / tw.duration);
      const ease = 1 - Math.pow(1 - t, 3);
      this.camera.position.lerpVectors(tw.startPos, tw.endPos, ease);
      this.controls.target.lerpVectors(tw.startTarget, tw.endTarget, ease);
      if (t >= 1) {
        this.cameraTween = null;
      }
    }

    this.controls?.update();

    if (this.mode === 'yard') {
      this.tickYard(dt);
    } else {
      this.tickShowcase(dt);
    }

    if (this.renderer) {
      this.renderer.render(this.scene, this.camera);
    }

    this.projectActiveMarkers();
  };

  private tickYard(dt: number): void {
    const state = this.latestState;
    if (!state) return;

    const freq = state.frequency_hz || 50;

    // 1. Generators
    for (const [busId, handle] of this.yardReg.generators) {
      const res = this.busResMap.get(busId);
      handle.update(dt, {
        energized: res?.energized ?? true,
        faulted: this.faultByBus.has(busId),
        frequency_hz: res?.energized === false ? 0 : freq,
        p_gen_mw: res?.p_gen_mw ?? 0,
        q_gen_mvar: res?.q_gen_mvar ?? 0,
        v_pu: res?.v_pu ?? 1.0,
      });
    }

    // 2. Busbars
    for (const [busId, handle] of this.yardReg.busbars) {
      const res = this.busResMap.get(busId);
      handle.update(dt, {
        energized: res?.energized ?? false,
        faulted: this.faultByBus.has(busId),
        v_pu: res?.v_pu ?? 0,
        v_kv: res?.v_kv ?? 0,
      });
    }

    // 3. Transformers
    for (const [brId, handle] of this.yardReg.transformers) {
      const br = this.branchMap.get(brId);
      const res = this.branchResMap.get(brId);
      handle.update(dt, {
        energized: res?.energized ?? false,
        faulted: this.faultByBranch.has(brId),
        loading_pct: res?.loading_pct ?? 0,
        tap: res?.tap ?? br?.tap ?? 1.0,
      });
    }

    // SUB-1 HV/MV Transformer in IEEE 33-Bus
    if (this.yardReg.sub1Transformer) {
      const b12 = this.branchResMap.get('B1-2');
      const loadRatio = state.power_flow
        ? Math.min(140, (state.power_flow.total_load_mw / 4.2) * 100)
        : 45;
      this.yardReg.sub1Transformer.update(dt, {
        energized: b12?.energized ?? true,
        faulted: this.faultByBus.has(1) || this.faultByBranch.has('B1-2'),
        loading_pct: loadRatio,
        tap: 1.0,
      });
    }

    // 4. Overhead Catenary Lines & Tie Switches
    for (const [brId, segs] of this.yardReg.lines) {
      if (brId.startsWith('__FEEDER_')) {
        const busId = Number(brId.replace('__FEEDER_', ''));
        const busRes = this.busResMap.get(busId);
        const cb = Array.from(this.breakerMap.values()).find(
          (c) => c.is_load_feeder && c.bus_id === busId
        );
        const closed = cb ? cb.is_closed : true;
        const energized = Boolean((busRes?.energized ?? false) && closed);
        const live: EquipmentLiveState = {
          is_closed: closed,
          energized,
          faulted: this.faultByBus.has(busId),
          p_from_mw: energized ? busRes?.p_load_mw ?? 0 : 0,
          loading_pct: energized ? Math.min(120, ((busRes?.p_load_mw ?? 0) / 150) * 100) : 0,
          showPulses: this.showFlowPulses,
        };
        for (const s of segs) s.update(dt, live);
        continue;
      }

      const br = this.branchMap.get(brId);
      const res = this.branchResMap.get(brId);
      const cb = Array.from(this.breakerMap.values()).find((c) => c.branch_id === brId);
      const isClosed = res?.is_closed ?? cb?.is_closed ?? !(br?.is_tie_switch ?? false);
      const energized = Boolean(res?.energized && isClosed);
      const isTie = Boolean(br?.is_tie_switch);
      const live: EquipmentLiveState = {
        is_closed: isClosed,
        energized,
        faulted: this.faultByBranch.has(brId),
        p_from_mw: res?.p_from_mw ?? 0,
        q_from_mvar: res?.q_from_mvar ?? 0,
        loading_pct: res?.loading_pct ?? 0,
        is_tie_switch: isTie,
        flisr_active: isTie && isClosed && energized,
        showPulses: this.showFlowPulses,
      };
      for (const s of segs) s.update(dt, live);
    }

    // 5. SF6 Circuit Breakers
    for (const [cbId, handle] of this.yardReg.breakers) {
      const cb = this.breakerMap.get(cbId);
      if (!cb) continue;
      handle.update(dt, {
        status: cb.status,
        is_closed: cb.is_closed,
        earthing_switch_closed: cb.earthing_switch_closed,
        stuck_breaker: cb.stuck_breaker,
        is_tie_switch: cb.is_tie_switch,
      });
    }

    // 6. CT/VT Bays
    for (const item of this.yardReg.ctvts) {
      const res = this.branchResMap.get(item.branchId);
      item.handle.update(dt, {
        energized: res?.energized ?? false,
        faulted: this.faultByBranch.has(item.branchId),
      });
    }

    // 7. Shunt Capacitor Banks
    for (const [busId, handle] of this.yardReg.capacitors) {
      const bus = this.busMap.get(busId);
      const res = this.busResMap.get(busId);
      handle.update(dt, {
        energized: res?.energized ?? false,
        shunt_enabled: Boolean(bus?.shunt_enabled),
        rated_mvar: bus?.shunt_rated_mvar ?? 0,
      });
    }

    // 8. Architectural Load Substations
    for (const [busId, handle] of this.yardReg.loads) {
      const bus = this.busMap.get(busId);
      const res = this.busResMap.get(busId);
      const feederCb = Array.from(this.breakerMap.values()).find(
        (c) => c.is_load_feeder && c.bus_id === busId
      );
      const energized = Boolean((res?.energized ?? false) && (feederCb ? feederCb.is_closed : true));
      handle.update(dt, {
        energized,
        p_load_mw: energized ? res?.p_load_mw ?? 0 : 0,
        base_p_load_mw: bus?.base_p_load_mw ?? 100,
      });
    }

    // 9. Siemens SIPROTEC 5 Relay Cabinets (live CanvasTexture LED redraws + Andon beacon)
    for (const [iedId, handle] of this.yardReg.siprotecs) {
      const ied = this.iedMap.get(iedId);
      if (!ied) continue;
      const cb = this.breakerMap.get(ied.breaker_id);
      handle.update(dt, {
        ied_id: ied.ied_id,
        model: ied.model,
        bay_name: ied.bay_name,
        leds: ied.leds,
        last_trip_reason: ied.last_trip_reason,
        control_authority: ied.control_authority,
        operating_mode: ied.operating_mode,
        active_setting_group: ied.active_setting_group,
        breaker_status: cb?.status,
        earthing_switch_closed: cb?.earthing_switch_closed,
        led_test_active: this.ledTestIedId === ied.ied_id,
      });
    }

    // 10. Active 3D Fault Plasma Arcs
    const faults = state.active_faults;
    for (let i = 0; i < faults.length && i < this.faultArcPool.length; i++) {
      const f = faults[i];
      this.faultArcPool[i].update(dt, {
        active: true,
        fault_current_ka: f.fault_current_ka,
      });
    }
  }

  private tickShowcase(dt: number): void {
    const c = this.showcaseControls;
    const handle = this.showcasePieceHandle;

    if (handle) {
      const liveIed =
        this.showcasePieceId === 'siprotec'
          ? (c.showcaseIedId ? this.iedMap.get(c.showcaseIedId) : undefined) ??
            this.iedMap.get('IED_L45') ??
            this.iedMap.get('IED_M6_7') ??
            this.latestState?.ieds[0]
          : undefined;
      const liveIedCb = liveIed ? this.breakerMap.get(liveIed.breaker_id) : undefined;

      const fallbackLeds: Record<string, boolean> = {
        run: c.energized,
        error: c.siprotecTrip || c.siprotec50bf,
        pickup: c.siprotecTrip || c.faultArcActive,
        trip: c.siprotecTrip || c.siprotec50bf,
        goose_tx: c.energized || c.siprotec50bf,
        ar_active: false,
        bf_trip: c.siprotec50bf,
        lockout_86: c.siprotecTrip || c.siprotec50bf,
      };
      const fallbackReason = c.siprotec50bf
        ? '50BF BREAKER FAILURE GOOSE TRIP'
        : c.siprotecTrip
        ? '21 ZONE 1 TRIP · 86 LOCKOUT'
        : c.energized
        ? 'IEC 61850 GOOSE ONLINE'
        : 'BAY DE-ENERGIZED';

      const cbClosed = c.breakerStatus === 'CLOSED';
      handle.update(dt, {
        energized: c.energized,
        faulted: c.faultArcActive,
        v_pu: c.energized ? 1.01 : 0,
        frequency_hz: c.energized ? c.frequencyHz : 0,
        loading_pct: c.energized ? c.loadingPct : 0,
        tap: c.tap,
        status: c.breakerStatus,
        is_closed: cbClosed,
        earthing_switch_closed:
          liveIed && liveIedCb ? liveIedCb.earthing_switch_closed : c.earthingClosed,
        stuck_breaker: c.stuckBreaker,
        shunt_enabled: c.shuntEnabled && c.energized,
        p_from_mw: c.energized ? c.flowDirection * (c.loadingPct * 1.1) : 0,
        showPulses: this.showFlowPulses,
        ied_id: liveIed ? liveIed.ied_id : 'IED_L45',
        model: liveIed ? liveIed.model : '7SA87',
        bay_name: liveIed ? liveIed.bay_name : 'BAY L4-5 DISTANCE 21',
        leds: liveIed ? liveIed.leds : fallbackLeds,
        last_trip_reason: liveIed ? liveIed.last_trip_reason : fallbackReason,
        control_authority: liveIed ? liveIed.control_authority : 'REMOTE',
        operating_mode: liveIed ? liveIed.operating_mode : 'ON',
        active_setting_group: liveIed ? liveIed.active_setting_group : 'A',
        breaker_status: liveIedCb ? liveIedCb.status : c.breakerStatus,
        led_test_active: Boolean(
          c.showcaseLedTest || (liveIed && this.ledTestIedId === liveIed.ied_id)
        ),
      });
    }

    if (this.showcaseFaultArc) {
      this.showcaseFaultArc.setActive(c.faultArcActive);
      if (c.faultArcActive) {
        this.showcaseFaultArc.update(dt, { active: true, intensity: 1.25 });
      }
    }
  }

  /* ============================================================================
   * 2D Projected Labels & Showcase Part Callout Pins
   * ============================================================================ */

  private emitMarkerList(): void {
    if (!this.show3DLabels) {
      this.callbacks.onMarkersListChange?.([]);
      return;
    }
    const list =
      this.mode === 'showcase'
        ? this.showcaseMarkers.map((m) => m.meta)
        : this.yardMarkers.map((m) => m.meta);
    this.callbacks.onMarkersListChange?.(list);
  }

  private projectActiveMarkers(): void {
    if (!this.show3DLabels || !this.callbacks.onMarkersProject || !this.renderer) return;

    const anchors = this.mode === 'showcase' ? this.showcaseMarkers : this.yardMarkers;
    if (anchors.length === 0) return;

    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    if (width <= 0 || height <= 0) return;

    const results: ProjectedMarkerPos[] = [];
    for (const a of anchors) {
      this.projVec.copy(a.worldPos).project(this.camera);
      const inFront = this.projVec.z >= -1 && this.projVec.z <= 1;
      const sx = (this.projVec.x * 0.5 + 0.5) * width;
      const sy = (-this.projVec.y * 0.5 + 0.5) * height;
      const inBounds = inFront && sx >= -40 && sx <= width + 40 && sy >= -20 && sy <= height + 20;
      results.push({ id: a.id, x: sx, y: sy, visible: inBounds });
    }

    // Light vertical de-overlap pass for showcase callout pins so pills never collide
    if (this.mode === 'showcase') {
      const visiblePins = results.filter((r) => r.visible).sort((a, b) => a.y - b.y);
      const minDx = 148;
      const minDy = 34;
      for (let i = 1; i < visiblePins.length; i++) {
        for (let j = 0; j < i; j++) {
          const prev = visiblePins[j];
          const curr = visiblePins[i];
          if (Math.abs(curr.x - prev.x) < minDx && curr.y - prev.y < minDy) {
            curr.y = prev.y + minDy;
          }
        }
      }
    }

    this.callbacks.onMarkersProject(results);
  }

  /* ============================================================================
   * Raycaster Hover, Click & Double-Click
   * ============================================================================ */

  private raycastPointer(clientX: number, clientY: number): PickTarget | null {
    if (this.mode !== 'yard' || !this.renderer || this.yardReg.interactiveRoots.length === 0) {
      return null;
    }
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObjects(this.yardReg.interactiveRoots, true);
    for (const hit of hits) {
      const target = this.extractPickTarget(hit.object);
      if (target) return target;
    }
    return null;
  }

  private extractPickTarget(obj: THREE.Object3D | null): PickTarget | null {
    let cur: THREE.Object3D | null = obj;
    while (cur) {
      if (cur.userData && cur.userData.pickTarget) {
        return cur.userData.pickTarget as PickTarget;
      }
      cur = cur.parent;
    }
    return null;
  }

  private handlePointerMove(e: PointerEvent): void {
    if (this.mode !== 'yard' || !this.renderer) return;
    if (this.isPointerDown) return;

    const pick = this.raycastPointer(e.clientX, e.clientY);
    const rect = this.renderer.domElement.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const relY = e.clientY - rect.top;

    this.renderer.domElement.style.cursor = pick ? 'pointer' : 'grab';

    const nextKey = pick ? `${pick.type}:${pick.id}` : '';
    if (nextKey !== this.lastHoverKey) {
      this.lastHoverKey = nextKey;
      this.hoveredPick = pick;
      this.refreshHighlights();
    }

    if (pick) {
      const details = this.describePick(pick);
      this.callbacks.onHoverChange?.({
        x: relX,
        y: relY,
        pick,
        subtitle: details.subtitle,
        badge: details.badge,
        accent: details.accent,
      });
    } else {
      this.callbacks.onHoverChange?.(null);
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.isPointerDown = true;
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    if (this.renderer && !this.hoveredPick) {
      this.renderer.domElement.style.cursor = 'grabbing';
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (e.button !== 0) return;
    this.isPointerDown = false;
    if (this.renderer) {
      this.renderer.domElement.style.cursor = this.hoveredPick ? 'pointer' : 'grab';
    }

    const moved = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y
    );
    if (moved > 6 || this.mode !== 'yard') return;

    const pick = this.raycastPointer(e.clientX, e.clientY);
    if (!pick) return;

    if (pick.type === 'ied') {
      this.callbacks.onSelectIed?.(pick.id);
    } else {
      this.callbacks.onSelectIed?.(null);
    }

    const sel = this.mapPickToSelection(pick);
    if (sel) {
      this.callbacks.onSelect?.(sel);
    }
  }

  private handleDoubleClick(e: MouseEvent): void {
    if (this.mode !== 'yard') return;
    const pick = this.raycastPointer(e.clientX, e.clientY);
    if (pick && pick.type === 'breaker') {
      this.callbacks.onQuickToggleBreaker?.(pick.id);
    } else if (pick && pick.type === 'ied') {
      this.callbacks.onSelectIed?.(pick.id);
      this.callbacks.onOpenIed?.(pick.id);
    }
  }

  private handlePointerLeave(): void {
    this.isPointerDown = false;
    this.clearHover();
  }

  private clearHover(): void {
    if (this.hoveredPick || this.lastHoverKey) {
      this.hoveredPick = null;
      this.lastHoverKey = '';
      this.refreshHighlights();
    }
    this.callbacks.onHoverChange?.(null);
  }

  private mapPickToSelection(pick: PickTarget): SelectionTarget | null {
    if (pick.type === 'bus' || pick.type === 'branch' || pick.type === 'breaker') {
      return { type: pick.type, id: pick.id };
    }
    if (pick.type === 'ied') {
      const ied = this.iedMap.get(pick.id);
      if (ied) {
        if (ied.breaker_id) return { type: 'breaker', id: ied.breaker_id };
        return {
          type: ied.protected_element_type === 'bus' ? 'bus' : 'branch',
          id: ied.protected_element_id,
        };
      }
    }
    return null;
  }

  private describePick(pick: PickTarget): { subtitle: string; badge: string; accent: string } {
    if (pick.type === 'bus') {
      const id = Number(pick.id);
      const bus = this.busMap.get(id);
      const res = this.busResMap.get(id);
      const vStr = res?.energized ? `${res.v_pu.toFixed(4)} pu (${res.v_kv.toFixed(1)} kV)` : 'DE-ENERGIZED';
      const pStr =
        res && res.p_load_mw > 0.01
          ? ` · Load ${res.p_load_mw.toFixed(1)} MW`
          : res && Math.abs(res.p_gen_mw) > 0.01
          ? ` · Gen ${res.p_gen_mw.toFixed(1)} MW`
          : '';
      return {
        subtitle: `${vStr}${pStr}`,
        badge: bus?.bus_type ?? 'BUS',
        accent: !res?.energized ? '#94A3B8' : res.v_pu < 0.95 ? '#F59E0B' : '#38BDF8',
      };
    }

    if (pick.type === 'branch') {
      const res = this.branchResMap.get(pick.id);
      const br = this.branchMap.get(pick.id);
      const sub = res?.energized
        ? `P = ${res.p_from_mw.toFixed(2)} MW · ${res.loading_pct.toFixed(1)}% load`
        : 'OPEN / DE-ENERGIZED';
      return {
        subtitle: sub,
        badge: br?.is_transformer ? 'TX' : br?.is_tie_switch ? 'FLISR TIE' : 'LINE',
        accent: this.faultByBranch.has(pick.id)
          ? '#EF4444'
          : br?.is_tie_switch && res?.energized
          ? '#A855F7'
          : '#38BDF8',
      };
    }

    if (pick.type === 'breaker') {
      const cb = this.breakerMap.get(pick.id);
      const status = cb?.status ?? 'UNKNOWN';
      const extra = cb?.earthing_switch_closed
        ? ' · EARTHED (CILO)'
        : cb?.stuck_breaker
        ? ' · 50BF STUCK'
        : ' · Dbl-click to toggle';
      return {
        subtitle: `${cb?.rated_kv ?? 220} kV / ${cb?.rated_ka ?? 40} kA${extra}`,
        badge: status,
        accent:
          status === 'CLOSED'
            ? '#22C55E'
            : status === 'LOCKOUT' || status === 'TRIPPED'
            ? '#EF4444'
            : '#F59E0B',
      };
    }

    if (pick.type === 'ied') {
      const ied = this.iedMap.get(pick.id);
      const tripped = Boolean(ied?.leds?.trip || ied?.leds?.lockout_86);
      return {
        subtitle: `${ied?.model ?? '5'} · ${ied?.control_authority ?? 'REMOTE'} · SG ${ied?.active_setting_group ?? 'A'} · ${ied?.operating_mode ?? 'ON'} · Click: Inspect · Dbl-Click: Operate HMI`,
        badge: `SIPROTEC ${ied?.model ?? '5'}`,
        accent: tripped ? '#EF4444' : ied?.control_authority === 'LOCAL' ? '#F59E0B' : '#22C55E',
      };
    }

    return { subtitle: 'Substation Equipment', badge: '3D', accent: '#38BDF8' };
  }

  private refreshHighlights(): void {
    const sel = this.selection;
    const hov = this.hoveredPick;

    const isBusSel = (id: number) => sel?.type === 'bus' && sel.id === String(id);
    const isBusHov = (id: number) => hov?.type === 'bus' && hov.id === String(id);
    const isBrSel = (id: string) => sel?.type === 'branch' && sel.id === id;
    const isBrHov = (id: string) => hov?.type === 'branch' && hov.id === id;
    const isCbSel = (id: string) => sel?.type === 'breaker' && sel.id === id;
    const isCbHov = (id: string) => hov?.type === 'breaker' && hov.id === id;

    for (const [id, h] of this.yardReg.generators) h.setHighlighted(isBusSel(id), isBusHov(id));
    for (const [id, h] of this.yardReg.busbars) h.setHighlighted(isBusSel(id), isBusHov(id));
    for (const [id, h] of this.yardReg.capacitors) h.setHighlighted(isBusSel(id), isBusHov(id));
    for (const [id, h] of this.yardReg.loads) h.setHighlighted(isBusSel(id), isBusHov(id));

    for (const [id, h] of this.yardReg.transformers) h.setHighlighted(isBrSel(id), isBrHov(id));
    for (const [id, segs] of this.yardReg.lines) {
      if (id.startsWith('__')) continue;
      for (const s of segs) s.setHighlighted(isBrSel(id), isBrHov(id));
    }
    for (const item of this.yardReg.ctvts) {
      item.handle.setHighlighted(isBrSel(item.branchId), isBrHov(item.branchId));
    }

    for (const [id, h] of this.yardReg.breakers) h.setHighlighted(isCbSel(id), isCbHov(id));

    for (const [iedId, h] of this.yardReg.siprotecs) {
      const ied = this.iedMap.get(iedId);
      const selectedViaBreaker = Boolean(ied && sel?.type === 'breaker' && sel.id === ied.breaker_id);
      const hovered = hov?.type === 'ied' && hov.id === iedId;
      h.setHighlighted(selectedViaBreaker, hovered);
    }
  }

  /* ============================================================================
   * Camera Helpers & Resize
   * ============================================================================ */

  private resolveFocusTarget(): THREE.Vector3 | null {
    if (this.selection) {
      if (this.selection.type === 'bus') {
        return this.yardReg.busWorldPos.get(Number(this.selection.id)) ?? null;
      }
      if (this.selection.type === 'branch') {
        return this.yardReg.branchWorldPos.get(this.selection.id) ?? null;
      }
      if (this.selection.type === 'breaker') {
        return this.yardReg.breakerWorldPos.get(this.selection.id) ?? null;
      }
    }
    // Fallback to active fault location if present
    const firstFault = this.latestState?.active_faults[0];
    if (firstFault) {
      return this.computeFaultWorldPos(firstFault);
    }
    return null;
  }

  private startCameraTween(endPos: THREE.Vector3, endTarget: THREE.Vector3, instant: boolean): void {
    if (!this.controls) return;
    if (instant) {
      this.cameraTween = null;
      this.camera.position.copy(endPos);
      this.controls.target.copy(endTarget);
      this.controls.update();
      return;
    }
    this.cameraTween = {
      startPos: this.camera.position.clone(),
      endPos: endPos.clone(),
      startTarget: this.controls.target.clone(),
      endTarget: endTarget.clone(),
      elapsed: 0,
      duration: 0.65,
    };
  }

  private handleResize(): void {
    if (!this.renderer) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
  }
}
