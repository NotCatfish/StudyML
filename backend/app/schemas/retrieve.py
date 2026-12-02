from pydantic import BaseModel, Field, model_validator, field_validator
from typing import Optional, List, Literal

SubjectSlug = Literal[
    # Year 1 - Sem 1 & 2
    "em1", "ep", "bee", "cp", "em2", "ec", "eg", "oop", "cem", "uhv",
    # Year 2 - Sem 3 & 4
    "ds", "dbms", "dld", "dm", "em3", "la", "edc", "signals", "som", "fluid",
    "os", "coa", "ai", "se", "psi", "em4", "dsp", "mp", "tom", "mfg", "finance",
    # Year 3 - Sem 5 & 6
    "adsa", "cn", "ipcv", "ml", "nlp", "comm", "embedded", "ht", "mis",
    "dl", "llm", "mlops", "asd", "aeai", "dwm", "tcs", "or_res", "vlsi", "cad_cam", "pm",
    # Year 4 - Sem 7 & 8
    "cc", "cs", "hpc", "bda", "iot", "robotics", "ipr",
    "rl", "bct", "ir", "arvr", "hmi", "cg", "web_dev", "lscm",
    # General fallback
    "general"
]
RetrievalMode = Literal["speed", "deep_exam"]

class QueryFilters(BaseModel):
    year: Optional[int] = Field(None, ge=1, le=4, description="Engineering Year (1-4)")
    semester: Optional[int] = Field(None, ge=1, le=8, description="Semester (1-8)")
    subject: Optional[SubjectSlug] = None
    subjects: Optional[List[SubjectSlug]] = None
    unit: Optional[int] = Field(None, ge=0, le=6, description="Unit number (0=Whole Subject, 1-6=Units)")
    units: Optional[List[int]] = None
    doc_type: Optional[Literal["all", "theory", "pyq", "syllabus", "master_guide"]] = "all"
    min_marks: Optional[int] = Field(None, ge=1, le=20)
    max_marks: Optional[int] = Field(None, ge=1, le=20)

    @model_validator(mode="after")
    def validate_filters_and_marks(self):
        if self.min_marks is not None and self.max_marks is not None and self.min_marks > self.max_marks:
            raise ValueError(f"min_marks ({self.min_marks}) cannot be greater than max_marks ({self.max_marks})")
        
        # Normalize subject & subjects for multi-selection compatibility
        if self.subjects and not self.subject:
            self.subject = self.subjects[0]
        elif self.subject and not self.subjects:
            self.subjects = [self.subject]

        # Normalize unit & units
        if self.units and self.unit is None and len(self.units) == 1:
            self.unit = self.units[0]
        elif self.unit is not None and not self.units:
            self.units = [self.unit]
        return self

class RetrieveRequest(BaseModel):
    query: str = Field(..., min_length=2, max_length=1500)
    filters: QueryFilters
    mode: RetrievalMode = Field("speed", description="speed: Native Qdrant RRF (<30ms SLO); deep_exam: MiniLM Cross-Encoder (<600ms SLO)")

    @field_validator("query")
    @classmethod
    def validate_non_empty_query(cls, v: str) -> str:
        cleaned = v.strip()
        if len(cleaned) < 2:
            raise ValueError("query cannot be empty or whitespace only")
        return cleaned

class Citation(BaseModel):
    source_title: str
    subject: SubjectSlug
    unit: int
    page_or_section: str
    similarity_score: float
    snippet: str

class MasterGuideSummary(BaseModel):
    guide_title: str
    topic_canonical_slug: str
    markdown_content: str
    verification_score: float

class RetrieveMetrics(BaseModel):
    cache_lookup_ms: float = 0.0
    embed_ms: float = 0.0
    rrf_ms: float = 0.0
    rerank_ms: float = 0.0
    total_ms: float = 0.0

class RetrieveResponse(BaseModel):
    query: str
    canonical_query: str
    mode_used: RetrievalMode
    is_degraded: bool = False
    master_guide: Optional[MasterGuideSummary] = None
    citations: List[Citation] = Field(default_factory=list)
    formatted_context: str
    metrics: RetrieveMetrics
