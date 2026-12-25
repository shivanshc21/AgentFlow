import time

from app.agents.state import AgentState
from app.llm.gemini_client import generate


def writer_agent(state: AgentState) -> AgentState:
    t0 = time.perf_counter()
    stages = list(state.get("stages", []))

    prompt = f"""You are AgentFlow, a precise document assistant.
Answer the user's question strictly using the provided context.

Formatting guidelines:
- Start with a concise 1–2 sentence direct answer.
- Organize details using clean Markdown: short `###` headings for multi-part answers, bullet points with **bold labels**, and Markdown tables when comparing or listing structured fields.
- Keep paragraphs short and scannable; avoid walls of text or unnecessary filler.
- If the context does not contain the requested information, state clearly what is missing instead of guessing.

Context:
{state['context']}

Plan:
{state['plan']}

Question:
{state['query']}

Final Answer:"""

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