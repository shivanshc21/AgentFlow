import logging
import os

from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.orm import declarative_base

load_dotenv()

logger = logging.getLogger(__name__)

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    raise ValueError("DATABASE_URL environment variable is not set")

# Normalize legacy 'postgres://' URLs and explicitly use the installed psycopg2 driver
# (SQLAlchemy 2.1+ defaults bare 'postgresql://' to psycopg v3)
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = "postgresql+psycopg2://" + DATABASE_URL[len("postgres://"):]
elif DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = "postgresql+psycopg2://" + DATABASE_URL[len("postgresql://"):]

engine = create_engine(DATABASE_URL)

Base = declarative_base()


def init_db():
    try:
        with engine.connect() as conn:
            # Create pgvector extension
            conn.execute(text("CREATE EXTENSION IF NOT EXISTS vector;"))

            # Create documents table
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS documents (
                    id SERIAL PRIMARY KEY,
                    filename VARCHAR(255) NOT NULL,
                    size BIGINT DEFAULT 0,
                    chunk_count INTEGER DEFAULT 0,
                    uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    status VARCHAR(50) DEFAULT 'processing'
                );
            """))

            # Ensure columns exist on databases created with the older schema
            conn.execute(text("""
                ALTER TABLE documents
                ADD COLUMN IF NOT EXISTS size BIGINT DEFAULT 0;
            """))
            conn.execute(text("""
                ALTER TABLE documents
                ADD COLUMN IF NOT EXISTS chunk_count INTEGER DEFAULT 0;
            """))

            # Create document_chunks table
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS document_chunks (
                    id SERIAL PRIMARY KEY,
                    document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE,
                    source VARCHAR(255),
                    content TEXT NOT NULL,
                    embedding vector(384) NOT NULL
                );
            """))

            conn.execute(text("""
                ALTER TABLE document_chunks
                ADD COLUMN IF NOT EXISTS document_id INTEGER REFERENCES documents(id) ON DELETE CASCADE;
            """))
            conn.execute(text("""
                ALTER TABLE document_chunks
                ADD COLUMN IF NOT EXISTS source VARCHAR(255);
            """))

            # Create chat_memory table
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS chat_memory (
                    id SERIAL PRIMARY KEY,
                    session_id VARCHAR(255) NOT NULL,
                    role VARCHAR(50) NOT NULL,
                    message TEXT NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );
            """))

            # Create agent_runs table
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS agent_runs (
                    id SERIAL PRIMARY KEY,
                    query TEXT NOT NULL,
                    status VARCHAR(50) NOT NULL DEFAULT 'running',
                    started_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    duration_ms INTEGER,
                    stages JSONB DEFAULT '[]'::jsonb
                );
            """))

            # Temporary PDF blob storage so separate API & Celery containers work without shared disk
            conn.execute(text("""
                CREATE TABLE IF NOT EXISTS document_blobs (
                    document_id INTEGER PRIMARY KEY REFERENCES documents(id) ON DELETE CASCADE,
                    data BYTEA NOT NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                );
            """))

            conn.commit()
            logger.info("Database tables initialized successfully")
    except Exception as e:
        logger.error(f"Database initialization failed: {e}")

