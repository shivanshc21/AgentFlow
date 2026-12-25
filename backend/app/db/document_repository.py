import json
from datetime import timezone
from typing import Optional

from sqlalchemy import text
from app.db.database import engine


def _to_utc_iso(dt) -> Optional[str]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")


def save_document(filename: str, size: int = 0) -> int:
    query = text("""
        INSERT INTO documents (filename, size, status)
        VALUES (:filename, :size, 'processing')
        RETURNING id
    """)

    with engine.connect() as conn:
        result = conn.execute(query, {"filename": filename, "size": size})
        doc_id = result.scalar_one()
        conn.commit()

    return int(doc_id)


def save_document_blob(doc_id: int, data: bytes) -> None:
    sql = text("""
        INSERT INTO document_blobs (document_id, data)
        VALUES (:doc_id, :data)
        ON CONFLICT (document_id) DO UPDATE SET data = EXCLUDED.data
    """)
    with engine.connect() as conn:
        conn.execute(sql, {"doc_id": doc_id, "data": data})
        conn.commit()


def get_document_blob(doc_id: int) -> Optional[bytes]:
    sql = text("SELECT data FROM document_blobs WHERE document_id = :doc_id")
    with engine.connect() as conn:
        row = conn.execute(sql, {"doc_id": doc_id}).fetchone()
    if not row or row[0] is None:
        return None
    return bytes(row[0])


def delete_document_blob(doc_id: int) -> None:
    sql = text("DELETE FROM document_blobs WHERE document_id = :doc_id")
    with engine.connect() as conn:
        conn.execute(sql, {"doc_id": doc_id})
        conn.commit()


def update_document_status(
    doc_id: int,
    status: str,
    chunk_count: Optional[int] = None,
) -> None:
    if chunk_count is not None:
        query = text("""
            UPDATE documents
            SET status = :status,
                chunk_count = :chunk_count
            WHERE id = :doc_id
        """)
        params = {"doc_id": doc_id, "status": status, "chunk_count": chunk_count}
    else:
        query = text("""
            UPDATE documents
            SET status = :status
            WHERE id = :doc_id
        """)
        params = {"doc_id": doc_id, "status": status}

    with engine.connect() as conn:
        conn.execute(query, params)
        conn.commit()


def delete_document(doc_id: int) -> Optional[str]:
    query = text("""
        DELETE FROM documents
        WHERE id = :doc_id
        RETURNING filename
    """)

    with engine.connect() as conn:
        result = conn.execute(query, {"doc_id": doc_id})
        row = result.fetchone()
        conn.commit()

    return row[0] if row else None


def save_agent_run(
    query: str,
    status: str,
    duration_ms: Optional[int],
    stages: list[dict],
) -> int:
    sql = text("""
        INSERT INTO agent_runs (query, status, duration_ms, stages)
        VALUES (:query, :status, :duration_ms, CAST(:stages AS jsonb))
        RETURNING id
    """)

    with engine.connect() as conn:
        result = conn.execute(
            sql,
            {
                "query": query,
                "status": status,
                "duration_ms": duration_ms,
                "stages": json.dumps(stages),
            },
        )
        run_id = result.scalar_one()
        conn.commit()

    return int(run_id)


def get_agent_runs(limit: int = 25) -> list[dict]:
    sql = text("""
        SELECT id, query, status, started_at, duration_ms, stages
        FROM agent_runs
        ORDER BY started_at DESC
        LIMIT :limit
    """)

    with engine.connect() as conn:
        result = conn.execute(sql, {"limit": limit})
        runs = []
        for row in result:
            stages = row.stages if isinstance(row.stages, list) else []
            runs.append({
                "id": str(row.id),
                "query": row.query,
                "status": row.status,
                "started_at": _to_utc_iso(row.started_at),
                "duration_ms": row.duration_ms,
                "stages": stages,
            })

    return runs


def get_dashboard_stats() -> dict:
    with engine.connect() as conn:
        total_documents = conn.execute(text("SELECT COUNT(*) FROM documents")).scalar() or 0
        total_chunks = conn.execute(text("SELECT COUNT(*) FROM document_chunks")).scalar() or 0
        total_queries = conn.execute(text("SELECT COUNT(*) FROM agent_runs")).scalar() or 0
        completed_queries = conn.execute(
            text("SELECT COUNT(*) FROM agent_runs WHERE status = 'completed'")
        ).scalar() or 0
        avg_duration_ms = conn.execute(
            text("SELECT AVG(duration_ms) FROM agent_runs WHERE duration_ms IS NOT NULL")
        ).scalar()
        recent_docs = conn.execute(text("""
            SELECT filename, uploaded_at, status
            FROM documents
            ORDER BY uploaded_at DESC
            LIMIT 3
        """)).fetchall()
        recent_queries = conn.execute(text("""
            SELECT query, started_at, status
            FROM agent_runs
            ORDER BY started_at DESC
            LIMIT 3
        """)).fetchall()

    success_rate = (
        round((completed_queries / total_queries) * 100, 1)
        if total_queries > 0
        else None
    )

    return {
        "total_documents": int(total_documents),
        "total_chunks": int(total_chunks),
        "total_queries": int(total_queries),
        "completed_queries": int(completed_queries),
        "avg_response_time_ms": round(float(avg_duration_ms), 0) if avg_duration_ms is not None else None,
        "success_rate": success_rate,
        "recent_documents": [
            {
                "filename": row.filename,
                "uploaded_at": _to_utc_iso(row.uploaded_at),
                "status": row.status,
            }
            for row in recent_docs
        ],
        "recent_queries": [
            {
                "query": row.query,
                "started_at": _to_utc_iso(row.started_at),
                "status": row.status,
            }
            for row in recent_queries
        ],
    }