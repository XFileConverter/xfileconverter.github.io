#!/usr/bin/env python3
"""Collect the state of every XFileConverter repository into one JSON file for /repos/.

Repositories: every public repository of the organization, plus every repository named in the
module registry (modules can live outside the organization). For each: description, topics,
latest release and tag, last commit on the default branch, open issues and pull requests, and
the latest run of every workflow on the default branch.

    GH_TOKEN=… python3 tools/collect_status.py site/repos/status.json

Standard library only. A repository that can't be read keeps its entry from the previously
published file (marked ``stale``), so one API hiccup doesn't blank the page.
"""

from __future__ import annotations

import json
import os
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime
from typing import Any

ORG = "XFileConverter"
API = "https://api.github.com"
REGISTRY_INDEX = "https://xfileconverter.github.io/xfc-registry/index.json"
VERSION_RE = re.compile(r"^(\d+)\.(\d+)\.(\d+)(?:(a|b|rc)(\d+))?$")
PREVIOUS = "https://xfileconverter.github.io/repos/status.json"
SCHEMA = 1

# Groups shown on the page, in order. Anything not listed is grouped by its module kind.
GROUPS = {
    "xfc-core": "platform",
    "xfc-manager": "platform",
    "xfc-cli": "platform",
    "xfc-launcher-stub": "platform",
    "xfc-distribution": "platform",
    "xfc-devkit": "platform",
    "xfc-registry": "infrastructure",
    ".github": "infrastructure",
    "xfc-module-template": "infrastructure",
    "xfc-dev": "infrastructure",
    "xfc-docs": "infrastructure",
    "xfileconverter.github.io": "infrastructure",
}
# Workflows whose failure is only a warning (scarce runners, advisory jobs).
ADVISORY_WORDS = ("macos", "advisory")


def version_key(version: Any) -> tuple[int, ...]:
    """Sort key of a module version (``MAJOR.MINOR.PATCH`` + optional ``a|b|rcN``)."""
    m = VERSION_RE.match(str(version))
    if not m:
        return (-1,)
    major, minor, patch, pre, num = m.groups()
    rank = {"a": 0, "b": 1, "rc": 2, None: 3}[pre]
    return (int(major), int(minor), int(patch), rank, int(num or 0))


def latest_version(releases: list[dict[str, Any]]) -> str | None:
    """The highest stable version, else the highest pre-release (not the newest by date)."""
    pool = [r for r in releases if not r.get("prerelease")] or releases
    best = max(pool, key=lambda r: version_key(r.get("version")), default=None)
    return best["version"] if best else None


def get(url: str, token: str | None, accept: str = "application/vnd.github+json") -> Any:
    if not url.startswith("http"):
        url = API + url
    headers = {"Accept": accept, "User-Agent": "xfc-status", "X-GitHub-Api-Version": "2022-11-28"}
    if token and url.startswith(API):
        headers["Authorization"] = f"Bearer {token}"
    for attempt in range(3):
        try:
            with urllib.request.urlopen(
                urllib.request.Request(url, headers=headers), timeout=30
            ) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code in (404, 409):  # missing / empty repository
                return None
            if attempt == 2 or e.code not in (403, 429, 500, 502, 503, 504):
                raise
        except (urllib.error.URLError, TimeoutError):
            if attempt == 2:
                raise
        time.sleep(2 * (attempt + 1))
    return None


def get_all(path: str, token: str | None, key: str | None = None, limit: int = 500) -> list[Any]:
    out: list[Any] = []
    page = 1
    sep = "&" if "?" in path else "?"
    while len(out) < limit:
        data = get(f"{path}{sep}per_page=100&page={page}", token)
        items = (data or {}).get(key, []) if key else (data or [])
        out.extend(items)
        if len(items) < 100:
            break
        page += 1
    return out


def advisory(workflow: dict[str, Any]) -> bool:
    text = (workflow.get("name", "") + " " + workflow.get("path", "")).lower()
    return any(w in text for w in ADVISORY_WORDS)


def _latest_run(runs: dict[str, Any] | None) -> dict[str, Any] | None:
    """The newest run, skipping the run that is collecting this data right now (it is always
    "in progress" while it looks at itself; its previous run tells more)."""
    own = os.environ.get("GITHUB_RUN_ID")
    for run in (runs or {}).get("workflow_runs") or []:
        if own and str(run.get("id")) == own:
            continue
        return run
    return None


def workflow_state(run: dict[str, Any] | None, is_advisory: bool) -> str:
    """ok | warning | failing | running | none"""
    if run is None:
        return "none"
    if run.get("status") != "completed":
        return "running"
    c = run.get("conclusion")
    if c in ("success", "skipped", "neutral"):
        return "ok"
    if c == "cancelled":
        return "warning"
    return "warning" if is_advisory else "failing"


def collect_repo(full: str, repo: dict[str, Any] | None, token: str | None) -> dict[str, Any]:
    if repo is None:
        repo = get(f"/repos/{full}", token)
        if repo is None:
            raise LookupError(f"{full} not found")
    branch = repo.get("default_branch") or "main"
    releases = get(f"/repos/{full}/releases?per_page=10", token) or []
    stable = next((r for r in releases if not r["prerelease"] and not r["draft"]), None)
    latest_pre = next((r for r in releases if r["prerelease"]), None)
    # a pre-release is worth showing only when it is newer than the latest stable release
    newer_pre = latest_pre is not None and (
        stable is None or releases.index(latest_pre) < releases.index(stable)
    )
    tags = get(f"/repos/{full}/tags?per_page=1", token) or []
    commit = get(f"/repos/{full}/commits/{urllib.parse.quote(branch)}", token)
    pulls = get_all(f"/repos/{full}/pulls?state=open", token)
    issues = [
        i for i in get_all(f"/repos/{full}/issues?state=open", token) if "pull_request" not in i
    ]

    workflows = []
    for wf in get_all(f"/repos/{full}/actions/workflows", token, key="workflows"):
        if wf.get("state") != "active" or wf.get("path", "").startswith("dynamic/"):
            continue  # Dependabot / Pages-builder pseudo workflows
        base = f"/repos/{full}/actions/workflows/{wf['id']}/runs?per_page=3"
        run = _latest_run(
            get(f"{base}&branch={urllib.parse.quote(branch)}&exclude_pull_requests=true", token)
        )
        if run is None:  # e.g. tag-only workflows (Release): their latest run on any ref
            run = _latest_run(get(base, token))
        is_adv = advisory(wf)
        workflows.append(
            {
                "name": wf["name"],
                "file": wf["path"].rsplit("/", 1)[-1],
                "url": wf["html_url"],
                "advisory": is_adv,
                "state": workflow_state(run, is_adv),
                "run": None
                if run is None
                else {
                    "url": run["html_url"],
                    "status": run["status"],
                    "conclusion": run.get("conclusion"),
                    "event": run.get("event"),
                    "branch": run.get("head_branch"),
                    "created_at": run.get("created_at"),
                    "title": run.get("display_title"),
                },
            }
        )

    def release(r: dict[str, Any] | None) -> dict[str, Any] | None:
        if r is None:
            return None
        return {
            "tag": r["tag_name"],
            "name": r.get("name") or r["tag_name"],
            "url": r["html_url"],
            "published_at": r.get("published_at"),
            "prerelease": r["prerelease"],
            "assets": len(r.get("assets", [])),
        }

    return {
        "full_name": full,
        "name": repo["name"],
        "owner": repo["owner"]["login"],
        "description": repo.get("description") or "",
        "url": repo["html_url"],
        "homepage": repo.get("homepage") or None,
        "topics": repo.get("topics", []),
        "language": repo.get("language"),
        "license": (repo.get("license") or {}).get("spdx_id"),
        "archived": repo.get("archived", False),
        "default_branch": branch,
        "pushed_at": repo.get("pushed_at"),
        "stars": repo.get("stargazers_count", 0),
        "open_issues": len(issues),
        "open_pulls": len(pulls),
        "release": release(stable),
        "prerelease": release(latest_pre) if newer_pre else None,
        "releases_count": len(releases),
        "latest_tag": tags[0]["name"] if tags else None,
        "commit": None
        if not commit
        else {
            "sha": commit["sha"][:7],
            "message": commit["commit"]["message"].split("\n", 1)[0][:140],
            "date": commit["commit"]["committer"]["date"],
            "url": commit["html_url"],
            "author": (commit.get("author") or {}).get("login")
            or commit["commit"]["author"]["name"],
        },
        "workflows": sorted(workflows, key=lambda w: (w["advisory"], w["name"].lower())),
    }


def overall(entry: dict[str, Any]) -> str:
    states = [w["state"] for w in entry.get("workflows", [])]
    for s in ("failing", "running", "warning"):
        if s in states:
            return s
    return "ok" if states else "none"


def main(argv: list[str]) -> int:
    out_path = argv[1] if len(argv) > 1 else "status.json"
    token = os.environ.get("GH_TOKEN") or os.environ.get("GITHUB_TOKEN")
    try:
        previous = {r["full_name"]: r for r in get(PREVIOUS, None).get("repos", [])}
    except Exception:  # noqa: BLE001 - first run or offline
        previous = {}
    try:
        index = get(REGISTRY_INDEX, None) or {}
    except Exception as e:  # noqa: BLE001
        print(f"warning: registry index unavailable: {e}", file=sys.stderr)
        index = {}

    org_repos = {
        r["full_name"]: r
        for r in get_all(f"/orgs/{ORG}/repos?type=public&sort=full_name", token)
        if not r.get("private")
    }
    modules_by_repo: dict[str, list[dict[str, Any]]] = {}
    for mid, m in (index.get("modules") or {}).items():
        rels = m.get("releases") or []
        modules_by_repo.setdefault(m["repo"], []).append(
            {
                "id": mid,
                "kind": m.get("kind"),
                "default": m.get("default", False),
                "deprecated": m.get("deprecated", False),
                "registry_version": latest_version(rels),
                "stale": bool(m.get("stale")),
            }
        )
    names = sorted(set(org_repos) | set(modules_by_repo), key=str.lower)

    def one(full: str) -> dict[str, Any]:
        try:
            entry = collect_repo(full, org_repos.get(full), token)
        except Exception as e:  # noqa: BLE001 - keep the last good data
            print(f"warning: {full}: {e}", file=sys.stderr)
            entry = dict(
                previous.get(full)
                or {
                    "full_name": full,
                    "name": full.split("/")[1],
                    "owner": full.split("/")[0],
                    "url": f"https://github.com/{full}",
                    "workflows": [],
                }
            )
            entry["stale"] = True
        entry["modules"] = modules_by_repo.get(full, [])
        kinds = {m["kind"] for m in entry["modules"]}
        entry["group"] = GROUPS.get(entry["name"]) or (
            "converters"
            if "converter" in kinds
            else "formats"
            if "format" in kinds
            else "entry points"
            if "entrypoint" in kinds
            else "libraries"
            if "library" in kinds
            else "other"
        )
        entry["in_org"] = full in org_repos
        entry["overall"] = overall(entry)
        return entry

    with ThreadPoolExecutor(max_workers=6) as pool:
        repos = list(pool.map(one, names))
    data = {
        "schema": SCHEMA,
        "generated_at": datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "org": ORG,
        "registry_generated_at": index.get("generated_at"),
        "repos": repos,
    }
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1)
        f.write("\n")
    bad = sum(r["overall"] == "failing" for r in repos)
    print(f"{len(repos)} repositories, {bad} failing, written to {out_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
