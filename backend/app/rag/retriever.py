from sqlalchemy import text

from app.db.database import engine
from app.rag.embeddings import generate_embedding


def retrieve_chunks(query: str, limit: int = 5):
    query_embedding = generate_embedding(query)
    embedding_str = "[" + ",".join(map(str, query_embedding)) + "]"

    sql = text("""
        SELECT content,
               embedding <=> CAST(:embedding AS vector) AS distance,
               id,
               COALESCE(source, 'Document') AS source
        FROM document_chunks
        ORDER BY embedding <=> CAST(:embedding AS vector)
        LIMIT :limit
    """)

    with engine.connect() as conn:
        results = conn.execute(
            sql,
            {
                "embedding": embedding_str,
                "limit": limit,
            },
        )
        rows = results.fetchall()

    return rows


def format_chunks(rows) -> list[dict]:
    """Convert retrieve_chunks rows into frontend RetrievedChunk dictionaries."""
    return [
        {
            "id": str(row[2]),
            "content": row[0],
            "score": round(max(0.0, min(1.0, 1.0 - float(row[1]))), 4),
            "source": row[3] or "Document",
        }
        for row in rows
    ]