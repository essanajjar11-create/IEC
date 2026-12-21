import { Pause, Play } from 'lucide-react';
import type { ScadaState } from '../types/scada';

interface PlaybackBarProps {
  state: ScadaState;
  onUpdatePlayback: (body: {
    playing?: boolean;
    hour?: number;
    profile?: string;
    load_scale?: number;
    zip_preset?: string;
  }) => void;
}

export function PlaybackBar({ state, onUpdatePlayback }: PlaybackBarProps) {
  const pf = state.power_flow;

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-[#0F172A] px-3 py-2">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => onUpdatePlayback({ playing: !state.playing })}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-md border border-sky-500/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25"
          title={state.playing ? 'Pause 24h profile' : 'Play 24h load profile'}
        >
          {state.playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
        </button>

        <div className="flex items-center gap-2">
          <span className="font-mono-num text-xs font-semibold text-slate-200">
            {String(state.hour).padStart(2, '0')}:00
          </span>
          <input
            type="range"
            min={0}
            max={23}
            value={state.hour}
            onChange={(e) => onUpdatePlayback({ hour: Number(e.target.value), playing: false })}
            className="w-28 accent-sky-500 sm:w-40"
          />
        </div>

        <select
          value={state.profile_name}
          onChange={(e) => onUpdatePlayback({ profile: e.target.value })}
          className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
        >
          <option value="mixed">Mixed Profile</option>
          <option value="residential">Residential</option>
          <option value="industrial">Industrial</option>
          <option value="commercial">Commercial</option>
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs">
        <div>
          <span className="text-slate-400">Gen: </span>
          <span className="font-mono-num font-semibold text-emerald-400">
            {pf ? `${pf.total_gen_mw.toFixed(2)} MW` : '--'}
          </span>
        </div>
        <div>
          <span className="text-slate-400">Load: </span>
          <span className="font-mono-num font-semibold text-amber-300">
            {pf ? `${pf.total_load_mw.toFixed(2)} MW` : '--'}
          </span>
        </div>
        <div>
          <span className="text-slate-400">Loss: </span>
          <span className="font-mono-num font-semibold text-sky-300">
            {pf ? `${pf.total_loss_mw.toFixed(3)} MW` : '--'}
          </span>
        </div>
        <div>
          <span className="text-slate-400">Vmin: </span>
          <span
            className={`font-mono-num font-semibold ${
              (pf?.min_v_pu ?? 1) < 0.92 ? 'text-red-400' : (pf?.min_v_pu ?? 1) < 0.95 ? 'text-amber-300' : 'text-emerald-400'
            }`}
          >
            {pf ? `${pf.min_v_pu.toFixed(4)} pu` : '--'}
          </span>
        </div>
      </div>
    </div>
  );
}
