import time

from app.agents.state import AgentState
from app.llm.gemini_client import generate


def critic_agent(state: AgentState) -> AgentState:
    t0 = time.perf_counter()
    stages = list(state.get("stages", []))

    # Avoid wasting an LLM call critiquing an error message from the writer
    writer_failed = any(
        s.get("name") == "Writer" and s.get("status") == "error"
        for s in stages
    )
    if writer_failed:
        state["critique"] = "Skipped critique because answer generation failed."
        stages.append({
            "name": "Critic",
            "status": "pending",
            "duration": 0,
            "details": "Skipped due to writer error",
        })
        state["stages"] = stages
        return state

    prompt = f"""
Check whether this answer contains hallucinations.

Context:
{state['context']}

Answer:
{state['answer']}

Critique briefly.
"""

    try:
        state["critique"] = generate(prompt)
        stages.append({
            "name": "Critic",
            "status": "completed",
            "duration": int((time.perf_counter() - t0) * 1000),
            "details": "Verified answer against context",
        })
    except Exception as e:
        state["critique"] = f"Error generating critique: {str(e)}"
        stages.append({
            "name": "Critic",
            "status": "error",
            "duration": int((time.perf_counter() - t0) * 1000),
            "details": str(e),
        })

    state["stages"] = stages
    return state