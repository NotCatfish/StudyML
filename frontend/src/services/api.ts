/**
 * StudyML Search Gateway & Catalog API Client
 * Location: frontend/src/services/api.ts
 *
 * Provides a unified, typed transport layer for backend communication.
 * Supports dynamic backend URL routing via VITE_API_BASE_URL (for split Vercel/Cloud deployments)
 * while preserving zero-proxy BYOK encryption and local privacy guarantees.
 */

import {
  RetrieveRequest,
  RetrieveResponse,
  SubjectItem,
  CurriculumFile,
  FileContentResponse,
  CurriculumQueryParams,
} from '../types';

// Dynamic API Base URL resolution:
// In local dev with Vite proxy: defaults to '/api'
// In production on Vercel with dedicated backend: uses import.meta.env.VITE_API_BASE_URL (e.g., https://api.studyml.app/api)
const RAW_BASE = import.meta.env.VITE_API_BASE_URL || '/api';
const API_BASE = RAW_BASE.endsWith('/') ? RAW_BASE.slice(0, -1) : RAW_BASE;

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
    this.name = 'ApiError';
  }
}

function formatErrorDetail(detail: unknown, status: number): string {
  if (typeof detail === 'string' && detail.trim()) {
    return detail;
  }
  if (Array.isArray(detail)) {
    const msgs = detail
      .map((item) => {
        if (typeof item === 'string') return item;
        if (item && typeof item === 'object' && 'msg' in item) {
          return String((item as { msg: unknown }).msg);
        }
        return JSON.stringify(item);
      })
      .filter(Boolean);
    if (msgs.length > 0) return msgs.join('; ');
  }
  if (detail && typeof detail === 'object') {
    const obj = detail as Record<string, unknown>;
    if (typeof obj.message === 'string') return obj.message;
    if (typeof obj.msg === 'string') return obj.msg;
    return JSON.stringify(detail);
  }
  return `Server responded with HTTP ${status}`;
}

/**
 * Fetches all universal engineering subjects across Year 1-4 and Semesters 1-8.
 */
export async function fetchSubjects(signal?: AbortSignal): Promise<SubjectItem[]> {
  try {
    const res = await fetch(`${API_BASE}/subjects`, { signal });
    if (!res.ok) {
      if (res.status === 429) {
        throw new ApiError('Rate limit exceeded. Please wait a moment.', 429);
      }
      throw new ApiError(`Failed to fetch subjects (HTTP ${res.status})`, res.status);
    }
    return await res.json();
  } catch (err: unknown) {
    if (err instanceof ApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') throw err;
    console.error('fetchSubjects network error:', err);
    return [];
  }
}

/**
 * Fetches curriculum documents matching multi-selected filters from the indexed PostgreSQL catalog,
 * falling back gracefully to disk scanning if needed.
 */
export async function fetchDocuments(
  params: CurriculumQueryParams,
  signal?: AbortSignal
): Promise<CurriculumFile[]> {
  const qparams = new URLSearchParams();

  if (params.subjects && params.subjects.length > 0) {
    qparams.append('subjects', params.subjects.join(','));
  }
  if (params.sections && params.sections.length > 0) {
    qparams.append('sections', params.sections.join(','));
  }
  if (params.units && params.units.length > 0) {
    qparams.append('units', params.units.join(','));
  }
  if (params.years && params.years.length > 0) {
    qparams.append('years', params.years.join(','));
  }
  if (params.semesters && params.semesters.length > 0) {
    qparams.append('semesters', params.semesters.join(','));
  }

  const queryString = qparams.toString();

  try {
    // 1. Primary fast-path: Indexed PostgreSQL catalog
    const res = await fetch(`${API_BASE}/documents?${queryString}`, { signal });
    if (res.ok) {
      const data: CurriculumFile[] = await res.json();
      if (data && data.length > 0) {
        return data;
      }
    }

    // 2. Fallback to physical filesystem scanning
    const fallbackRes = await fetch(`${API_BASE}/files?${queryString}`, { signal });
    if (fallbackRes.ok) {
      return await fallbackRes.json();
    }

    return [];
  } catch (err: unknown) {
    if (err instanceof Error && err.name === 'AbortError') throw err;
    console.error('fetchDocuments network error:', err);
    return [];
  }
}

/**
 * Fetches the markdown content of a curriculum document via database fast-path or secure storage.
 */
export async function fetchFileContent(
  filePath: string,
  signal?: AbortSignal
): Promise<FileContentResponse | null> {
  try {
    const res = await fetch(
      `${API_BASE}/files/content?file_path=${encodeURIComponent(filePath)}`,
      { signal }
    );
    if (!res.ok) {
      if (res.status === 404) {
        throw new ApiError('Document not found.', 404);
      }
      if (res.status === 403) {
        throw new ApiError('Access restricted.', 403);
      }
      throw new ApiError(`Failed to load document content (HTTP ${res.status})`, res.status);
    }
    return await res.json();
  } catch (err: unknown) {
    if (err instanceof ApiError) throw err;
    if (err instanceof Error && err.name === 'AbortError') throw err;
    console.error('fetchFileContent network error:', err);
    return null;
  }
}

/**
 * Calls the search-only backend to retrieve official syllabus chunks, PYQs, and citations.
 * Enforces zero server transmission of student BYOK keys and private local notes.
 */
export async function retrieveAcademicContext(
  request: RetrieveRequest,
  signal?: AbortSignal
): Promise<RetrieveResponse> {
  try {
    const response = await fetch(`${API_BASE}/retrieve`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(request),
      signal,
    });

    if (!response.ok) {
      if (response.status === 429) {
        throw new ApiError('Search rate limit reached (60 req/min). Please pause for a moment.', 429);
      }
      const errorData = await response.json().catch(() => ({}));
      const detail = formatErrorDetail(errorData.detail, response.status);
      throw new ApiError(detail, response.status);
    }

    const data: RetrieveResponse = await response.json();
    return data;
  } catch (err: unknown) {
    if (err instanceof ApiError) {
      throw err;
    }
    if (err instanceof Error && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiError(
      'Unable to connect to StudyML search gateway. Ensure backend is running.',
      0
    );
  }
}
