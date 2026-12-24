import logging
from typing import Optional

from app.worker.celery_app import celery
from app.db.document_repository import update_document_status
from app.services.pdf_parser import extract_text_from_pdf
from app.rag.chunker import chunk_text
from app.rag.embeddings import generate_embedding
from app.rag.vector_store import store_chunks

logger = logging.getLogger(__name__)


@celery.task
def process_document(
    filepath: str,
    doc_id: Optional[int] = None,
    filename: Optional[str] = None,
):
    logger.info(f"Processing document: {filepath} (doc_id={doc_id})")

    try:
        text = extract_text_from_pdf(filepath)
        chunks = chunk_text(text)

        processed_chunks = [
            {
                "content": chunk,
                "embedding": generate_embedding(chunk),
                "document_id": doc_id,
                "source": filename,
            }
            for chunk in chunks
        ]

        store_chunks(processed_chunks, document_id=doc_id, source=filename)

        if doc_id is not None:
            update_document_status(doc_id, "completed", chunk_count=len(processed_chunks))

        logger.info(f"Document processing completed: {filepath} ({len(processed_chunks)} chunks)")
        return {"status": "completed", "chunks": len(processed_chunks)}
    except Exception as e:
        logger.error(f"Document processing failed for {filepath}: {e}")
        if doc_id is not None:
            update_document_status(doc_id, "failed")
        raise