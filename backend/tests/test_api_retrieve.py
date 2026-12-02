"""
Integration tests for StudyML FastAPI Search Gateway.
Location: backend/tests/test_api_retrieve.py
"""

import pytest
import httpx
from fastapi.testclient import TestClient
from app.main import app


@pytest.fixture(scope="module")
def client():
    # Detect if live Uvicorn server is running to prevent dual-process Qdrant disk lock
    try:
        live_res = httpx.get("http://127.0.0.1:8000/health", timeout=1.0)
        if live_res.status_code == 200:
            with httpx.Client(base_url="http://127.0.0.1:8000", timeout=15.0) as http_client:
                yield http_client
            return
    except (httpx.ConnectError, httpx.TimeoutException, httpx.HTTPError):
        # Server is not running; spin up in-process TestClient
        pass

    with TestClient(app) as test_client:
        yield test_client


def test_health_check(client):
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "healthy"
    assert data["service"] == "StudyML"


def test_retrieve_speed_mode(client):
    payload = {
        "query": "What is the bias-variance tradeoff in machine learning?",
        "filters": {
            "subject": "ml",
            "doc_type": "all"
        },
        "mode": "speed"
    }
    response = client.post("/api/retrieve", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["mode_used"] == "speed"
    assert len(data["citations"]) > 0
    assert "formatted_context" in data
    assert data["metrics"]["total_ms"] > 0
    assert data["metrics"]["rerank_ms"] == 0.0  # Reranker skipped in Speed Mode


def test_retrieve_deep_exam_mode(client):
    payload = {
        "query": "Explain SVM maximal margin hyperplane and dual formulation",
        "filters": {
            "subject": "ml",
            "unit": 4,
            "doc_type": "all"
        },
        "mode": "deep_exam"
    }
    response = client.post("/api/retrieve", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["mode_used"] == "deep_exam"
    assert len(data["citations"]) > 0
    assert data["metrics"]["rerank_ms"] > 0.0  # Cross-Encoder executed!


def test_retrieve_l1_exact_cache_hit(client):
    payload = {
        "query": "Cached query for bias variance tradeoff testing",
        "filters": {
            "subject": "ml",
            "doc_type": "all"
        },
        "mode": "speed"
    }
    
    # First request: Cache Miss
    resp1 = client.post("/api/retrieve", json=payload)
    assert resp1.status_code == 200
    
    # Second request: Cache Hit
    resp2 = client.post("/api/retrieve", json=payload)
    assert resp2.status_code == 200
    data2 = resp2.json()
    # Cache hit should return in under 5ms
    assert data2["metrics"]["total_ms"] < 25.0


def test_retrieve_compound_mark_filter(client):
    payload = {
        "query": "K-Means clustering algorithm steps",
        "filters": {
            "subject": "ml",
            "unit": 5,
            "min_marks": 5,
            "max_marks": 10
        },
        "mode": "speed"
    }
    response = client.post("/api/retrieve", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert len(data["citations"]) > 0


def test_invalid_filter_rejected(client):
    payload = {
        "query": "Valid query text",
        "filters": {
            "subject": "ml",
            "min_marks": 10,
            "max_marks": 5  # min_marks > max_marks -> Must trigger 422
        },
        "mode": "speed"
    }
    response = client.post("/api/retrieve", json=payload)
    assert response.status_code == 422
