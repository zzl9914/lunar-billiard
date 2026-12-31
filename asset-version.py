#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Auto-generate the cache-busting asset version in index.html.

The version is an integer counter starting at 1. It is bumped automatically
whenever the content of any static resource (or index.html itself) changes,
so the five ?v= markers never need manual editing.

Usage:
    python asset-version.py            # regenerate if needed, print the version
    python asset-version.py --check    # verify only; exit 1 when out of date

启动游戏.bat runs this before starting the local server.
"""
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
INDEX = ROOT / "index.html"
STATE = ROOT / ".asset-version.json"
RESOURCE_GLOBS = ["js/*.js", "css/*.css", "assets/svg/*.svg", "assets/*.json", "assets/*.jpg"]


def resources():
    found = []
    for pattern in RESOURCE_GLOBS:
        found.extend(ROOT.glob(pattern))
    return sorted(set(found), key=lambda p: p.relative_to(ROOT).as_posix())


def fingerprint(index_text):
    """Hash resource bytes plus a version-normalized copy of index.html.

    Line endings are normalized so that a Windows checkout (core.autocrlf)
    and a Unix checkout produce the same version instead of bumping it once.
    """
    digest = hashlib.sha256()
    for path in resources():
        digest.update(path.relative_to(ROOT).as_posix().encode("utf-8"))
        digest.update(b"\0")
        digest.update(path.read_bytes().replace(b"\r\n", b"\n"))
    normalized = re.sub(r"\?v=\d+", "?v=@", index_text)
    normalized = re.sub(r'data-asset-v="\d+"', 'data-asset-v="@"', normalized)
    digest.update(normalized.replace("\r\n", "\n").encode("utf-8"))
    return digest.hexdigest()


def version_of(text):
    match = re.search(r'data-asset-v="(\d+)"', text)
    return int(match.group(1)) if match else 0


def with_version(text, version):
    text = re.sub(r"(\?v=)\d+", lambda m: m.group(1) + str(version), text)
    return re.sub(r'(data-asset-v=")\d+(")', lambda m: m.group(1) + str(version) + m.group(2), text)


def load_state():
    if not STATE.exists():
        return {"version": 0, "fingerprint": ""}
    try:
        state = json.loads(STATE.read_bytes().decode("utf-8"))
        return {"version": int(state.get("version", 0)), "fingerprint": str(state.get("fingerprint", ""))}
    except (ValueError, TypeError, OSError):
        return {"version": 0, "fingerprint": ""}


def main():
    check_only = "--check" in sys.argv
    text = INDEX.read_bytes().decode("utf-8")
    fp = fingerprint(text)
    state = load_state()
    version = state["version"]
    stale = state["fingerprint"] != fp
    drift = not stale and version_of(text) != version

    if stale or drift:
        if check_only:
            print("Asset version is out of date; run: python asset-version.py", file=sys.stderr)
            return 1
        if stale:
            version = max(1, version + 1)
        updated = with_version(text, version)
        if updated != text:
            INDEX.write_bytes(updated.encode("utf-8"))
        STATE.write_bytes((json.dumps({"version": version, "fingerprint": fp}, indent=2) + "\n").encode("utf-8"))

    print("asset version: v%d%s" % (version, " (regenerated)" if (stale or drift) and not check_only else ""))
    return 0


if __name__ == "__main__":
    sys.exit(main())
