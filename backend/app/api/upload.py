from datetime import timezone
from pathlib import Path
import shutil

from fastapi import APIRouter, HTTPException, UploadFile
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.db.database import engine
from app.db.document_repository import (
    delete_document,
    get_agent_runs,
    get_dashboard_stats,
    save_document,
)
from app.worker.tasks import process_document

router = APIRouter()

UPLOAD_DIR = Path(__file__).resolve().parent.parent.parent / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


@router.post("/upload")
async def upload_pdf(file: UploadFile):
    if not file.filename:
        raise HTTPException(status_code=400, detail="Filename is required")

    safe_name = Path(file.filename).name
    if not safe_name.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only PDF files are supported")

    try:
        doc_id = save_document(safe_name, size=0)
        filepath = UPLOAD_DIR / f"{doc_id}_{safe_name}"

        with open(filepath, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)

        file_size = filepath.stat().st_size

        with engine.connect() as conn:
            conn.execute(
                text("UPDATE documents SET size = :size WHERE id = :doc_id"),
                {"size": file_size, "doc_id": doc_id},
            )
            conn.commit()

        process_document.delay(str(filepath), doc_id=doc_id, filename=safe_name)

        return {
            "id": str(doc_id),
            "filename": safe_name,
            "size": file_size,
            "message": "Document uploaded successfully",
            "status": "processing",
        }
    except Exception as e:
        return JSONResponse(status_code=500, content={"error": str(e)})


@router.get("/documents")
async def get_documents():
    query = text("""
        SELECT
            d.id,
            d.filename,
            COALESCE(d.size, 0) AS size,
            COALESCE(
                NULLIF(d.chunk_count, 0),
                (SELECT COUNT(*) FROM document_chunks c WHERE c.document_id = d.id)
            ) AS chunks,
            d.uploaded_at,
            d.status
        FROM documents d
        ORDER BY d.uploaded_at DESC
    """)

    with engine.connect() as conn:
        result = conn.execute(query)
        documents = [
            {
                "id": str(row.id),
                "filename": row.filename,
                "size": int(row.size or 0),
                "chunks": int(row.chunks or 0),
                "uploaded_at": (
                    row.uploaded_at.replace(tzinfo=timezone.utc).isoformat().replace("+00:00", "Z")
                    if row.uploaded_at and row.uploaded_at.tzinfo is None
                    else (row.uploaded_at.isoformat() if row.uploaded_at else "")
                ),
                "status": row.status,
            }
            for row in result
        ]

    return documents


@router.delete("/documents/{doc_id}")
async def remove_document(doc_id: int):
    filename = delete_document(doc_id)
    if filename is None:
        raise HTTPException(status_code=404, detail="Document not found")

    # Remove stored file on disk if present
    prefixed_path = UPLOAD_DIR / f"{doc_id}_{filename}"
    legacy_path = UPLOAD_DIR / filename
    for candidate in (prefixed_path, legacy_path):
        if candidate.exists() and candidate.is_file():
            candidate.unlink()

    return {"message": "Document deleted", "id": str(doc_id)}


@router.get("/stats")
async def get_stats():
    try:
        return get_dashboard_stats()
    except Exception as e:
        return JSONResponse(status_code=500, content={"error": str(e)})


@router.get("/runs")
async def list_runs(limit: int = 25):
    try:
        safe_limit = max(1, min(limit, 100))
        return get_agent_runs(limit=safe_limit)
    except Exception as e:
        return JSONResponse(status_code=500, content={"error": str(e)})