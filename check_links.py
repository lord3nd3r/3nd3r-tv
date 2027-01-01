#!/usr/bin/env python3
"""Daily link check for 3nd3r TV.

Re-verifies every video URL in site/channels.json with a range request.
If anything is dead, rebuilds channels.json from channels.def.json (which
re-runs searches, metadata lookups and verification, and can pull in
replacements). If the rebuild fails or would lose a channel, the dead items
are simply pruned from the existing file instead. The file is only replaced
when the result is sane, so a temporary archive.org outage cannot wipe the lineup.

Usage: python3 check_links.py [--deploy /var/www/tv] [--no-rebuild]
"""
import argparse
import json
import os
import shutil
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from build_channels import check_url, video_url  # noqa: E402

CHANNELS = os.path.join(HERE, "site", "channels.json")


def log(*a):
    print(time.strftime("%Y-%m-%d %H:%M:%S"), *a, flush=True)


def is_live(c):
    return c.get("type") == "live_hls"


def verify(data):
    # Live stream channels have no archive.org files to check.
    items = [(c, p) for c in data["channels"] if not is_live(c) for p in c.get("programs", [])]
    with ThreadPoolExecutor(8) as ex:
        results = list(ex.map(lambda cp: check_url(video_url(cp[1])), items))
    dead = [(c, p, why) for (c, p), (ok, why) in zip(items, results) if ok is False]
    unknown = sum(1 for ok, _ in results if ok is None)
    return len(items), dead, unknown


def sane(new, old):
    if len(new["channels"]) < len(old["channels"]):
        return False
    for c in new["channels"]:
        if is_live(c):
            continue
        if len(c["programs"]) < 2 or c["duration"] < 3600:
            return False
    old_n = sum(len(c["programs"]) for c in old["channels"] if not is_live(c))
    new_n = sum(len(c["programs"]) for c in new["channels"] if not is_live(c))
    return new_n >= 0.5 * old_n


def write(data, path):
    tmp = path + ".tmp"
    with open(tmp, "w") as f:
        json.dump(data, f, separators=(",", ":"), ensure_ascii=False)
    os.replace(tmp, path)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--deploy", help="copy site/channels.json here after changes (e.g. /var/www/tv)")
    ap.add_argument("--no-rebuild", action="store_true", help="only prune dead items, never rebuild")
    args = ap.parse_args()

    with open(CHANNELS) as f:
        old = json.load(f)
    total, dead, unknown = verify(old)
    log(f"checked {total} URLs: {len(dead)} dead, {unknown} unknown")
    for c, p, why in dead:
        log(f"  dead [{c['number']} {c['name']}] {p['id']}/{p['file']}: {why}")

    changed = False
    if dead and len(dead) < 0.5 * total:
        rebuilt = False
        if not args.no_rebuild:
            tmp_out = os.path.join(HERE, "site", "channels.rebuild.json")
            try:
                subprocess.run([sys.executable, os.path.join(HERE, "build_channels.py"), "--out", tmp_out],
                               check=True, timeout=3600)
                with open(tmp_out) as f:
                    new = json.load(f)
                if sane(new, old):
                    _, still_dead, _ = verify(new)
                    if not still_dead:
                        shutil.copy2(CHANNELS, CHANNELS + ".bak")
                        write(new, CHANNELS)
                        rebuilt = changed = True
                        log(f"rebuilt channels.json: {sum(len(c['programs']) for c in new['channels'])} programs")
                    else:
                        log(f"rebuild still has {len(still_dead)} dead URLs, pruning instead")
                else:
                    log("rebuild looked incomplete, pruning instead")
            except Exception as e:  # noqa: BLE001
                log(f"rebuild failed: {e}; pruning instead")
            finally:
                if os.path.exists(tmp_out):
                    os.remove(tmp_out)
        if not rebuilt:
            dead_keys = {(p["id"], p["file"]) for _, p, _ in dead}
            pruned = dict(old)
            pruned["channels"] = []
            for c in old["channels"]:
                if is_live(c):
                    pruned["channels"].append(c)
                    continue
                ps = [p for p in c["programs"] if (p["id"], p["file"]) not in dead_keys]
                if ps:
                    c = dict(c, programs=ps, duration=round(sum(p["duration"] for p in ps), 2))
                    pruned["channels"].append(c)
            if sane(pruned, old):
                shutil.copy2(CHANNELS, CHANNELS + ".bak")
                pruned["generated"] = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
                write(pruned, CHANNELS)
                changed = True
                log("pruned dead items from channels.json")
            else:
                log("pruning would leave a channel too thin; leaving channels.json unchanged")
    elif dead:
        log("more than half the URLs failed; assuming an archive.org outage and leaving channels.json unchanged")

    if changed and args.deploy:
        shutil.copy2(CHANNELS, os.path.join(args.deploy, "channels.json"))
        log(f"deployed channels.json to {args.deploy}")
    with open(CHANNELS) as f:
        final = json.load(f)
    for c in final["channels"]:
        if is_live(c):
            log(f"  {c['number']} {c['name']}: live stream {c.get('hls', '')}")
            continue
        log(f"  {c['number']} {c['name']}: {len(c['programs'])} items, {c['duration'] / 3600:.1f} h")


if __name__ == "__main__":
    main()
