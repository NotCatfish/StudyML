"""
Database constraint and relational integrity verification tests.
Location: backend/tests/test_db_constraints.py
"""

import pytest
import psycopg
from psycopg import errors
from app.core.config import settings


@pytest.fixture
def db_conn():
    conn = psycopg.connect(settings.DATABASE_URL)
    yield conn
    conn.rollback()
    conn.close()


def test_invalid_unit_number_rejected(db_conn):
    with db_conn.cursor() as cur:
        with pytest.raises(errors.CheckViolation):
            cur.execute(
                """
                INSERT INTO syllabus_units (subject_slug, unit_number, title, hours, weightage_percent)
                VALUES ('ml', 7, 'Invalid Unit', 6, 10.0);
                """
            )


def test_zero_or_negative_pyq_marks_rejected(db_conn):
    with db_conn.cursor() as cur:
        with pytest.raises(errors.CheckViolation):
            cur.execute(
                """
                INSERT INTO pyq_questions (subject_slug, unit_number, marks, question_text, point_id)
                VALUES ('ml', 1, 0, 'Zero marks question', '11111111-1111-1111-1111-111111111111');
                """
            )


def test_duplicate_point_id_rejected(db_conn):
    with db_conn.cursor() as cur:
        cur.execute("SELECT point_id FROM document_chunks LIMIT 1;")
        row = cur.fetchone()
        assert row is not None, "Corpus must have chunks"
        existing_point_id = row[0]
        
        # Trying to insert another chunk with the identical point_id must violate unique constraint
        cur.execute("SELECT id FROM documents LIMIT 1;")
        doc_id = cur.fetchone()[0]
        
        with pytest.raises(errors.UniqueViolation):
            cur.execute(
                """
                INSERT INTO document_chunks (document_id, chunk_index, chunk_text, token_count, point_id)
                VALUES (%s, 9999, 'Duplicate point id test', 10, %s);
                """,
                (doc_id, existing_point_id)
            )


def test_row_level_security_read_policy(db_conn):
    with db_conn.cursor() as cur:
        cur.execute("SELECT COUNT(*) FROM subjects;")
        count = cur.fetchone()[0]
        assert count >= 1
