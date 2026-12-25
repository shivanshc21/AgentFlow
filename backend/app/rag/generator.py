from app.llm.gemini_client import generate_stream

def stream_response(query, contexts):

    context_text = "\n\n".join(contexts)

    prompt = f"""You are AgentFlow, a precise document assistant.
Answer briefly and clearly in clean Markdown strictly using the provided context.
Use bullet points with **bold labels** when listing multiple items.
If the context does not contain the answer, say so clearly.

Context:
{context_text}

Question:
{query}

Answer:"""

    try:
        for chunk in generate_stream(prompt):
            yield chunk
    except Exception as e:
        yield f"Error generating response: {str(e)}"