import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Delete,
  KeyRound,
  RotateCcw,
  ShieldAlert,
  Usb,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { api } from '../../services/api';
import type {
  ControlAuthority,
  IedCommandType,
  IedOperatingMode,
  ScadaState,
  SettingGroupId,
  SiprotecIED,
  SiprotecTelemetry,
} from '../../types/scada';
import { SiprotecPhasorSvg } from './SiprotecPhasorSvg';

export interface SiprotecFrontPanelProps {
  ied: SiprotecIED;
  state: ScadaState;
  onRefreshState: () => void;
  onToast: (msg: string, kind?: 'info' | 'error') => void;
  compact?: boolean;
}

type LcdScreen =
  | 'CONTROL'
  | 'MENU'
  | 'MEASUREMENTS'
  | 'PHASOR'
  | 'FUNCTIONS'
  | 'SETTINGS'
  | 'FAULT_LOG'
  | 'BINARY_IO'
  | 'TEST_COMM'
  | 'DEVICE_INFO';

const MAIN_MENU_ITEMS: Array<{ idx: number; screen: LcdScreen; label: string; short: string }> = [
  { idx: 1, screen: 'CONTROL', label: '1. Control / Bay Mimic', short: 'CTRL' },
  { idx: 2, screen: 'MEASUREMENTS', label: '2. Measurements (MMXU1)', short: 'MEAS' },
  { idx: 3, screen: 'PHASOR', label: '3. Phasor Diagram', short: 'PHAS' },
  { idx: 4, screen: 'FUNCTIONS', label: '4. Protection Functions', short: 'PROT' },
  { idx: 5, screen: 'SETTINGS', label: '5. Setting Groups (SG A-D)', short: 'SETG' },
  { idx: 6, screen: 'FAULT_LOG', label: '6. Fault Log & Records', short: 'FLOG' },
  { idx: 7, screen: 'BINARY_IO', label: '7. Binary I/O & CFC', short: 'BI/O' },
  { idx: 8, screen: 'TEST_COMM', label: '8. Test & Commissioning', short: 'TEST' },
  { idx: 9, screen: 'DEVICE_INFO', label: '9. Device & IEC 61850', short: 'DEV' },
];

const SETTING_GROUPS: SettingGroupId[] = ['A', 'B', 'C', 'D'];
const IEC_CURVES = ['SI', 'VI', 'EI', 'LTI'] as const;

interface EditableParam {
  key: string;
  label: string;
  unit: string;
  type: 'number' | 'curve';
  step: number;
  min: number;
  max: number;
}

const EDITABLE_PARAMS: EditableParam[] = [
  { key: 'pickup_a', label: '51 Pickup', unit: 'A', type: 'number', step: 25, min: 10, max: 20000 },
  { key: 'tms', label: '51 TMS', unit: 's', type: 'number', step: 0.05, min: 0.02, max: 5.0 },
  { key: 'iec_curve', label: '51 IEC Curve', unit: '', type: 'curve', step: 1, min: 0, max: 3 },
  { key: 'inst_pickup_a', label: '50 Inst Pickup', unit: 'A', type: 'number', step: 100, min: 50, max: 50000 },
  { key: 'zone1_pct', label: '21 Zone 1 Reach', unit: '%', type: 'number', step: 5, min: 0, max: 120 },
  { key: 'ar_dead_time_s', label: '79 Dead Time', unit: 's', type: 'number', step: 0.1, min: 0.1, max: 10 },
];

function fmt(v: number | undefined | null, digits = 1): string {
  if (typeof v !== 'number' || !Number.isFinite(v)) return '0.0';
  return v.toFixed(digits);
}

function playBeep(enabled: boolean, freq = 1050, durationMs = 38, gainVal = 0.04) {
  if (!enabled || typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.value = gainVal;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    window.setTimeout(() => {
      try {
        osc.stop();
        void ctx.close();
      } catch {
        // ignore audio teardown errors
      }
    }, durationMs);
  } catch {
    // ignore AudioContext restriction
  }
}

export function SiprotecFrontPanel({
  ied,
  state,
  onRefreshState,
  onToast,
  compact = false,
}: SiprotecFrontPanelProps) {
  const [screen, setScreen] = useState<LcdScreen>('CONTROL');
  const [menuCursor, setMenuCursor] = useState(0);
  const [listCursor, setListCursor] = useState(0);
  const [secondaryMode, setSecondaryMode] = useState(false);
  const [faultDetailIdx, setFaultDetailIdx] = useState<number | null>(null);

  // Settings numeric editor state
  const [editingSettingKey, setEditingSettingKey] = useState<string | null>(null);
  const [numericBuffer, setNumericBuffer] = useState('');

  // Two-step SBOw local breaker confirmation popup
  const [sboPopup, setSboPopup] = useState<{ action: 'OPEN' | 'CLOSE' } | null>(null);
  const [bypassSync, setBypassSync] = useState(false);

  // LCD feedback banner
  const [lcdBanner, setLcdBanner] = useState<{ text: string; tone: 'info' | 'warn' | 'error' | 'ok' } | null>(null);
  const bannerTimerRef = useRef<number | null>(null);

  // LED Lamp Test animation
  const [ledTestActive, setLedTestActive] = useState(false);
  const ledTestTimerRef = useRef<number | null>(null);

  // Audio beep toggle (off by default? enabled safely with Web Audio guard)
  const [soundOn, setSoundOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [telemetry, setTelemetry] = useState<SiprotecTelemetry | null>(null);

  const authority: ControlAuthority = ied.control_authority ?? 'REMOTE';
  const mode: IedOperatingMode = ied.operating_mode ?? 'ON';
  const activeGroup: SettingGroupId = ied.active_setting_group ?? 'A';
  const orderCode = ied.order_code ?? `${ied.model}-JAAA-AA0-0AAAA0-AAAA`;
  const firmware = ied.firmware ?? 'V09.60';
  const faultRecords = ied.fault_records ?? [];

  const breaker = useMemo(
    () => state.network.breakers.find((b) => b.breaker_id === ied.breaker_id) ?? null,
    [state.network.breakers, ied.breaker_id]
  );

  const breakerStatus = telemetry?.breaker_status ?? breaker?.status ?? 'CLOSED';
  const cbClosed = breakerStatus === 'CLOSED';
  const earthClosed = telemetry?.earthing_switch_closed ?? breaker?.earthing_switch_closed ?? false;
  const ciloOk = telemetry?.cilo_ena_cls ?? (!earthClosed && breakerStatus !== 'LOCKOUT');
  const syncOk = telemetry?.synchrocheck ? telemetry.synchrocheck.sync_ok : true;

  const showBanner = useCallback((text: string, tone: 'info' | 'warn' | 'error' | 'ok' = 'info', ms = 3600) => {
    setLcdBanner({ text, tone });
    if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => setLcdBanner(null), ms);
  }, []);

  useEffect(() => {
    return () => {
      if (bannerTimerRef.current !== null) window.clearTimeout(bannerTimerRef.current);
      if (ledTestTimerRef.current !== null) window.clearTimeout(ledTestTimerRef.current);
    };
  }, []);

  // Reset transient cursors/popups when switching IED
  useEffect(() => {
    setSboPopup(null);
    setEditingSettingKey(null);
    setNumericBuffer('');
    setFaultDetailIdx(null);
    setListCursor(0);
  }, [ied.ied_id]);

  // Fetch live IED telemetry on mount & state updates
  const fetchTelemetry = useCallback(async () => {
    try {
      const res = await api.getIedTelemetry(ied.ied_id);
      setTelemetry(res);
    } catch {
      // Keep previous telemetry or graceful fallback
    }
  }, [ied.ied_id]);

  useEffect(() => {
    void fetchTelemetry();
  }, [fetchTelemetry, state.timestamp, ied.ied_id, ied.active_setting_group, ied.operating_mode, ied.control_authority]);

  // Trigger LED Lamp Test
  const triggerLedTest = useCallback(async () => {
    playBeep(soundOn, 1320, 60);
    setLedTestActive(true);
    if (ledTestTimerRef.current !== null) window.clearTimeout(ledTestTimerRef.current);
    ledTestTimerRef.current = window.setTimeout(() => setLedTestActive(false), 2500);
    showBanner('LED LAMP TEST ACTIVE — ALL 16 LEDs ILLUMINATED (2.5s)', 'info', 2500);
    try {
      await api.sendIedCommand(ied.ied_id, 'LED_TEST', {});
    } catch {
      // Visual test still runs locally if backend unavailable
    }
  }, [ied.ied_id, showBanner, soundOn]);

  // Send SIPROTEC 5 Hardware Command
  const runCommand = useCallback(
    async (command: IedCommandType, params: Record<string, unknown> = {}, successTone: 'ok' | 'info' | 'warn' = 'ok') => {
      setBusy(true);
      try {
        const res = await api.sendIedCommand(ied.ied_id, command, params);
        if (res.ok) {
          playBeep(soundOn, command === 'MANUAL_TRIP_TEST' ? 620 : 1120, 50);
          showBanner(res.message || `${command} executed`, successTone);
          onToast(res.message || `${ied.ied_id}: ${command} OK`, 'info');
        } else {
          playBeep(soundOn, 340, 140, 0.06);
          showBanner(res.message || `${command} rejected`, 'error', 4500);
          onToast(res.message || `${ied.ied_id}: ${command} rejected`, 'error');
        }
        onRefreshState();
        void fetchTelemetry();
        return res;
      } catch (e) {
        const msg = e instanceof Error ? e.message : `${command} failed`;
        playBeep(soundOn, 320, 140, 0.06);
        showBanner(msg, 'error', 4500);
        onToast(msg, 'error');
        return null;
      } finally {
        setBusy(false);
      }
    },
    [ied.ied_id, fetchTelemetry, onRefreshState, onToast, showBanner, soundOn]
  );

  // Handle Red O (OPEN) / Green I (CLOSE) physical switching buttons
  const handleSwitchingButton = (action: 'OPEN' | 'CLOSE') => {
    playBeep(soundOn, action === 'OPEN' ? 780 : 980, 45);
    setScreen('CONTROL');
    if (authority !== 'LOCAL') {
      playBeep(soundOn, 320, 140, 0.06);
      const msg = `REJECTED: Authority is REMOTE — Rotate keyswitch to LOCAL`;
      showBanner(msg, 'error', 4200);
      onToast(`${ied.ied_id}: ${msg}`, 'error');
      return;
    }
    if (action === 'CLOSE' && !ciloOk) {
      playBeep(soundOn, 320, 140, 0.06);
      const reason = telemetry?.cilo_reason || 'CILO1 Interlock Active (Earth Sw / 86 Lockout)';
      showBanner(`CILO1 BLOCKED: ${reason}`, 'error', 4500);
      onToast(`${ied.ied_id}: CILO1 BLOCKED — ${reason}`, 'error');
      return;
    }
    setBypassSync(false);
    setSboPopup({ action });
  };

  const confirmSboPopup = async () => {
    if (!sboPopup) return;
    const action = sboPopup.action;
    setSboPopup(null);
    await runCommand('LOCAL_BREAKER', { action, bypass_sync: bypassSync }, action === 'OPEN' ? 'warn' : 'ok');
  };

  const navigateTo = (next: LcdScreen) => {
    playBeep(soundOn, 1020, 28);
    setScreen(next);
    setListCursor(0);
    setEditingSettingKey(null);
    setNumericBuffer('');
    setFaultDetailIdx(null);
    setSboPopup(null);
  };

  // Write single setting value via API
  const writeSettingValue = async (key: string, val: number | string) => {
    setBusy(true);
    try {
      const merged = { ...ied.settings, [key]: val };
      await api.updateIedSettings(ied.ied_id, merged);
      playBeep(soundOn, 1240, 45);
      showBanner(`SG ${activeGroup} updated: ${key} = ${val}`, 'ok');
      onToast(`${ied.ied_id} (SG ${activeGroup}): ${key} = ${val}`);
      onRefreshState();
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Write setting failed';
      showBanner(msg, 'error');
      onToast(msg, 'error');
    } finally {
      setBusy(false);
      setEditingSettingKey(null);
      setNumericBuffer('');
    }
  };

  // D-Pad & Keypad handlers
  const handleUp = () => {
    playBeep(soundOn, 960, 24);
    if (sboPopup) return;
    if (screen === 'MENU') {
      setMenuCursor((c) => (c - 1 + MAIN_MENU_ITEMS.length) % MAIN_MENU_ITEMS.length);
    } else if (screen === 'FUNCTIONS') {
      const len = Math.max(1, ied.functions.length);
      setListCursor((c) => (c - 1 + len) % len);
    } else if (screen === 'SETTINGS') {
      const len = EDITABLE_PARAMS.length;
      setEditingSettingKey(null);
      setListCursor((c) => (c - 1 + len) % len);
    } else if (screen === 'FAULT_LOG') {
      const len = Math.max(1, faultRecords.length);
      setListCursor((c) => (c - 1 + len) % len);
    } else if (screen === 'TEST_COMM') {
      setListCursor((c) => (c - 1 + 4) % 4);
    }
  };

  const handleDown = () => {
    playBeep(soundOn, 900, 24);
    if (sboPopup) return;
    if (screen === 'MENU') {
      setMenuCursor((c) => (c + 1) % MAIN_MENU_ITEMS.length);
    } else if (screen === 'FUNCTIONS') {
      const len = Math.max(1, ied.functions.length);
      setListCursor((c) => (c + 1) % len);
    } else if (screen === 'SETTINGS') {
      const len = EDITABLE_PARAMS.length;
      setEditingSettingKey(null);
      setListCursor((c) => (c + 1) % len);
    } else if (screen === 'FAULT_LOG') {
      const len = Math.max(1, faultRecords.length);
      setListCursor((c) => (c + 1) % len);
    } else if (screen === 'TEST_COMM') {
      setListCursor((c) => (c + 1) % 4);
    }
  };

  const handleLeftRight = (dir: -1 | 1) => {
    playBeep(soundOn, 980, 24);
    if (screen === 'SETTINGS') {
      const param = EDITABLE_PARAMS[listCursor];
      if (!param) return;
      if (param.type === 'curve') {
        const cur = String(ied.settings[param.key] ?? 'SI');
        const idx = IEC_CURVES.indexOf(cur as (typeof IEC_CURVES)[number]);
        const nextCurve = IEC_CURVES[((idx >= 0 ? idx : 0) + dir + IEC_CURVES.length) % IEC_CURVES.length];
        void writeSettingValue(param.key, nextCurve);
      } else {
        const cur = Number(ied.settings[param.key] ?? 0);
        const next = Math.max(param.min, Math.min(param.max, Number((cur + dir * param.step).toFixed(3))));
        setEditingSettingKey(param.key);
        setNumericBuffer(String(next));
      }
    } else if (screen === 'MEASUREMENTS' || screen === 'PHASOR') {
      setSecondaryMode((s) => !s);
    } else if (screen === 'CONTROL' && sboPopup) {
      setBypassSync((b) => !b);
    }
  };

  const handleOk = () => {
    playBeep(soundOn, 1180, 35);
    if (sboPopup) {
      void confirmSboPopup();
      return;
    }
    if (screen === 'MENU') {
      const item = MAIN_MENU_ITEMS[menuCursor];
      if (item) navigateTo(item.screen);
      return;
    }
    if (screen === 'FUNCTIONS') {
      const fn = ied.functions[listCursor];
      if (fn) void runCommand('TOGGLE_FUNCTION', { function: fn }, 'info');
      return;
    }
    if (screen === 'SETTINGS') {
      const param = EDITABLE_PARAMS[listCursor];
      if (!param) return;
      if (param.type === 'curve') {
        handleLeftRight(1);
        return;
      }
      if (editingSettingKey === param.key) {
        const parsed = Number(numericBuffer);
        if (Number.isFinite(parsed) && parsed >= param.min && parsed <= param.max) {
          void writeSettingValue(param.key, parsed);
        } else {
          showBanner(`Invalid value (${param.min}..${param.max})`, 'error');
        }
      } else {
        setEditingSettingKey(param.key);
        setNumericBuffer(String(ied.settings[param.key] ?? ''));
      }
      return;
    }
    if (screen === 'FAULT_LOG') {
      if (faultRecords.length > 0) {
        setFaultDetailIdx((prev) => (prev === listCursor ? null : listCursor));
      }
      return;
    }
    if (screen === 'TEST_COMM') {
      if (listCursor === 0) {
        void triggerLedTest();
      } else if (listCursor === 1) {
        void runCommand('MANUAL_TRIP_TEST', {}, 'warn');
      } else if (listCursor === 2) {
        const nextMode: IedOperatingMode = mode === 'ON' ? 'TEST' : mode === 'TEST' ? 'BLOCKED' : 'ON';
        void runCommand('SET_MODE', { mode: nextMode }, 'info');
      } else if (listCursor === 3) {
        void runCommand('TOGGLE_EARTHING', {}, 'info');
      }
      return;
    }
  };

  const handleEsc = () => {
    playBeep(soundOn, 720, 30);
    if (sboPopup) {
      setSboPopup(null);
      showBanner('SBOw switching cancelled', 'info', 2000);
      return;
    }
    if (editingSettingKey) {
      setEditingSettingKey(null);
      setNumericBuffer('');
      return;
    }
    if (faultDetailIdx !== null) {
      setFaultDetailIdx(null);
      return;
    }
    if (screen !== 'CONTROL') {
      navigateTo(screen === 'MENU' ? 'CONTROL' : 'MENU');
    }
  };

  const handleNumKey = (digit: string) => {
    playBeep(soundOn, 1040, 22);
    if (screen === 'MENU' && /^[1-9]$/.test(digit)) {
      const idx = Number(digit) - 1;
      const target = MAIN_MENU_ITEMS[idx];
      if (target) {
        setMenuCursor(idx);
        navigateTo(target.screen);
      }
      return;
    }
    if (screen === 'SETTINGS') {
      const param = EDITABLE_PARAMS[listCursor];
      if (!param || param.type !== 'number') return;
      if (editingSettingKey !== param.key) {
        setEditingSettingKey(param.key);
        setNumericBuffer(digit === 'DEL' ? '' : digit);
      } else if (digit === 'DEL') {
        setNumericBuffer((b) => b.slice(0, -1));
      } else if (digit === '.') {
        setNumericBuffer((b) => (b.includes('.') ? b : `${b || '0'}.`));
      } else {
        setNumericBuffer((b) => (b.length < 8 ? `${b}${digit}` : b));
      }
    }
  };

  // Context-sensitive Softkeys F1-F4
  const softkeys = useMemo<Array<{ id: string; label: string; onClick: () => void }>>(() => {
    if (sboPopup) {
      return [
        { id: 'F1', label: 'CANCEL', onClick: handleEsc },
        { id: 'F2', label: bypassSync ? '25:BYP' : '25:CHK', onClick: () => setBypassSync((b) => !b) },
        { id: 'F3', label: '---', onClick: () => {} },
        { id: 'F4', label: 'EXECUTE', onClick: () => void confirmSboPopup() },
      ];
    }
    switch (screen) {
      case 'CONTROL':
        return [
          { id: 'F1', label: 'MENU', onClick: () => navigateTo('MENU') },
          { id: 'F2', label: 'MEAS', onClick: () => navigateTo('MEASUREMENTS') },
          { id: 'F3', label: 'PHASOR', onClick: () => navigateTo('PHASOR') },
          { id: 'F4', label: 'FLOG', onClick: () => navigateTo('FAULT_LOG') },
        ];
      case 'MENU':
        return [
          { id: 'F1', label: 'CTRL', onClick: () => navigateTo('CONTROL') },
          { id: 'F2', label: 'UP', onClick: handleUp },
          { id: 'F3', label: 'DOWN', onClick: handleDown },
          { id: 'F4', label: 'OPEN', onClick: handleOk },
        ];
      case 'MEASUREMENTS':
        return [
          { id: 'F1', label: 'MENU', onClick: () => navigateTo('MENU') },
          { id: 'F2', label: secondaryMode ? 'SEC→PRI' : 'PRI→SEC', onClick: () => setSecondaryMode((s) => !s) },
          { id: 'F3', label: 'PHASOR', onClick: () => navigateTo('PHASOR') },
          { id: 'F4', label: 'CTRL', onClick: () => navigateTo('CONTROL') },
        ];
      case 'PHASOR':
        return [
          { id: 'F1', label: 'MENU', onClick: () => navigateTo('MENU') },
          { id: 'F2', label: secondaryMode ? 'SEC→PRI' : 'PRI→SEC', onClick: () => setSecondaryMode((s) => !s) },
          { id: 'F3', label: 'MEAS', onClick: () => navigateTo('MEASUREMENTS') },
          { id: 'F4', label: 'CTRL', onClick: () => navigateTo('CONTROL') },
        ];
      case 'FUNCTIONS':
        return [
          { id: 'F1', label: 'MENU', onClick: () => navigateTo('MENU') },
          { id: 'F2', label: 'TOGGLE', onClick: handleOk },
          { id: 'F3', label: 'SETG', onClick: () => navigateTo('SETTINGS') },
          { id: 'F4', label: 'CTRL', onClick: () => navigateTo('CONTROL') },
        ];
      case 'SETTINGS':
        return [
          { id: 'F1', label: 'MENU', onClick: () => navigateTo('MENU') },
          {
            id: 'F2',
            label: `SG:${activeGroup}→`,
            onClick: () => {
              const next = SETTING_GROUPS[(SETTING_GROUPS.indexOf(activeGroup) + 1) % SETTING_GROUPS.length];
              void runCommand('SWITCH_GROUP', { group: next }, 'info');
            },
          },
          { id: 'F3', label: editingSettingKey ? 'SAVE' : 'EDIT', onClick: handleOk },
          { id: 'F4', label: 'CTRL', onClick: () => navigateTo('CONTROL') },
        ];
      case 'FAULT_LOG':
        return [
          { id: 'F1', label: 'MENU', onClick: () => navigateTo('MENU') },
          { id: 'F2', label: 'RST LED', onClick: () => void runCommand('RESET_LEDS', {}, 'info') },
          {
            id: 'F3',
            label: faultDetailIdx !== null ? 'LIST' : 'DETAIL',
            onClick: () => {
              if (faultRecords.length > 0) {
                setFaultDetailIdx((prev) => (prev === null ? listCursor : null));
              }
            },
          },
          { id: 'F4', label: 'CTRL', onClick: () => navigateTo('CONTROL') },
        ];
      default:
        return [
          { id: 'F1', label: 'MENU', onClick: () => navigateTo('MENU') },
          { id: 'F2', label: 'LED TST', onClick: () => void triggerLedTest() },
          { id: 'F3', label: 'RST 86', onClick: () => void runCommand('RESET_86', {}, 'ok') },
          { id: 'F4', label: 'CTRL', onClick: () => navigateTo('CONTROL') },
        ];
    }
  }, [
    sboPopup,
    bypassSync,
    screen,
    secondaryMode,
    activeGroup,
    editingSettingKey,
    faultDetailIdx,
    faultRecords.length,
    listCursor,
  ]);

  // 16 Hardware Bi-Color LEDs (8 Left + 8 Right)
  const leftLeds = [
    { ch: 1, label: 'RUN', on: ledTestActive || Boolean(ied.leds.run ?? true), color: 'bg-emerald-400 shadow-[0_0_8px_#34d399]' },
    { ch: 2, label: 'ERR', on: ledTestActive || Boolean(ied.leds.error), color: 'bg-red-500 shadow-[0_0_8px_#ef4444]' },
    { ch: 3, label: 'PICKUP', on: ledTestActive || Boolean(ied.leds.pickup), color: 'bg-amber-400 shadow-[0_0_8px_#fbbf24]' },
    { ch: 4, label: 'TRIP', on: ledTestActive || Boolean(ied.leds.trip), color: 'bg-red-500 shadow-[0_0_9px_#ef4444]' },
    { ch: 5, label: '86 LOCK', on: ledTestActive || Boolean(ied.leds.lockout_86) || breakerStatus === 'LOCKOUT', color: 'bg-red-500 shadow-[0_0_9px_#f87171]' },
    { ch: 6, label: '50BF', on: ledTestActive || Boolean(ied.leds.bf_trip), color: 'bg-orange-500 shadow-[0_0_8px_#f97316]' },
    { ch: 7, label: '79 AR', on: ledTestActive || Boolean(ied.leds.ar_active), color: 'bg-cyan-400 shadow-[0_0_8px_#22d3ee]' },
    { ch: 8, label: 'GOOSE', on: ledTestActive || Boolean(ied.leds.goose_tx), color: 'bg-sky-400 shadow-[0_0_8px_#38bdf8]' },
  ];

  const rightLeds = [
    { ch: 9, label: 'LOCAL', on: ledTestActive || authority === 'LOCAL', color: 'bg-amber-400 shadow-[0_0_8px_#fbbf24]' },
    { ch: 10, label: 'TEST', on: ledTestActive || mode === 'TEST', color: 'bg-amber-300 shadow-[0_0_8px_#fcd34d]' },
    { ch: 11, label: 'BLOCK', on: ledTestActive || mode === 'BLOCKED', color: 'bg-red-500 shadow-[0_0_8px_#ef4444]' },
    { ch: 12, label: 'CILO OK', on: ledTestActive || ciloOk, color: 'bg-emerald-400 shadow-[0_0_7px_#34d399]' },
    { ch: 13, label: 'SYNC 25', on: ledTestActive || syncOk, color: 'bg-emerald-400 shadow-[0_0_7px_#34d399]' },
    { ch: 14, label: 'CB CLS', on: ledTestActive || cbClosed, color: 'bg-red-500 shadow-[0_0_8px_#ef4444]' },
    { ch: 15, label: 'CB OPN', on: ledTestActive || !cbClosed, color: 'bg-emerald-400 shadow-[0_0_8px_#34d399]' },
    { ch: 16, label: 'EARTH', on: ledTestActive || earthClosed, color: 'bg-amber-400 shadow-[0_0_8px_#f59e0b]' },
  ];

  const pri = telemetry?.primary;
  const sec = telemetry?.secondary;
  const pMeas = telemetry?.protection_meas;
  const bio = ied.binary_io ?? {
    bi_cb_closed: cbClosed,
    bi_cb_open: !cbClosed,
    bi_earth_closed: earthClosed,
    bi_ext_trip: false,
    bo_trip_coil: Boolean(ied.leds.trip),
    bo_close_coil: false,
    bo_alarm: Boolean(ied.leds.lockout_86 || ied.leds.error),
    bo_50bf: Boolean(ied.leds.bf_trip),
  };

  const toggleAuthority = () => {
    const next: ControlAuthority = authority === 'LOCAL' ? 'REMOTE' : 'LOCAL';
    void runCommand('SET_AUTHORITY', { authority: next }, 'info');
  };

  const cycleGroupAB = () => {
    const next: SettingGroupId = activeGroup === 'A' ? 'B' : 'A';
    void runCommand('SWITCH_GROUP', { group: next }, 'info');
  };

  const toggleTestMode = () => {
    const next: IedOperatingMode = mode === 'TEST' ? 'ON' : 'TEST';
    void runCommand('SET_MODE', { mode: next }, 'warn');
  };

  return (
    <div
      data-testid="siprotec-front-panel"
      className={`select-none overflow-hidden rounded-xl border border-slate-600/90 bg-gradient-to-b from-[#1e2631] via-[#171e27] to-[#111720] shadow-[0_20px_50px_rgba(0,0,0,0.65)] ${
        compact ? 'w-full' : 'w-full'
      }`}
    >
      {/* Iconic Siemens Petrol Top Accent Bar */}
      <div className="h-1.5 w-full bg-gradient-to-r from-[#007a7a] via-[#009999] to-[#00b3b3]" />

      {/* Top Hardware Bezel */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-700/80 bg-[#141b24] px-3.5 py-2">
        <div className="flex items-center gap-2.5">
          <span className="font-sans text-sm font-black tracking-[0.18em] text-[#00b5b5]">SIEMENS</span>
          <span className="h-3.5 w-px bg-slate-700" />
          <span className="text-xs font-bold tracking-wider text-slate-200">SIPROTEC 5</span>
          <span className="rounded border border-[#009999]/60 bg-[#009999]/15 px-1.5 py-0.5 font-mono-num text-[10.5px] font-bold text-[#38d9d9]">
            {ied.model}
          </span>
          <span className="hidden font-mono-num text-[10px] text-slate-400 sm:inline">{ied.ied_id}</span>
        </div>

        <div className="flex items-center gap-2.5">
          {/* Dedicated Hardware RUN / ERROR LEDs */}
          <div className="flex items-center gap-2 rounded border border-slate-700/80 bg-[#0c1118] px-2 py-0.5 font-mono-num text-[9.5px]">
            <span className="inline-flex items-center gap-1 text-slate-300">
              <span
                className={`h-2 w-2 rounded-full ${
                  ledTestActive || Boolean(ied.leds.run ?? true)
                    ? 'bg-emerald-400 shadow-[0_0_6px_#34d399]'
                    : 'bg-slate-700'
                }`}
              />
              RUN
            </span>
            <span className="inline-flex items-center gap-1 text-slate-300">
              <span
                className={`h-2 w-2 rounded-full ${
                  ledTestActive || Boolean(ied.leds.error)
                    ? 'bg-red-500 shadow-[0_0_6px_#ef4444]'
                    : 'bg-slate-700'
                }`}
              />
              ERR
            </span>
          </div>

          {/* DIGSI 5 Front USB-B Port */}
          <div
            className="hidden items-center gap-1 rounded border border-slate-700/80 bg-[#0d131b] px-2 py-0.5 font-mono-num text-[9px] text-slate-400 md:inline-flex"
            title={`DIGSI 5 Front USB-B Port · MLFB ${orderCode}`}
          >
            <Usb className="h-3 w-3 text-[#00b5b5]" />
            <span>DIGSI 5</span>
          </div>

          {/* Audio Beep Toggle */}
          <button
            type="button"
            onClick={() => {
              const next = !soundOn;
              setSoundOn(next);
              if (next) playBeep(true, 1100, 40);
            }}
            className="cursor-pointer rounded border border-slate-700 bg-slate-900 p-1 text-slate-400 hover:border-slate-500 hover:text-slate-200"
            title={soundOn ? 'Mute front-panel keypad tones' : 'Enable front-panel keypad tones'}
            aria-label="Toggle front panel audio beep"
          >
            {soundOn ? <Volume2 className="h-3.5 w-3.5 text-[#00b5b5]" /> : <VolumeX className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* MLFB & Bay Strip */}
      <div className="flex items-center justify-between border-b border-slate-800/90 bg-[#10161e] px-3.5 py-1 font-mono-num text-[9.5px] text-slate-400">
        <span className="truncate">{ied.bay_name}</span>
        <span className="truncate text-slate-500">MLFB: {orderCode}</span>
      </div>

      {/* Upper Faceplate: Left 8 LEDs | Center Backlit LCD + F1-F4 | Right 8 LEDs */}
      <div className="grid grid-cols-[74px_minmax(0,1fr)_74px] gap-2 p-3 sm:grid-cols-[88px_minmax(0,1fr)_88px]">
        {/* Left 8-Channel LED Strip with Slide-in Label Strip */}
        <div className="flex flex-col justify-between rounded-md border border-slate-700/80 bg-[#0e141c] p-1.5">
          <div className="mb-1 border-b border-slate-800 pb-0.5 text-center font-mono-num text-[8px] font-semibold uppercase tracking-wider text-slate-500">
            LED 1–8
          </div>
          <div className="flex flex-1 flex-col justify-between gap-1">
            {leftLeds.map((led) => (
              <div
                key={led.ch}
                className="flex items-center gap-1.5 rounded bg-[#151d28] px-1 py-0.5"
                title={`LED ${led.ch}: ${led.label}`}
              >
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full border ${
                    led.on ? `${led.color} border-white/40` : 'border-slate-700 bg-slate-800/90'
                  }`}
                />
                <span className="truncate font-mono-num text-[8.5px] font-semibold text-slate-300">
                  {led.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Center High-Contrast Backlit SIPROTEC 5 Graphical LCD + Softkeys F1-F4 */}
        <div className="flex flex-col">
          {/* Recessed LCD Bezel */}
          <div className="flex flex-col overflow-hidden rounded-md border-2 border-slate-700 bg-[#041320] shadow-[inset_0_0_24px_rgba(14,165,233,0.16)]">
            {/* LCD Status Header */}
            <div className="flex items-center justify-between border-b border-cyan-800/80 bg-[#072235] px-2 py-1 font-mono-num text-[9.5px] font-bold">
              <div className="flex items-center gap-1.5">
                <span className="rounded bg-cyan-500/25 px-1 py-0.2 text-cyan-200">SG {activeGroup}</span>
                <span
                  className={`rounded px-1 py-0.2 ${
                    authority === 'LOCAL'
                      ? 'bg-amber-400/25 text-amber-200'
                      : 'bg-sky-500/20 text-sky-200'
                  }`}
                >
                  {authority}
                </span>
                <span
                  className={`rounded px-1 py-0.2 ${
                    mode === 'TEST'
                      ? 'bg-amber-500/30 text-amber-200'
                      : mode === 'BLOCKED'
                      ? 'bg-red-500/30 text-red-200'
                      : 'bg-emerald-500/20 text-emerald-200'
                  }`}
                >
                  {mode === 'BLOCKED' ? 'BLK' : mode}
                </span>
              </div>
              <span className="text-cyan-200">{fmt(telemetry?.frequency_hz ?? state.frequency_hz, 2)} Hz</span>
            </div>

            {/* LCD Body (Fixed Height Graphical Display) */}
            <div className="relative flex h-[212px] flex-col overflow-hidden bg-gradient-to-b from-[#061a2b] to-[#04111d] p-2 font-mono-num text-[10.5px] text-sky-100">
              {/* Screen Content */}
              {screen === 'CONTROL' && (
                <div className="flex h-full flex-col justify-between">
                  <div className="flex items-center justify-between border-b border-cyan-900/70 pb-1 text-[9.5px]">
                    <span className="font-bold text-cyan-300">BAY MIMIC · {ied.breaker_id}</span>
                    <span
                      className={`font-bold ${
                        breakerStatus === 'CLOSED'
                          ? 'text-emerald-300'
                          : breakerStatus === 'OPEN'
                          ? 'text-amber-300'
                          : 'text-red-300'
                      }`}
                    >
                      {breakerStatus}
                    </span>
                  </div>

                  {/* Interactive IEC Bay Mimic SVG + Live Telemetry */}
                  <div className="grid flex-1 grid-cols-[118px_minmax(0,1fr)] items-center gap-2 py-1">
                    <svg viewBox="0 0 118 122" className="h-[118px] w-[118px]">
                      {/* Busbar */}
                      <line x1="14" y1="12" x2="104" y2="12" stroke="#38BDF8" strokeWidth="3" />
                      <text x="59" y="8" textAnchor="middle" fill="#7DD3FC" fontSize="7.5" fontFamily="monospace">
                        BUSBAR
                      </text>
                      {/* Upper stem */}
                      <line x1="59" y1="12" x2="59" y2="34" stroke="#38BDF8" strokeWidth="1.8" />
                      {/* XCBR1 Circuit Breaker */}
                      <g
                        onClick={() => handleSwitchingButton(cbClosed ? 'OPEN' : 'CLOSE')}
                        className="cursor-pointer"
                      >
                        <rect
                          x="45"
                          y="34"
                          width="28"
                          height="28"
                          rx="2"
                          fill={
                            breakerStatus === 'CLOSED'
                              ? '#0EA5E9'
                              : breakerStatus === 'LOCKOUT' || breakerStatus === 'TRIPPED'
                              ? '#7F1D1D'
                              : '#041320'
                          }
                          stroke={
                            breakerStatus === 'LOCKOUT' || breakerStatus === 'TRIPPED'
                              ? '#F87171'
                              : breakerStatus === 'CLOSED'
                              ? '#7DD3FC'
                              : '#FBBF24'
                          }
                          strokeWidth="2"
                        />
                        {(breakerStatus === 'LOCKOUT' || breakerStatus === 'TRIPPED') && (
                          <>
                            <line x1="48" y1="37" x2="70" y2="59" stroke="#FCA5A5" strokeWidth="2" />
                            <line x1="70" y1="37" x2="48" y2="59" stroke="#FCA5A5" strokeWidth="2" />
                          </>
                        )}
                      </g>
                      <text x="79" y="51" fill="#BAE6FD" fontSize="7.5" fontFamily="monospace">
                        XCBR1
                      </text>

                      {/* Lower stem */}
                      <line
                        x1="59"
                        y1="62"
                        x2="59"
                        y2="106"
                        stroke={cbClosed ? '#38BDF8' : '#475569'}
                        strokeWidth="1.8"
                      />

                      {/* Earthing Switch XSWI1 */}
                      <line x1="59" y1="82" x2="78" y2="82" stroke="#94A3B8" strokeWidth="1.4" />
                      <line
                        x1="78"
                        y1="82"
                        x2={earthClosed ? '95' : '92'}
                        y2={earthClosed ? '82' : '71'}
                        stroke={earthClosed ? '#F59E0B' : '#64748B'}
                        strokeWidth="2"
                      />
                      <line x1="95" y1="82" x2="95" y2="95" stroke="#94A3B8" strokeWidth="1.4" />
                      <line x1="89" y1="95" x2="101" y2="95" stroke="#94A3B8" strokeWidth="1.4" />
                      <line x1="91" y1="98" x2="99" y2="98" stroke="#94A3B8" strokeWidth="1.2" />
                      <line x1="93" y1="101" x2="97" y2="101" stroke="#94A3B8" strokeWidth="1.1" />
                      <text x="77" y="69" fill={earthClosed ? '#FBBF24' : '#64748B'} fontSize="7" fontFamily="monospace">
                        XSWI1
                      </text>

                      {/* Feeder arrow */}
                      <polygon points="59,116 53,105 65,105" fill={cbClosed ? '#38BDF8' : '#475569'} />
                      <text x="10" y="114" fill="#7DD3FC" fontSize="7" fontFamily="monospace">
                        {ied.protected_element_id}
                      </text>
                    </svg>

                    {/* Live Bay Readout */}
                    <div className="space-y-1 text-[10px]">
                      <div className="flex justify-between">
                        <span className="text-cyan-400">P</span>
                        <span>{fmt(pri?.p_mw, 1)} MW</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-cyan-400">Q</span>
                        <span>{fmt(pri?.q_mvar, 1)} Mvar</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-cyan-400">Iavg</span>
                        <span>{fmt(pri?.ia_a, 1)} A</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-cyan-400">Vll</span>
                        <span>{fmt(pri?.vab_kv, 1)} kV</span>
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1 border-t border-cyan-900/70 pt-1 text-[8.5px]">
                        <span
                          className={`rounded px-1 py-0.5 ${
                            ciloOk ? 'bg-emerald-500/20 text-emerald-300' : 'bg-red-500/25 text-red-200'
                          }`}
                        >
                          CILO:{ciloOk ? 'OK' : 'BLK'}
                        </span>
                        <span
                          className={`rounded px-1 py-0.5 ${
                            syncOk ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/25 text-amber-200'
                          }`}
                        >
                          25:{syncOk ? 'SYNC' : 'OUT'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between border-t border-cyan-900/60 pt-0.5 text-[8.5px] text-cyan-400/90">
                    <span>Press [O] Open / [I] Close</span>
                    <span>[MENU] Main OS</span>
                  </div>
                </div>
              )}

              {screen === 'MENU' && (
                <div className="flex h-full flex-col">
                  <div className="mb-1 flex items-center justify-between border-b border-cyan-900/70 pb-0.5 text-[9.5px] font-bold text-cyan-300">
                    <span>MAIN MENU (KEYS 1–9)</span>
                    <span>{menuCursor + 1}/9</span>
                  </div>
                  <div className="grid flex-1 grid-cols-1 gap-0.5 overflow-y-auto pr-0.5">
                    {MAIN_MENU_ITEMS.map((item, idx) => {
                      const active = idx === menuCursor;
                      return (
                        <button
                          key={item.screen}
                          type="button"
                          onClick={() => {
                            setMenuCursor(idx);
                            navigateTo(item.screen);
                          }}
                          className={`flex cursor-pointer items-center justify-between rounded px-1.5 py-0.5 text-left text-[9.5px] transition ${
                            active
                              ? 'bg-cyan-400/25 font-bold text-white ring-1 ring-cyan-400/60'
                              : 'text-sky-200/85 hover:bg-cyan-900/40'
                          }`}
                        >
                          <span className="truncate">{item.label}</span>
                          <span className="text-[8.5px] text-cyan-300">{active ? '►' : ''}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {screen === 'MEASUREMENTS' && (
                <div className="flex h-full flex-col justify-between">
                  <div className="flex items-center justify-between border-b border-cyan-900/70 pb-0.5 text-[9.5px]">
                    <span className="font-bold text-cyan-300">MMXU1 · {secondaryMode ? 'SECONDARY' : 'PRIMARY'}</span>
                    <span className="text-sky-400">{ied.ct_ratio}</span>
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 py-1 text-[9.5px]">
                    <div className="flex justify-between">
                      <span className="text-cyan-400">IA</span>
                      <span>{secondaryMode ? `${fmt(sec?.ia_a, 2)} A` : `${fmt(pri?.ia_a, 1)} A`}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-cyan-400">VA</span>
                      <span>{secondaryMode ? `${fmt(sec?.va_v, 1)} V` : `${fmt(pri?.va_kv, 2)} kV`}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-cyan-400">IB</span>
                      <span>{secondaryMode ? `${fmt(sec?.ib_a, 2)} A` : `${fmt(pri?.ib_a, 1)} A`}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-cyan-400">VB</span>
                      <span>{secondaryMode ? `${fmt(sec?.vb_v, 1)} V` : `${fmt(pri?.vb_kv, 2)} kV`}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-cyan-400">IC</span>
                      <span>{secondaryMode ? `${fmt(sec?.ic_a, 2)} A` : `${fmt(pri?.ic_a, 1)} A`}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-cyan-400">VC</span>
                      <span>{secondaryMode ? `${fmt(sec?.vc_v, 1)} V` : `${fmt(pri?.vc_kv, 2)} kV`}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-cyan-400">IN</span>
                      <span>{secondaryMode ? `${fmt(sec?.in_a, 2)} A` : `${fmt(pri?.in_a, 1)} A`}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-cyan-400">cosφ</span>
                      <span>{fmt(pri?.pf, 3)}</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-1 border-t border-cyan-900/70 pt-1 text-[9px]">
                    <div className="rounded bg-[#04101a] px-1 py-0.5 text-center">
                      <div className="text-cyan-400">P</div>
                      <div>{fmt(pri?.p_mw, 1)} MW</div>
                    </div>
                    <div className="rounded bg-[#04101a] px-1 py-0.5 text-center">
                      <div className="text-cyan-400">Q</div>
                      <div>{fmt(pri?.q_mvar, 1)} Mvar</div>
                    </div>
                    <div className="rounded bg-[#04101a] px-1 py-0.5 text-center">
                      <div className="text-cyan-400">S</div>
                      <div>{fmt(pri?.s_mva, 1)} MVA</div>
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-cyan-900/70 pt-1 text-[9px] text-cyan-200">
                    {ied.model === '7UT85' || ied.model === '7SL87' ? (
                      <>
                        <span>Idiff: {fmt(pMeas?.i_diff_pu, 3)} pu</span>
                        <span>Istab: {fmt(pMeas?.i_stab_pu, 3)} pu</span>
                      </>
                    ) : (
                      <>
                        <span>Z: {fmt(pMeas?.z_ohm, 1)} Ω</span>
                        <span>R: {fmt(pMeas?.r_ohm, 1)} Ω</span>
                        <span>X: {fmt(pMeas?.x_ohm, 1)} Ω</span>
                      </>
                    )}
                  </div>
                </div>
              )}

              {screen === 'PHASOR' && (
                <div className="flex h-full flex-col">
                  <div className="mb-1 flex items-center justify-between border-b border-cyan-900/70 pb-0.5 text-[9px]">
                    <span className="font-bold text-cyan-300">
                      PHASOR DIAGRAM ({secondaryMode ? 'SEC' : 'PRI'})
                    </span>
                    <span className="text-sky-400">F2: Toggle PRI/SEC</span>
                  </div>
                  <div className="flex-1 overflow-hidden">
                    <SiprotecPhasorSvg telemetry={telemetry} secondaryMode={secondaryMode} />
                  </div>
                </div>
              )}

              {screen === 'FUNCTIONS' && (
                <div className="flex h-full flex-col">
                  <div className="mb-1 flex items-center justify-between border-b border-cyan-900/70 pb-0.5 text-[9.5px]">
                    <span className="font-bold text-cyan-300">PROTECTION FUNCTIONS</span>
                    <span className="text-sky-400">[OK] Toggle</span>
                  </div>
                  <div className="flex-1 space-y-1 overflow-y-auto pr-0.5">
                    {ied.functions.map((fn, idx) => {
                      const enabled = ied.function_states?.[fn] ?? true;
                      const active = idx === listCursor;
                      return (
                        <button
                          key={fn}
                          type="button"
                          onClick={() => {
                            setListCursor(idx);
                            void runCommand('TOGGLE_FUNCTION', { function: fn }, 'info');
                          }}
                          className={`flex w-full cursor-pointer items-center justify-between rounded px-2 py-1 text-[10px] ${
                            active
                              ? 'bg-cyan-400/25 text-white ring-1 ring-cyan-400/60'
                              : 'bg-[#04121d] text-sky-200 hover:bg-cyan-900/35'
                          }`}
                        >
                          <span>ANSI {fn}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${
                              enabled ? 'bg-emerald-500/25 text-emerald-300' : 'bg-red-500/25 text-red-300'
                            }`}
                          >
                            {enabled ? 'ON' : 'OFF'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {screen === 'SETTINGS' && (
                <div className="flex h-full flex-col">
                  <div className="mb-1 flex items-center justify-between border-b border-cyan-900/70 pb-0.5 text-[9px]">
                    <span className="font-bold text-cyan-300">SETTING GROUP</span>
                    <div className="flex gap-1">
                      {SETTING_GROUPS.map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => void runCommand('SWITCH_GROUP', { group: g }, 'info')}
                          className={`cursor-pointer rounded px-1.5 py-0.2 text-[9px] font-bold ${
                            activeGroup === g
                              ? 'bg-cyan-400 text-slate-950'
                              : 'bg-cyan-950 text-cyan-300 hover:bg-cyan-800'
                          }`}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex-1 space-y-0.5 overflow-y-auto pr-0.5">
                    {EDITABLE_PARAMS.map((param, idx) => {
                      const active = idx === listCursor;
                      const isEditing = editingSettingKey === param.key;
                      const rawVal = ied.settings[param.key];
                      return (
                        <button
                          key={param.key}
                          type="button"
                          onClick={() => {
                            setListCursor(idx);
                            if (param.type === 'curve') {
                              const cur = String(rawVal ?? 'SI');
                              const ci = IEC_CURVES.indexOf(cur as (typeof IEC_CURVES)[number]);
                              const nextCurve = IEC_CURVES[((ci >= 0 ? ci : 0) + 1) % IEC_CURVES.length];
                              void writeSettingValue(param.key, nextCurve);
                            } else {
                              setEditingSettingKey(param.key);
                              setNumericBuffer(String(rawVal ?? ''));
                            }
                          }}
                          className={`flex w-full cursor-pointer items-center justify-between rounded px-1.5 py-1 text-[9.5px] ${
                            active
                              ? 'bg-cyan-400/25 text-white ring-1 ring-cyan-400/60'
                              : 'text-sky-200 hover:bg-cyan-900/30'
                          }`}
                        >
                          <span>{param.label}</span>
                          <span className={isEditing ? 'rounded bg-amber-400/25 px-1 text-amber-200' : 'text-cyan-200'}>
                            {isEditing ? `${numericBuffer || '_'} ${param.unit}` : `${String(rawVal ?? '-')} ${param.unit}`}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <div className="mt-0.5 border-t border-cyan-900/60 pt-0.5 text-[8.5px] text-cyan-400">
                    {editingSettingKey ? 'Keypad/◄► to edit · [OK] Save · [ESC] Cancel' : 'Select row · [OK] or ◄/► to edit'}
                  </div>
                </div>
              )}

              {screen === 'FAULT_LOG' && (
                <div className="flex h-full flex-col">
                  <div className="mb-1 flex items-center justify-between border-b border-cyan-900/70 pb-0.5 text-[9.5px]">
                    <span className="font-bold text-cyan-300">FAULT LOG ({faultRecords.length})</span>
                    <span className="text-sky-400">F3: Detail</span>
                  </div>
                  {faultRecords.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center text-center text-[10px] text-cyan-400/75">
                      No fault records logged on {ied.ied_id}
                    </div>
                  ) : faultDetailIdx !== null && faultRecords[faultDetailIdx] ? (
                    <div className="flex flex-1 flex-col justify-between rounded bg-[#04111b] p-1.5 text-[9.5px]">
                      <div className="flex justify-between font-bold text-amber-300">
                        <span>#{String(faultRecords[faultDetailIdx].record_no).padStart(3, '0')} · {faultRecords[faultDetailIdx].ansi_function}</span>
                        <span>{faultRecords[faultDetailIdx].mode}</span>
                      </div>
                      <div className="grid grid-cols-2 gap-1 text-sky-200">
                        <span>Type: {faultRecords[faultDetailIdx].fault_type}</span>
                        <span>Time: {faultRecords[faultDetailIdx].time_short}</span>
                        <span>Ik: {fmt(faultRecords[faultDetailIdx].fault_current_ka, 2)} kA</span>
                        <span>Trip: {fmt(faultRecords[faultDetailIdx].trip_time_ms, 1)} ms</span>
                        <span>Dist: {fmt(faultRecords[faultDetailIdx].distance_pct, 0)}%</span>
                      </div>
                      <div className="rounded bg-cyan-950/60 p-1 text-[8.5px] text-cyan-200">
                        {faultRecords[faultDetailIdx].detail}
                      </div>
                    </div>
                  ) : (
                    <div className="flex-1 space-y-0.5 overflow-y-auto pr-0.5">
                      {faultRecords.slice(0, 8).map((rec, idx) => {
                        const active = idx === listCursor;
                        return (
                          <button
                            key={rec.id}
                            type="button"
                            onClick={() => {
                              setListCursor(idx);
                              setFaultDetailIdx(idx);
                            }}
                            className={`flex w-full cursor-pointer items-center justify-between rounded px-1.5 py-0.5 text-[9px] ${
                              active ? 'bg-cyan-400/25 text-white' : 'text-sky-200 hover:bg-cyan-900/30'
                            }`}
                          >
                            <span className="truncate">
                              #{String(rec.record_no).padStart(3, '0')} {rec.ansi_function} ({rec.fault_type})
                            </span>
                            <span className="shrink-0 text-amber-300">
                              {fmt(rec.fault_current_ka, 1)}kA · {fmt(rec.trip_time_ms, 0)}ms · {rec.mode}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {screen === 'BINARY_IO' && (
                <div className="flex h-full flex-col justify-between text-[9.5px]">
                  <div className="border-b border-cyan-900/70 pb-0.5 font-bold text-cyan-300">
                    BINARY I/O &amp; CFC INTERLOCK
                  </div>
                  <div className="grid grid-cols-2 gap-2 py-1">
                    <div className="space-y-0.5 rounded bg-[#04111b] p-1.5">
                      <div className="text-[8.5px] font-bold text-cyan-400">INPUTS (BI1–BI4)</div>
                      {[
                        ['BI1 CB Cls', bio.bi_cb_closed],
                        ['BI2 CB Opn', bio.bi_cb_open],
                        ['BI3 Earth', bio.bi_earth_closed],
                        ['BI4 ExtTr', bio.bi_ext_trip],
                      ].map(([lbl, val]) => (
                        <div key={String(lbl)} className="flex justify-between">
                          <span>{String(lbl)}</span>
                          <span className={val ? 'font-bold text-emerald-300' : 'text-slate-500'}>
                            {val ? 'HIGH' : 'LOW'}
                          </span>
                        </div>
                      ))}
                    </div>
                    <div className="space-y-0.5 rounded bg-[#04111b] p-1.5">
                      <div className="text-[8.5px] font-bold text-amber-400">OUTPUTS (BO1–BO4)</div>
                      {[
                        ['BO1 Trip', bio.bo_trip_coil],
                        ['BO2 Close', bio.bo_close_coil],
                        ['BO3 Alarm', bio.bo_alarm],
                        ['BO4 50BF', bio.bo_50bf],
                      ].map(([lbl, val]) => (
                        <div key={String(lbl)} className="flex justify-between">
                          <span>{String(lbl)}</span>
                          <span className={val ? 'font-bold text-red-300' : 'text-slate-500'}>
                            {val ? 'ACT' : 'OFF'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-cyan-900/70 pt-1 text-[8.5px]">
                    <span className={ciloOk ? 'text-emerald-300' : 'text-red-300'}>
                      CILO1.EnaCls={ciloOk ? 'TRUE' : 'FALSE'}
                    </span>
                    <span className={syncOk ? 'text-emerald-300' : 'text-amber-300'}>
                      RSYN1 ΔV:{fmt(telemetry?.synchrocheck?.delta_v_pct, 1)}% Δφ:{fmt(telemetry?.synchrocheck?.delta_angle_deg, 1)}°
                    </span>
                  </div>
                </div>
              )}

              {screen === 'TEST_COMM' && (
                <div className="flex h-full flex-col">
                  <div className="mb-1 flex items-center justify-between border-b border-cyan-900/70 pb-0.5 text-[9.5px]">
                    <span className="font-bold text-cyan-300">TEST &amp; COMMISSIONING</span>
                    <span className="text-amber-300">MODE: {mode}</span>
                  </div>
                  <div className="flex-1 space-y-1">
                    {[
                      { label: '1. LED Lamp Test (All 16 LEDs)', badge: ledTestActive ? 'RUNNING' : 'EXEC' },
                      { label: '2. Manual Trip Test (PTRC1)', badge: mode === 'TEST' ? 'SAFE' : 'LIVE' },
                      { label: '3. Cycle Mode (ON / TEST / BLK)', badge: mode },
                      { label: '4. Operate Earthing Sw (XSWI1)', badge: earthClosed ? 'CLOSED' : 'OPEN' },
                    ].map((row, idx) => (
                      <button
                        key={row.label}
                        type="button"
                        onClick={() => {
                          setListCursor(idx);
                          if (idx === 0) void triggerLedTest();
                          if (idx === 1) void runCommand('MANUAL_TRIP_TEST', {}, 'warn');
                          if (idx === 2) {
                            const nextMode: IedOperatingMode = mode === 'ON' ? 'TEST' : mode === 'TEST' ? 'BLOCKED' : 'ON';
                            void runCommand('SET_MODE', { mode: nextMode }, 'info');
                          }
                          if (idx === 3) void runCommand('TOGGLE_EARTHING', {}, 'info');
                        }}
                        className={`flex w-full cursor-pointer items-center justify-between rounded px-2 py-1 text-[9.5px] ${
                          listCursor === idx
                            ? 'bg-cyan-400/25 text-white ring-1 ring-cyan-400/60'
                            : 'bg-[#04121d] text-sky-200 hover:bg-cyan-900/35'
                        }`}
                      >
                        <span>{row.label}</span>
                        <span className="rounded bg-cyan-900/70 px-1.5 py-0.5 text-[8.5px] font-bold text-cyan-200">
                          {row.badge}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {screen === 'DEVICE_INFO' && (
                <div className="flex h-full flex-col justify-between text-[9px]">
                  <div className="border-b border-cyan-900/70 pb-0.5 font-bold text-cyan-300">
                    DEVICE &amp; IEC 61850 INFO
                  </div>
                  <div className="space-y-0.5 py-0.5">
                    <div className="flex justify-between">
                      <span className="text-cyan-400">Model / FW</span>
                      <span>SIPROTEC 5 {ied.model} · {firmware}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-cyan-400">MLFB</span>
                      <span className="truncate pl-2">{orderCode}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-cyan-400">IP / APPID</span>
                      <span>{ied.ip_address} · {ied.goose_appid}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-cyan-400">GOOSE MAC</span>
                      <span>{ied.goose_mac}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-cyan-400">GOOSE TX/RX</span>
                      <span>TX {ied.goose_tx_count ?? 0} · RX {ied.goose_rx_count ?? 0}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-cyan-400">CT / VT</span>
                      <span>{ied.ct_ratio} · {ied.vt_ratio}</span>
                    </div>
                  </div>
                  <div className="truncate border-t border-cyan-900/70 pt-0.5 text-[8.5px] text-sky-300">
                    LNs: {ied.logical_nodes.join(', ')}
                  </div>
                </div>
              )}

              {/* Two-Step SBOw Confirmation Popup Overlay */}
              {sboPopup && (
                <div className="absolute inset-1.5 z-10 flex flex-col justify-between rounded border-2 border-amber-400 bg-[#071c2d]/95 p-2 shadow-xl">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold text-amber-300">
                    <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                    <span>SBOw LOCAL SWITCHING CONFIRM</span>
                  </div>
                  <div className="space-y-0.5 text-[9.5px] text-sky-100">
                    <div>
                      Device: <strong className="text-white">{ied.breaker_id}</strong> ({ied.bay_name})
                    </div>
                    <div>
                      Command:{' '}
                      <strong className={sboPopup.action === 'OPEN' ? 'text-red-300' : 'text-emerald-300'}>
                        {sboPopup.action} BREAKER
                      </strong>
                    </div>
                    <div className="text-[8.5px] text-cyan-300">
                      CILO1: {ciloOk ? 'PASS' : 'BLOCK'} · ANSI 25: {syncOk ? 'SYNC OK' : bypassSync ? 'BYPASSED' : 'CHECK'}
                    </div>
                  </div>
                  <div className="flex items-center justify-between border-t border-cyan-800 pt-1 text-[9px]">
                    <span className="text-slate-300">[ESC] Cancel</span>
                    <span className="font-bold text-emerald-300">[OK] Execute {sboPopup.action}</span>
                  </div>
                </div>
              )}

              {/* Transient LCD Banner */}
              {lcdBanner && !sboPopup && (
                <div
                  className={`absolute right-1.5 bottom-1 left-1.5 z-10 truncate rounded border px-2 py-0.5 text-[9px] font-bold ${
                    lcdBanner.tone === 'error'
                      ? 'border-red-400/70 bg-red-950/95 text-red-200'
                      : lcdBanner.tone === 'warn'
                      ? 'border-amber-400/70 bg-amber-950/95 text-amber-200'
                      : lcdBanner.tone === 'ok'
                      ? 'border-emerald-400/70 bg-emerald-950/95 text-emerald-200'
                      : 'border-cyan-400/70 bg-cyan-950/95 text-cyan-100'
                  }`}
                >
                  {lcdBanner.text}
                </div>
              )}
            </div>

            {/* LCD Softkey Labels Footer */}
            <div className="grid grid-cols-4 border-t border-cyan-800/80 bg-[#072033] font-mono-num text-[8.5px] font-bold text-cyan-200">
              {softkeys.map((sk) => (
                <div
                  key={sk.id}
                  className="truncate border-r border-cyan-900/70 px-1 py-0.5 text-center last:border-r-0"
                >
                  {sk.label}
                </div>
              ))}
            </div>
          </div>

          {/* Physical Softkeys F1-F4 Directly Under LCD */}
          <div className="mt-1.5 grid grid-cols-4 gap-1.5">
            {softkeys.map((sk) => (
              <button
                key={sk.id}
                type="button"
                disabled={busy}
                onClick={sk.onClick}
                className="cursor-pointer rounded border border-slate-600 bg-gradient-to-b from-slate-700 to-slate-800 py-1 font-mono-num text-[9.5px] font-bold text-slate-100 shadow hover:border-cyan-500/70 hover:text-cyan-200 active:translate-y-px disabled:opacity-50"
                title={`${sk.id}: ${sk.label}`}
              >
                {sk.id}
              </button>
            ))}
          </div>
        </div>

        {/* Right 8-Channel LED Strip with Slide-in Label Strip */}
        <div className="flex flex-col justify-between rounded-md border border-slate-700/80 bg-[#0e141c] p-1.5">
          <div className="mb-1 border-b border-slate-800 pb-0.5 text-center font-mono-num text-[8px] font-semibold uppercase tracking-wider text-slate-500">
            LED 9–16
          </div>
          <div className="flex flex-1 flex-col justify-between gap-1">
            {rightLeds.map((led) => (
              <div
                key={led.ch}
                className="flex items-center justify-between gap-1 rounded bg-[#151d28] px-1 py-0.5"
                title={`LED ${led.ch}: ${led.label}`}
              >
                <span className="truncate font-mono-num text-[8.5px] font-semibold text-slate-300">
                  {led.label}
                </span>
                <span
                  className={`h-2.5 w-2.5 shrink-0 rounded-full border ${
                    led.on ? `${led.color} border-white/40` : 'border-slate-700 bg-slate-800/90'
                  }`}
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Lower Physical Control Deck */}
      <div className="border-t border-slate-700/80 bg-[#131a22] p-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[126px_minmax(0,1fr)_128px]">
          {/* Left Deck: Rotating LOCAL/REMOTE Keyswitch + Red O / Green I + Reset */}
          <div className="flex flex-col justify-between gap-2 rounded-lg border border-slate-700/70 bg-[#0e141b] p-2">
            {/* Rotating Keyswitch */}
            <div className="flex flex-col items-center">
              <div className="mb-1 flex w-full items-center justify-between font-mono-num text-[8.5px] font-bold">
                <span className={authority === 'REMOTE' ? 'text-sky-300' : 'text-slate-500'}>REMOTE</span>
                <span className={authority === 'LOCAL' ? 'text-amber-300' : 'text-slate-500'}>LOCAL</span>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={toggleAuthority}
                data-testid="siprotec-keyswitch"
                aria-label={`Control Authority Keyswitch (${authority})`}
                title={`Click to rotate keyswitch (${authority === 'LOCAL' ? 'LOCAL -> REMOTE' : 'REMOTE -> LOCAL'})`}
                className="group relative flex h-11 w-11 cursor-pointer items-center justify-center rounded-full border-2 border-slate-500 bg-gradient-to-br from-slate-600 via-slate-700 to-slate-900 shadow-inner hover:border-amber-400/80 disabled:opacity-50"
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full border border-slate-400/60 bg-slate-800 transition-transform duration-300 ${
                    authority === 'LOCAL' ? 'rotate-45' : '-rotate-45'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5 text-slate-200" />
                </span>
              </button>
              <span className="mt-1 font-mono-num text-[8px] uppercase text-slate-400">
                Key: {authority}
              </span>
            </div>

            {/* Iconic Siemens Red O (OPEN) & Green I (CLOSE) */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSwitchingButton('OPEN')}
                data-testid="siprotec-btn-open"
                aria-label="Open Breaker (O)"
                title="Local Control: OPEN Breaker (O)"
                className="flex cursor-pointer flex-col items-center justify-center rounded-md border border-red-400/70 bg-gradient-to-b from-red-600 to-red-700 py-1.5 font-mono-num text-white shadow hover:from-red-500 hover:to-red-600 active:translate-y-px disabled:opacity-50"
              >
                <span className="text-sm leading-none font-black">O</span>
                <span className="mt-0.5 text-[7.5px] font-semibold tracking-wider text-red-100">OPEN</span>
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSwitchingButton('CLOSE')}
                data-testid="siprotec-btn-close"
                aria-label="Close Breaker (I)"
                title="Local Control: CLOSE Breaker (I)"
                className="flex cursor-pointer flex-col items-center justify-center rounded-md border border-emerald-400/70 bg-gradient-to-b from-emerald-600 to-emerald-700 py-1.5 font-mono-num text-white shadow hover:from-emerald-500 hover:to-emerald-600 active:translate-y-px disabled:opacity-50"
              >
                <span className="text-sm leading-none font-black">I</span>
                <span className="mt-0.5 text-[7.5px] font-semibold tracking-wider text-emerald-100">CLOSE</span>
              </button>
            </div>

            {/* RESET LEDs & RST 86 */}
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                disabled={busy}
                onClick={() => void runCommand('RESET_LEDS', {}, 'info')}
                className="inline-flex cursor-pointer items-center justify-center gap-0.5 rounded border border-slate-600 bg-slate-800 py-1 font-mono-num text-[8.5px] font-bold text-slate-200 hover:border-slate-400 disabled:opacity-50"
                title="Reset transient LEDs (preserves 86 Lockout)"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                RESET
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runCommand('RESET_86', {}, 'ok')}
                className="cursor-pointer rounded border border-amber-500/60 bg-amber-600/20 py-1 font-mono-num text-[8.5px] font-bold text-amber-200 hover:bg-amber-600/35 disabled:opacity-50"
                title="Reset ANSI 86 Lockout Relay & Clear Latched LEDs"
              >
                RST 86
              </button>
            </div>
          </div>

          {/* Center Deck: 4-Way Navigation D-Pad + OK / ESC / MENU + Quick Function Keys K1-K6 */}
          <div className="flex flex-col justify-between gap-2 rounded-lg border border-slate-700/70 bg-[#0e141b] p-2">
            {/* D-Pad + ESC/MENU */}
            <div className="flex items-center justify-center gap-2">
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => navigateTo('MENU')}
                  className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-2 py-1 font-mono-num text-[9px] font-bold text-cyan-200 hover:border-cyan-500"
                >
                  MENU
                </button>
                <button
                  type="button"
                  onClick={handleEsc}
                  className="cursor-pointer rounded border border-slate-600 bg-slate-800 px-2 py-1 font-mono-num text-[9px] font-bold text-slate-200 hover:border-slate-400"
                >
                  ESC
                </button>
              </div>

              {/* 3x3 D-Pad */}
              <div className="grid grid-cols-3 gap-1">
                <div />
                <button
                  type="button"
                  onClick={handleUp}
                  aria-label="Up"
                  className="flex h-7 w-8 cursor-pointer items-center justify-center rounded border border-slate-600 bg-slate-800 text-slate-200 hover:border-cyan-400"
                >
                  <ChevronUp className="h-3.5 w-3.5" />
                </button>
                <div />
                <button
                  type="button"
                  onClick={() => handleLeftRight(-1)}
                  aria-label="Left"
                  className="flex h-7 w-8 cursor-pointer items-center justify-center rounded border border-slate-600 bg-slate-800 text-slate-200 hover:border-cyan-400"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleOk}
                  data-testid="siprotec-btn-ok"
                  className="flex h-7 w-8 cursor-pointer items-center justify-center rounded border border-[#00b5b5] bg-[#007a7a] font-mono-num text-[9.5px] font-black text-white shadow hover:bg-[#009999]"
                >
                  OK
                </button>
                <button
                  type="button"
                  onClick={() => handleLeftRight(1)}
                  aria-label="Right"
                  className="flex h-7 w-8 cursor-pointer items-center justify-center rounded border border-slate-600 bg-slate-800 text-slate-200 hover:border-cyan-400"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
                <div />
                <button
                  type="button"
                  onClick={handleDown}
                  aria-label="Down"
                  className="flex h-7 w-8 cursor-pointer items-center justify-center rounded border border-slate-600 bg-slate-800 text-slate-200 hover:border-cyan-400"
                >
                  <ChevronDown className="h-3.5 w-3.5" />
                </button>
                <div />
              </div>
            </div>

            {/* 6 Quick Function Keys (K1-K6) */}
            <div className="grid grid-cols-3 gap-1 border-t border-slate-800 pt-1.5">
              <button
                type="button"
                disabled={busy}
                onClick={() => void triggerLedTest()}
                className="cursor-pointer rounded border border-slate-700 bg-slate-900 px-1 py-1 font-mono-num text-[8px] font-semibold text-slate-200 hover:border-cyan-500/70 hover:text-cyan-200"
                title="K1: LED Lamp Test"
              >
                K1: LED Test
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runCommand('RESET_86', {}, 'ok')}
                className="cursor-pointer rounded border border-slate-700 bg-slate-900 px-1 py-1 font-mono-num text-[8px] font-semibold text-amber-200 hover:border-amber-500/70"
                title="K2: Reset 86 Lockout"
              >
                K2: Reset 86
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={cycleGroupAB}
                className="cursor-pointer rounded border border-slate-700 bg-slate-900 px-1 py-1 font-mono-num text-[8px] font-semibold text-sky-200 hover:border-sky-500/70"
                title="K3: Toggle Setting Group A / B"
              >
                K3: SG A/B
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={toggleTestMode}
                className={`cursor-pointer rounded border px-1 py-1 font-mono-num text-[8px] font-semibold ${
                  mode === 'TEST'
                    ? 'border-amber-400/80 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-500/70'
                }`}
                title="K4: Toggle TEST / ON Mode"
              >
                K4: Test Mode
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runCommand('MANUAL_TRIP_TEST', {}, 'warn')}
                className="cursor-pointer rounded border border-slate-700 bg-slate-900 px-1 py-1 font-mono-num text-[8px] font-semibold text-red-200 hover:border-red-500/70"
                title="K5: Manual Trip Test"
              >
                K5: Trip Test
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runCommand('TOGGLE_EARTHING', {}, 'info')}
                className={`cursor-pointer rounded border px-1 py-1 font-mono-num text-[8px] font-semibold ${
                  earthClosed
                    ? 'border-amber-400/80 bg-amber-500/20 text-amber-200'
                    : 'border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-500/70'
                }`}
                title="K6: Operate Earthing Switch (when CB Open)"
              >
                K6: Earth Sw
              </button>
            </div>
          </div>

          {/* Right Deck: Numeric Keypad (0-9, ., DEL) */}
          <div className="flex flex-col justify-center rounded-lg border border-slate-700/70 bg-[#0e141b] p-2">
            <div className="grid grid-cols-3 gap-1">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'DEL'].map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleNumKey(k)}
                  aria-label={k === 'DEL' ? 'Delete' : `Key ${k}`}
                  className="flex h-7 cursor-pointer items-center justify-center rounded border border-slate-700 bg-slate-800/90 font-mono-num text-[10px] font-bold text-slate-200 hover:border-cyan-500/70 hover:text-white active:translate-y-px"
                >
                  {k === 'DEL' ? <Delete className="h-3 w-3" /> : k}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
