import {
  Activity,
  BellRing,
  Box,
  Cpu,
  Network,
  Radio,
  ShieldCheck,
} from 'lucide-react';
import type { ViewId } from '../types/scada';

interface SidebarNavProps {
  activeView: ViewId;
  onSelectView: (v: ViewId) => void;
  unackedAlarms: number;
}

const NAV_ITEMS: Array<{ id: ViewId; label: string; short: string; icon: typeof Network }> = [
  { id: 'scada', label: 'Live SCADA SLD', short: 'SLD', icon: Network },
  { id: 'twin3d', label: '3D Digital Twin', short: '3D', icon: Box },
  { id: 'powerflow', label: 'Power Flow Lab', short: 'Flow', icon: Activity },
  { id: 'iec', label: 'IEC Design & SC', short: 'IEC', icon: ShieldCheck },
  { id: 'siprotec', label: 'SIPROTEC 5 & CFC', short: 'IED', icon: Cpu },
  { id: 'iec61850', label: 'IEC 61850 & Modbus', short: '61850', icon: Radio },
  { id: 'alarms', label: 'Alarms, SOE & Trends', short: 'SOE', icon: BellRing },
];

export function SidebarNav({ activeView, onSelectView, unackedAlarms }: SidebarNavProps) {
  return (
    <aside className="flex w-16 shrink-0 flex-col border-r border-slate-800 bg-[#0B1222] lg:w-52">
      <nav className="flex flex-1 flex-col gap-1 p-2">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              className={`group relative flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-2.5 text-left text-xs font-medium transition-colors ${
                active
                  ? 'border border-sky-500/40 bg-sky-500/15 text-sky-300'
                  : 'border border-transparent text-slate-400 hover:bg-slate-800/70 hover:text-slate-100'
              }`}
            >
              <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-sky-400' : 'text-slate-400 group-hover:text-slate-200'}`} />
              <span className="hidden truncate lg:inline">{item.label}</span>
              {item.id === 'alarms' && unackedAlarms > 0 && (
                <span className="ml-auto hidden rounded-full bg-red-500/20 px-1.5 py-0.5 font-mono-num text-[10px] font-semibold text-red-300 lg:inline">
                  {unackedAlarms}
                </span>
              )}
            </button>
          );
        })}
      </nav>
      <div className="hidden border-t border-slate-800 p-3 text-[10px] leading-relaxed text-slate-500 lg:block">
        <div className="font-semibold uppercase tracking-wider text-slate-400">Digital Twin</div>
        <div>50 Hz IEC 60038 Adapted</div>
        <div>Pure NumPy NR/MNR/FDLF/BFS</div>
      </div>
    </aside>
  );
}
