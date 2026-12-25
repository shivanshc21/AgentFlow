from sqlalchemy import text

from app.db.database import engine
from app.rag.embeddings import generate_embedding


def retrieve_chunks(query: str, limit: int = 5):
    query_embedding = generate_embedding(query)
    embedding_str = "[" + ",".join(map(str, query_embedding)) + "]"
    candidate_limit = max(limit * 4, limit)

    sql = text("""
        SELECT content,
               embedding <=> CAST(:embedding AS vector) AS distance,
               id,
               COALESCE(source, 'Document') AS source
        FROM document_chunks
        ORDER BY embedding <=> CAST(:embedding AS vector)
        LIMIT :candidate_limit
    """)

    with engine.connect() as conn:
        results = conn.execute(
            sql,
            {
                "embedding": embedding_str,
                "candidate_limit": candidate_limit,
            },
        )
        rows = results.fetchall()

    # Deduplicate identical chunk texts so repeated uploads don't crowd out other chunks
    unique_rows = []
    seen: set[str] = set()
    for row in rows:
        key = row[0].strip()
        if key in seen:
            continue
        seen.add(key)
        unique_rows.append(row)
        if len(unique_rows) >= limit:
            break

    return unique_rows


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