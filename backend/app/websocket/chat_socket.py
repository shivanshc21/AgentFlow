import asyncio
import json
import logging
import time

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.db.document_repository import save_agent_run
from app.llm.gemini_client import generate, generate_stream
from app.rag.retriever import format_chunks, retrieve_chunks

router = APIRouter()
logger = logging.getLogger(__name__)


def _extract_query(raw_message: str) -> str:
    try:
        payload = json.loads(raw_message)
        if isinstance(payload, dict) and isinstance(payload.get("query"), str):
            return payload["query"].strip()
        if isinstance(payload, str):
            return payload.strip()
    except json.JSONDecodeError:
        pass
    return raw_message.strip()


@router.websocket("/ws/chat")
async def websocket_chat(websocket: WebSocket):
    await websocket.accept()
    logger.info("WebSocket client connected")

    loop = asyncio.get_running_loop()

    try:
        while True:
            raw_message = await websocket.receive_text()
            query = _extract_query(raw_message)

            if not query:
                await websocket.send_json({"type": "error", "content": "Query cannot be empty"})
                await websocket.send_json({"type": "end"})
                continue

            t_start = time.perf_counter()
            stages: list[dict] = []

            try:
                # 1. Retriever
                await websocket.send_json({"type": "stage", "stage": "Retriever", "status": "running"})
                t_ret = time.perf_counter()
                results = await loop.run_in_executor(None, retrieve_chunks, query, 5)
                chunks = format_chunks(results)
                context_text = "\n\n".join(c["content"] for c in chunks)
                ret_duration = int((time.perf_counter() - t_ret) * 1000)
                stages.append({
                    "name": "Retriever",
                    "status": "completed",
                    "duration": ret_duration,
                    "details": f"Retrieved {len(chunks)} relevant chunks",
                })
                await websocket.send_json({
                    "type": "stage",
                    "stage": "Retriever",
                    "status": "completed",
                    "duration": ret_duration,
                })
                await websocket.send_json({"type": "chunks", "chunks": chunks})

                # 2. Planner
                await websocket.send_json({"type": "stage", "stage": "Planner", "status": "running"})
                t_plan = time.perf_counter()
                plan_text = ""
                plan_error: str | None = None
                try:
                    plan_prompt = (
                        "Break this question into a concise, numbered plan (3–5 short steps).\n"
                        "Use clean Markdown with **bold** step labels. Keep each step to one short sentence.\n\n"
                        f"Question:\n{query}\n"
                    )
                    plan_text = await loop.run_in_executor(None, generate, plan_prompt, 2000)
                except Exception as exc:
                    plan_error = str(exc)
                    plan_text = f"Error generating plan: {plan_error}"
                plan_duration = int((time.perf_counter() - t_plan) * 1000)
                stages.append({
                    "name": "Planner",
                    "status": "error" if plan_error else "completed",
                    "duration": plan_duration,
                    "details": plan_error or "Generated reasoning plan",
                })
                await websocket.send_json({
                    "type": "stage",
                    "stage": "Planner",
                    "status": "error" if plan_error else "completed",
                    "duration": plan_duration,
                })
                await websocket.send_json({"type": "plan", "content": plan_text})

                # 3. Writer (streamed off the event loop)
                await websocket.send_json({"type": "stage", "stage": "Writer", "status": "running"})
                t_write = time.perf_counter()
                writer_prompt = (
                    "You are AgentFlow, a precise document assistant.\n"
                    "Answer the user's question strictly using the provided context.\n\n"
                    "Formatting guidelines:\n"
                    "- Start with a concise 1–2 sentence direct answer.\n"
                    "- Organize details using clean Markdown: short `###` headings for multi-part answers, "
                    "bullet points with **bold labels**, and Markdown tables when comparing or listing structured fields.\n"
                    "- Keep paragraphs short and scannable; avoid walls of text or unnecessary filler.\n"
                    "- If the context does not contain the requested information, state clearly what is missing instead of guessing.\n\n"
                    f"Context:\n{context_text}\n\n"
                    f"Plan:\n{plan_text}\n\n"
                    f"Question:\n{query}\n\n"
                    "Final Answer:\n"
                )

                queue: asyncio.Queue[tuple[str, str | None]] = asyncio.Queue()

                def _produce():
                    try:
                        for chunk in generate_stream(writer_prompt, 2000):
                            loop.call_soon_threadsafe(queue.put_nowait, ("chunk", chunk))
                        loop.call_soon_threadsafe(queue.put_nowait, ("done", None))
                    except Exception as exc:
                        loop.call_soon_threadsafe(queue.put_nowait, ("error", str(exc)))

                producer_future = loop.run_in_executor(None, _produce)
                stream_error: str | None = None
                answer_parts: list[str] = []

                while True:
                    kind, payload = await queue.get()
                    if kind == "chunk" and payload is not None:
                        answer_parts.append(payload)
                        await websocket.send_json({"type": "stream", "content": payload})
                    elif kind == "error":
                        stream_error = payload or "Streaming failed"
                        await websocket.send_json({"type": "error", "content": stream_error})
                        break
                    else:
                        break

                await producer_future
                full_answer = "".join(answer_parts)

                write_duration = int((time.perf_counter() - t_write) * 1000)
                stages.append({
                    "name": "Writer",
                    "status": "error" if stream_error else "completed",
                    "duration": write_duration,
                    "details": stream_error or f"Streamed {len(full_answer.split())} word response",
                })
                await websocket.send_json({
                    "type": "stage",
                    "stage": "Writer",
                    "status": "error" if stream_error else "completed",
                    "duration": write_duration,
                })

                # 4. Critic
                critic_error: str | None = None
                if stream_error:
                    stages.append({
                        "name": "Critic",
                        "status": "pending",
                        "duration": 0,
                        "details": "Skipped due to writer error",
                    })
                    await websocket.send_json({
                        "type": "stage",
                        "stage": "Critic",
                        "status": "pending",
                        "duration": 0,
                    })
                else:
                    await websocket.send_json({"type": "stage", "stage": "Critic", "status": "running"})
                    t_crit = time.perf_counter()
                    critique_text = ""
                    try:
                        critic_prompt = (
                            "Evaluate whether the answer is fully supported by the context and free of hallucinations.\n\n"
                            "Format your critique concisely in Markdown:\n"
                            "- **Status:** `Supported` | `Partially Supported` | `Unsupported`\n"
                            "- **Summary:** 1–2 short sentences\n"
                            "- **Issues (if any):** bullet list of unsupported claims or missing details\n\n"
                            f"Context:\n{context_text}\n\n"
                            f"Answer:\n{full_answer}\n"
                        )
                        critique_text = await loop.run_in_executor(None, generate, critic_prompt, 2000)
                    except Exception as exc:
                        critic_error = str(exc)
                        critique_text = f"Error generating critique: {critic_error}"
                    crit_duration = int((time.perf_counter() - t_crit) * 1000)
                    stages.append({
                        "name": "Critic",
                        "status": "error" if critic_error else "completed",
                        "duration": crit_duration,
                        "details": critic_error or "Verified answer against context",
                    })
                    await websocket.send_json({
                        "type": "stage",
                        "stage": "Critic",
                        "status": "error" if critic_error else "completed",
                        "duration": crit_duration,
                    })
                    await websocket.send_json({"type": "critique", "content": critique_text})

                has_error = bool(plan_error or stream_error or critic_error)
                try:
                    save_agent_run(
                        query,
                        "failed" if has_error else "completed",
                        int((time.perf_counter() - t_start) * 1000),
                        stages,
                    )
                except Exception as log_err:
                    logger.warning(f"Failed to persist WebSocket agent run: {log_err}")

                await websocket.send_json({"type": "end"})

            except Exception as e:
                logger.exception("WebSocket query processing error")
                await websocket.send_json({"type": "error", "content": str(e)})
                await websocket.send_json({"type": "end"})

    except WebSocketDisconnect:
        logger.info("WebSocket client disconnected")
    except Exception:
        logger.exception("WebSocket error")