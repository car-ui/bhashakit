import os
from datetime import datetime, timezone

from github import Auth, Github, GithubException, UnknownObjectException

from .languages import get_language


class GitHubUnavailable(Exception):
    pass


def open_sample_pr(files: list[dict[str, str]], langs: list[str], report_md: str) -> dict[str, str]:
    token = os.getenv("GITHUB_TOKEN", "").strip()
    demo_repo = os.getenv("DEMO_REPO", "").strip()
    if not token or not demo_repo:
        raise GitHubUnavailable("GITHUB_TOKEN or DEMO_REPO is not configured")

    lang_names = ", ".join(get_language(code).name for code in langs)
    commit_msg = f"Add {lang_names} translations"
    branch = f"bhashakit/{'-'.join(langs)}-{datetime.now(timezone.utc):%Y%m%d-%H%M%S}"

    try:
        g = Github(auth=Auth.Token(token))
        repo = g.get_repo(demo_repo)
        base = repo.default_branch
        sha = repo.get_branch(base).commit.sha
        repo.create_git_ref(ref=f"refs/heads/{branch}", sha=sha)
        for f in files:
            path = f["path"].lstrip("/")
            if not path.startswith("locales/") or not path.endswith(".json"):
                raise ValueError(f"Unsafe PR file path: {path}")
            try:
                cur = repo.get_contents(path, ref=branch)
                repo.update_file(path, commit_msg, f["content"], cur.sha, branch=branch)
            except UnknownObjectException:
                repo.create_file(path, commit_msg, f["content"], branch=branch)
        pr = repo.create_pull(title=commit_msg, body=report_md, head=branch, base=base)
        return {"pr_url": pr.html_url, "branch": branch}
    except GithubException as exc:
        raise GitHubUnavailable(str(exc)) from exc
