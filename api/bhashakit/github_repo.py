import os
import re
from typing import Any

import httpx

REPO_URL_RE = re.compile(r"^https://github\.com/([\w.-]+)/([\w.-]+?)(?:\.git)?/?$")

CANDIDATE_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"(^|/)(locales?|i18n|lang|langs|translations|messages|intl)/en([-_](us|gb|in))?\.json$", re.I), "json"),
    (re.compile(r"(^|/)(locales?|i18n|lang|langs|translations)/en([-_](us|gb|in))?/[^/]+\.json$", re.I), "json"),
    (re.compile(r"(^|/)en([-_](us|gb))?\.json$", re.I), "json"),
    (re.compile(r"(^|/)res/values/strings\.xml$", re.I), "android"),
    (re.compile(r"(^|/)(locales?|i18n|lang|langs|translations|messages)/en([-_](us|gb|in))?\.(xlf|xliff)$", re.I), "xliff"),
    (re.compile(r"(^|/)messages\.(xlf|xliff)$", re.I), "xliff"),
    (re.compile(r"(^|/)(l10n|intl|locales?)/.*en([-_](us|gb|in))?\.arb$", re.I), "arb"),
    (re.compile(r"(^|/)app_en\.arb$", re.I), "arb"),
]

EXCLUDED_PARTS = ("node_modules/", "vendor/", "dist/", "build/", ".next/", "__tests__/", "fixtures/")


class RepoError(Exception):
    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code
        self.message = message


def parse_repo_url(repo_url: str) -> tuple[str, str]:
    m = REPO_URL_RE.match(repo_url.strip())
    if not m:
        raise RepoError(400, "invalid_repo_url", "Enter a valid public GitHub repository URL")
    return m.group(1), m.group(2)


def _headers(raw: bool = False) -> dict[str, str]:
    headers = {
        "User-Agent": "BhashaKit/1.0",
        "Accept": "application/vnd.github.raw" if raw else "application/vnd.github+json",
    }
    token = os.getenv("GITHUB_TOKEN", "").strip()
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def match_candidate_format(path: str) -> str | None:
    lower = path.lower()
    if any(part in lower for part in EXCLUDED_PARTS):
        return None
    for pattern, fmt in CANDIDATE_PATTERNS:
        if pattern.search(path):
            return fmt
    return None


def scan_repo(repo_url: str) -> dict[str, Any]:
    owner, repo_name = parse_repo_url(repo_url)
    base_api = f"https://api.github.com/repos/{owner}/{repo_name}"

    with httpx.Client(timeout=20.0) as client:
        r_meta = client.get(base_api, headers=_headers())
        if r_meta.status_code == 404:
            raise RepoError(404, "repo_not_found", "Repository not found or is private")
        if r_meta.status_code in (403, 429):
            raise RepoError(503, "github_rate_limited", "GitHub API rate limit reached; try again later")
        if r_meta.status_code >= 400:
            raise RepoError(502, "github_error", "Could not read repository metadata")
        meta = r_meta.json()
        if meta.get("private"):
            raise RepoError(400, "private_repo", "Only public repositories are supported")
        branch = meta.get("default_branch", "main")

        r_tree = client.get(f"{base_api}/git/trees/{branch}?recursive=1", headers=_headers())
        if r_tree.status_code in (403, 429):
            raise RepoError(503, "github_rate_limited", "GitHub API rate limit reached; try again later")
        if r_tree.status_code >= 400:
            raise RepoError(502, "github_error", "Could not list repository files")
        tree = r_tree.json().get("tree", [])

    candidates = []
    for item in tree:
        if item.get("type") != "blob":
            continue
        path = item.get("path", "")
        fmt = match_candidate_format(path)
        if fmt is not None:
            candidates.append({
                "path": path,
                "format": fmt,
                "size": int(item.get("size", 0) or 0),
            })

    candidates.sort(key=lambda c: (c["path"].count("/"), len(c["path"])))
    candidates = candidates[:20]
    if not candidates:
        raise RepoError(
            404,
            "no_strings_found",
            "No supported i18next/ICU en.json or Android res/values/strings.xml found. Try the Upload tab.",
        )

    return {"repo": f"{owner}/{repo_name}", "branch": branch, "candidates": candidates}


def fetch_repo_file(repo_url: str, path: str) -> tuple[str, str]:
    owner, repo_name = parse_repo_url(repo_url)
    base_api = f"https://api.github.com/repos/{owner}/{repo_name}"

    with httpx.Client(timeout=20.0) as client:
        r_meta = client.get(base_api, headers=_headers())
        if r_meta.status_code == 404:
            raise RepoError(404, "repo_not_found", "Repository not found or is private")
        if r_meta.status_code in (403, 429):
            raise RepoError(503, "github_rate_limited", "GitHub API rate limit reached; try again later")
        if r_meta.status_code >= 400:
            raise RepoError(502, "github_error", "Could not read repository metadata")
        meta = r_meta.json()
        if meta.get("private"):
            raise RepoError(400, "private_repo", "Only public repositories are supported")
        branch = meta.get("default_branch", "main")

        clean_path = path.lstrip("/")
        r_file = client.get(f"{base_api}/contents/{clean_path}?ref={branch}", headers=_headers(raw=True))
        if r_file.status_code == 404:
            raise RepoError(404, "file_not_found", f"File not found: {clean_path}")
        if r_file.status_code in (403, 429):
            raise RepoError(503, "github_rate_limited", "GitHub API rate limit reached; try again later")
        if r_file.status_code >= 400:
            raise RepoError(502, "github_error", "Could not fetch file contents")
        if len(r_file.content) > 1_000_000:
            raise RepoError(413, "file_too_large", "File exceeds 1,000,000 bytes limit")
        return f"{owner}/{repo_name}", r_file.text
