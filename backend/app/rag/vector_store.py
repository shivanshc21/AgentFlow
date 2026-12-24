from typing import Optional

from sqlalchemy import text

from app.db.database import engine


def store_chunk(
    content: str,
    embedding: list[float],
    document_id: Optional[int] = None,
    source: Optional[str] = None,
) -> None:
    store_chunks([{"content": content, "embedding": embedding}], document_id=document_id, source=source)


def store_chunks(
    chunks: list[dict],
    document_id: Optional[int] = None,
    source: Optional[str] = None,
) -> None:
    if not chunks:
        return

    query = text("""
        INSERT INTO document_chunks (document_id, source, content, embedding)
        VALUES (:document_id, :source, :content, CAST(:embedding AS vector))
    """)

    params = [
        {
            "document_id": chunk.get("document_id", document_id),
            "source": chunk.get("source", source),
            "content": chunk["content"],
            "embedding": "[" + ",".join(map(str, chunk["embedding"])) + "]",
        }
        for chunk in chunks
    ]

    with engine.connect() as conn:
        conn.execute(query, params)
        conn.commit()