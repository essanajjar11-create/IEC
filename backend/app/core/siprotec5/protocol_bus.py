from __future__ import annotations

import asyncio
import struct
from collections import deque
from datetime import datetime, timezone
from typing import Callable


def _utc_iso_ms() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


class ProtocolBus:
    """In-memory ring buffer tracking IEC 61850 GOOSE and MMS protocol frames."""

    def __init__(self, max_frames: int = 200) -> None:
        self.goose_frames: deque[dict] = deque(maxlen=max_frames)
        self.mms_frames: deque[dict] = deque(maxlen=max_frames)
        self._st_counters: dict[str, int] = {}
        self._sq_counters: dict[str, int] = {}

    def publish_goose(
        self,
        source_ied: str,
        mac: str,
        app_id: str,
        signal: str,
        value: bool | str,
        latency_ms: float = 2.4,
    ) -> dict:
        key = f"{source_ied}:{signal}"
        st_num = self._st_counters.get(key, 0) + 1
        self._st_counters[key] = st_num
        sq_num = 0
        self._sq_counters[key] = sq_num
        frame = {
            "protocol": "GOOSE",
            "timestamp": _utc_iso_ms(),
            "source_ied": source_ied,
            "gocbRef": f"{source_ied}CTRL/LLN0$GO$gcb_{source_ied}",
            "datSet": f"{source_ied}CTRL/LLN0$DS_GOOSE_TRIP",
            "mac": mac,
            "appID": app_id,
            "stNum": st_num,
            "sqNum": sq_num,
            "signal": signal,
            "value": str(value),
            "latency_ms": round(latency_ms, 2),
        }
        self.goose_frames.appendleft(frame)
        return frame

    def publish_mms(
        self,
        ied_id: str,
        ld_ln_do: str,
        value: float | str,
        unit: str = "",
    ) -> dict:
        frame = {
            "protocol": "MMS",
            "timestamp": _utc_iso_ms(),
            "ied_id": ied_id,
            "reference": f"{ied_id}{ld_ln_do}",
            "value": value,
            "unit": unit,
            "quality": "GOOD (0x0000)",
        }
        self.mms_frames.appendleft(frame)
        return frame

    def get_messages(self, limit: int = 80) -> dict:
        return {
            "goose": list(self.goose_frames)[:limit],
            "mms": list(self.mms_frames)[:limit],
            "goose_count": len(self.goose_frames),
            "mms_count": len(self.mms_frames),
        }

    def clear(self) -> None:
        self.goose_frames.clear()
        self.mms_frames.clear()
        self._st_counters.clear()
        self._sq_counters.clear()


class AsyncModbusTcpServer:
    """Lightweight pure-Python asyncio Modbus TCP slave (FC01 Read Coils, FC03 Read Holding Regs, FC05 Write Single Coil)."""

    def __init__(
        self,
        host: str = "127.0.0.1",
        port: int = 5020,
        on_coil_write: Callable[[int, bool], None] | None = None,
    ) -> None:
        self.host = host
        self.port = port
        self.on_coil_write = on_coil_write
        self.holding_registers: list[int] = [0] * 128
        self.coils: list[bool] = [False] * 32
        self.register_meta: list[dict] = []
        self.coil_meta: list[dict] = []
        self._server: asyncio.AbstractServer | None = None
        self.running = False

    def sync_state(self, pf_dict: dict, breakers: list[dict], frequency_hz: float = 50.0) -> None:
        regs = [0] * 128
        meta = []
        # Reg 0: Frequency (Hz * 100)
        regs[0] = int(round(frequency_hz * 100))
        meta.append({"address": 0, "name": "System Frequency", "raw": regs[0], "scaled": f"{frequency_hz:.2f} Hz", "scale": 0.01})
        # Reg 1: Total Gen MW (* 10)
        regs[1] = max(0, min(65535, int(round(pf_dict.get("total_gen_mw", 0.0) * 10))))
        meta.append({"address": 1, "name": "Total Generation MW", "raw": regs[1], "scaled": f"{pf_dict.get('total_gen_mw', 0.0):.2f} MW", "scale": 0.1})
        # Reg 2: Total Load MW (* 10)
        regs[2] = max(0, min(65535, int(round(pf_dict.get("total_load_mw", 0.0) * 10))))
        meta.append({"address": 2, "name": "Total Load MW", "raw": regs[2], "scaled": f"{pf_dict.get('total_load_mw', 0.0):.2f} MW", "scale": 0.1})
        # Reg 3: Total Losses MW (* 100)
        regs[3] = max(0, min(65535, int(round(pf_dict.get("total_loss_mw", 0.0) * 100))))
        meta.append({"address": 3, "name": "Total Losses MW", "raw": regs[3], "scaled": f"{pf_dict.get('total_loss_mw', 0.0):.3f} MW", "scale": 0.01})

        # Bus voltages starting at Reg 10 (p.u. * 10000)
        for idx, b in enumerate(pf_dict.get("buses", [])[:40]):
            addr = 10 + idx
            val = max(0, min(65535, int(round(b["v_pu"] * 10000))))
            regs[addr] = val
            meta.append({"address": addr, "name": f"Bus {b['bus_id']} Voltage ({b['name']})", "raw": val, "scaled": f"{b['v_pu']:.4f} p.u.", "scale": 0.0001})

        self.holding_registers = regs
        self.register_meta = meta

        coils = [False] * 32
        cmeta = []
        for idx, cb in enumerate(breakers[:32]):
            coils[idx] = bool(cb.get("is_closed", False))
            cmeta.append({"address": idx, "breaker_id": cb["breaker_id"], "name": cb["name"], "value": coils[idx], "status": cb["status"]})
        self.coils = coils
        self.coil_meta = cmeta

    async def start(self) -> None:
        try:
            self._server = await asyncio.start_server(self._handle_client, self.host, self.port)
            self.running = True
        except OSError:
            self.running = False

    async def stop(self) -> None:
        if self._server is not None:
            self._server.close()
            await self._server.wait_closed()
            self._server = None
        self.running = False

    async def _handle_client(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        try:
            while True:
                mbap = await reader.readexactly(7)
                tx_id, proto_id, length, unit_id = struct.unpack(">HHHB", mbap)
                if proto_id != 0 or length < 2:
                    break
                pdu = await reader.readexactly(length - 1)
                fc = pdu[0]
                resp_pdu = self._process_pdu(fc, pdu[1:])
                resp_mbap = struct.pack(">HHHB", tx_id, 0, len(resp_pdu) + 1, unit_id)
                writer.write(resp_mbap + resp_pdu)
                await writer.drain()
        except (asyncio.IncompleteReadError, ConnectionResetError, OSError):
            pass
        finally:
            writer.close()
            try:
                await writer.wait_closed()
            except OSError:
                pass

    def _process_pdu(self, fc: int, data: bytes) -> bytes:
        # FC01: Read Coils
        if fc == 1 and len(data) >= 4:
            start, qty = struct.unpack(">HH", data[:4])
            qty = max(1, min(qty, 32))
            byte_count = (qty + 7) // 8
            payload = bytearray(byte_count)
            for i in range(qty):
                idx = start + i
                if 0 <= idx < len(self.coils) and self.coils[idx]:
                    payload[i // 8] |= 1 << (i % 8)
            return struct.pack(">BB", 1, byte_count) + bytes(payload)

        # FC03: Read Holding Registers
        if fc == 3 and len(data) >= 4:
            start, qty = struct.unpack(">HH", data[:4])
            qty = max(1, min(qty, 64))
            vals = [
                self.holding_registers[start + i] if 0 <= (start + i) < len(self.holding_registers) else 0
                for i in range(qty)
            ]
            body = struct.pack(f">{qty}H", *vals)
            return struct.pack(">BB", 3, qty * 2) + body

        # FC05: Write Single Coil
        if fc == 5 and len(data) >= 4:
            addr, raw_val = struct.unpack(">HH", data[:4])
            state = raw_val == 0xFF00
            if 0 <= addr < len(self.coils):
                self.coils[addr] = state
                if self.on_coil_write:
                    self.on_coil_write(addr, state)
            return struct.pack(">BHH", 5, addr, raw_val)

        # Exception: Illegal Function (0x01)
        return struct.pack(">BB", fc | 0x80, 0x01)

    def get_register_map(self) -> dict:
        return {
            "host": self.host,
            "port": self.port,
            "running": self.running,
            "supported_fc": ["FC01 (Read Coils)", "FC03 (Read Holding Registers)", "FC05 (Write Single Coil)"],
            "holding_registers": self.register_meta,
            "coils": self.coil_meta,
        }
