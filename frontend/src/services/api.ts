import type {
  BenchmarkResponse,
  BusConfigPayload,
  CompareResponse,
  ComtradeResponse,
  DiffCharacteristicResponse,
  FaultInjectionPayload,
  FaultInjectionResponse,
  IecDesignReport,
  IedCommandResponse,
  IedCommandType,
  IedInjectTestPayload,
  IedInjectTestResponse,
  LoadProfileType,
  N1ContingencyResponse,
  PowerFlowResult,
  PvCurveResponse,
  QstsResponse,
  ReconfigureResponse,
  RxDiagramResponse,
  SboBreakerPayload,
  SboBreakerResponse,
  ScadaState,
  ScenarioRunResponse,
  ScenariosListResponse,
  SiprotecTelemetry,
  SynchrocheckResult,
} from '../types/scada';
import {
  demoCurrentNet,
  demoFileUrl,
  demoNetShort,
  demoRequest,
  demoText,
  subscribeDemoState,
} from './demoEngine';

/** Base path for API calls. Empty for the dev server root, '/IEC' on GitHub Pages, or VITE_API_BASE_URL. */
const API_BASE = (((import.meta.env.VITE_API_BASE_URL as string | undefined) ?? import.meta.env.BASE_URL) || '').replace(
  /\/+$/,
  ''
);

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

// --- Offline / static demo mode ----------------------------------------------
let demoMode = false;
const demoModeListeners = new Set<(v: boolean) => void>();

export function isDemoMode(): boolean {
  return demoMode;
}

export function subscribeDemoMode(cb: (v: boolean) => void): () => void {
  demoModeListeners.add(cb);
  if (demoMode) cb(true);
  return () => {
    demoModeListeners.delete(cb);
  };
}

function enableDemoMode(): void {
  if (demoMode) return;
  demoMode = true;
  for (const cb of demoModeListeners) cb(true);
}

function parseErrorDetail(text: string, status: number): string {
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed.detail === 'string') return parsed.detail;
  } catch {
    // not JSON
  }
  return text || `HTTP ${status}`;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const method = (options?.method ?? 'GET').toUpperCase();
  const body = typeof options?.body === 'string' ? JSON.parse(options.body) : undefined;
  if (!demoMode) {
    try {
      const res = await fetch(apiUrl(url), {
        headers: { 'Content-Type': 'application/json', ...(options?.headers ?? {}) },
        ...options,
      });
      const ct = res.headers.get('content-type') ?? '';
      if (res.ok && ct.includes('application/json')) {
        return (await res.json()) as T;
      }
      if (!ct.includes('application/json')) {
        // Static host (GitHub Pages) returned HTML/404 -> switch to demo data
        enableDemoMode();
      } else {
        throw new Error(parseErrorDetail(await res.text(), res.status));
      }
    } catch (e) {
      if (e instanceof TypeError) {
        // Network failure (no backend) -> switch to demo data
        enableDemoMode();
      } else {
        throw e;
      }
    }
  }
  return (await demoRequest(method, url, body)) as T;
}

async function requestText(url: string): Promise<string> {
  if (!demoMode) {
    try {
      const res = await fetch(apiUrl(url));
      const ct = res.headers.get('content-type') ?? '';
      if (res.ok && !ct.includes('text/html')) {
        return await res.text();
      }
      if (!ct.includes('application/json')) {
        enableDemoMode();
      } else {
        throw new Error(parseErrorDetail(await res.text(), res.status));
      }
    } catch (e) {
      if (e instanceof TypeError) {
        enableDemoMode();
      } else {
        throw e;
      }
    }
  }
  return await demoText(url);
}

export const api = {
  urls: {
    get comtradeCfg() {
      return demoMode ? demoFileUrl(`comtrade_${demoCurrentNet()}.cfg`) : apiUrl('/api/comtrade/download/cfg');
    },
    get comtradeDat() {
      return demoMode ? demoFileUrl(`comtrade_${demoCurrentNet()}.dat`) : apiUrl('/api/comtrade/download/dat');
    },
    get reportHtml() {
      return demoMode ? demoFileUrl(`report_${demoCurrentNet()}.html`) : apiUrl('/api/report/html');
    },
    get soeExport() {
      return demoMode ? demoFileUrl(`soe_${demoCurrentNet()}.csv`) : apiUrl('/api/scada/soe/export');
    },
    get scdDownload() {
      return demoMode ? demoFileUrl(`substation_${demoNetShort()}.scd`) : apiUrl('/api/iec61850/scd?download=true');
    },
    icdDownload: (model: string) =>
      demoMode
        ? demoFileUrl(`${model}.icd`)
        : apiUrl(`/api/iec61850/icd/${encodeURIComponent(model)}?download=true`),
    cidDownload: (ied_id: string) =>
      demoMode
        ? demoFileUrl(`cid/${ied_id}.cid`)
        : apiUrl(`/api/iec61850/cid/${encodeURIComponent(ied_id)}?download=true`),
  },

  getState: () => request<ScadaState>('/api/state'),
  selectNetwork: (network_id: 'ieee9_iec' | 'ieee33_iec') =>
    request<ScadaState>('/api/network/select', { method: 'POST', body: JSON.stringify({ network_id }) }),
  resetNetwork: () => request<ScadaState>('/api/network/reset', { method: 'POST' }),
  runPowerFlow: (body: {
    algorithm: string;
    zip_preset: string;
    enforce_q_limits: boolean;
    oltc_enabled: boolean;
  }) => request<PowerFlowResult>('/api/powerflow/run', { method: 'POST', body: JSON.stringify(body) }),
  comparePowerFlow: (zip_preset: string) =>
    request<CompareResponse>('/api/powerflow/compare', { method: 'POST', body: JSON.stringify({ zip_preset }) }),

  // Batch A: Advanced Grid Analysis & Bus Config
  runN1: (zip_preset: string = 'constant_pq') =>
    request<N1ContingencyResponse>('/api/analysis/n1', {
      method: 'POST',
      body: JSON.stringify({ zip_preset }),
    }),
  runQsts: (body?: { profile_name?: LoadProfileType; zip_preset?: string; auto_cap_control?: boolean }) =>
    request<QstsResponse>('/api/analysis/qsts', {
      method: 'POST',
      body: JSON.stringify({
        profile_name: body?.profile_name ?? 'mixed',
        zip_preset: body?.zip_preset ?? 'per_bus',
        auto_cap_control: body?.auto_cap_control ?? false,
      }),
    }),
  runPvCurve: (body?: { target_bus_id?: number | null; zip_preset?: string }) =>
    request<PvCurveResponse>('/api/analysis/pv-curve', {
      method: 'POST',
      body: JSON.stringify({
        target_bus_id: body?.target_bus_id ?? null,
        zip_preset: body?.zip_preset ?? 'constant_pq',
      }),
    }),
  runReconfigure: (apply: boolean = false) =>
    request<ReconfigureResponse>('/api/analysis/reconfigure', {
      method: 'POST',
      body: JSON.stringify({ apply }),
    }),
  getBenchmark: () => request<BenchmarkResponse>('/api/analysis/benchmark'),
  updateBusConfig: (body: BusConfigPayload) =>
    request<ScadaState>('/api/load/bus/config', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updatePlayback: (body: {
    playing?: boolean;
    hour?: number;
    profile?: string;
    load_scale?: number;
    zip_preset?: string;
  }) => request<ScadaState>('/api/simulation/playback', { method: 'POST', body: JSON.stringify(body) }),
  updateBusLoad: (bus_id: number, p_load_mw: number, q_load_mvar: number) =>
    request<ScadaState>('/api/load/bus', { method: 'POST', body: JSON.stringify({ bus_id, p_load_mw, q_load_mvar }) }),

  // Batch B: IEC Design, Conductors, 21 Distance R-X & 87 Differential
  getIecDesign: (mode: 'max' | 'min' = 'max', tk_s: number = 0.5, tcc_path?: string) => {
    const params = new URLSearchParams({ mode, tk_s: String(tk_s) });
    if (tcc_path) params.set('tcc_path', tcc_path);
    return request<IecDesignReport>(`/api/iec/design?${params.toString()}`);
  },
  getRxDiagram: (ied_id: string) =>
    request<RxDiagramResponse>(`/api/protection/rx/${encodeURIComponent(ied_id)}`),
  getDiffCharacteristic: (ied_id: string) =>
    request<DiffCharacteristicResponse>(`/api/protection/diff/${encodeURIComponent(ied_id)}`),

  // Batch C: SCADA SBOw, ANSI 25 Synchrocheck, COMTRADE, Scenarios & Report
  getSynchrocheck: (breaker_id: string) =>
    request<SynchrocheckResult>(`/api/scada/synchrocheck/${encodeURIComponent(breaker_id)}`),
  operateBreaker: (breaker_id: string, action: string) =>
    request<{ ok: boolean; message: string; state?: ScadaState }>('/api/scada/breaker', {
      method: 'POST',
      body: JSON.stringify({ breaker_id, action }),
    }),
  sboBreaker: (payload: SboBreakerPayload) =>
    request<SboBreakerResponse>('/api/scada/breaker/sbo', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  injectFault: (body: FaultInjectionPayload) =>
    request<FaultInjectionResponse>('/api/scada/fault', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  clearFaults: () => request<ScadaState>('/api/scada/fault/clear', { method: 'POST' }),
  ackAlarms: (alarm_id: string | null = null) =>
    request('/api/scada/alarms/ack', { method: 'POST', body: JSON.stringify({ alarm_id }) }),
  getComtradeLatest: (demo: boolean = false) =>
    request<ComtradeResponse>(demo ? '/api/comtrade/latest?demo=true' : '/api/comtrade/latest'),
  getScenarios: () => request<ScenariosListResponse>('/api/scenarios'),
  runScenario: (scenario_id: string) =>
    request<ScenarioRunResponse>('/api/scenarios/run', {
      method: 'POST',
      body: JSON.stringify({ scenario_id }),
    }),

  updateIedSettings: (ied_id: string, settings: Record<string, number | string | boolean>) =>
    request(`/api/siprotec/ieds/${encodeURIComponent(ied_id)}/settings`, {
      method: 'PUT',
      body: JSON.stringify({ settings }),
    }),
  getIedTelemetry: (ied_id: string) =>
    request<SiprotecTelemetry>(`/api/siprotec/ieds/${encodeURIComponent(ied_id)}/telemetry`),
  sendIedCommand: (
    ied_id: string,
    command: IedCommandType,
    params: Record<string, unknown> = {}
  ) =>
    request<IedCommandResponse>(`/api/siprotec/ieds/${encodeURIComponent(ied_id)}/command`, {
      method: 'POST',
      body: JSON.stringify({ command, params }),
    }),
  injectIedTest: (ied_id: string, body: IedInjectTestPayload) =>
    request<IedInjectTestResponse>(`/api/siprotec/ieds/${encodeURIComponent(ied_id)}/inject-test`, {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getIec61850Messages: () =>
    request<{
      goose: Array<Record<string, string | number>>;
      mms: Array<Record<string, string | number>>;
      goose_count: number;
      mms_count: number;
    }>('/api/iec61850/messages?limit=80'),
  getScdXml: (): Promise<string> => requestText('/api/iec61850/scd'),
  getIcdXml: (model: string): Promise<string> =>
    requestText(`/api/iec61850/icd/${encodeURIComponent(model)}`),
  getCidXml: (ied_id: string): Promise<string> =>
    requestText(`/api/iec61850/cid/${encodeURIComponent(ied_id)}`),
  getModbusRegisters: () =>
    request<{
      host: string;
      port: number;
      running: boolean;
      supported_fc: string[];
      holding_registers: Array<{ address: number; name: string; raw: number; scaled: string; scale: number }>;
      coils: Array<{ address: number; breaker_id: string; name: string; value: boolean; status: string }>;
    }>('/api/modbus/registers'),
};

export function connectScadaWs(
  onState: (state: ScadaState) => void,
  onStatus: (connected: boolean) => void
): () => void {
  let ws: WebSocket | null = null;
  let timer: number | null = null;
  let closed = false;
  let demoUnsub: (() => void) | null = null;

  const enterDemo = () => {
    onStatus(false);
    if (!demoUnsub && !closed) {
      demoUnsub = subscribeDemoState(onState);
    }
  };

  const open = () => {
    if (closed) return;
    if (demoMode) {
      enterDemo();
      return;
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const basePath = API_BASE.startsWith('http') ? new URL(API_BASE).pathname.replace(/\/+$/, '') : API_BASE;
    const url = `${proto}//${window.location.host}${basePath}/ws/scada`;
    ws = new WebSocket(url);
    ws.onopen = () => onStatus(true);
    ws.onmessage = (evt) => {
      try {
        const msg = JSON.parse(evt.data);
        if (msg.type === 'state' && msg.data) {
          onState(msg.data as ScadaState);
        }
      } catch {
        // ignore malformed frame
      }
    };
    ws.onclose = () => {
      onStatus(false);
      if (closed) return;
      if (demoMode) {
        enterDemo();
        return;
      }
      timer = window.setTimeout(open, 2000);
    };
    ws.onerror = () => {
      ws?.close();
    };
  };

  if (demoMode) {
    enterDemo();
    return () => {
      closed = true;
      demoUnsub?.();
    };
  }

  open();
  return () => {
    closed = true;
    if (timer !== null) window.clearTimeout(timer);
    ws?.close();
    demoUnsub?.();
  };
}
