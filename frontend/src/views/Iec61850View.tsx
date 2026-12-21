import { useEffect, useMemo, useState } from 'react';
import { Download, FileCode2, Radio, RefreshCw } from 'lucide-react';
import { api } from '../services/api';
import type { ScadaState } from '../types/scada';

interface Iec61850ViewProps {
  state: ScadaState;
  onToast: (msg: string, kind?: 'info' | 'error') => void;
}

type SclSource =
  | { kind: 'scd' }
  | { kind: 'icd'; model: string }
  | { kind: 'cid'; iedId: string };

export function Iec61850View({ state, onToast }: Iec61850ViewProps) {
  const [tab, setTab] = useState<'goose' | 'scl' | 'modbus'>('goose');
  const [messages, setMessages] = useState<{
    goose: Array<Record<string, string | number>>;
    mms: Array<Record<string, string | number>>;
  }>({ goose: [], mms: [] });
  const [xmlDoc, setXmlDoc] = useState('');
  const [sclSource, setSclSource] = useState<SclSource>({ kind: 'scd' });
  const [selectedCidIed, setSelectedCidIed] = useState<string>(state.ieds[0]?.ied_id ?? '');
  const [modbus, setModbus] = useState<{
    host: string;
    port: number;
    running: boolean;
    supported_fc: string[];
    holding_registers: Array<{ address: number; name: string; raw: number; scaled: string; scale: number }>;
    coils: Array<{ address: number; breaker_id: string; name: string; value: boolean; status: string }>;
  } | null>(null);

  // Keep selectedCidIed synced when switching networks
  useEffect(() => {
    const valid = state.ieds.some((i) => i.ied_id === selectedCidIed);
    if (!valid && state.ieds.length > 0) {
      const nextId = state.ieds[0].ied_id;
      setSelectedCidIed(nextId);
      if (sclSource.kind === 'cid') {
        setSclSource({ kind: 'cid', iedId: nextId });
      }
    }
  }, [state.network.network_id, state.ieds]);

  const loadMessages = async () => {
    try {
      const m = await api.getIec61850Messages();
      setMessages({ goose: m.goose, mms: m.mms });
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Failed to load messages', 'error');
    }
  };

  const loadScl = async (src: SclSource) => {
    try {
      let xml = '';
      if (src.kind === 'scd') {
        xml = await api.getScdXml();
      } else if (src.kind === 'icd') {
        xml = await api.getIcdXml(src.model);
      } else {
        xml = await api.getCidXml(src.iedId);
      }
      setSclSource(src);
      setXmlDoc(xml);
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Failed to load SCL XML', 'error');
    }
  };

  const loadModbus = async () => {
    try {
      setModbus(await api.getModbusRegisters());
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Failed to load Modbus map', 'error');
    }
  };

  useEffect(() => {
    if (tab === 'goose') loadMessages();
    if (tab === 'scl') {
      if (sclSource.kind === 'cid' && !state.ieds.some((i) => i.ied_id === sclSource.iedId)) {
        const fallbackId = state.ieds[0]?.ied_id;
        loadScl(fallbackId ? { kind: 'cid', iedId: fallbackId } : { kind: 'scd' });
      } else {
        loadScl(sclSource);
      }
    }
    if (tab === 'modbus') loadModbus();
  }, [tab, state.network.network_id, state.protocol_summary.goose_count]);

  const xmlStats = useMemo(() => {
    if (!xmlDoc) return { extRefs: 0, gseControls: 0, iedCount: 0 };
    const extRefs = (xmlDoc.match(/<ExtRef\b/g) ?? []).length;
    const gseControls = (xmlDoc.match(/<GSEControl\b/g) ?? []).length;
    const iedCount = (xmlDoc.match(/<IED\b/g) ?? []).length;
    return { extRefs, gseControls, iedCount };
  }, [xmlDoc]);

  const downloadFile = (url: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.click();
  };

  const activeDownloadUrl =
    sclSource.kind === 'scd'
      ? api.urls.scdDownload
      : sclSource.kind === 'icd'
      ? api.urls.icdDownload(sclSource.model)
      : api.urls.cidDownload(sclSource.iedId);

  const activeDownloadLabel =
    sclSource.kind === 'scd'
      ? 'Download .scd'
      : sclSource.kind === 'icd'
      ? `Download ${sclSource.model}.icd`
      : `Download ${sclSource.iedId}.cid`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0F172A] p-3">
        <div className="flex gap-1.5">
          {[
            { id: 'goose', label: `GOOSE / MMS Live (${state.protocol_summary.goose_count}/${state.protocol_summary.mms_count})` },
            { id: 'scl', label: 'SCL XML (.SCD / .ICD / .CID)' },
            { id: 'modbus', label: `Modbus TCP (:${state.protocol_summary.modbus_port})` },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              className={`cursor-pointer rounded border px-3 py-1.5 text-xs font-medium ${
                tab === t.id
                  ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                  : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            if (tab === 'goose') loadMessages();
            if (tab === 'scl') loadScl(sclSource);
            if (tab === 'modbus') loadModbus();
          }}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {tab === 'goose' && (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0F172A] p-3">
            <div className="mb-2 text-xs font-semibold text-sky-300">IEC 61850 GOOSE Publish Frames</div>
            <table className="w-full text-left text-[11px]">
              <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="py-1.5 pr-2">IED</th>
                  <th className="py-1.5 pr-2">APPID</th>
                  <th className="py-1.5 pr-2">st/sq</th>
                  <th className="py-1.5 pr-2">Signal</th>
                  <th className="py-1.5">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {messages.goose.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-6 text-center text-slate-500">
                      No GOOSE events yet. Toggle a breaker or inject a fault to trigger GOOSE trip frames.
                    </td>
                  </tr>
                ) : (
                  messages.goose.map((g, idx) => (
                    <tr key={idx} className="hover:bg-slate-800/40">
                      <td className="py-1.5 pr-2 font-mono-num font-semibold text-sky-300">{g.source_ied}</td>
                      <td className="py-1.5 pr-2 font-mono-num text-slate-300">{g.appID}</td>
                      <td className="py-1.5 pr-2 font-mono-num text-slate-400">
                        {g.stNum}/{g.sqNum}
                      </td>
                      <td className="py-1.5 pr-2 text-amber-200">{g.signal}</td>
                      <td className="py-1.5 font-mono-num text-emerald-400">{g.latency_ms} ms</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0F172A] p-3">
            <div className="mb-2 text-xs font-semibold text-emerald-300">IEC 61850 MMS Telemetry Reports</div>
            <table className="w-full text-left text-[11px]">
              <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                <tr>
                  <th className="py-1.5 pr-2">Reference</th>
                  <th className="py-1.5 pr-2">Value</th>
                  <th className="py-1.5">Quality</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {messages.mms.slice(0, 25).map((m, idx) => (
                  <tr key={idx} className="hover:bg-slate-800/40">
                    <td className="py-1.5 pr-2 font-mono-num text-slate-300">{m.reference}</td>
                    <td className="py-1.5 pr-2 font-mono-num font-semibold text-slate-100">
                      {m.value} {m.unit}
                    </td>
                    <td className="py-1.5 font-mono-num text-emerald-400">{m.quality}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'scl' && (
        <div className="space-y-3 rounded-lg border border-slate-800 bg-[#0F172A] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => loadScl({ kind: 'scd' })}
                className={`cursor-pointer rounded border px-2.5 py-1 font-mono-num text-xs ${
                  sclSource.kind === 'scd'
                    ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                    : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                }`}
              >
                Substation .SCD
              </button>
              {['7SA87', '7SL87', '7UT85', '7SJ85'].map((model) => (
                <button
                  key={model}
                  type="button"
                  onClick={() => loadScl({ kind: 'icd', model })}
                  className={`cursor-pointer rounded border px-2.5 py-1 font-mono-num text-xs ${
                    sclSource.kind === 'icd' && sclSource.model === model
                      ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                      : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {model}.icd
                </button>
              ))}

              <div className="mx-1 hidden h-5 w-px bg-slate-700 sm:block" />

              {/* Per-IED .CID Selector & Quick Download */}
              <div className="flex items-center gap-1.5">
                <label className="text-[11px] font-medium text-slate-400" htmlFor="cid-ied-select">
                  Per-IED .cid:
                </label>
                <select
                  id="cid-ied-select"
                  value={selectedCidIed}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedCidIed(id);
                    if (id) loadScl({ kind: 'cid', iedId: id });
                  }}
                  className={`rounded border px-2 py-1 font-mono-num text-xs focus:border-emerald-500 focus:outline-none ${
                    sclSource.kind === 'cid'
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-200'
                      : 'border-slate-700 bg-slate-950 text-slate-200'
                  }`}
                >
                  {state.ieds.map((ied) => (
                    <option key={ied.ied_id} value={ied.ied_id} className="bg-slate-950 text-slate-200">
                      {ied.ied_id}.cid ({ied.model})
                    </option>
                  ))}
                </select>
                {selectedCidIed && (
                  <>
                    <button
                      type="button"
                      onClick={() => loadScl({ kind: 'cid', iedId: selectedCidIed })}
                      className={`cursor-pointer rounded border px-2 py-1 text-xs font-medium ${
                        sclSource.kind === 'cid' && sclSource.iedId === selectedCidIed
                          ? 'border-emerald-500/60 bg-emerald-500/20 text-emerald-200'
                          : 'border-slate-700 bg-slate-900 text-slate-300 hover:text-white'
                      }`}
                      title={`View ${selectedCidIed}.cid XML`}
                    >
                      View .cid
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadFile(api.urls.cidDownload(selectedCidIed))}
                      className="inline-flex cursor-pointer items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25"
                      title={`Download ${selectedCidIed}.cid`}
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download .cid
                    </button>
                  </>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => downloadFile(activeDownloadUrl)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500"
            >
              <Download className="h-3.5 w-3.5" />
              {activeDownloadLabel}
            </button>
          </div>

          {/* XML & ExtRef GOOSE Subscription Summary Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-800 bg-slate-950/80 px-3 py-2 text-xs">
            <div className="flex items-center gap-2 text-slate-300">
              <FileCode2 className="h-3.5 w-3.5 text-sky-400" />
              <span className="font-mono-num font-semibold text-slate-100">
                {sclSource.kind === 'scd'
                  ? `${state.network.network_id === 'ieee9_iec' ? 'substation_ieee9' : 'substation_ieee33'}.scd`
                  : sclSource.kind === 'icd'
                  ? `${sclSource.model}.icd`
                  : `${sclSource.iedId}.cid`}
              </span>
              <span className="text-slate-500">·</span>
              <span className="font-mono-num text-[11px] text-slate-400">
                {xmlStats.iedCount} IED{xmlStats.iedCount === 1 ? '' : 's'} · {xmlStats.gseControls} GSEControl
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono-num text-[11px] font-semibold ${
                  xmlStats.extRefs > 0
                    ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                    : 'border-slate-700 bg-slate-900 text-slate-400'
                }`}
              >
                <Radio className="h-3 w-3" />
                &lt;ExtRef&gt; GOOSE Subscriptions: {xmlStats.extRefs}
              </span>
            </div>
          </div>

          <pre className="max-h-[480px] overflow-auto rounded border border-slate-800 bg-slate-950 p-3 font-mono-num text-[11px] leading-relaxed text-sky-100/90">
            {xmlDoc}
          </pre>
        </div>
      )}

      {tab === 'modbus' && modbus && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-[#0F172A] px-4 py-3 text-xs">
            <div>
              <span className="text-slate-400">Endpoint: </span>
              <span className="font-mono-num font-semibold text-sky-300">
                {modbus.host}:{modbus.port}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className={`h-2 w-2 rounded-full ${modbus.running ? 'bg-emerald-400' : 'bg-amber-500'}`} />
              <span className={modbus.running ? 'font-semibold text-emerald-300' : 'text-amber-300'}>
                {modbus.running ? 'TCP SLAVE LISTENING' : 'STANDBY / DISABLED'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
            <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0F172A] p-3">
              <div className="mb-2 text-xs font-semibold text-slate-200">Holding Registers (FC03)</div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="py-1.5 pr-2">Addr</th>
                    <th className="py-1.5 pr-2">Signal</th>
                    <th className="py-1.5 pr-2">Raw</th>
                    <th className="py-1.5">Scaled</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {modbus.holding_registers.map((r) => (
                    <tr key={r.address}>
                      <td className="py-1.5 pr-2 font-mono-num text-sky-300">{r.address}</td>
                      <td className="py-1.5 pr-2 text-slate-300">{r.name}</td>
                      <td className="py-1.5 pr-2 font-mono-num text-slate-400">{r.raw}</td>
                      <td className="py-1.5 font-mono-num font-semibold text-emerald-300">{r.scaled}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0F172A] p-3">
              <div className="mb-2 text-xs font-semibold text-slate-200">Breaker Coils (FC01 Read / FC05 Write)</div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
                  <tr>
                    <th className="py-1.5 pr-2">Coil</th>
                    <th className="py-1.5 pr-2">Breaker</th>
                    <th className="py-1.5 pr-2">Bit</th>
                    <th className="py-1.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {modbus.coils.map((c) => (
                    <tr key={c.address}>
                      <td className="py-1.5 pr-2 font-mono-num text-sky-300">{c.address}</td>
                      <td className="py-1.5 pr-2 text-slate-300">{c.name}</td>
                      <td className="py-1.5 pr-2 font-mono-num font-semibold text-slate-100">{c.value ? '1' : '0'}</td>
                      <td className="py-1.5 font-mono-num text-amber-300">{c.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
