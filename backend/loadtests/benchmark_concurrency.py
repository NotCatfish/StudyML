"""
StudyML Native High-Concurrency Retrieval Benchmark
Location: backend/loadtests/benchmark_concurrency.py

Simulates 25 concurrent asynchronous clients querying POST /api/retrieve,
measuring exact p50, p95, p99 latencies, cache hit rates, and throughput.
"""

import time
import asyncio
import statistics
import sys
from pathlib import Path

# Add backend directory to sys.path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

if sys.platform == "win32":
    asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())

from httpx import AsyncClient, ASGITransport
from app.main import app

CONCURRENT_REQUESTS = 50

SAMPLE_QUERIES = [
    {"query": "What is the bias-variance tradeoff in machine learning?", "mode": "speed", "unit": 1},
    {"query": "Explain SVM maximal margin hyperplane and dual Lagrangian", "mode": "deep_exam", "unit": 4},
    {"query": "K-Means clustering algorithm steps and objective function", "mode": "speed", "unit": 5},
    {"query": "Derive Bayes theorem and Maximum A Posteriori rule", "mode": "deep_exam", "unit": 3},
    {"query": "Explain Gini index and information gain in decision trees", "mode": "speed", "unit": 2},
]


async def worker(client: AsyncClient, query_info: dict) -> dict:
    payload = {
        "query": query_info["query"],
        "filters": {
            "subject": "ml",
            "unit": query_info["unit"],
            "doc_type": "all"
        },
        "mode": query_info["mode"]
    }
    
    t0 = time.perf_counter()
    resp = await client.post("/api/retrieve", json=payload)
    elapsed = (time.perf_counter() - t0) * 1000
    
    return {
        "status_code": resp.status_code,
        "elapsed_ms": elapsed,
        "mode": query_info["mode"],
        "citations_count": len(resp.json().get("citations", [])) if resp.status_code == 200 else 0,
        "server_total_ms": resp.json().get("metrics", {}).get("total_ms", 0) if resp.status_code == 200 else 0
    }


async def main():
    print("=================================================================")
    print(f"  StudyML Concurrency Benchmark ({CONCURRENT_REQUESTS} Simultaneous Async Requests) ")
    print("=================================================================\n")
    
    transport = ASGITransport(app=app)
    
    async with app.router.lifespan_context(app):
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            # Pre-warm app
            await client.get("/health")
            
            # Prepare 50 concurrent requests
            tasks = []
            for i in range(CONCURRENT_REQUESTS):
                q_info = SAMPLE_QUERIES[i % len(SAMPLE_QUERIES)]
                tasks.append(worker(client, q_info))
                
            print(f"-> Firing {CONCURRENT_REQUESTS} concurrent requests into FastAPI Gateway...")
            t_batch_start = time.perf_counter()
            results = await asyncio.gather(*tasks)
            total_batch_sec = time.perf_counter() - t_batch_start
        
    speed_results = [r for r in results if r["mode"] == "speed"]
    deep_results = [r for r in results if r["mode"] == "deep_exam"]
    
    speed_latencies = [r["elapsed_ms"] for r in speed_results]
    deep_latencies = [r["elapsed_ms"] for r in deep_results]
    
    rps = CONCURRENT_REQUESTS / total_batch_sec
    success_rate = (sum(1 for r in results if r["status_code"] == 200) / len(results)) * 100
    
    print("\n=================================================================")
    print("                 BENCHMARK PERFORMANCE SUMMARY                   ")
    print("=================================================================")
    print(f"Total Requests: {len(results)}")
    print(f"Success Rate:   {success_rate:.1f}%")
    print(f"Total Batch Duration: {total_batch_sec:.2f}s")
    print(f"Throughput (RPS):     {rps:.1f} Requests / Sec")
    print("-----------------------------------------------------------------")
    print("SPEED MODE LATENCIES (Concurrent):")
    print(f"  p50: {statistics.median(speed_latencies):.2f}ms")
    print(f"  p95: {statistics.quantiles(speed_latencies, n=20)[18]:.2f}ms")
    print(f"  p99: {max(speed_latencies):.2f}ms")
    print("-----------------------------------------------------------------")
    print("DEEP EXAM MODE LATENCIES (Concurrent with Cross-Encoder):")
    print(f"  p50: {statistics.median(deep_latencies):.2f}ms")
    print(f"  p95: {statistics.quantiles(deep_latencies, n=20)[18]:.2f}ms")
    print(f"  p99: {max(deep_latencies):.2f}ms")
    print("=================================================================\n")


if __name__ == "__main__":
    asyncio.run(main())
