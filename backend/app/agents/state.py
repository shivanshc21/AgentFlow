from typing import TypedDict


class AgentState(TypedDict):
    query: str
    context: str
    chunks: list[dict]
    plan: str
    answer: str
    critique: str
    stages: list[dict]