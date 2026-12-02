"""
StudyML Search API Gateway Router
Location: backend/app/api/endpoints/retrieve.py

Exposes:
  POST /api/retrieve      - Multi-tier hybrid search with exact/semantic caching & reranking
  GET  /api/subjects      - All curriculum subjects across Semesters 1-8
  GET  /api/documents     - Indexed PostgreSQL curriculum documents catalog
  GET  /api/files         - Disk-scanned curriculum documents (fallback)
  GET  /api/files/content - Markdown content retrieval with path security and DB fast-paths
"""

import asyncio
from typing import Optional

from fastapi import APIRouter, Depends, Request, Response

from app.core.cache import check_rate_limit
from app.schemas.retrieve import RetrieveRequest, RetrieveResponse
from app.services.catalog_service import (
    get_db_connection,
    fetch_subjects_sync,
    fetch_documents_sync,
    scan_syllabus_files_sync,
    read_file_content_sync,
)
from app.services.search_service import (
    compute_l1_cache_key,
    build_qdrant_filter,
    fetch_texts_by_point_ids_sync,
    execute_hybrid_retrieval,
)

router = APIRouter()


@router.post(
    "/retrieve",
    response_model=RetrieveResponse,
    dependencies=[Depends(check_rate_limit)],
    summary="High-Performance Academic Context Retrieval",
    description="Retrieves fused theory chunks, verified PYQs, citations, and master study guides.",
)
async def retrieve_context(req: RetrieveRequest, request: Request) -> RetrieveResponse:
    """Delegates retrieval to the modular search_service hybrid pipeline."""
    return await execute_hybrid_retrieval(req, request.app.state)


@router.get("/subjects")
async def get_subjects(request: Request, response: Response):
    """Returns all available engineering subjects across Year 1-4 and Semesters 1-8."""
    check_rate_limit(request)
    response.headers["Cache-Control"] = "public, max-age=3600, stale-while-revalidate=600"
    pool = getattr(request.app.state, "db_pool", None)
    return await asyncio.to_thread(fetch_subjects_sync, pool)


@router.get("/documents")
async def get_documents(
    request: Request,
    response: Response,
    subjects: Optional[str] = None,
    subject: Optional[str] = None,
    sections: Optional[str] = None,
    section: Optional[str] = None,
    units: Optional[str] = None,
    unit: Optional[int] = None,
    years: Optional[str] = None,
    semesters: Optional[str] = None,
    doc_type: Optional[str] = None,
):
    """Returns syllabus documents, theory notes, and guides matching filters from indexed database."""
    check_rate_limit(request)
    response.headers["Cache-Control"] = "public, max-age=300, stale-while-revalidate=60"
    pool = getattr(request.app.state, "db_pool", None)
    sub_param = subjects or subject
    sec_param = sections or section or doc_type
    unit_param = units or (str(unit) if unit is not None else None)
    return await asyncio.to_thread(
        fetch_documents_sync,
        sub_param,
        sec_param,
        unit_param,
        years,
        semesters,
        pool,
    )


@router.get("/files")
async def get_files(
    request: Request,
    response: Response,
    subjects: Optional[str] = None,
    subject: Optional[str] = None,
    sections: Optional[str] = None,
    section: Optional[str] = None,
    units: Optional[str] = None,
    unit: Optional[int] = None,
    years: Optional[str] = None,
    semesters: Optional[str] = None,
):
    """Returns physically stored markdown files for multi-selected subjects, sections, and units."""
    check_rate_limit(request)
    response.headers["Cache-Control"] = "public, max-age=300, stale-while-revalidate=60"
    sub_param = subjects or subject
    sec_param = sections or section
    unit_param = units or (str(unit) if unit is not None else None)
    return await asyncio.to_thread(scan_syllabus_files_sync, sub_param, sec_param, unit_param, years, semesters)


@router.get("/files/content")
async def get_file_content(file_path: str, request: Request, response: Response):
    """Returns the full markdown content of a physically stored or database document."""
    check_rate_limit(request)
    response.headers["Cache-Control"] = "public, max-age=600, stale-while-revalidate=120"
    pool = getattr(request.app.state, "db_pool", None)
    return await asyncio.to_thread(read_file_content_sync, file_path, pool)


# -------------------------------------------------------------------------
# Backward Compatibility Re-Exports (Ensures zero breakage for legacy tests)
# -------------------------------------------------------------------------
_fetch_texts_by_point_ids_sync = fetch_texts_by_point_ids_sync
_fetch_subjects_sync = fetch_subjects_sync
_fetch_documents_sync = fetch_documents_sync
_scan_syllabus_files_sync = scan_syllabus_files_sync
_read_file_content_sync = read_file_content_sync
