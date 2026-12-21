export type FaultType = '3PH' | 'SLG' | 'LL' | 'LLG';
export type LoadClass = 'mixed' | 'industrial' | 'residential' | 'commercial';
export type LoadProfileType = 'mixed' | 'residential' | 'industrial' | 'commercial';
export type ZipPreset =
  | 'constant_pq'
  | 'residential'
  | 'industrial'
  | 'commercial'
  | 'constant_z'
  | 'mixed'
  | 'per_bus';

export interface BusInfo {
  bus_id: number;
  name: string;
  bus_type: 'SLACK' | 'PV' | 'PQ';
  v_base_kv: number;
  p_load_mw: number;
  q_load_mvar: number;
  base_p_load_mw: number;
  base_q_load_mvar: number;
  v_set_pu: number;
  v_min_pu: number;
  v_max_pu: number;
  x: number;
  y: number;
  zone: string;
  load_class: LoadClass;
  shunt_rated_mvar: number;
  shunt_enabled: boolean;
}

export interface GeneratorInfo {
  gen_id: string;
  bus_id: number;
  name: string;
  p_gen_mw: number;
  q_gen_mvar: number;
  s_rated_mva: number;
}

export interface BranchInfo {
  branch_id: string;
  name: string;
  from_bus: number;
  to_bus: number;
  r_pu: number;
  x_pu: number;
  b_pu: number;
  tap: number;
  is_transformer: boolean;
  is_tie_switch: boolean;
  rated_mva: number;
  uk_pct: number;
  vector_group: string;
  oltc: boolean;
  length_km: number;
  in_service: boolean;
}

export interface BreakerInfo {
  breaker_id: string;
  name: string;
  branch_id: string | null;
  bus_id: number | null;
  is_load_feeder: boolean;
  is_tie_switch: boolean;
  status: 'CLOSED' | 'OPEN' | 'TRIPPED' | 'LOCKOUT';
  is_closed: boolean;
  earthing_switch_closed: boolean;
  stuck_breaker: boolean;
  rated_kv: number;
  rated_ka: number;
}

export interface NetworkTopology {
  network_id: 'ieee9_iec' | 'ieee33_iec';
  name: string;
  description: string;
  s_base_mva: number;
  frequency_hz: number;
  canvas_width: number;
  canvas_height: number;
  buses: BusInfo[];
  generators: GeneratorInfo[];
  branches: BranchInfo[];
  breakers: BreakerInfo[];
}

export interface BusResult {
  bus_id: number;
  name: string;
  bus_type: string;
  v_base_kv: number;
  energized: boolean;
  v_pu: number;
  v_kv: number;
  angle_deg: number;
  p_gen_mw: number;
  q_gen_mvar: number;
  p_load_mw: number;
  q_load_mvar: number;
  q_limit_hit: string;
  power_factor: number;
  shunt_q_mvar: number;
  load_class: string;
}

export interface BranchResult {
  branch_id: string;
  name: string;
  from_bus: number;
  to_bus: number;
  is_closed: boolean;
  energized: boolean;
  is_transformer: boolean;
  is_tie_switch: boolean;
  tap: number;
  p_from_mw: number;
  q_from_mvar: number;
  p_to_mw: number;
  q_to_mvar: number;
  p_loss_mw: number;
  q_loss_mvar: number;
  i_from_ka: number;
  s_from_mva: number;
  loading_pct: number;
}

export interface PowerFlowResult {
  algorithm: string;
  algorithm_label: string;
  converged: boolean;
  iterations: number;
  solve_time_ms: number;
  max_mismatch: number;
  zip_preset: string;
  iteration_history: Array<{ iter: number; max_mismatch: number; damping_mu?: number }>;
  buses: BusResult[];
  branches: BranchResult[];
  total_gen_mw: number;
  total_gen_mvar: number;
  total_load_mw: number;
  total_load_mvar: number;
  total_loss_mw: number;
  total_loss_mvar: number;
  min_v_pu: number;
  max_v_pu: number;
  energized_bus_count: number;
  total_bus_count: number;
  message: string;
  oltc_taps: Record<string, number>;
}

export type SettingGroupId = 'A' | 'B' | 'C' | 'D';
export type ControlAuthority = 'REMOTE' | 'LOCAL';
export type IedOperatingMode = 'ON' | 'TEST' | 'BLOCKED';

export interface IedFaultRecord {
  id: string;
  record_no: number;
  timestamp: string;
  time_short: string;
  ansi_function: string;
  fault_type: string;
  fault_current_ka: number;
  trip_time_ms: number;
  distance_pct: number;
  mode: 'LIVE' | 'TEST' | string;
  detail: string;
}

export interface IedBinaryIo {
  bi_cb_closed: boolean;
  bi_cb_open: boolean;
  bi_earth_closed: boolean;
  bi_ext_trip: boolean;
  bo_trip_coil: boolean;
  bo_close_coil: boolean;
  bo_alarm: boolean;
  bo_50bf: boolean;
}

export interface SiprotecIED {
  ied_id: string;
  model: '7SA87' | '7SL87' | '7UT85' | '7SJ85';
  role: string;
  bay_name: string;
  protected_element_id: string;
  protected_element_type: 'branch' | 'bus';
  breaker_id: string;
  ip_address: string;
  goose_mac: string;
  goose_appid: string;
  ct_ratio: string;
  vt_ratio: string;
  functions: string[];
  logical_nodes: string[];
  settings: Record<string, number | string | boolean>;
  leds: Record<string, boolean>;
  last_trip_reason: string;
  last_trip_time_s: number;
  trip_count: number;
  order_code?: string;
  firmware?: string;
  control_authority?: ControlAuthority;
  operating_mode?: IedOperatingMode;
  active_setting_group?: SettingGroupId;
  setting_groups?: Record<SettingGroupId, Record<string, number | string | boolean>>;
  function_states?: Record<string, boolean>;
  fault_records?: IedFaultRecord[];
  binary_io?: IedBinaryIo;
  goose_tx_count?: number;
  goose_rx_count?: number;
}

export type IedCommandType =
  | 'SET_AUTHORITY'
  | 'SET_MODE'
  | 'SWITCH_GROUP'
  | 'TOGGLE_FUNCTION'
  | 'RESET_LEDS'
  | 'RESET_86'
  | 'LED_TEST'
  | 'LOCAL_BREAKER'
  | 'MANUAL_TRIP_TEST'
  | 'TOGGLE_EARTHING';

export interface IedCommandResponse {
  ok: boolean;
  message: string;
  ied_id?: string;
  command?: IedCommandType | string;
  state?: ScadaState;
  [key: string]: unknown;
}

export interface IedPhasor {
  mag: number;
  angle_deg: number;
}

export interface SiprotecTelemetry {
  ied_id: string;
  model?: string;
  bay_name?: string;
  ct_ratio?: string;
  vt_ratio?: string;
  frequency_hz?: number;
  primary: {
    ia_a: number;
    ib_a: number;
    ic_a: number;
    in_a: number;
    va_kv: number;
    vb_kv: number;
    vc_kv: number;
    vab_kv: number;
    vbc_kv: number;
    vca_kv: number;
    p_mw: number;
    q_mvar: number;
    s_mva: number;
    pf: number;
  };
  secondary: {
    ia_a: number;
    ib_a: number;
    ic_a: number;
    in_a: number;
    va_v: number;
    vb_v: number;
    vc_v: number;
    vab_v: number;
    vbc_v: number;
    vca_v: number;
  };
  phasors: {
    va: IedPhasor;
    vb: IedPhasor;
    vc: IedPhasor;
    ia: IedPhasor;
    ib: IedPhasor;
    ic: IedPhasor;
  };
  symmetrical: {
    v1_kv: number;
    v2_kv: number;
    v0_kv: number;
    i1_a: number;
    i2_a: number;
    i0_a: number;
  };
  protection_meas: {
    z_ohm: number;
    r_ohm: number;
    x_ohm: number;
    z_angle_deg: number;
    i_diff_pu: number;
    i_stab_pu: number;
  };
  breaker_id: string;
  breaker_status: 'CLOSED' | 'OPEN' | 'TRIPPED' | 'LOCKOUT' | string;
  earthing_switch_closed: boolean;
  stuck_breaker: boolean;
  cilo_ena_cls: boolean;
  cilo_reason: string;
  synchrocheck: SynchrocheckResult | null;
}

export interface IedInjectTestPayload {
  test_current_a: number;
  fault_type: FaultType;
  distance_pct: number;
  apply_to_grid: boolean;
}

export interface IedInjectTestResponse {
  ok: boolean;
  message: string;
  ied_id?: string;
  pickup: boolean;
  tripped: boolean;
  blocked: boolean;
  operated_function: string;
  trip_time_ms: number;
  fault_current_ka?: number;
  mode: IedOperatingMode | string;
  record?: IedFaultRecord | null;
  state?: ScadaState;
}

export interface CfcBlock {
  id: string;
  title: string;
  standard: string;
  output_name: string;
  output_value: boolean;
  inputs: Array<{ label: string; value: boolean }>;
  formula: string;
}

export interface AlarmItem {
  id: string;
  timestamp: string;
  time_short: string;
  source: string;
  severity: 'CRITICAL' | 'WARNING' | 'INFO';
  message: string;
  acked: boolean;
}

export interface SoeEntry {
  id: string;
  timestamp: string;
  time_short: string;
  source: string;
  severity: string;
  message: string;
  detail: string;
}

export interface ActiveFault {
  id: string;
  timestamp: string;
  target_type: 'bus' | 'branch';
  target_id: string;
  fault_type: FaultType | string;
  distance_pct: number;
  rf_ohm: number;
  permanent: boolean;
  fault_current_ka: number;
}

export interface SboPendingState {
  breaker_id: string;
  action: 'OPEN' | 'CLOSE';
  bypass_sync: boolean;
  selected_at: string;
  expires_at: string;
  remaining_s: number;
}

export interface ScadaState {
  timestamp: string;
  network: NetworkTopology;
  algorithm: 'nr' | 'mnr' | 'fdlf' | 'bfs';
  zip_preset: ZipPreset | string;
  zip_presets: Record<string, { name: string; label: string; z: number; i: number; p: number }>;
  profile_name: string;
  load_profiles: Record<string, number[]>;
  hour: number;
  load_scale: number;
  playing: boolean;
  frequency_hz: number;
  power_flow: PowerFlowResult | null;
  ieds: SiprotecIED[];
  cfc: { network_id: string; blocks: CfcBlock[] };
  active_faults: ActiveFault[];
  alarms: AlarmItem[];
  unacked_alarm_count: number;
  soe_log: SoeEntry[];
  trends: Array<Record<string, number | string>>;
  protocol_summary: {
    goose_count: number;
    mms_count: number;
    modbus_running: boolean;
    modbus_port: number;
  };
  scl_files: string[];
  sbo_pending: SboPendingState | null;
  has_comtrade: boolean;
}

export interface SelectionTarget {
  type: 'bus' | 'branch' | 'breaker';
  id: string;
}

export interface CompareResponse {
  network_id: string;
  zip_preset: string;
  summary: Array<{
    algorithm: string;
    label: string;
    converged: boolean;
    iterations: number;
    solve_time_ms: number;
    max_mismatch: number;
    total_loss_mw: number;
    min_v_pu: number;
    max_v_pu: number;
    message: string;
  }>;
  details: Record<string, PowerFlowResult>;
}

// --- Batch A: Advanced Power Flow & Grid Analysis ---

export interface N1ContingencyCase {
  branch_id: string;
  branch_name: string;
  converged: boolean;
  islanded_buses: number[];
  min_v_pu: number;
  max_v_pu: number;
  max_loading_pct: number;
  voltage_violations: string[];
  thermal_violations: string[];
  severity: 'CRITICAL' | 'WARNING' | 'OK';
}

export interface N1ContingencyResponse {
  network_id: string;
  total_tested: number;
  critical_count: number;
  warning_count: number;
  worst_case: N1ContingencyCase | null;
  cases: N1ContingencyCase[];
}

export interface QstsHourlyPoint {
  hour: number;
  label: string;
  multiplier: number;
  total_gen_mw: number;
  total_load_mw: number;
  total_loss_mw: number;
  min_v_pu: number;
  max_v_pu: number;
  caps_active: number;
}

export interface QstsResponse {
  network_id: string;
  profile_name: string;
  zip_preset: string;
  auto_cap_control: boolean;
  total_energy_mwh: number;
  total_loss_mwh: number;
  loss_pct: number;
  peak_load_mw: number;
  peak_hour: number;
  min_v_pu: number;
  worst_v_hour: number;
  cap_switch_events: number;
  hourly: QstsHourlyPoint[];
}

export interface PvCurvePoint {
  lambda_val: number;
  total_load_mw: number;
  v_target_pu: number;
  min_v_pu: number;
}

export interface PvCurveResponse {
  network_id: string;
  target_bus_id: number;
  base_load_mw: number;
  max_load_mw: number;
  lambda_max: number;
  stability_margin_mw: number;
  stability_margin_pct: number;
  points: PvCurvePoint[];
}

export interface ReconfigurationResult {
  applicable: boolean;
  base_loss_mw?: number;
  opt_loss_mw?: number;
  loss_reduction_pct?: number;
  base_min_v_pu?: number;
  opt_min_v_pu?: number;
  open_branches?: string[];
  close_ties?: string[];
  message: string;
}

export interface ReconfigureResponse {
  reconfiguration: ReconfigurationResult;
  applied: boolean;
  state: ScadaState;
}

export interface BenchmarkRow {
  metric: string;
  unit: string;
  reference: number;
  computed: number;
  abs_error: number;
  pct_error: number;
  status: 'PASS' | 'FAIL';
}

export interface BenchmarkResponse {
  network_id: string;
  reference_source: string;
  all_passed: boolean;
  max_pct_error: number;
  rows: BenchmarkRow[];
}

export interface BusConfigPayload {
  bus_id: number;
  load_class?: LoadClass;
  shunt_enabled?: boolean;
  shunt_rated_mvar?: number;
}

// --- Batch B: IEC Design, Conductors, R-X Distance & 87 Differential ---

export interface Iec60909Row {
  bus_id: number;
  name: string;
  v_base_kv: number;
  energized: boolean;
  ik3_ka: number;
  ip_ka: number;
  ib_ka: number;
  ith_ka: number;
  sk_mva: number;
  ik1_ka: number;
  ik2_ka: number;
  ik2e_ka: number;
  rx_ratio: number;
  kappa: number;
  m_factor: number;
  n_factor: number;
  tk_s: number;
  z1_pu: number;
}

export interface Iec60287Row {
  branch_id: string;
  name: string;
  nominal_kv: number;
  length_km: number;
  conductor_spec: string;
  material: string;
  k_factor: number;
  selected_s_mm2: number;
  s_min_mm2: number;
  iz_a: number;
  i_load_a: number;
  loading_pct: number;
  ith_ka: number;
  tk_s: number;
  voltage_drop_pct: number;
  ampacity_ok: boolean;
  thermal_sc_ok: boolean;
  status: 'PASS' | 'FAIL';
}

export interface Iec60255TccPathOption {
  id: string;
  label: string;
  ied_ids: string[];
}

export interface Iec60255TccReport {
  active_path: string;
  active_path_label: string;
  available_paths: Iec60255TccPathOption[];
  ik_max_a: number;
  ik_min_a: number;
  series: Array<{
    key: string;
    ied_id?: string;
    label: string;
    pickup_a: number;
    tms: number;
    curve: string;
    color: string;
  }>;
  points: Array<Record<string, number | null>>;
  cti_test_current_a: number;
  cti_seconds: number;
  cti_status: string;
}

export interface IecDesignReport {
  network_id: string;
  sc_mode: string;
  c_factor: number;
  tk_s: number;
  iec_60038: Array<{
    bus_id: number;
    name: string;
    v_base_kv: number;
    v_pu: number;
    v_kv: number;
    min_limit_pu: number;
    max_limit_pu: number;
    deviation_pct: number;
    status: string;
  }>;
  iec_60909: Iec60909Row[];
  iec_60287: Iec60287Row[];
  iec_60076: Array<{
    transformer_id: string;
    name: string;
    rated_mva: number;
    lv_kv: number;
    hv_kv: number;
    uk_pct: number;
    vector_group: string;
    cooling: string;
    tap: number;
    oltc: boolean;
    loading_mva: number;
    loading_pct: number;
    status: string;
  }>;
  iec_62271: Array<{
    breaker_id: string;
    name: string;
    bus_id: number;
    rated_kv: number;
    ik3_ka: number;
    ip_ka: number;
    recommended_isc_ka: number;
    selected_isc_ka: number;
    rated_making_ka: number;
    margin_pct: number;
    status: string;
  }>;
  iec_61869: Array<{
    element_id: string;
    name: string;
    nominal_kv: number;
    i_nominal_a: number;
    i_load_a: number;
    ct_ratio: string;
    ct_class_prot: string;
    ct_class_meas: string;
    vt_ratio: string;
    vt_class: string;
  }>;
  iec_60255_tcc: Iec60255TccReport;
}

export interface RxZone {
  zone: string | number;
  reach_pct: number;
  reach_ohm: number;
  time_s: number;
  center_r: number;
  center_x: number;
  radius_ohm: number;
  color: string;
  polygon: Array<{ r: number; x: number }>;
}

export interface RxFaultPoint {
  r_ohm: number;
  x_ohm: number;
  z_mag_ohm: number;
  distance_pct: number;
  rf_ohm: number;
  fault_type: string;
  fault_current_ka: number;
  zone_hit: string;
}

export interface RxDiagramResponse {
  applicable: boolean;
  ied_id: string;
  model: string;
  bay_name: string;
  branch_id: string;
  branch_name: string;
  v_base_kv: number;
  z_base_ohm: number;
  line_impedance: {
    r_ohm: number;
    x_ohm: number;
    z_mag_ohm: number;
    angle_deg: number;
  };
  zones: RxZone[];
  fault_point: RxFaultPoint | null;
  available_distance_ieds: string[];
  message?: string;
}

export interface DiffCurvePoint {
  i_stab_pu: number;
  i_diff_trip_pu: number;
}

export interface DiffOperatingPoint {
  i_stab_pu: number;
  i_diff_pu: number;
  trip_threshold_pu: number;
  tripped: boolean;
  condition: string;
}

export interface DiffCharacteristicResponse {
  applicable: boolean;
  ied_id: string;
  model: string;
  bay_name: string;
  protected_element_id: string;
  function: string;
  pickup_pu: number;
  slope1: number;
  slope2: number;
  knee1_pu: number;
  knee2_pu: number;
  unrestrained_pu: number;
  curve: DiffCurvePoint[];
  operating_point: DiffOperatingPoint;
  message?: string;
}

// --- Batch C: SBOw, ANSI 25 Synchrocheck, COMTRADE, Scenarios ---

export interface CiloCheckResult {
  allowed: boolean;
  reason: string;
  logic_trace: Array<{ gate: string; signal: string; value: boolean }>;
}

export interface SynchrocheckResult {
  breaker_id: string;
  sync_ok: boolean;
  mode: 'LIVE_SYNC' | 'DEAD_LINE_LIVE_BUS' | 'DEAD_BUS_DEAD_LINE';
  delta_v_pct: number;
  delta_angle_deg: number;
  delta_f_hz: number;
  v_from_pu: number;
  v_to_pu: number;
  angle_from_deg: number;
  angle_to_deg: number;
  limits: {
    max_dv_pct: number;
    max_angle_deg: number;
    max_df_hz: number;
  };
  reason: string;
}

export interface SboBreakerPayload {
  breaker_id: string;
  action: 'OPEN' | 'CLOSE';
  phase: 'SELECT' | 'OPERATE' | 'CANCEL';
  bypass_sync?: boolean;
}

export interface SboBreakerResponse {
  ok: boolean;
  phase: 'SELECT' | 'OPERATE' | 'CANCEL';
  message: string;
  cilo: CiloCheckResult | null;
  synchrocheck: SynchrocheckResult | null;
  sbo_pending: SboPendingState | null;
  state: ScadaState;
}

export interface FaultInjectionPayload {
  target_type: 'bus' | 'branch';
  target_id: string;
  fault_type: FaultType;
  distance_pct: number;
  rf_ohm: number;
  permanent: boolean;
  enable_flisr: boolean;
}

export interface PottEvent {
  scheme: 'POTT' | '87L' | string;
  source_ied: string;
  remote_ied: string;
  branch_id: string;
  local_bus_id: number;
  remote_bus_id: number;
  goose_mac: string;
  goose_appid: string;
  signal: string;
  latency_ms: number;
  soe_message: string;
  detail: string;
}

export interface FaultInjectionResponse {
  summary: string[];
  fault: { fault_current_ka: number } & Record<string, unknown>;
  pott_events: PottEvent[];
  comtrade_available: boolean;
  state: ScadaState;
}

export interface ComtradeSample {
  t_ms: number;
  ia_ka: number;
  ib_ka: number;
  ic_ka: number;
  va_kv: number;
  vb_kv: number;
  vc_kv: number;
  trip: number;
  cb_closed: number;
}

export interface ComtradeUnavailable {
  available: false;
  message: string;
}

export interface ComtradeRecord {
  available: true;
  record_id: string;
  station_name: string;
  device_id: string;
  standard: string;
  network_id: string;
  target_type: string;
  target_id: string;
  fault_type: string;
  fault_current_ka: number;
  v_base_kv: number;
  frequency_hz: number;
  sample_rate_hz: number;
  total_samples: number;
  window_ms: number;
  fault_inception_ms: number;
  trip_time_ms: number;
  trip_timestamp_ms: number;
  breaker_clear_ms: number;
  actual_trip_time_s: number;
  timestamp: string;
  filename_base: string;
  samples: ComtradeSample[];
  cfg_text: string;
  dat_text: string;
}

export type ComtradeResponse = ComtradeUnavailable | ComtradeRecord;

export interface DemoScenario {
  id: string;
  name: string;
  short_label: string;
  network_id: 'ieee9_iec' | 'ieee33_iec';
  category: string;
  description: string;
  highlights: string[];
}

export interface ScenariosListResponse {
  scenarios: DemoScenario[];
}

export interface ScenarioRunResponse {
  ok: boolean;
  scenario_id: string;
  scenario: DemoScenario;
  summary: string[];
  message: string;
  details: Record<string, unknown>;
  state: ScadaState;
}

export type ViewId = 'scada' | 'twin3d' | 'powerflow' | 'iec' | 'siprotec' | 'iec61850' | 'alarms';
