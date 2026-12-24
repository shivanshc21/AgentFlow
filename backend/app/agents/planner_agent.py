import time

from app.agents.state import AgentState
from app.llm.gemini_client import generate


def planner_agent(state: AgentState) -> AgentState:
    t0 = time.perf_counter()
    stages = list(state.get("stages", []))

    prompt = f"""
Break this task into reasoning steps.

Question:
{state['query']}
"""

    try:
        plan = generate(prompt)
        state["plan"] = plan
        stages.append({
            "name": "Planner",
            "status": "completed",
            "duration": int((time.perf_counter() - t0) * 1000),
            "details": "Generated reasoning plan",
        })
    except Exception as e:
        state["plan"] = f"Error generating plan: {str(e)}"
        stages.append({
            "name": "Planner",
            "status": "error",
            "duration": int((time.perf_counter() - t0) * 1000),
            "details": str(e),
        })

    state["stages"] = stages
    return state