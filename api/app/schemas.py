from typing import Any, Literal
from pydantic import BaseModel, Field


class UnitIO(BaseModel):
    key: str
    text: str
    context: str = "text"
    max_len: int | None = None
    path: list[Any]
    icu: dict[str, Any] | None = None


class AuditIssueOut(BaseModel):
    kind: str
    severity: str
    message: str


class AuditOut(BaseModel):
    score: int
    suggested_glossary: list[str]
    issues: list[AuditIssueOut]


class ExtractRequest(BaseModel):
    filename: str
    content: str


class ExtractResponse(BaseModel):
    format: Literal["json", "android", "xliff", "arb"]
    file_path: str
    units: list[UnitIO]
    warnings: list[str]
    count: int
    audit: AuditOut | None = None


class RepoScanRequest(BaseModel):
    repo_url: str


class RepoCandidate(BaseModel):
    path: str
    format: Literal["json", "android", "xliff", "arb"]
    size: int


class RepoScanResponse(BaseModel):
    repo: str
    branch: str
    candidates: list[RepoCandidate]


class RepoExtractRequest(BaseModel):
    repo_url: str
    path: str


class RepoExtractResponse(ExtractResponse):
    repo: str


class TranslateRequest(BaseModel):
    lang: str
    units: list[UnitIO] = Field(..., min_length=1, max_length=25)
    glossary: list[str] = Field(default_factory=list, max_length=50)
    mode: Literal["sample", "real"] = "real"
    consensus: bool = False


class CheckOut(BaseModel):
    name: str
    ok: bool
    severity: Literal["block", "warn"]
    detail: str


class MeaningOut(BaseModel):
    reads_as: str = ""
    verdict: Literal["same", "different", "unsure", "unchecked"] = "unchecked"
    reason: str = ""
    checked: bool = False
    model: str = ""


class TranslateItemOut(BaseModel):
    key: str
    translation: str
    status: Literal["ok", "fixed", "flagged", "cached"]
    checks: list[CheckOut]
    meaning: MeaningOut | None = None
    source: Literal["tm", "model", "fallback", "source_copy"]
    model: str
    attempts: int
    confidence: int = 100


class TranslateResponse(BaseModel):
    lang: str
    results: list[TranslateItemOut]
    usage: dict[str, int]
    model: str


class BuildRequest(BaseModel):
    format: Literal["json", "android", "xliff", "arb"]
    file_path: str
    original_content: str
    translations: dict[str, dict[str, str]]
    stats: dict[str, Any] | None = None
    flagged_keys: dict[str, list[str]] | None = None


class BuiltFileOut(BaseModel):
    path: str
    content: str


class BuildResponse(BaseModel):
    files: list[BuiltFileOut]
    report_md: str


class PRRequest(BaseModel):
    translations: dict[str, dict[str, str]]
    report_md: str = ""


class PRResponse(BaseModel):
    pr_url: str
    branch: str


class TMFeedbackRequest(BaseModel):
    lang: str
    source_text: str = Field(..., min_length=1, max_length=1000)
    translation: str = Field(..., min_length=1, max_length=2000)
    context: str = "text"
    glossary: list[str] = Field(default_factory=list, max_length=50)
    icu: bool = False


class ScanCodeRequest(BaseModel):
    filename: str = "Component.tsx"
    content: str = Field(..., min_length=1, max_length=200_000)


class CheckRequest(BaseModel):
    lang: str
    source_text: str = Field(..., min_length=1, max_length=2000)
    translation: str = Field(..., max_length=4000)
    glossary: list[str] = Field(default_factory=list, max_length=50)
    max_len: int | None = None
    check_meaning: bool = True
    use_adaptive_stack: bool = False


class CheckResponse(BaseModel):
    ok: bool
    status: Literal["ok", "warn", "flagged"]
    confidence: int
    masked_source: str
    tokens: list[str]
    checks: list[CheckOut]
    meaning: MeaningOut | None = None


class CheckPRRequest(BaseModel):
    pr_url: str = Field(..., min_length=10, max_length=400)
    glossary: list[str] = Field(default_factory=lambda: ["UPI", "OTP"], max_length=50)
    suggest_fixes: bool = True


class CheckPairRequest(BaseModel):
    source_filename: str = Field("en.json", min_length=1, max_length=255)
    source_content: str = Field(..., min_length=2, max_length=300_000)
    target_filename: str = Field("hi.json", min_length=1, max_length=255)
    target_content: str = Field(..., min_length=2, max_length=300_000)
    lang: str = Field(..., min_length=2, max_length=5)
    glossary: list[str] = Field(default_factory=lambda: ["UPI", "OTP"], max_length=50)
    suggest_fixes: bool = True
    check_meaning: bool = True
