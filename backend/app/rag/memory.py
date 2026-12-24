from sqlalchemy import text

from app.db.database import engine


def save_message(session_id: str, role: str, message: str) -> None:
    query = text("""
        INSERT INTO chat_memory (
            session_id,
            role,
            message
        )
        VALUES (
            :session_id,
            :role,
            :message
        )
    """)

    with engine.connect() as conn:
        conn.execute(
            query,
            {
                "session_id": session_id,
                "role": role,
                "message": message,
            },
        )
        conn.commit()


def get_memory(session_id: str, limit: int = 10):
    query = text("""
        SELECT role, message
        FROM (
            SELECT id, role, message
            FROM chat_memory
            WHERE session_id = :session_id
            ORDER BY id DESC
            LIMIT :limit
        ) recent
        ORDER BY id ASC
    """)

    with engine.connect() as conn:
        results = conn.execute(
            query,
            {
                "session_id": session_id,
                "limit": limit,
            },
        )
        rows = results.fetchall()

    return rows