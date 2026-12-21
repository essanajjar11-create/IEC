# IEEE 9-Bus & IEEE 33-Bus IEC Power System Design, SIPROTEC 5 Automation & Web SCADA

A complete, mathematically verified full-stack engineering simulator implementing all five phases from [project_roadmap.md](./project_roadmap.md):

1. **Dual Standard Networks & Load Modeling**
   - **IEEE 9-Bus (WSCC 9-Bus)** adapted to **IEC 60038** (`50 Hz`, `220 kV / 18 kV / 15.75 kV / 11 kV`).
   - **IEEE 33-Bus (Baran & Wu 1989)** radial distribution feeder (`50 Hz`, `12.66 kV`, `3.715 MW / 2.300 Mvar`, 5 tie switches `TS1..TS5`).
   - Voltage-dependent **ZIP load models** (`constant_pq`, `residential`, `industrial`, `commercial`, `constant_z`) and **24-hour load profiles**.
2. **Power Flow Engine (Pure NumPy from Scratch)**
   - **Newton-Raphson (NR)** (full polar Jacobian with ZIP derivatives).
   - **Modified Newton-Raphson (MNR)** (Iwamoto optimal damping multiplier + PV Q-limit switching + OLTC tap control).
   - **Fast Decoupled Load Flow (FDLF)** (Stott-Alsac XB variant — demonstrates fast convergence on IEEE 9-Bus and high `R/X` sensitivity on IEEE 33-Bus).
   - **Backward/Forward Sweep (BFS)** (tree-traversal radial solver for IEEE 33-Bus with automatic loop rejection).
   - Graph connectivity pre-check from Slack bus(es) cleanly handles islanded/de-energized buses without singular matrices.
3. **IEC Engineering Design Engine**
   - **IEC 60909-0** Short-Circuit solver (`I''k3`, `ip`, `Ib`, `Ith`, `S''k`, `I''k1`, `I''k2`, `kappa`, `R/X`, `KG`, `KT`).
   - **IEC 60038** voltage limits compliance.
   - **IEC 60076** power transformer schedule.
   - **IEC 62271-100** circuit breaker breaking/making adequacy (`PASS`/`FAIL`).
   - **IEC 61869** CT/VT sizing schedule.
   - **IEC 60255-151** IDMT protection coordination curves (`SI`, `VI`, `EI`, `LTI`) with CTI grading verification.
4. **SIPROTEC 5 Automation & IEC 61850 Digital Twin**
   - Virtual Siemens SIPROTEC 5 relay rack: `7SA87`, `7SL87`, `7UT85`, `7SJ85` with live front-panel LEDs, editable settings, and Logical Nodes (`LLN0`, `MMXU1`, `XCBR1`, `CSWI1`, `CILO1`, `PTOC1`, `PIOC1`, `PDIS1`, `PDIF1`, `RREC1`, `RBRF1`, `PTRC1`).
   - **CFC Logic Engine**: `CILO1` bay interlocking, `79` Auto-Reclose (transient vs permanent `86` lockout), `50BF` Breaker Failure GOOSE back-trip, and **IEEE 33-Bus FLISR** self-healing tie-switch restoration.
   - **IEC 61850-6 Edition 2.1 SCL XML** generator exporting `.scd` (`substation_ieee9.scd`, `substation_ieee33.scd`) and `.icd` (`7SA87.icd`, `7SL87.icd`, `7UT85.icd`, `7SJ85.icd`).
   - **Live Protocol Bus**: IEC 61850 GOOSE & MMS frame inspection plus an embedded pure-Python asyncio **Modbus TCP slave** on `127.0.0.1:5020` (`FC01`, `FC03`, `FC05`).
5. **Interactive Web SCADA & Simulation Interface**
   - React + TypeScript + Vite + Tailwind CSS v4 + Recharts + Lucide React dark control-room UI.
   - Six views: **Live SCADA SLD** (IEC 60617 SVG), **Power Flow Lab**, **IEC Design & SC**, **SIPROTEC 5 & CFC**, **IEC 61850 & Modbus**, and **Alarms, SOE & Trends**.

---

## Project Structure

```text
iec/
├── backend/
│   ├── app/
│   │   ├── api/routes.py               # REST + WebSocket API
│   │   ├── core/
│   │   │   ├── networks/               # IEEE 9-Bus & IEEE 33-Bus datasets
│   │   │   ├── siprotec5/              # IED models, CFC engine, SCL XML, GOOSE/MMS, Modbus TCP
│   │   │   ├── iec_design.py           # IEC 60909 / 60038 / 60076 / 62271 / 61869 / 60255
│   │   │   ├── load_models.py          # ZIP models & 24h load profiles
│   │   │   └── power_flow.py           # NR, MNR, FDLF, BFS solvers
│   │   ├── models/schemas.py           # Pydantic V2 request schemas
│   │   ├── services/simulation_manager.py
│   │   └── main.py
│   ├── generated_scl/                  # Auto-generated .scd and .icd XML files
│   ├── tests/                          # Pytest verification suite
│   └── pyproject.toml
├── frontend/
│   ├── src/
│   │   ├── components/                 # HeaderBar, SidebarNav, SldCanvas, InspectorDrawer, PlaybackBar
│   │   ├── views/                      # PowerFlow, IecDesign, Siprotec, Iec61850, AlarmsSoe
│   │   ├── services/api.ts
│   │   └── types/scada.ts
│   └── package.json
├── start_project.ps1                   # One-click PowerShell launcher
└── project_roadmap.md
```

---

## Quick Start

### Option 1: One-Click Launcher (Windows PowerShell)
```powershell
.\start_project.ps1
```
This launches:
- **FastAPI Backend**: `http://127.0.0.1:8000` (API docs at `/docs`)
- **Modbus TCP Slave**: `127.0.0.1:5020` (`FC01`, `FC03`, `FC05`)
- **Web SCADA UI**: `http://localhost:5173`

### Option 2: Manual Start
Backend:
```powershell
cd backend
.\.venv\Scripts\uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
Frontend:
```powershell
cd frontend
npm run dev
```

---

## Running Verification Tests

```powershell
# Backend tests (disable Modbus socket during tests)
cd backend
$env:ENABLE_MODBUS="0"
.\.venv\Scripts\pytest -v

# Frontend TypeScript check & production build
cd ..\frontend
npx tsc --noEmit && npm run build
```

---

## GitHub Pages Deployment

A GitHub Actions workflow (`.github/workflows/deploy-pages.yml`) builds the frontend and deploys it to GitHub Pages on every push to `main`:

- **URL**: `https://essanajjar11-create.github.io/IEC/`
- The build uses the `/IEC/` base path (`vite.config.ts`).
- GitHub Pages can only host static files, so the Python backend cannot run there. When the API is unreachable, the frontend switches to **static demo mode** automatically: it loads precomputed data from `frontend/public/demo/` and simulates switching / IED actions in the browser. A banner shows when demo mode is active.
- To point the Pages build at a live backend, set a repository variable / build env `VITE_API_BASE_URL=https://your-backend.example.com` (CORS must allow the Pages origin).

Regenerate the demo snapshots (after backend changes):
```powershell
cd backend
.\.venv\Scripts\python scripts\build_demo_data.py
```

---

## Modbus TCP Register Map (`127.0.0.1:5020`)

| Address | Type | Signal | Scaling |
| :--- | :--- | :--- | :--- |
| `0` | Holding (FC03) | System Frequency | `value * 0.01` Hz |
| `1` | Holding (FC03) | Total Generation | `value * 0.1` MW |
| `2` | Holding (FC03) | Total Load | `value * 0.1` MW |
| `3` | Holding (FC03) | Total Losses | `value * 0.01` MW |
| `10+i` | Holding (FC03) | Bus Voltage (`bus_id`) | `value * 0.0001` p.u. |
| `0..N` | Coil (FC01 / FC05) | Breaker Closed Status | `1 = CLOSED`, `0 = OPEN` |
