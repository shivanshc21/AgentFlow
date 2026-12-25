import asyncio
import json
import logging
import os
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text

load_dotenv()

logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))
logger = logging.getLogger(__name__)

from app.api.query import router as query_router
from app.api.upload import router as upload_router
from app.db.database import engine, init_db
from app.llm.gemini_client import check_connection, is_configured
from app.websocket.chat_socket import router as websocket_router


def _parse_cors_origins() -> list[str]:
    raw = os.getenv("CORS_ORIGINS")
    if not raw:
        return ["http://localhost:3000", "http://127.0.0.1:3000"]
    try:
        parsed = json.loads(raw)
        if isinstance(parsed, list):
            return [str(o) for o in parsed]
    except json.JSONDecodeError:
        pass
    return [origin.strip() for origin in raw.split(",") if origin.strip()]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="AgentFlow",
    description="Multi-agent RAG system with Gemini",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_parse_cors_origins(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(upload_router, prefix="/api")
app.include_router(query_router, prefix="/api")
app.include_router(websocket_router, prefix="/api")


@app.get("/")
async def root():
    return {"message": "AgentFlow running", "llm": "Google Gemini"}


@app.get("/health")
async def health(check_llm: bool = False):
    """Check service health. Pass ?check_llm=true to perform a live Gemini ping."""
    db_status = "disconnected"
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        db_status = "connected"
    except Exception as e:
        logger.error(f"Database health check failed: {str(e)}")

    if check_llm:
        loop = asyncio.get_running_loop()
        gemini_ok = await loop.run_in_executor(None, check_connection)
        gemini_status = "connected" if gemini_ok else "disconnected"
    else:
        gemini_status = "configured" if is_configured() else "unconfigured"

    is_healthy = db_status == "connected" and (
        (gemini_status == "connected") if check_llm else True
    )

    return {
        "status": "healthy" if is_healthy else "degraded",
        "database": db_status,
        "gemini": gemini_status,
    }