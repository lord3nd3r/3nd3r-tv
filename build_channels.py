#!/usr/bin/env python3
"""Build site/channels.json for 3nd3r TV from channels.def.json.

Uses the Internet Archive advancedsearch API (to expand queries into item
identifiers) and the metadata API (to find playable MP4 files and their real
durations). Every chosen video URL is then range-checked and dropped if it
does not return video. Standard library only. Metadata is cached in .cache/.
"""
import argparse
import json
import os
import random
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, ".cache")
UA = {"User-Agent": "3nd3r-tv-builder/1.0 (+https://tv.3nd3r.net)"}
VIDEO_EXT = (".mp4", ".m4v", ".mkv", ".avi", ".ogv", ".mpg", ".mpeg", ".mov", ".webm", ".wmv")
VARIANT_SUFFIXES = ("_512kb", "_256kb", "_64kb", "_edit", "_hires")


def fetch_json(url, tries=4):
    last = None
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=UA)
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001
            last = e
            time.sleep(2 * (i + 1))
    raise RuntimeError(f"failed {url}: {last}")


def metadata(identifier, refresh=False):
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, re.sub(r"[^A-Za-z0-9_.-]", "_", identifier) + ".json")
    if not refresh and os.path.exists(path) and time.time() - os.path.getmtime(path) < 7 * 86400:
        with open(path) as f:
            return json.load(f)
    d = fetch_json("https://archive.org/metadata/" + urllib.parse.quote(identifier))
    with open(path, "w") as f:
        json.dump(d, f)
    return d


def search(query, rows):
    params = [("q", query), ("fl[]", "identifier"), ("sort[]", "downloads desc"),
              ("rows", str(rows)), ("output", "json")]
    d = fetch_json("https://archive.org/advancedsearch.php?" + urllib.parse.urlencode(params))
    return [x["identifier"] for x in d["response"]["docs"]]


def parse_length(v):
    if v is None:
        return None
    s = str(v).strip()
    try:
        if ":" in s:
            t = 0.0
            for p in [float(p) for p in s.split(":")]:
                t = t * 60 + p
            return t
        return float(s)
    except ValueError:
        return None


def base_key(name):
    """Name of the logical video a file belongs to (strip extensions and derivative suffixes)."""
    n = name
    changed = True
    while changed:
        changed = False
        low = n.lower()
        for ext in VIDEO_EXT:
            if low.endswith(ext):
                n = n[: -len(ext)]
                changed = True
                break
    if n.lower().endswith(".ia"):
        n = n[:-3]
    low = n.lower()
    for suf in VARIANT_SUFFIXES:
        if low.endswith(suf) and len(n) > len(suf) + 2:
            n = n[: -len(suf)]
            break
    return n


def score(f):
    fmt = (f.get("format") or "").lower()
    n = f["name"].lower()
    if "512kb" in n or "512kb" in fmt:
        return 3
    if "h.264" in fmt:
        return 0 if f.get("source") == "derivative" else 1
    if "mpeg4" in fmt:
        return 2
    return 4


def pick_videos(meta, collapse=True, keep_dvd_parts=False):
    """Group an item's files into logical videos and pick the best MP4 for each."""
    groups, order = {}, []
    for f in meta.get("files", []):
        name = f.get("name", "")
        if not name.lower().endswith(VIDEO_EXT) or f.get("private") == "true":
            continue
        k = base_key(name)
        if k not in groups:
            groups[k] = []
            order.append(k)
        groups[k].append(f)
    out = []
    for k in order:
        files = groups[k]
        mp4s = [f for f in files if f["name"].lower().endswith((".mp4", ".m4v"))]
        if not mp4s or (not keep_dvd_parts and re.search(r"(^|/)(VIDEO_TS|VTS_\d+_\d+)$", k, re.I)):
            continue
        best = sorted(mp4s, key=lambda f: (score(f), int(f.get("size") or 0)))[0]
        length = parse_length(best.get("length"))
        if not length:
            for f in files:
                length = parse_length(f.get("length"))
                if length:
                    break
        if not length:
            length = parse_length(meta.get("metadata", {}).get("runtime"))
        if not length or length <= 0:
            continue
        out.append({"key": k, "file": best["name"], "duration": round(length, 2),
                    "size": int(best.get("size") or 0), "format": best.get("format"),
                    "file_title": best.get("title"), "multi": len(out) > 0 or len(order) > 1})
    multi = len(out) > 1
    for v in out:
        v["multi"] = multi
    return collapse_alternates(out) if collapse else out


EPISODE_RX = re.compile(r"(s\d+\s*e\d+|\bep?\.?\s*\d+|episode|\bpart\b|\bpt\.?\s*\d+|chapter|reel|vol)", re.I)


def collapse_alternates(vids):
    """If an item holds several encodes of one film (same length, different names), keep one."""
    if len(vids) < 2:
        return vids
    durs = sorted(v["duration"] for v in vids)
    med = durs[len(durs) // 2]
    same = [v for v in vids if med > 0 and abs(v["duration"] - med) / med <= 0.03]
    if len(same) < 2 or len(same) < 0.6 * len(vids):
        return vids
    if any(EPISODE_RX.search(v["key"]) for v in same):
        return vids

    def rank(v):
        n = v["file"].lower()
        fmt = (v.get("format") or "").lower()
        return (0 if ("h.264" in fmt and "512kb" not in n) else 1, v["size"])

    best = dict(sorted(same, key=rank)[0], collapsed=True)
    rest = [v for v in vids if v not in same]
    return [best] + rest


SMALL = {"a", "an", "the", "of", "and", "in", "on", "to", "for", "at", "with", "or"}
GENERIC_TITLE = re.compile(r"^(\d+p|dvd|psp|ps3|small|medium|large|sd|hd)\b|encode|uncompressed|compressed|iso", re.I)


def pretty_from_filename(key):
    s = key.split("/")[-1]
    s = re.sub(r"[._]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip(" -")
    if s.islower() or s.isupper():
        words = s.lower().split(" ")
        s = " ".join(w if (i and w in SMALL) else w.capitalize() for i, w in enumerate(words))
    return s


def year_of(meta):
    m = meta.get("metadata", {})
    for k in ("year", "date"):
        v = m.get(k)
        if isinstance(v, list):
            v = v[0] if v else None
        if v:
            mm = re.search(r"(18|19|20)\d\d", str(v))
            if mm:
                return mm.group(0)
    return None


def clean_title(t):
    if isinstance(t, list):
        t = t[0] if t else ""
    t = re.sub(r"<[^>]+>", "", str(t or ""))
    return re.sub(r"\s+", " ", t).strip()


def tidy_title(title, ch):
    t = clean_title(title)
    if t.startswith("[") and t.endswith("]"):
        t = t[1:-1].strip()
    for a, b in ch.get("title_replace", []):
        t = re.sub(a, b, t)
    return re.sub(r"\s+", " ", t).strip()


def norm_title(t):
    t = t.lower()
    t = re.sub(r"\(\d{4}\)|\b(19|20)\d\d\b", "", t)
    t = re.sub(r"[^a-z0-9]+", "", t)
    return t if len(t) > 3 else ""


def video_url(p):
    return "https://archive.org/download/" + urllib.parse.quote(p["id"]) + "/" + urllib.parse.quote(p["file"])


def check_url(url, tries=3):
    """Range-GET the first bytes. Returns (True/False/None, reason); None = could not tell."""
    last = ""
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers=dict(UA, Range="bytes=0-2047"))
            with urllib.request.urlopen(req, timeout=45) as r:
                status = r.status
                ctype = (r.headers.get("Content-Type") or "").lower()
                body = r.read(2048)
            if status not in (200, 206):
                last = f"HTTP {status}"
            elif not body:
                last = "empty body"
            elif not ("video" in ctype or "octet-stream" in ctype or "mp4" in ctype):
                last = f"content-type {ctype}"
            elif body.lstrip()[:1] == b"<":
                last = "got HTML instead of video"
            else:
                return True, "ok"
        except urllib.error.HTTPError as e:
            last = f"HTTP {e.code}"
            if e.code in (401, 403, 404, 410):
                return False, last
        except Exception as e:  # noqa: BLE001
            last = type(e).__name__ + ": " + str(e)[:80]
        time.sleep(2 * (i + 1))
    return None, last


def build_channel(ch, defaults, refresh=False, log=print):
    excl_pat = ch.get("exclude_title", defaults.get("exclude_title"))
    excl = re.compile(excl_pat, re.I) if excl_pat else None
    ids, seen = [], set()
    for src in ch["sources"]:
        got = []
        if "identifier" in src:
            got = [src["identifier"]]
        elif "identifiers" in src:
            got = list(src["identifiers"])
        elif "query" in src:
            try:
                got = search(src["query"], int(src.get("rows", 40)))
            except Exception as e:  # noqa: BLE001
                log(f"  ! search failed: {src['query']}: {e}")
        for g in got:
            if g not in seen:
                seen.add(g)
                ids.append((g, src))

    def load(pair):
        ident, src = pair
        try:
            return ident, src, metadata(ident, refresh)
        except Exception as e:  # noqa: BLE001
            log(f"  ! metadata failed {ident}: {e}")
            return ident, src, None

    with ThreadPoolExecutor(6) as ex:
        loaded = list(ex.map(load, ids))

    programs = []
    target = float(ch.get("target_hours", defaults.get("target_hours", 8))) * 3600
    total = 0.0
    min_d = float(ch.get("min_seconds", defaults.get("min_seconds", 45)))
    max_d = float(ch.get("max_seconds", defaults.get("max_seconds", 4 * 3600)))
    max_bytes = float(ch.get("max_mb", defaults.get("max_mb", 2500))) * 1e6
    for ident, src, meta in loaded:
        if total >= target:
            break
        if not meta or not meta.get("files"):
            continue
        m = meta.get("metadata", {})
        if m.get("mediatype") != "movies" or m.get("access-restricted-item") == "true":
            continue
        item_title = clean_title(m.get("title") or ident)
        if excl and excl.search(item_title) and not src.get("allow"):
            continue
        vids = pick_videos(meta)
        if src.get("single"):
            vids = sorted(vids, key=lambda v: -v["duration"])[:1]
            for v in vids:
                v["multi"] = False
        if "files" in src:
            want = set(src["files"])
            vids = [v for v in vids if v["file"] in want or v["key"] in want]
        if "file_regex" in src:
            rx = re.compile(src["file_regex"])
            vids = [v for v in vids if rx.search(v["file"])]
        if "file_exclude" in src:
            rx = re.compile(src["file_exclude"], re.I)
            vids = [v for v in vids if not rx.search(v["file"])]
        per_item = int(src.get("max_files", ch.get("max_files_per_item", 999)))
        count = 0
        for v in vids:
            if count >= per_item or total >= target:
                break
            if v["duration"] < min_d or v["duration"] > max_d or (v["size"] and v["size"] > max_bytes):
                continue
            if v["multi"] and not v.get("collapsed"):
                ft = clean_title(v["file_title"])
                title = ft if ft and not GENERIC_TITLE.search(ft) else pretty_from_filename(v["key"])
                if src.get("title_prefix"):
                    title = src["title_prefix"] + title
            else:
                title = item_title
            if src.get("title_regex"):
                mm = re.search(src["title_regex"], v["file"])
                if mm:
                    title = pretty_from_filename(mm.group(1) if mm.groups() else mm.group(0))
                    if src.get("title_prefix"):
                        title = src["title_prefix"] + title
            title = tidy_title(title, ch)
            if excl and excl.search(title) and not src.get("allow"):
                continue
            programs.append({
                "id": ident,
                "file": v["file"],
                "title": title,
                "duration": v["duration"],
                "year": year_of(meta),
                "rewind": bool(src.get("rewind", ch.get("rewind", False))),
            })
            total += v["duration"]
            count += 1

    deduped, seen_t, seen_f = [], set(), set()
    for p in programs:
        nt = norm_title(p["title"])
        fk = (p["id"], p["file"])
        if fk in seen_f or (nt and nt in seen_t):
            continue
        seen_f.add(fk)
        if nt:
            seen_t.add(nt)
        deduped.append(p)
    programs = deduped
    if ch.get("shuffle", True) and programs:
        random.Random(ch["slug"]).shuffle(programs)
    return programs


def clean_episode_title(t):
    t = t.replace(".", " ").replace("_", " ").replace("’", "'")
    t = re.sub(r"\s+", " ", t).strip(" -")
    t = re.sub(r"-(Part|part)\s*(\d)", r", Part \2", t)
    t = re.sub(r"\s*,\s*Part", ", Part", t)
    return t


def build_series_channel(ch, defaults, refresh=False, log=print):
    """Series channels: every matching episode, in season/episode (or release) order, never shuffled.

    Each source lists an identifier and an episode_regex whose groups are
    (season, episode, title) or, for movies, (year, title) when order == "release".
    """
    programs = []
    order = ch.get("order", "episode")
    min_d = float(ch.get("min_seconds", defaults.get("min_seconds", 45)))
    max_d = float(ch.get("max_seconds", defaults.get("max_seconds", 4 * 3600)))
    for src in ch["sources"]:
        ids = [src["identifier"]] if "identifier" in src else list(src.get("identifiers", []))
        for ident in ids:
            try:
                meta = metadata(ident, refresh)
            except Exception as e:  # noqa: BLE001
                log(f"  ! metadata failed {ident}: {e}")
                continue
            m = meta.get("metadata", {})
            if m.get("access-restricted-item") == "true":
                log(f"  ! {ident} is access-restricted, skipped")
                continue
            vids = pick_videos(meta, collapse=False, keep_dvd_parts=bool(src.get("dvd_parts")))
            if "file_regex" in src:
                rx = re.compile(src["file_regex"])
                vids = [v for v in vids if rx.search(v["file"])]
            if "file_exclude" in src:
                rx = re.compile(src["file_exclude"], re.I)
                vids = [v for v in vids if not rx.search(v["file"])]
            erx = re.compile(src["episode_regex"]) if "episode_regex" in src else None
            unmatched = []
            for v in vids:
                if v["duration"] < min_d or v["duration"] > max_d:
                    continue
                base = v["file"].split("/")[-1]
                title = None
                key = None
                if "titles" in src and (base in src["titles"] or v["file"] in src["titles"]):
                    ent = src["titles"].get(v["file"], src["titles"].get(base))
                    key = tuple(ent[0])
                    title = ent[1]
                elif erx:
                    mm = erx.search(v["file"])
                    if not mm:
                        unmatched.append(base)
                        continue
                    g = mm.groups()
                    if order == "release":
                        key = (int(g[0]),)
                        title = g[1]
                    else:
                        key = (int(g[0]), float(g[1]))
                        title = g[2]
                        if src.get("key_from_folder"):
                            fm = re.search(src["key_from_folder"], v["file"])
                            if fm:
                                key = (int(fm.group(1)), float(g[1]))
                else:
                    unmatched.append(base)
                    continue
                title = clean_episode_title(title)
                for a, b in src.get("title_replace", []) + ch.get("title_replace", []):
                    title = re.sub(a, b, title)
                if ch.get("title_year_from_key") and key and not re.search(r"\(\d{4}\)$", title):
                    title = f"{title} ({int(key[0])})"
                prefix = src.get("title_prefix", ch.get("title_prefix", ""))
                programs.append({
                    "id": ident,
                    "file": v["file"],
                    "title": (prefix + title).strip(),
                    "duration": v["duration"],
                    "year": None,
                    "rewind": bool(src.get("rewind", ch.get("rewind", False))),
                    "_key": key,
                })
            if unmatched:
                log(f"    ({ident}: {len(unmatched)} files not matched, e.g. {unmatched[:3]})")
    # dedupe by episode key (keep first source listed) and by file
    # Prefer h.264 derivatives when the same episode appears twice.
    def pref(p):
        return 0 if p["file"].endswith(".ia.mp4") else 1
    seen_k, seen_f, out = {}, set(), []
    for p in programs:
        fk = (p["id"], p["file"])
        if fk in seen_f:
            continue
        seen_f.add(fk)
        if p["_key"] in seen_k:
            i = seen_k[p["_key"]]
            if pref(p) < pref(out[i]):
                out[i] = p
            continue
        seen_k[p["_key"]] = len(out)
        out.append(p)
    out.sort(key=lambda p: (p["_key"], p["file"]))
    for p in out:
        p.pop("_key", None)
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--def", dest="deffile", default=os.path.join(HERE, "channels.def.json"))
    ap.add_argument("--out", default=os.path.join(HERE, "site", "channels.json"))
    ap.add_argument("--only", help="rebuild only this channel slug (others kept from existing output)")
    ap.add_argument("--refresh", action="store_true", help="ignore cached metadata")
    ap.add_argument("--no-verify", action="store_true", help="skip the URL playability check")
    args = ap.parse_args()

    with open(args.deffile) as f:
        d = json.load(f)
    defaults = d.get("defaults", {})
    existing = {}
    if args.only and os.path.exists(args.out):
        with open(args.out) as f:
            for c in json.load(f)["channels"]:
                existing[c["slug"]] = c

    channels = []
    for ch in d["channels"]:
        if args.only and ch["slug"] != args.only and ch["slug"] in existing:
            channels.append(existing[ch["slug"]])
            continue
        print(f"[{ch['number']}] {ch['name']}", flush=True)
        if ch.get("type") == "live_hls":
            # Live stream channel (e.g. Vaughn Live). Nothing to fetch from
            # archive.org; the browser plays the public HLS URL directly.
            live = {
                "number": str(ch["number"]).zfill(2),
                "slug": ch["slug"],
                "name": ch["name"],
                "blurb": ch.get("blurb", ""),
                "bug": "/bugs/" + ch["slug"] + ".svg",
                "category": ch.get("category", "Live"),
                "type": "live_hls",
                "hls": ch["hls"],
                "page": ch.get("page", ""),
                "source_name": ch.get("source_name", ""),
                "live_title": ch.get("live_title") or ch["name"],
                "duration": 0,
                "programs": [],
            }
            channels.append(live)
            print(f"    live stream: {ch['hls']}", flush=True)
            continue
        if ch.get("series"):
            programs = build_series_channel(ch, defaults, args.refresh)
        else:
            programs = build_channel(ch, defaults, args.refresh)
        if not args.no_verify and programs:
            with ThreadPoolExecutor(8) as ex:
                results = list(ex.map(lambda p: check_url(video_url(p)), programs))
            kept, dropped = [], 0
            for p, (ok, why) in zip(programs, results):
                if ok is False:
                    dropped += 1
                    print(f"    - dropped {p['id']}/{p['file']}: {why}")
                else:
                    if ok is None:
                        print(f"    ? could not verify {p['id']}/{p['file']}: {why} (kept)")
                    kept.append(p)
            programs = kept
            print(f"    verified: {len(programs)} playable, {dropped} dropped")
        total = sum(p["duration"] for p in programs)
        print(f"    {len(programs)} programs, {total / 3600:.1f} h", flush=True)
        if not programs:
            print("    ! no programs, channel skipped")
            continue
        channels.append({
            "number": str(ch["number"]).zfill(2),
            "slug": ch["slug"],
            "name": ch["name"],
            "blurb": ch.get("blurb", ""),
            "bug": "/bugs/" + ch["slug"] + ".svg",
            "category": ch.get("category", ""),
            "duration": round(total, 2),
            "programs": programs,
        })
    channels.sort(key=lambda c: int(c["number"]))
    out = {
        "network": d.get("network", "3nd3r TV"),
        "epoch": int(d.get("epoch", 0)),
        "generated": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "channels": channels,
    }
    os.makedirs(os.path.dirname(args.out), exist_ok=True)
    tmp = args.out + ".tmp"
    with open(tmp, "w") as f:
        json.dump(out, f, separators=(",", ":"), ensure_ascii=False)
    os.replace(tmp, args.out)
    hrs = sum(c["duration"] for c in channels) / 3600
    print(f"wrote {args.out}: {len(channels)} channels, {hrs:.1f} h total")


if __name__ == "__main__":
    main()
