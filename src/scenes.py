"""Bridge stable take IDs to Mamad's native project without editing scenes.json."""
from __future__ import annotations

import math
import re
from .library import basename, read, safe, take, valid, write_json

MEDIA = (".mp4", ".wav", ".end.mkv", ".latent")


class NoMatchingClip(RuntimeError):
    """No new take for this exact submission, usually because it was stopped."""


def archive(lib, key):
    directory = lib.native(key)
    index = safe(directory, "scenes.json")
    data = read(index) if index.is_file() else {"takes": [], "movies": {}}
    ids, names = set(), set()
    for t in data["takes"]:
        if (not re.fullmatch(r"[a-f0-9]{12}", t["id"]) or t["id"] in ids or t["file"] in names or
                t["file"] != f"scene_{int(t['scene']):02}_take_{int(t['take'])}"):
            raise ValueError("Invalid native project. Check scenes.json before continuing.")
        ids.add(t["id"])
        names.add(t["file"])
        for suffix in MEDIA:
            safe(directory, "scenes", t["file"] + suffix)
    for name in data["movies"].values():
        if not re.fullmatch(r"tm2_" + valid(key) + r"_\d{5,}\.mp4", name):
            raise ValueError("Unrecognized working movie")
        safe(directory, name)
    return data


def working_movies(lib, film):
    root = lib.native(film["id"])
    owned = {t["native"] for z in film["scenes"] for t in z["takes"]}
    return [safe(root, name) for ids, name in archive(lib, film["id"])["movies"].items()
            if ids.split() and set(ids.split()) <= owned]


def owned_native(lib, film):
    root = lib.native(film["id"])
    if not root.exists():
        return None
    data = archive(lib, film["id"])
    owned = {t["native"]: basename(t) for z in film["scenes"] for t in z["takes"]}
    if any(owned.get(t["id"]) != t["file"] for t in data["takes"]):
        raise ValueError("Unrecognized native takes. Nothing deleted.")
    allowed = {root / "scenes.json", root / "scenes"}
    allowed.update(t for t in working_movies(lib, film) if t.name in film.get("movies", []))
    allowed.update(root / "scenes" / (name + suffix) for name in owned.values() for suffix in MEDIA)
    for path in root.rglob("*"):
        if (path not in allowed or path.resolve() != path or path.is_symlink() or
                path.is_dir() != (path == root / "scenes")):
            raise ValueError("Unexpected files or links inside native project. Nothing deleted.")
    return root


def length(value):
    seconds = float(value)
    if not math.isfinite(seconds) or not .1 <= seconds <= 3600:
        raise ValueError("Choose a scene length between 0.1 and 3600 seconds.")
    return seconds


def frame_count(seconds, fps):
    return max(1, math.ceil(length(seconds) * float(fps) - 1e-6))


def lineage(lib, film, source, table):
    """Follow actual parents. Slot numbers restart at 1 after every cut."""
    chain, seen = [], set()
    while source:
        if source in seen:
            raise ValueError("Circular take history")
        seen.add(source)
        item = take(film, source)
        t = table.get(item["native"])
        if (not t or t["file"] != basename(item) or t["text"] != item["prompt"] or
                t["seed"] != item["seed"] or not lib.file(film, source).is_file()):
            raise ValueError("This source has changed or is missing. Restore the selected take.")
        if not chain and not lib.file(film, source, ".end.mkv").is_file():
            raise ValueError("The continuation context is missing. Choose another source or Cut.")
        chain.append(t)
        source = item["source"]
    chain.reverse()
    preceding = ""
    for i, t in enumerate(chain, 1):
        if t["scene"] != i or t["after"] != preceding:
            raise ValueError("Native parent changed. Reselect the take or start with Cut.")
        preceding = t["id"]
    return chain


def script_for(mod, caption, seconds, parents):
    caption = caption.strip().replace("\r\n", "\n")
    if not caption or re.search(r"(?m)^[ \t]*-{3,}[ \t]*$", caption):
        raise ValueError("Give this scene one caption. Remove standalone --- separators.")
    prefix = "".join(f"take: {t['take']}\nSelected source\n---\n" for t in parents)
    script = prefix + f"seconds: {length(seconds)}\n" + ("" if parents else "cut: yes\n") + caption
    parts = mod.parse(script)
    slot = len(parents) + 1
    if len(parts) != slot or parts[-1].text != caption or parts[-1].seconds != seconds:
        raise ValueError("A leading line looks like a MAGI-2 scene setting. Remove the header and try again.")
    return script, slot


def prepare(lib, mod, film, job):
    key = film["id"]
    data = archive(lib, key)
    table = {t["id"]: t for t in data["takes"]}
    if set(table) - {t["native"] for z in film["scenes"] for t in z["takes"]}:
        raise ValueError("Untracked takes in this project. Check the native folder before continuing.")
    parents = lineage(lib, film, job.get("source"), table)
    script, slot = script_for(mod, job["prompt"], job["seconds"], parents)
    n, chosen = mod.choose(mod.parse(script), data["takes"], [], mod.AGAIN, slot)
    if n != slot or [t["id"] for t in parents] != [t["id"] for t in chosen]:
        raise ValueError("The native scene selection has changed. Check the Mamad version.")
    job.update(slot=slot, after=parents[-1]["id"] if parents else "", prior_ids=list(table))
    pending = safe(lib.directory(key), "pending.json")
    if pending.exists():
        raise ValueError("This film has an unfinished save. Reopen it before retrying.")
    write_json(pending, job)
    return script, lib.native(key).name, slot


def match(lib, job):
    root = lib.native(job["film"])
    takes = archive(lib, job["film"])["takes"]
    new = [t for t in takes if t["id"] not in job["prior_ids"] and
           (t["scene"], t["after"], t["text"], t["seconds"]) ==
           (job["slot"], job["after"], job["prompt"], job["seconds"])]
    if not new:
        return None
    if len(new) != 1:
        raise ValueError("More than one take matched. No selection was changed.")
    t = new[0]
    if t["frames"] != frame_count(t["seconds"], t["fps"]):
        raise ValueError("Save Scene returned an unexpected frame count. Check Decode and drop_last_frames.")
    for suffix in MEDIA[:3]:
        path = safe(root, "scenes", t["file"] + suffix)
        if not path.is_file() or not path.stat().st_size:
            raise ValueError("Save Scene did not finish writing all required media.")
    return t


def capture(lib, job):
    with lib.lock:
        film = lib.load(job["film"])
        pending = safe(lib.directory(job["film"]), "pending.json")
        if not pending.exists() or read(pending)["job"] != job["job"]:
            raise NoMatchingClip("Render ticket changed. Reopen the film.")
        film = lib.recover(film)
        if not any(t["id"] == job["job"] for z in film["scenes"] for t in z["takes"]):
            raise NoMatchingClip("No completed MAGI-2 take for this render. Check Save Scene or retry.")
        return film
