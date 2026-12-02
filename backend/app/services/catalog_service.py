"""
StudyMl Curriculum Catalog & Document Content Service
Location: backend/app/services/catalog_service.py

Handles:
1. PostgreSQL pooled connection context management
2. Querying indexed subjects, curriculum documents, and master guides from PostgreSQL SSOT
3. Local filesystem fallback scanner with path-traversal and file-extension isolation
4. Fast-path reading of database-backed and disk-stored markdown content
"""

import os
import re
import logging
import contextlib
from typing import List, Optional, Dict, Any, Tuple
from pathlib import Path

import psycopg
from fastapi import HTTPException

from app.core.config import settings
from app.core.subjects_registry import (
    ALL_SUBJECT_SLUGS,
    CANONICAL_SUBJECTS,
    SUBJECT_METADATA,
    FOLDER_TO_SLUG,
    SLUG_TO_REL_PATH,
    SLUG_TO_FOLDER,
)

logger = logging.getLogger("studyml.catalog")


@contextlib.contextmanager
def get_db_connection(pool=None):
    """Yields a pooled connection if available; otherwise falls back gracefully to a direct connection."""
    if pool is not None:
        with pool.connection() as conn:
            yield conn
    else:
        with psycopg.connect(settings.DATABASE_URL) as conn:
            yield conn


def fetch_subjects_sync(pool=None) -> List[Dict[str, Any]]:
    """Fetches all engineering subjects ordered by year, semester, and name."""
    with get_db_connection(pool) as conn:
        with conn.cursor() as cur:
            cur.execute("SELECT slug, name, year, semester FROM subjects ORDER BY year, semester, name")
            return [{"slug": r[0], "name": r[1], "year": r[2], "semester": r[3]} for r in cur.fetchall()]


def scan_syllabus_files_sync(
    subjects: Optional[str] = None,
    sections: Optional[str] = None,
    units: Optional[str] = None,
    years: Optional[str] = None,
    semesters: Optional[str] = None,
) -> List[Dict[str, Any]]:
    """Scans physical markdown syllabus files on disk with security and boundary checks."""
    base_dir = settings.SYLLABUS_DIR
    if not base_dir.exists():
        return []

    sub_list = [s.strip().lower() for s in (subjects or "").split(",") if s.strip() and s.strip() != "all"]
    sec_list = [s.strip().lower() for s in (sections or "").split(",") if s.strip() and s.strip() != "all"]
    unit_list = [int(u.strip()) for u in (units or "").split(",") if u.strip().isdigit() and int(u.strip()) > 0]
    year_list = [int(y.strip()) for y in (years or "").split(",") if y.strip().isdigit() and int(y.strip()) > 0]
    sem_list = [int(sm.strip()) for sm in (semesters or "").split(",") if sm.strip().isdigit() and int(sm.strip()) > 0]

    all_md_files = list(base_dir.glob("**/*.md"))
    seen_paths = set()
    files = []

    for p in all_md_files:
        norm = str(p.resolve())
        if norm in seen_paths:
            continue
        seen_paths.add(norm)

        try:
            rel_parts = p.relative_to(base_dir).parts
            if any(part.startswith(".") for part in rel_parts):
                continue
            rel = p.relative_to(base_dir).as_posix()
        except ValueError as e:
            logger.debug(f"Relative path conversion failed for {p}: {e}")
            continue

        name_lower = p.name.lower()
        parent_lower = p.parent.name.lower()

        # Subject extraction
        sub_slug = "general"
        for folder_name, mapped_slug in FOLDER_TO_SLUG.items():
            if f"/{folder_name}/" in rel.lower() or parent_lower == folder_name:
                sub_slug = mapped_slug
                break

        if sub_slug == "general":
            for candidate in ALL_SUBJECT_SLUGS:
                if f"/{candidate}/" in rel.lower() or f"/{candidate.upper()}/" in rel or name_lower.startswith(f"{candidate}_"):
                    sub_slug = candidate
                    break

        if sub_list and sub_slug not in sub_list:
            continue

        meta_yr, meta_sem = SUBJECT_METADATA.get(sub_slug, (0, 0))
        if year_list:
            m_yr = re.search(r"year[_\s-]?(\d)", rel.lower())
            file_year = int(m_yr.group(1)) if m_yr else meta_yr
            if file_year > 0 and file_year not in year_list:
                continue

        if sem_list:
            m_sem = re.search(r"sem[_\s-]?(\d)", rel.lower())
            file_sem = int(m_sem.group(1)) if m_sem else meta_sem
            if file_sem > 0 and file_sem not in sem_list:
                continue

        if "revision" in parent_lower or "revision" in name_lower:
            sec = "revision"
        elif "master_guides" in parent_lower or "master" in name_lower:
            sec = "master_guide"
        elif "pyq" in name_lower or "pyq" in parent_lower:
            sec = "pyq"
        elif "syllabus" in name_lower or "scheme" in name_lower:
            sec = "syllabus"
        else:
            sec = "theory"

        if sec_list and sec not in sec_list:
            continue

        m = re.search(r"unit[_\s-]?(\d)", name_lower)
        u = int(m.group(1)) if m else 0

        if unit_list and u not in unit_list:
            continue

        title = p.stem.replace("_", " ").title()
        try:
            with open(p, "r", encoding="utf-8", errors="ignore") as fh:
                for line in fh:
                    line = line.strip()
                    if line.startswith("# "):
                        raw = line[2:].strip()
                        raw = re.sub(r"\s*\([A-Z0-9_-]*DJS[A-Z0-9_-]*\)", "", raw, flags=re.I)
                        raw = re.sub(r"\b(DJSCE|DJS23)\b", "", raw, flags=re.I).strip()
                        if raw:
                            title = raw
                        break
        except Exception as e:
            logger.debug(f"Title parse failed for {p}: {e}")

        files.append({
            "id": rel,
            "filename": p.name,
            "relative_path": rel,
            "title": title,
            "subject": sub_slug,
            "section": sec,
            "unit": u,
            "size_bytes": p.stat().st_size,
        })

    files.sort(key=lambda x: (x["unit"], x["title"].lower()))
    return files


def fetch_documents_sync(
    subjects: Optional[str] = None,
    sections: Optional[str] = None,
    units: Optional[str] = None,
    years: Optional[str] = None,
    semesters: Optional[str] = None,
    pool=None,
) -> List[Dict[str, Any]]:
    """Fetches curriculum files from PostgreSQL indexed tables with seamless filesystem fallback."""
    sub_list = [s.strip().lower() for s in (subjects or "").split(",") if s.strip() and s.strip() != "all"]
    sec_list = [s.strip().lower() for s in (sections or "").split(",") if s.strip() and s.strip() != "all"]
    unit_list = [int(u.strip()) for u in (units or "").split(",") if u.strip().isdigit()]
    year_list = [int(y.strip()) for y in (years or "").split(",") if y.strip().isdigit() and int(y.strip()) > 0]
    sem_list = [int(sm.strip()) for sm in (semesters or "").split(",") if sm.strip().isdigit() and int(sm.strip()) > 0]

    results = []
    try:
        with get_db_connection(pool) as conn:
            with conn.cursor() as cur:
                # 1. Query indexed documents table
                doc_where = ["1=1"]
                doc_params = {}
                if sub_list:
                    doc_where.append("s.slug = ANY(%(subjects)s)")
                    doc_params["subjects"] = sub_list
                if unit_list:
                    doc_where.append("d.unit_number = ANY(%(units)s)")
                    doc_params["units"] = unit_list
                if sec_list:
                    doc_where.append("d.doc_type = ANY(%(sections)s)")
                    doc_params["sections"] = sec_list
                if year_list:
                    doc_where.append("s.year = ANY(%(years)s)")
                    doc_params["years"] = year_list
                if sem_list:
                    doc_where.append("s.semester = ANY(%(semesters)s)")
                    doc_params["semesters"] = sem_list

                doc_sql = " AND ".join(doc_where)
                query = f"""
                    SELECT d.id, d.subject_slug, d.unit_number, d.title, d.doc_type, 
                           COUNT(dc.id) as chunk_count, LENGTH(d.raw_markdown) as size_bytes
                    FROM documents d
                    JOIN subjects s ON d.subject_slug = s.slug
                    LEFT JOIN document_chunks dc ON d.id = dc.document_id
                    WHERE {doc_sql}
                    GROUP BY d.id, d.subject_slug, d.unit_number, d.title, d.doc_type, d.raw_markdown
                    ORDER BY d.unit_number, d.title
                """
                cur.execute(query, doc_params)
                for r in cur.fetchall():
                    results.append({
                        "id": f"doc_{r[0]}",
                        "filename": f"{r[3].lower().replace(' ', '_')}.md",
                        "relative_path": f"db:doc:{r[0]}",
                        "title": r[3],
                        "subject": r[1],
                        "section": r[4],
                        "unit": r[2],
                        "size_bytes": r[6] if r[6] else 1024,
                        "type": r[4],
                        "item_count": r[5],
                    })

                # 2. Query Master Guides if section includes master_guide or all
                if not sec_list or "master_guide" in sec_list:
                    mg_where = ["1=1"]
                    mg_params = {}
                    if sub_list:
                        mg_where.append("subject_slug = ANY(%(subjects)s)")
                        mg_params["subjects"] = sub_list
                    if unit_list:
                        mg_where.append("unit_number = ANY(%(units)s)")
                        mg_params["units"] = unit_list

                    mg_sql = " AND ".join(mg_where)
                    mg_query = f"""
                        SELECT id, subject_slug, unit_number, guide_title, topic_canonical_slug, verification_score, markdown_content
                        FROM master_guides
                        WHERE {mg_sql}
                        ORDER BY unit_number, guide_title
                    """
                    cur.execute(mg_query, mg_params)
                    for r in cur.fetchall():
                        content_str = r[6] if r[6] else ""
                        results.append({
                            "id": f"guide_{r[0]}",
                            "filename": f"{r[3].lower().replace(' ', '_')}.md",
                            "relative_path": f"db:guide:{r[0]}",
                            "title": r[3],
                            "subject": r[1],
                            "section": "master_guide",
                            "unit": r[2],
                            "size_bytes": len(content_str.encode("utf-8")),
                            "type": "master_guide",
                            "verification_score": float(r[5]) if r[5] else 1.0,
                            "content_preview": content_str[:300],
                        })
    except Exception as e:
        logger.warning(f"Database document fetch failed, falling back to disk scanner: {e}")

    if not results:
        results = scan_syllabus_files_sync(subjects, sections, units, years, semesters)

    return results


def read_file_content_sync(file_path: str, pool=None) -> Dict[str, Any]:
    """Reads file content via PostgreSQL SSOT fast-path or secured local filesystem."""
    # 1. Database-backed document fast-path (PostgreSQL SSOT)
    if file_path.startswith("db:doc:"):
        doc_id = file_path.replace("db:doc:", "").strip()
        try:
            with get_db_connection(pool) as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT id, title, raw_markdown FROM documents WHERE id = %s", (doc_id,))
                    row = cur.fetchone()
                    if row:
                        return {
                            "file_path": file_path,
                            "filename": f"{row[1].lower().replace(' ', '_')}.md",
                            "title": row[1],
                            "content": row[2],
                        }
        except Exception as e:
            logger.warning(f"Database document content fetch failed for {doc_id}: {e}")

    elif file_path.startswith("db:guide:"):
        guide_id = file_path.replace("db:guide:", "").strip()
        try:
            with get_db_connection(pool) as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT id, guide_title, markdown_content FROM master_guides WHERE id = %s", (guide_id,))
                    row = cur.fetchone()
                    if row:
                        return {
                            "file_path": file_path,
                            "filename": f"{row[1].lower().replace(' ', '_')}.md",
                            "title": row[1],
                            "content": row[2],
                        }
        except Exception as e:
            logger.warning(f"Database master guide content fetch failed for {guide_id}: {e}")

    # 2. Local filesystem storage path (secured with whitelist and boundary validation)
    base_dir = settings.SYLLABUS_DIR
    if not base_dir.exists():
        raise HTTPException(status_code=404, detail=f"Syllabus storage directory not found: {file_path}")
    target = (base_dir / file_path).resolve()

    try:
        rel_path = target.relative_to(base_dir)
    except ValueError:
        raise HTTPException(status_code=403, detail="Access denied: Invalid path traversal attempt.")

    # Block any hidden file or hidden directory traversal (e.g. .git, .backup_notes, .env)
    if any(part.startswith(".") for part in rel_path.parts):
        raise HTTPException(status_code=403, detail="Access denied: Hidden directories and files are restricted.")

    # Strictly whitelist file extensions - only Markdown files are valid syllabus curriculum documents
    if target.suffix.lower() != ".md":
        raise HTTPException(status_code=403, detail="Access denied: Only Markdown curriculum documents can be retrieved.")

    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail=f"File not found: {file_path}")

    with open(target, "r", encoding="utf-8", errors="ignore") as f:
        content = f.read()

    # Scrub legacy college references on the fly
    content = re.sub(r"\s*\([A-Z0-9_-]*DJS[A-Z0-9_-]*\)", "", content, flags=re.I)
    content = re.sub(r"\b(DJSCE|DJS23)\b", "University", content, flags=re.I)

    title = target.stem.replace("_", " ").title()
    for line in content.splitlines():
        line = line.strip()
        if line.startswith("# "):
            title = line[2:].strip()
            break

    return {
        "file_path": file_path,
        "filename": target.name,
        "title": title,
        "content": content,
    }
