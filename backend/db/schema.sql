-- StudyML: Primary Relational SSOT Schema (PostgreSQL 18)
-- Location: backend/db/schema.sql

-- 1. Academic Catalog
CREATE TABLE IF NOT EXISTS subjects (
    slug VARCHAR(16) PRIMARY KEY,
    name VARCHAR(128) NOT NULL,
    year INT NOT NULL CHECK (year BETWEEN 1 AND 4),
    semester INT NOT NULL CHECK (semester BETWEEN 1 AND 8),
    course_code VARCHAR(32) DEFAULT 'AUTONOMOUS'
);

CREATE TABLE IF NOT EXISTS syllabus_units (
    id SERIAL PRIMARY KEY,
    subject_slug VARCHAR(16) REFERENCES subjects(slug) ON DELETE CASCADE,
    unit_number INT NOT NULL CHECK (unit_number BETWEEN 1 AND 6),
    title VARCHAR(256) NOT NULL,
    hours INT DEFAULT 6,
    weightage_percent NUMERIC(5,2),
    UNIQUE(subject_slug, unit_number)
);

-- 2. Master Document Store (SSOT for all Theory Notes and Syllabi)
CREATE TABLE IF NOT EXISTS documents (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_slug VARCHAR(16) REFERENCES subjects(slug) ON DELETE CASCADE,
    unit_number INT NOT NULL CHECK (unit_number BETWEEN 0 AND 6), -- 0 represents whole subject syllabus
    title VARCHAR(256) NOT NULL,
    doc_type VARCHAR(32) NOT NULL CHECK (doc_type IN ('theory', 'pyq', 'syllabus', 'master_guide')),
    raw_markdown TEXT NOT NULL,
    content_hash VARCHAR(64) NOT NULL,
    version INT DEFAULT 1,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(subject_slug, unit_number, title)
);

CREATE TABLE IF NOT EXISTS document_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    document_id UUID REFERENCES documents(id) ON DELETE CASCADE,
    chunk_index INT NOT NULL,
    chunk_text TEXT NOT NULL,
    token_count INT NOT NULL,
    point_id UUID NOT NULL UNIQUE, -- Deterministic UUIDv5 matching Qdrant vector point ID
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(document_id, chunk_index)
);

-- 3. Question Bank (With Explicit point_id for Vector Indexing)
CREATE TABLE IF NOT EXISTS pyq_questions (
    id SERIAL PRIMARY KEY,
    subject_slug VARCHAR(16) REFERENCES subjects(slug) ON DELETE CASCADE,
    unit_number INT NOT NULL CHECK (unit_number BETWEEN 1 AND 6),
    marks INT NOT NULL CHECK (marks > 0),
    question_text TEXT NOT NULL,
    official_answer TEXT,
    exam_session VARCHAR(64),
    has_answer BOOLEAN GENERATED ALWAYS AS (official_answer IS NOT NULL) STORED,
    point_id UUID NOT NULL UNIQUE, -- Deterministic UUIDv5 for Qdrant indexing
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- 4. Faculty-Verified Master Study Guides
CREATE TABLE IF NOT EXISTS master_guides (
    id SERIAL PRIMARY KEY,
    subject_slug VARCHAR(16) REFERENCES subjects(slug) ON DELETE CASCADE,
    unit_number INT NOT NULL CHECK (unit_number BETWEEN 1 AND 6),
    topic_canonical_slug VARCHAR(128) NOT NULL,
    guide_title VARCHAR(256) NOT NULL,
    markdown_content TEXT NOT NULL,
    compiled_via VARCHAR(64) DEFAULT 'faculty_curated',
    verification_score NUMERIC(4,3) CHECK (verification_score >= 0.85),
    point_id UUID NOT NULL UNIQUE, -- Deterministic UUIDv5 for Qdrant semantic_cache
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(subject_slug, unit_number, topic_canonical_slug)
);

-- High-Performance Composite Indexes
CREATE INDEX IF NOT EXISTS idx_docs_subject_unit ON documents(subject_slug, unit_number);
CREATE INDEX IF NOT EXISTS idx_chunks_doc_id ON document_chunks(document_id);
CREATE INDEX IF NOT EXISTS idx_pyq_subject_unit ON pyq_questions(subject_slug, unit_number);
CREATE INDEX IF NOT EXISTS idx_pyq_marks ON pyq_questions(marks);

-- Row Level Security (RLS) Configuration (Read-Only Public Access for Supabase / Cloud)
ALTER TABLE subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE syllabus_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE pyq_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE master_guides ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public Read Access' AND tablename = 'subjects') THEN
        CREATE POLICY "Public Read Access" ON subjects FOR SELECT USING (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public Read Access' AND tablename = 'syllabus_units') THEN
        CREATE POLICY "Public Read Access" ON syllabus_units FOR SELECT USING (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public Read Access' AND tablename = 'documents') THEN
        CREATE POLICY "Public Read Access" ON documents FOR SELECT USING (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public Read Access' AND tablename = 'document_chunks') THEN
        CREATE POLICY "Public Read Access" ON document_chunks FOR SELECT USING (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public Read Access' AND tablename = 'pyq_questions') THEN
        CREATE POLICY "Public Read Access" ON pyq_questions FOR SELECT USING (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Public Read Access' AND tablename = 'master_guides') THEN
        CREATE POLICY "Public Read Access" ON master_guides FOR SELECT USING (true);
    END IF;

    -- Ingestion DML policies for studyml_user
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Ingestion Policy Subjects' AND tablename = 'subjects') THEN
        CREATE POLICY "Ingestion Policy Subjects" ON subjects FOR ALL TO studyml_user USING (true) WITH CHECK (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Ingestion Policy Units' AND tablename = 'syllabus_units') THEN
        CREATE POLICY "Ingestion Policy Units" ON syllabus_units FOR ALL TO studyml_user USING (true) WITH CHECK (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Ingestion Policy Docs' AND tablename = 'documents') THEN
        CREATE POLICY "Ingestion Policy Docs" ON documents FOR ALL TO studyml_user USING (true) WITH CHECK (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Ingestion Policy Chunks' AND tablename = 'document_chunks') THEN
        CREATE POLICY "Ingestion Policy Chunks" ON document_chunks FOR ALL TO studyml_user USING (true) WITH CHECK (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Ingestion Policy PYQ' AND tablename = 'pyq_questions') THEN
        CREATE POLICY "Ingestion Policy PYQ" ON pyq_questions FOR ALL TO studyml_user USING (true) WITH CHECK (true);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'Ingestion Policy Guides' AND tablename = 'master_guides') THEN
        CREATE POLICY "Ingestion Policy Guides" ON master_guides FOR ALL TO studyml_user USING (true) WITH CHECK (true);
    END IF;
END $$;
