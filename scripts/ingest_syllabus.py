"""
StudyML Full-Curriculum Deterministic Syllabus & Question Bank Ingestion Engine
Location: scripts/ingest_syllabus.py

Ingests ALL canonical engineering subjects across Years 1-4 (Semesters 1-8):
1. Academic catalog: all 67 canonical subjects & unit titles in `subjects` and `syllabus_units`.
2. Documents & Chunks: header-aware AST chunking for all existing theory & syllabus files,
   plus browsable `doc_type='pyq'` question banks in `documents` (without duplicate Qdrant chunks).
3. Faculty-Verified Master Study Guides: formulas, algorithms, and acronyms in `master_guides`.
4. Full PYQ Question Bank: all 61 subject `pyq/*.md` banks (~7,285 questions) with verified
   solutions ingested in bulk into `pyq_questions` with deterministic UUIDv5 point IDs.
"""

import os
import re
import sys
import uuid
import hashlib
from pathlib import Path
from typing import List, Dict, Any, Optional, Tuple
import psycopg
from psycopg.rows import dict_row
from dotenv import load_dotenv

# Base directories & sys.path setup for SSOT registry import
BASE_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BASE_DIR / "backend"))
load_dotenv(BASE_DIR / ".env")

from app.core.subjects_registry import CANONICAL_SUBJECTS, SLUG_TO_REL_PATH

# Single Source of Truth Namespace for StudyML UUIDv5 generation
STUDYML_NAMESPACE = uuid.UUID("6ba7b810-9dad-11d1-80b4-00c04fd430c8")

DB_URL = os.environ.get("DATABASE_URL")
if not DB_URL:
    raise RuntimeError("DATABASE_URL environment variable is required.")


def find_subject_dir(slug: str) -> Optional[Path]:
    """Resolves canonical directory path under DJSCE_AIML_Syllabus/ for a subject slug."""
    rel = SLUG_TO_REL_PATH.get(slug)
    if rel:
        target = BASE_DIR / "DJSCE_AIML_Syllabus" / rel
        if target.exists():
            return target
    return None


def get_connection():
    return psycopg.connect(DB_URL, row_factory=dict_row)


def estimate_tokens(text: str) -> int:
    """Accurate token estimator for technical / mathematical text."""
    words = len(text.split())
    symbols = len(re.findall(r"[\$\\_\{\}\^\*\+\-\/\=\<\>\|]", text))
    return int(words + symbols * 0.3)


def _find_pyq_file(subject_dir: Path) -> Optional[Path]:
    pyq_files = sorted((subject_dir / "pyq").glob("*pyq*.md")) if (subject_dir / "pyq").exists() else []
    if not pyq_files:
        pyq_files = sorted(subject_dir.glob("*pyq*.md"))
    if not pyq_files and (subject_dir / "syllabus_and_pyq").exists():
        pyq_files = sorted((subject_dir / "syllabus_and_pyq").glob("*pyq*.md"))
    return pyq_files[0] if pyq_files else None


def _extract_unit_titles(slug: str, subject_dir: Path) -> Dict[int, str]:
    """Extracts canonical Unit 1-6 titles from theory notes first, falling back to PYQ headings."""
    titles: Dict[int, str] = {}
    for u in range(1, 7):
        for candidate in (subject_dir / f"{slug}_unit{u}_theory.md", subject_dir / "theory" / f"{slug}_notes_unit{u}.md"):
            if candidate.exists():
                text = candidate.read_text(encoding="utf-8")
                m = re.search(r"^#\s+(?:.+?—\s*)?Unit\s+\d+\s*[:—\-]\s*(.+)$", text, re.M)
                if m:
                    titles[u] = m.group(1).strip()[:250]
                break

    if len(titles) < 6:
        pyq_file = _find_pyq_file(subject_dir)
        if pyq_file and pyq_file.exists():
            pyq_text = pyq_file.read_text(encoding="utf-8", errors="ignore")
            for m in re.finditer(r"(?m)^##\s+Unit\s+(\d+)\s*[:\s—\-]+(.+)$", pyq_text):
                u_num = int(m.group(1))
                if 1 <= u_num <= 6 and u_num not in titles:
                    clean_title = re.sub(r"\s*\(\d+\s*Questions?.*\)$", "", m.group(2).strip()).strip()
                    titles[u_num] = (clean_title or f"Unit {u_num}")[:250]

    for u in range(1, 7):
        titles.setdefault(u, f"Unit {u}")
    return titles


def ingest_subject_and_units(conn: psycopg.Connection):
    """Populates all 67 canonical subjects and extracts unit titles for active curriculum folders."""
    print(f"-> Ingesting Universal Subject Catalog ({len(CANONICAL_SUBJECTS)} subjects across Years 1-4)...")
    with conn.cursor() as cur:
        cur.executemany(
            """
            INSERT INTO subjects (slug, name, year, semester)
            VALUES (%s, %s, %s, %s)
            ON CONFLICT (slug) DO UPDATE
            SET name = EXCLUDED.name,
                year = EXCLUDED.year,
                semester = EXCLUDED.semester;
            """,
            [(slug, name, yr, sem) for slug, name, yr, sem, _ in CANONICAL_SUBJECTS],
        )

        unit_rows: List[Tuple[str, int, str, int, float]] = []
        active_folders = 0
        for slug, name, _, _, _ in CANONICAL_SUBJECTS:
            subject_dir = find_subject_dir(slug)
            if not subject_dir:
                continue
            unit_titles = _extract_unit_titles(slug, subject_dir)
            for u in range(1, 7):
                unit_rows.append((slug, u, unit_titles[u], 6, 16.67))
            active_folders += 1

        cur.executemany(
            """
            INSERT INTO syllabus_units (subject_slug, unit_number, title, hours, weightage_percent)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (subject_slug, unit_number) DO UPDATE
            SET title = EXCLUDED.title,
                hours = EXCLUDED.hours,
                weightage_percent = EXCLUDED.weightage_percent;
            """,
            unit_rows,
        )

    conn.commit()
    print(f"   [DONE] Upserted {len(CANONICAL_SUBJECTS)} subjects and {len(unit_rows)} syllabus units across {active_folders} directories.")


def chunk_document(
    content: str,
    subject_name: str,
    subject_slug: str,
    unit_number: int,
    unit_title: str,
) -> List[Dict[str, Any]]:
    """Header-Aware Hierarchical AST Chunking with contextual breadcrumbs."""
    lines = content.split("\n")
    sections = []
    current_h2 = ""
    current_h3 = ""
    current_lines = []

    for line in lines:
        if line.startswith("## "):
            if current_lines:
                sections.append((current_h2, current_h3, "\n".join(current_lines)))
                current_lines = []
            current_h2 = line[3:].strip()
            current_h3 = ""
            current_lines.append(line)
        elif line.startswith("### "):
            if current_lines:
                sections.append((current_h2, current_h3, "\n".join(current_lines)))
                current_lines = []
            current_h3 = line[4:].strip()
            current_lines.append(line)
        else:
            current_lines.append(line)

    if current_lines:
        sections.append((current_h2, current_h3, "\n".join(current_lines)))

    chunks = []
    target_tokens = 380
    max_tokens = 480

    for h2, h3, sec_text in sections:
        sec_text = sec_text.strip()
        if not sec_text:
            continue

        breadcrumb_parts = [f"Subject: {subject_name} ({subject_slug})"]
        if unit_number > 0:
            breadcrumb_parts.append(f"Unit {unit_number}: {unit_title}")
        if h2:
            breadcrumb_parts.append(h2)
        if h3:
            breadcrumb_parts.append(h3)

        breadcrumb = f"[{' | '.join(breadcrumb_parts)}]\n\n"
        sec_tokens = estimate_tokens(sec_text)

        if sec_tokens <= max_tokens:
            full_chunk = breadcrumb + sec_text
            chunks.append({
                "breadcrumb": breadcrumb,
                "text": full_chunk,
                "token_count": estimate_tokens(full_chunk),
                "h2": h2,
                "h3": h3,
            })
        else:
            paragraphs = re.split(r"\n\s*\n", sec_text)
            curr_chunk_paras = []
            curr_tokens = estimate_tokens(breadcrumb)

            for para in paragraphs:
                para_tokens = estimate_tokens(para)
                if curr_tokens + para_tokens > target_tokens and curr_chunk_paras:
                    body = "\n\n".join(curr_chunk_paras)
                    full_chunk = breadcrumb + body
                    chunks.append({
                        "breadcrumb": breadcrumb,
                        "text": full_chunk,
                        "token_count": estimate_tokens(full_chunk),
                        "h2": h2,
                        "h3": h3,
                    })
                    curr_chunk_paras = [curr_chunk_paras[-1], para] if len(curr_chunk_paras) > 1 else [para]
                    curr_tokens = estimate_tokens(breadcrumb) + sum(estimate_tokens(p) for p in curr_chunk_paras)
                else:
                    curr_chunk_paras.append(para)
                    curr_tokens += para_tokens

            if curr_chunk_paras:
                body = "\n\n".join(curr_chunk_paras)
                full_chunk = breadcrumb + body
                chunks.append({
                    "breadcrumb": breadcrumb,
                    "text": full_chunk,
                    "token_count": estimate_tokens(full_chunk),
                    "h2": h2,
                    "h3": h3,
                })

    return chunks


def ingest_documents_and_chunks(conn: psycopg.Connection):
    """Ingests existing syllabus, theory (chunked) & PYQ markdown documents (for UI grid/reader)."""
    print("-> Ingesting Theory, Syllabus, and PYQ Documents across all active subjects...")

    total_docs = 0
    total_chunks = 0

    with conn.cursor() as cur:
        for slug, name, _, _, _ in CANONICAL_SUBJECTS:
            subject_dir = find_subject_dir(slug)
            if not subject_dir:
                continue

            docs_to_ingest: List[Tuple[int, str, str, Path, bool]] = []

            # 1. Syllabus documents (chunked for vector search)
            syllabus_files = list(subject_dir.glob("*syllabus*.md"))
            if not syllabus_files and (subject_dir / "syllabus_and_pyq").exists():
                syllabus_files = list((subject_dir / "syllabus_and_pyq").glob("*syllabus*.md"))
            for s_file in syllabus_files:
                docs_to_ingest.append((0, f"{name} Course Syllabus & Blueprint", "syllabus", s_file, True))

            # 2. Units 1-6 theory notes (chunked for vector search where theory exists)
            unit_titles = _extract_unit_titles(slug, subject_dir)
            for u in range(1, 7):
                note_file = subject_dir / f"{slug}_unit{u}_theory.md"
                if not note_file.exists():
                    note_file = subject_dir / "theory" / f"{slug}_notes_unit{u}.md"
                if note_file.exists():
                    docs_to_ingest.append((u, f"{slug.upper()} Unit {u}: {unit_titles[u]}", "theory", note_file, True))

            # 3. Canonical PYQ Question Bank markdown (browsable in UI Document Grid; individual questions indexed in pyq_questions)
            pyq_file = _find_pyq_file(subject_dir)
            if pyq_file and pyq_file.exists():
                docs_to_ingest.append((0, f"{name} — PYQ Question Bank", "pyq", pyq_file, False))

            for unit_num, title, doc_type, file_path, should_chunk in docs_to_ingest:
                raw_content = file_path.read_text(encoding="utf-8", errors="ignore").replace("\x00", "")
                content_hash = hashlib.sha256(raw_content.encode("utf-8")).hexdigest()

                cur.execute(
                    """
                    SELECT id, title, content_hash FROM documents
                    WHERE subject_slug = %s AND unit_number = %s AND doc_type = %s;
                    """,
                    (slug, unit_num, doc_type),
                )
                row = cur.fetchone()

                if row and row["content_hash"] == content_hash and row["title"] == title:
                    doc_id = row["id"]
                    if should_chunk:
                        cur.execute("SELECT COUNT(*) FROM document_chunks WHERE document_id = %s;", (doc_id,))
                        total_chunks += cur.fetchone()["count"]
                    total_docs += 1
                    continue

                if row:
                    doc_id = row["id"]
                    cur.execute(
                        """
                        UPDATE documents
                        SET title = %s, raw_markdown = %s, content_hash = %s, version = version + 1, updated_at = CURRENT_TIMESTAMP
                        WHERE id = %s;
                        """,
                        (title, raw_content, content_hash, doc_id),
                    )
                    cur.execute("DELETE FROM document_chunks WHERE document_id = %s;", (doc_id,))
                else:
                    cur.execute(
                        """
                        INSERT INTO documents (subject_slug, unit_number, title, doc_type, raw_markdown, content_hash)
                        VALUES (%s, %s, %s, %s, %s, %s)
                        RETURNING id;
                        """,
                        (slug, unit_num, title, doc_type, raw_content, content_hash),
                    )
                    doc_id = cur.fetchone()["id"]

                if should_chunk:
                    chunks = chunk_document(raw_content, name, slug, unit_num, title)
                    chunk_rows = [
                        (
                            doc_id,
                            idx,
                            c["text"],
                            c["token_count"],
                            str(uuid.uuid5(STUDYML_NAMESPACE, f"{slug}:{unit_num}:{doc_type}:{idx}:{content_hash[:16]}")),
                        )
                        for idx, c in enumerate(chunks)
                    ]
                    if chunk_rows:
                        cur.executemany(
                            """
                            INSERT INTO document_chunks (document_id, chunk_index, chunk_text, token_count, point_id)
                            VALUES (%s, %s, %s, %s, %s)
                            ON CONFLICT (document_id, chunk_index) DO UPDATE
                            SET chunk_text = EXCLUDED.chunk_text,
                                token_count = EXCLUDED.token_count,
                                point_id = EXCLUDED.point_id;
                            """,
                            chunk_rows,
                        )
                    total_chunks += len(chunks)
                    print(f"   [INGESTED] {title}: {len(chunks)} chunks.")
                else:
                    print(f"   [CATALOGED] {title} (browsable PYQ bank).")

                total_docs += 1

    conn.commit()
    print(f"   [DONE] Ingested {total_docs} Documents with {total_chunks} Theory/Syllabus Chunks across all subjects.")


def ingest_master_guides(conn: psycopg.Connection):
    """Ingests verified master study guides across all subjects where they exist."""
    print("-> Ingesting Faculty-Curated Master Study Guides across all subjects...")

    total_guides = 0
    with conn.cursor() as cur:
        for slug, _, _, _, _ in CANONICAL_SUBJECTS:
            subject_dir = find_subject_dir(slug)
            if not subject_dir:
                continue

            guide_files = list(subject_dir.glob("*master_*.md"))
            if not guide_files and (subject_dir / "master_guides").exists():
                guide_files = list((subject_dir / "master_guides").glob("*.md"))

            if not guide_files:
                continue

            for g_file in guide_files:
                content = g_file.read_text(encoding="utf-8")
                slug_type = "formulas" if "formula" in g_file.name else "glossary"
                guide_label = "Formulas & Algorithms" if slug_type == "formulas" else "Glossary & Abbreviations"

                unit_sections = re.split(r"(?m)^##\s+Unit\s+(\d+)[:\s—\-]+(.+)$", content)
                if len(unit_sections) > 1:
                    pairs = [
                        (int(unit_sections[i]), unit_sections[i + 1].strip(), unit_sections[i + 2].strip())
                        for i in range(1, len(unit_sections), 3)
                    ]
                else:
                    unit_sections2 = re.split(r"(?m)^##\s+\d+\.\s*(.+?)\s*\(Unit\s*(\d+)\)$", content)
                    pairs = [
                        (int(unit_sections2[i + 1]), unit_sections2[i].strip(), unit_sections2[i + 2].strip())
                        for i in range(1, len(unit_sections2), 3)
                    ]

                for unit_num, unit_heading, unit_body in pairs:
                    canonical_slug = f"{slug}-unit{unit_num}-{slug_type}"
                    full_title = f"Unit {unit_num} {slug.upper()} {guide_label} ({unit_heading})"
                    full_guide_md = f"# {full_title}\n\n{unit_body}"
                    point_id = uuid.uuid5(STUDYML_NAMESPACE, f"{slug}:{unit_num}:master_guide:{canonical_slug}")

                    cur.execute(
                        """
                        INSERT INTO master_guides
                            (subject_slug, unit_number, topic_canonical_slug, guide_title, markdown_content, compiled_via, verification_score, point_id)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (subject_slug, unit_number, topic_canonical_slug) DO UPDATE
                        SET guide_title = EXCLUDED.guide_title,
                            markdown_content = EXCLUDED.markdown_content,
                            verification_score = EXCLUDED.verification_score,
                            point_id = EXCLUDED.point_id,
                            updated_at = CURRENT_TIMESTAMP;
                        """,
                        (slug, unit_num, canonical_slug, full_title, full_guide_md, "faculty_curated", 1.000, str(point_id)),
                    )
                    total_guides += 1

    conn.commit()
    print(f"   [DONE] {total_guides} Master Guides successfully ingested across all subjects.")


def ingest_pyqs(conn: psycopg.Connection):
    """Ingests past exam questions with verified solutions across all 61 subject PYQ banks."""
    print("-> Ingesting Previous Year Questions (PYQs) Bank across ALL curriculum subjects...")

    total_parsed = 0
    total_answered = 0
    q_pattern = re.compile(
        r"\*\*\[(?:(\d+)\s*Marks?|(Unmarked))\]\*\*\s*([\s\S]*?)(?=(?:\*\*\[(?:(?:\d+)\s*Marks?|Unmarked)\]\*\*|$))"
    )

    with conn.cursor() as cur:
        for slug, _, _, _, _ in CANONICAL_SUBJECTS:
            subject_dir = find_subject_dir(slug)
            if not subject_dir:
                continue

            pyq_file = _find_pyq_file(subject_dir)
            if not pyq_file or not pyq_file.exists():
                continue

            content = pyq_file.read_text(encoding="utf-8", errors="ignore").replace("\x00", "")
            cur.execute("DELETE FROM pyq_questions WHERE subject_slug = %s;", (slug,))

            unit_sections = re.split(r"(?m)^##\s+Unit\s+(\d+)[:\s—\-]+(.+)$", content)
            subject_q = 0
            subject_ans = 0
            rows: List[Tuple[str, int, int, str, Optional[str], str]] = []

            for i in range(1, len(unit_sections), 3):
                unit_num = min(6, max(1, int(unit_sections[i])))
                unit_body = unit_sections[i + 2]

                for q_match in q_pattern.finditer(unit_body):
                    marks_str = q_match.group(1)
                    q_raw = q_match.group(3).strip()
                    marks = max(1, int(marks_str)) if marks_str else 5

                    ans_match = re.search(r"(?m)^>\s*\*\*Answer:\*\*\s*\n([\s\S]*)$", q_raw)
                    if ans_match:
                        q_text = q_raw[:ans_match.start()].strip()
                        ans_raw = ans_match.group(1)
                        official_answer = "\n".join(re.sub(r"^>\s?", "", line) for line in ans_raw.split("\n")).strip()
                        subject_ans += 1
                    else:
                        q_text = q_raw.strip()
                        official_answer = None

                    q_hash = hashlib.sha256(q_text.encode("utf-8")).hexdigest()
                    point_id = uuid.uuid5(
                        STUDYML_NAMESPACE,
                        f"{slug}:{unit_num}:pyq:{subject_q}:{q_hash[:16]}",
                    )
                    rows.append((slug, unit_num, marks, q_text, official_answer, str(point_id)))
                    subject_q += 1

            if rows:
                cur.executemany(
                    """
                    INSERT INTO pyq_questions
                        (subject_slug, unit_number, marks, question_text, official_answer, point_id)
                    VALUES (%s, %s, %s, %s, %s, %s);
                    """,
                    rows,
                )

            total_parsed += subject_q
            total_answered += subject_ans
            print(f"   [{slug.upper():<9}] Ingested {subject_q:>4} PYQs ({subject_ans:>3} verified solutions).")

    conn.commit()
    print(f"   [DONE] Total Ingested: {total_parsed} PYQ Questions ({total_answered} with verified solutions).")


def main():
    print("=================================================================")
    print("   StudyML Full-Curriculum Ingestion Pipeline (PostgreSQL SSOT)  ")
    print("=================================================================")

    conn = get_connection()
    try:
        ingest_subject_and_units(conn)
        ingest_documents_and_chunks(conn)
        ingest_master_guides(conn)
        ingest_pyqs(conn)
        print("=================================================================")
        print("   [SUCCESS] Full 61-Subject Corpus Ingested Into PostgreSQL!    ")
        print("=================================================================")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
