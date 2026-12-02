"""
Unit tests for StudyML Pydantic v2 schemas.
Location: backend/tests/test_schemas.py
"""

import pytest
from typing import get_args
from pydantic import ValidationError
from app.schemas.retrieve import (
    RetrieveRequest,
    RetrieveResponse,
    QueryFilters,
    Citation,
    MasterGuideSummary,
    RetrieveMetrics,
    SubjectSlug,
)
from app.services.catalog_service import ALL_SUBJECT_SLUGS, SUBJECT_METADATA


def test_valid_retrieve_request():
    req = RetrieveRequest(
        query="Explain SVM maximum margin",
        filters=QueryFilters(
            subject="ml",
            unit=4,
            doc_type="theory",
            min_marks=5,
            max_marks=10,
        ),
        mode="speed",
    )
    assert req.query == "Explain SVM maximum margin"
    assert req.filters.subject == "ml"
    assert req.filters.unit == 4
    assert req.filters.min_marks == 5
    assert req.filters.max_marks == 10
    assert req.mode == "speed"


def test_empty_query_rejected():
    with pytest.raises(ValidationError):
        RetrieveRequest(
            query="   ",
            filters=QueryFilters(subject="ml"),
            mode="speed",
        )


def test_invalid_mark_bounds_rejected():
    with pytest.raises(ValidationError) as exc_info:
        QueryFilters(
            subject="ml",
            min_marks=10,
            max_marks=5,
        )
    assert "min_marks (10) cannot be greater than max_marks (5)" in str(exc_info.value)


def test_negative_marks_rejected():
    with pytest.raises(ValidationError):
        QueryFilters(
            subject="ml",
            min_marks=-1,
        )


def test_invalid_subject_slug_rejected():
    with pytest.raises(ValidationError):
        QueryFilters(
            subject="quantum_computing",  # not in SubjectSlug literal
        )


def test_canonical_registry_matches_subject_slug_literal():
    assert set(get_args(SubjectSlug)) == set(ALL_SUBJECT_SLUGS)
    assert set(SUBJECT_METADATA.keys()) == set(ALL_SUBJECT_SLUGS)
    for slug in ALL_SUBJECT_SLUGS:
        assert len(slug) <= 16, f"Slug {slug} exceeds PostgreSQL VARCHAR(16)"


def test_valid_retrieve_response_serialization():
    resp = RetrieveResponse(
        query="What is bias variance tradeoff?",
        canonical_query="Bias variance tradeoff in supervised learning",
        mode_used="speed",
        is_degraded=False,
        citations=[
            Citation(
                source_title="ML Unit 1 Notes",
                subject="ml",
                unit=1,
                page_or_section="Bias and Variance",
                similarity_score=0.92,
                snippet="High bias causes underfitting while high variance causes overfitting.",
            )
        ],
        formatted_context="[Context: ML Unit 1] High bias causes underfitting...",
        metrics=RetrieveMetrics(
            cache_lookup_ms=0.5,
            embed_ms=12.3,
            rrf_ms=15.2,
            rerank_ms=0.0,
            total_ms=28.0,
        ),
    )
    
    # Test JSON round-trip
    json_data = resp.model_dump_json()
    reconstructed = RetrieveResponse.model_validate_json(json_data)
    assert reconstructed.query == resp.query
    assert len(reconstructed.citations) == 1
    assert reconstructed.metrics.total_ms == 28.0
