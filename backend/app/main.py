from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes import router
from app.services.simulation_manager import sim_manager


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await sim_manager.start()
    yield
    await sim_manager.stop()


app = FastAPI(
    title="IEC Grid & SIPROTEC 5 SCADA Simulator",
    version="1.0.0",
    description="IEEE 9-Bus & IEEE 33-Bus IEC 60909 / 60038 / 60076 / 62271 / 61869 / 60255 / 61850 power system simulator with virtual SIPROTEC 5 protection, CFC automation, Modbus TCP, and Web SCADA.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(router)
