// StudyML k6 Concurrency Stress Test Specification
// Location: backend/loadtests/k6_retrieve_stress.js

import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '5s', target: 10 },   // Warm-up to 10 VUs
    { duration: '15s', target: 50 },  // Ramp-up to 50 concurrent VUs
    { duration: '10s', target: 50 },  // Sustained load at 50 VUs
    { duration: '5s', target: 0 },    // Cool-down
  ],
  thresholds: {
    'http_req_duration{mode:speed}': ['p(95)<40'],     // Speed Mode SLO < 40ms
    'http_req_duration{mode:deep_exam}': ['p(95)<600'], // Deep Exam Mode SLO < 600ms
    http_req_failed: ['rate<0.01'],                    // Error rate < 1%
  },
};

const QUERIES = [
  { q: "What is the bias-variance tradeoff in machine learning?", mode: "speed", unit: 1 },
  { q: "Explain SVM maximal margin hyperplane and dual Lagrangian", mode: "deep_exam", unit: 4 },
  { q: "K-Means clustering algorithm steps and objective function", mode: "speed", unit: 5 },
  { q: "Derive Bayes theorem and Maximum A Posteriori (MAP) decision rule", mode: "deep_exam", unit: 3 },
  { q: "Explain Gini index and information gain in decision trees", mode: "speed", unit: 2 },
];

export default function () {
  const item = QUERIES[Math.floor(Math.random() * QUERIES.length)];
  const url = 'http://localhost:8000/api/retrieve';

  const payload = JSON.stringify({
    query: item.q,
    filters: {
      subject: 'ml',
      unit: item.unit,
      doc_type: 'all',
    },
    mode: item.mode,
  });

  const params = {
    headers: {
      'Content-Type': 'application/json',
    },
    tags: {
      mode: item.mode,
    },
  };

  const res = http.post(url, payload, params);

  check(res, {
    'status is 200': (r) => r.status === 200,
    'has citations': (r) => JSON.parse(r.body).citations.length > 0,
    'has latency metrics': (r) => JSON.parse(r.body).metrics.total_ms > 0,
  });

  sleep(0.1);
}
