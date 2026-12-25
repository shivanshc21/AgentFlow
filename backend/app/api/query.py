import asyncio
import logging
import time

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse

from app.agents.workflow import graph
from app.db.document_repository import save_agent_run

router = APIRouter()
logger = logging.getLogger(__name__)


@router.get("/query")
async def query_rag(q: str):
    cleaned = q.strip()
    if not cleaned:
        raise HTTPException(status_code=400, detail="Query parameter 'q' cannot be empty")

    t0 = time.perf_counter()
    try:
        # Run blocking graph.invoke() in the default thread pool
        loop = asyncio.get_running_loop()
        # pyrefly: ignore [incompatible-overload-residual]
        result = await loop.run_in_executor(
            None,
            graph.invoke,
            {
                "query": cleaned,
                "context": "",
                "chunks": [],
                "plan": "",
                "answer": "",
                "critique": "",
                "stages": [],
            },
        )

        duration_ms = int((time.perf_counter() - t0) * 1000)
        stages = result.get("stages", [])
        has_error = any(s.get("status") == "error" for s in stages)
        run_status = "failed" if has_error else "completed"

        try:
            save_agent_run(cleaned, run_status, duration_ms, stages)
        except Exception as log_err:
            logger.warning(f"Failed to persist agent run: {log_err}")

        return {
            "query": cleaned,
            "plan": result.get("plan", ""),
            "answer": result.get("answer", ""),
            "critique": result.get("critique", ""),
            "chunks": result.get("chunks", []),
            "stages": stages,
            "duration_ms": duration_ms,
        }
    except Exception as e:
        duration_ms = int((time.perf_counter() - t0) * 1000)
        try:
            save_agent_run(cleaned, "failed", duration_ms, [])
        except Exception:
            pass
        return JSONResponse(status_code=500, content={"error": str(e)})
