import time

from app.agents.state import AgentState
from app.rag.retriever import format_chunks, retrieve_chunks


def retriever_agent(state: AgentState) -> AgentState:
    t0 = time.perf_counter()
    stages = list(state.get("stages", []))

    try:
        results = retrieve_chunks(state["query"])
        chunks = format_chunks(results)
        state["chunks"] = chunks
        state["context"] = "\n\n".join(c["content"] for c in chunks)
        stages.append({
            "name": "Retriever",
            "status": "completed",
            "duration": int((time.perf_counter() - t0) * 1000),
            "details": f"Retrieved {len(chunks)} relevant chunks",
        })
    except Exception as e:
        state["chunks"] = []
        state["context"] = ""
        stages.append({
            "name": "Retriever",
            "status": "error",
            "duration": int((time.perf_counter() - t0) * 1000),
            "details": str(e),
        })

    state["stages"] = stages
    return state