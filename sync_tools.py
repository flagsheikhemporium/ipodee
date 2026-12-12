#!/usr/bin/env python3
# 📡 free trading signals — daily picks: https://194-242-56-10.sslip.io/m/gh
"""Copies each tool's page into tools/<id>/, rebuilds the small data files the dashboard searches, and gives the
agent pack (agent/) its own copies of the logic and data.

Gelert does not fork the tools: every one keeps its own repository, tests and licence. This script takes the files a
tool's page needs to run (listed under "source" in tools.json) from a checkout next to this folder, and writes
tools.lock.json with the commit each copy came from, so a saved case can say which version produced a result.

Run from this folder, with the tool repositories checked out beside it:  python3 sync_tools.py
Add --check to compare without writing (exit 1 if anything is out of date)."""
import csv, glob, hashlib, json, os, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
VESSELS_CSV = os.path.join(HERE, "..", "china-state-vessels", "data", "vessels.csv")
GLOBE = os.path.join(HERE, "..", "osint-globe", "data")
VESSEL_FIELDS = ["id", "name_en", "name_zh", "former_names", "category", "hull_number", "imo", "mmsi", "call_sign", "flag", "operator", "home_port",
                 "type_or_class", "built_year", "notable_activity", "label_source", "label_tier", "confidence", "confidence_reason", "registry_check",
                 "sources", "identifier_sources", "last_checked"]


AGENT_FILES = [("core.js", "agent/mcp/lib/core.cjs"), ("../id-decoder/decoder.js", "agent/mcp/lib/decoder.mjs"), ("../id-decoder/data/*.json", "agent/mcp/lib/data/"),
               ("data/vessels.json", "agent/mcp/lib/data/"), ("data/countries.json", "agent/mcp/lib/data/"), ("tools.json", "agent/mcp/lib/data/"),
               ("tools.lock.json", "agent/mcp/lib/data/"), ("data/tlds.json", "agent/mcp/lib/data/"), ("../verify-mcp/verify_mcp/*.py", "agent/vendor/verify_mcp/"), ("../verify-mcp/LICENSE", "agent/vendor/verify_mcp/LICENSE"),
               ("../id-decoder/LICENSE", "agent/mcp/lib/LICENSE-id-decoder")]


def git(path, *args):
    try:
        return subprocess.run(["git", "-C", path, *args], capture_output=True, text=True, check=True).stdout.strip()
    except (subprocess.CalledProcessError, FileNotFoundError):
        return ""


def version_of(src, files):
    """The commit a copy came from; for a folder that is not a repository, a hash of the copied files."""
    top = git(src, "rev-parse", "--show-toplevel")
    if top and os.path.samefile(top, src):
        dirty = bool(git(src, "status", "--porcelain", "--", *files))
        return {"commit": git(src, "rev-parse", "--short", "HEAD"), "date": git(src, "log", "-1", "--format=%cs"), "modified": dirty}
    h = hashlib.sha256()
    for f in sorted(files):
        h.update(f.encode()); h.update(open(os.path.join(src, f), "rb").read())
    return {"commit": "files-" + h.hexdigest()[:10], "date": "", "modified": False}


def tool_files(src, patterns):
    out = []
    for p in patterns:
        hits = sorted(glob.glob(os.path.join(src, p)))
        if not hits:
            sys.exit(f"sync: nothing matches {p!r} in {src}")
        out += [os.path.relpath(h, src) for h in hits if os.path.isfile(h)]
    return out


def same(a, b):
    return os.path.exists(b) and open(a, "rb").read() == open(b, "rb").read()


def main():
    check = "--check" in sys.argv
    reg = json.load(open(os.path.join(HERE, "tools.json"), encoding="utf-8"))
    lock, stale = {}, []
    for t in reg["tools"]:
        if t.get("native"):
            continue
        src = os.path.normpath(os.path.join(HERE, t["source"]["dir"]))
        if not os.path.isdir(src):
            sys.exit(f"sync: {t['id']}: {src} is missing. Check the tool out next to this folder.")
        files = tool_files(src, t["source"]["include"])
        dst = os.path.join(HERE, "tools", t["id"])
        wanted = {os.path.join(dst, f) for f in files}
        have = {os.path.join(r, f) for r, _, fs in os.walk(dst) for f in fs} if os.path.isdir(dst) else set()
        if any(not same(os.path.join(src, f), os.path.join(dst, f)) for f in files) or have - wanted:
            stale.append(t["id"])
            if not check:
                shutil.rmtree(dst, ignore_errors=True)
                for f in files:
                    os.makedirs(os.path.dirname(os.path.join(dst, f)), exist_ok=True)
                    shutil.copyfile(os.path.join(src, f), os.path.join(dst, f))
        lock[t["id"]] = {**version_of(src, files), "files": len(files)}

    # the vessel list: the dataset's own columns, unchanged, so the page shows exactly what the dataset says
    rows = list(csv.DictReader(open(VESSELS_CSV, encoding="utf-8")))
    vessels = {"dataset": "OSINT-JOURNO/china-state-vessels", "licence": "CC BY 4.0", "commit": git(os.path.dirname(os.path.dirname(VESSELS_CSV)), "rev-parse", "--short", "HEAD"),
               "vessels": [{k: r[k] for k in VESSEL_FIELDS if r.get(k)} for r in rows]}
    # country names for the search box: every country on the globe, and which of them have a list
    lists = {x["iso"]: x for x in json.load(open(os.path.join(GLOBE, "lists.json"), encoding="utf-8"))["lists"]}
    world = json.load(open(os.path.join(GLOBE, "world.json"), encoding="utf-8"))
    listed = lambda iso: {k: lists[iso][k] for k in ("sources", "checked", "repo", "topics")} if iso in lists else {}
    countries = sorted(({"iso": g["id"], "name": g["properties"]["name"], **listed(g["id"])}
                        for g in world["objects"]["world"]["geometries"] if g.get("id") and g["properties"].get("kind") != "none"), key=lambda c: c["name"])
    verify = os.path.normpath(os.path.join(HERE, "..", "verify-mcp"))
    lock["verify-mcp"] = {**version_of(verify, tool_files(verify, ["verify_mcp/*.py"])), "files": len(tool_files(verify, ["verify_mcp/*.py"]))}
    outputs = {"data/vessels.json": vessels, "data/countries.json": {"countries": countries}, "tools.lock.json": lock}
    for path, obj in outputs.items():
        text = json.dumps(obj, ensure_ascii=False, indent=1) + "\n"
        full = os.path.join(HERE, path)
        if not os.path.exists(full) or open(full, encoding="utf-8").read() != text:
            stale.append(path)
            if not check:
                os.makedirs(os.path.dirname(full), exist_ok=True)
                open(full, "w", encoding="utf-8").write(text)
    # the agent pack is installed on its own, so it carries its own copies of the logic and the data it needs
    for pattern, dest in AGENT_FILES:
        for src in sorted(glob.glob(os.path.join(HERE, pattern))):
            dst = os.path.join(HERE, dest, os.path.basename(src)) if dest.endswith("/") else os.path.join(HERE, dest)
            if not same(src, dst):
                stale.append(os.path.relpath(dst, HERE))
                if not check:
                    os.makedirs(os.path.dirname(dst), exist_ok=True)
                    shutil.copyfile(src, dst)
    for tid, v in lock.items():
        print(f"  {tid:<20} {v['commit']}{' (uncommitted changes)' if v['modified'] else ''}  {v['files']} files")
    print(f"  vessels: {len(rows)}   countries: {len(countries)} ({len(lists)} with a list)")
    if check and stale:
        sys.exit("out of date: " + ", ".join(stale))
    print("up to date" if not stale else "updated: " + ", ".join(stale))


if __name__ == "__main__":
    main()
