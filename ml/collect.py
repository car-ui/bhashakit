import json
import os
from pathlib import Path

import httpx
from dotenv import load_dotenv

from bhashakit.extract_android import extract_android
from bhashakit.extract_json import extract_json
from sources import SOURCES

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / "api" / ".env")
RAW_DIR = Path(__file__).resolve().parent / "data" / "raw"
SOURCES_MD = Path(__file__).resolve().parent / "data" / "SOURCES.md"


def _headers(raw: bool = False) -> dict[str, str]:
    h = {
        "User-Agent": "BhashaKit-ML/1.0",
        "Accept": "application/vnd.github.raw" if raw else "application/vnd.github+json",
    }
    tok = os.getenv("GITHUB_TOKEN", "").strip()
    if tok:
        h["Authorization"] = f"Bearer {tok}"
    return h


def _extract_map(fmt: str, text: str) -> dict[str, str]:
    if fmt == "android":
        units, _ = extract_android(text)
    else:
        units, _ = extract_json(text)
    return {u.key: u.text for u in units}


def main() -> None:
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    md_lines = [
        "# BhashaKit Dataset Sources",
        "",
        "| Repository | Licence | Branch | Commit SHA | Rows |",
        "|---|---|---|---|---:|",
    ]

    with httpx.Client(timeout=60.0) as client:
        for src in SOURCES:
            repo = src["name"]
            branch = src["branch"]
            slug = repo.replace("/", "__")
            out_dir = RAW_DIR / slug
            out_dir.mkdir(parents=True, exist_ok=True)

            sha_resp = client.get(f"https://api.github.com/repos/{repo}/commits/{branch}", headers=_headers())
            sha = sha_resp.json().get("sha", "unknown") if sha_resp.status_code == 200 else "unknown"

            en_map: dict[str, str] = {}
            if src["en_path"]:
                en_resp = client.get(
                    f"https://api.github.com/repos/{repo}/contents/{src['en_path']}?ref={branch}",
                    headers=_headers(raw=True),
                )
                if en_resp.status_code != 200:
                    print(f"Skipping {repo}: failed to fetch English file ({en_resp.status_code})")
                    continue
                en_map = _extract_map(src["format"], en_resp.text)

            repo_rows = 0
            for lang, tgt_path in src["targets"].items():
                tgt_resp = client.get(
                    f"https://api.github.com/repos/{repo}/contents/{tgt_path}?ref={branch}",
                    headers=_headers(raw=True),
                )
                if tgt_resp.status_code != 200:
                    print(f"  [{repo}] missing {lang} ({tgt_resp.status_code})")
                    continue

                rows: list[dict[str, str]] = []
                if src["format"] == "zulip":
                    data = json.loads(tgt_resp.text)
                    for k, v in data.items():
                        if isinstance(k, str) and isinstance(v, str) and k.strip() and v.strip():
                            rows.append({"source": repo, "key": k, "en": k, "tgt": v, "lang": lang})
                else:
                    tgt_map = _extract_map(src["format"], tgt_resp.text)
                    for k, en_val in en_map.items():
                        if k in tgt_map:
                            rows.append({"source": repo, "key": k, "en": en_val, "tgt": tgt_map[k], "lang": lang})

                out_file = out_dir / f"{lang}.jsonl"
                with out_file.open("w", encoding="utf-8") as f:
                    for r in rows:
                        f.write(json.dumps(r, ensure_ascii=False) + "\n")
                repo_rows += len(rows)
                print(f"  [{repo}] {lang}: {len(rows)} rows")

            md_lines.append(f"| https://github.com/{repo} | {src['licence']} | {branch} | `{sha[:12]}` | {repo_rows} |")

    SOURCES_MD.write_text("\n".join(md_lines) + "\n", encoding="utf-8")
    print(f"Wrote {SOURCES_MD}")


if __name__ == "__main__":
    main()
