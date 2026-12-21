import { CheckCheck, Download } from 'lucide-react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';
import type { ScadaState } from '../types/scada';

interface AlarmsSoeViewProps {
  state: ScadaState;
  onRefreshState: () => void;
  onToast: (msg: string, kind?: 'info' | 'error') => void;
}

export function AlarmsSoeView({ state, onRefreshState, onToast }: AlarmsSoeViewProps) {
  const sampleKeys =
    state.network.network_id === 'ieee9_iec' ? ['v_b5', 'v_b6', 'v_b8'] : ['v_b6', 'v_b12', 'v_b18', 'v_b33'];
  const colors = ['#38BDF8', '#22C55E', '#F59E0B', '#EF4444'];

  const handleAckAll = async () => {
    try {
      await api.ackAlarms(null);
      onRefreshState();
      onToast('All alarms acknowledged');
    } catch (e) {
      onToast(e instanceof Error ? e.message : 'Failed to ack alarms', 'error');
    }
  };

  return (
    <div className="space-y-4">
      {/* Live Trends */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
          <div className="mb-2 text-xs font-semibold text-slate-200">Live Bus Voltage Trends (p.u.)</div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={state.trends}>
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
                <XAxis dataKey="time" stroke="#64748B" fontSize={10} />
                <YAxis domain={['auto', 'auto']} stroke="#64748B" fontSize={10} />
                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 11 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                {sampleKeys.map((k, idx) => (
                  <Line key={k} type="monotone" dataKey={k} name={`Bus ${k.replace('v_b', '')}`} stroke={colors[idx % colors.length]} dot={false} strokeWidth={2} />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
          <div className="mb-2 text-xs font-semibold text-slate-200">Active Power &amp; Losses Trend (MW)</div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={state.trends}>
                <CartesianGrid stroke="#1E293B" strokeDasharray="3 3" />
                <XAxis dataKey="time" stroke="#64748B" fontSize={10} />
                <YAxis stroke="#64748B" fontSize={10} />
                <Tooltip contentStyle={{ backgroundColor: '#0F172A', borderColor: '#334155', fontSize: 11 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line type="monotone" dataKey="total_gen_mw" name="Gen (MW)" stroke="#22C55E" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="total_load_mw" name="Load (MW)" stroke="#F59E0B" dot={false} strokeWidth={2} />
                <Line type="monotone" dataKey="total_loss_mw" name="Loss (MW)" stroke="#EF4444" dot={false} strokeWidth={1.8} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Alarms List */}
      <div className="rounded-lg border border-slate-800 bg-[#0F172A] p-3">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-xs font-semibold text-slate-200">
            Active Alarms ({state.unacked_alarm_count} Unacknowledged)
          </div>
          <button
            type="button"
            onClick={handleAckAll}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
          >
            <CheckCheck className="h-3.5 w-3.5 text-emerald-400" />
            Ack All
          </button>
        </div>
        <div className="max-h-52 space-y-1.5 overflow-y-auto">
          {state.alarms.length === 0 ? (
            <div className="py-4 text-center text-xs text-slate-500">No active alarms. System healthy.</div>
          ) : (
            state.alarms.map((a) => (
              <div
                key={a.id}
                className={`flex items-center justify-between gap-2 rounded border px-3 py-1.5 text-xs ${
                  a.acked
                    ? 'border-slate-800 bg-slate-950/60 text-slate-500'
                    : a.severity === 'CRITICAL'
                    ? 'border-red-500/40 bg-red-500/10 text-red-200'
                    : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono-num text-[10px] opacity-80">{a.time_short}</span>
                  <span className="rounded bg-slate-900/70 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold">
                    {a.source}
                  </span>
                  <span>{a.message}</span>
                </div>
                {!a.acked && (
                  <button
                    type="button"
                    onClick={async () => {
                      await api.ackAlarms(a.id);
                      onRefreshState();
                    }}
                    className="cursor-pointer rounded border border-slate-600 px-2 py-0.5 text-[10px] text-slate-200 hover:bg-slate-800"
                  >
                    Ack
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>

      {/* SOE Timeline */}
      <div className="overflow-x-auto rounded-lg border border-slate-800 bg-[#0F172A] p-3">
        <div className="mb-2 flex items-center justify-between">
          <div className="text-xs font-semibold text-slate-200">Sequence of Events (SOE Log)</div>
          <a
            href={api.urls.soeExport}
            className="inline-flex items-center gap-1.5 rounded border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 hover:bg-slate-800"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </a>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 text-[10px] uppercase text-slate-400">
            <tr>
              <th className="py-1.5 pr-3">Time (UTC)</th>
              <th className="py-1.5 pr-3">Source</th>
              <th className="py-1.5 pr-3">Severity</th>
              <th className="py-1.5">Message</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {state.soe_log.map((ev) => (
              <tr key={ev.id} className="hover:bg-slate-800/40">
                <td className="py-1.5 pr-3 font-mono-num text-[11px] text-slate-400">{ev.time_short}</td>
                <td className="py-1.5 pr-3 font-mono-num text-[11px] font-semibold text-sky-300">{ev.source}</td>
                <td className="py-1.5 pr-3">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                      ev.severity === 'CRITICAL'
                        ? 'bg-red-500/20 text-red-300'
                        : ev.severity === 'WARNING'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {ev.severity}
                  </span>
                </td>
                <td className="py-1.5 text-slate-200">
                  {ev.message}
                  {ev.detail && <span className="ml-2 text-[11px] text-slate-400">({ev.detail})</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
