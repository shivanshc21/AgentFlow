import time

from app.agents.state import AgentState
from app.llm.gemini_client import generate


def writer_agent(state: AgentState) -> AgentState:
    t0 = time.perf_counter()
    stages = list(state.get("stages", []))

    prompt = f"""
Context:
{state['context']}

Plan:
{state['plan']}

Question:
{state['query']}

Write final answer.
"""

    try:
        answer = generate(prompt)
        state["answer"] = answer
        stages.append({
            "name": "Writer",
            "status": "completed",
            "duration": int((time.perf_counter() - t0) * 1000),
            "details": f"Generated {len(answer.split())} word response",
        })
    except Exception as e:
        state["answer"] = f"Error generating answer: {str(e)}"
        stages.append({
            "name": "Writer",
            "status": "error",
            "duration": int((time.perf_counter() - t0) * 1000),
            "details": str(e),
        })

    state["stages"] = stages
    return state