"""Pin selected media and chat attachments using the upstream kept-folder convention."""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import re
import shutil
from uuid import uuid4

ALLOWED = frozenset(".png .jpg .jpeg .webp .bmp .gif .wav .mp3 .flac .ogg .m4a .opus .aac .mp4 .webm .mov .mkv .avi .m4v".split())
FIELDS = ("references", "audio_refs", "video_refs")


def take_references(raw, chosen):
    """Keep clip probe details and friendly names that the inference layer strips.

    The inference layer is authoritative for order, cuts, labels and sound switches.
    Never transfer fields between unrelated files after a live chat edit.
    """
    try:
        original = json.loads(raw or "[]")
    except (ValueError, TypeError):
        original = []
    def key(item):
        return (item.get("name"), str(item.get("subfolder") or "").replace("\\", "/").strip("/"))
    extras = {}
    if isinstance(original, list):
        for item in original:
            if isinstance(item, dict) and isinstance(item.get("name"), str):
                extras[key(item)] = {k: item[k] for k in ("original_name", "seconds", "width", "height", "audio")
                                     if k in item}
    return json.dumps([{**extras.get(key(item), {}), **item} for item in chosen or []], ensure_ascii=False)


def digest(path):
    value = hashlib.sha256()
    with path.open("rb") as stream:
        for chunk in iter(lambda: stream.read(1024 * 1024), b""):
            value.update(chunk)
    return value.hexdigest()


def asset_name(name):
    regular = re.fullmatch(r"[a-f0-9]{64}\.[a-z0-9]+", name)
    # Director Chat extracts audio alongside the selected video. Its generated
    # name includes the source stem and the bounds of the requested trim.
    sample = re.fullmatch(r"[a-f0-9]{64}_audio_[0-9.e+-]+-[0-9.e+-]+s\.wav", name)
    return bool(regular or sample) and Path(name).suffix in ALLOWED


class Inputs:
    """Only copy allowed media from Comfy's input tree. Never change the source."""
    def __init__(self, path, safe):
        self.root = Path(path).resolve()
        self.safe = safe
        self.cache = {}

    def folder(self, key):
        return self.safe(self.root, "director_chat_kept", "TM2-" + key)

    def pin(self, film, item, attachment=False):
        if not isinstance(item, dict):
            return
        name = str(item.get("name") or "")
        suffix = Path(name).suffix.lower()
        if not name or suffix not in ALLOWED or name.startswith(".") or any(c in name for c in "/\\:\0"):
            return
        sub = str(item.get("subfolder") or ("director_chat" if attachment else "")).replace("\\", "/")
        if ":" in sub or sub.startswith("/") or ".." in sub.split("/"):
            return
        folder = self.folder(film["id"])
        src = self.safe(self.root, *sub.split("/"), name)
        relative = src.relative_to(self.root).as_posix()
        pins = film.setdefault("pins", {})
        if not src.is_file():
            previous = pins.get(relative, "")
            if not asset_name(previous) or not self.safe(folder, previous).is_file():
                film.setdefault("missing", []).append(name)
                return
            item.update(name=previous, subfolder=folder.relative_to(self.root).as_posix())
            return
        if src.parent == folder and asset_name(name):
            target = src
        else:
            before = src.stat()
            cache_key = (src, before.st_size, before.st_mtime_ns, before.st_ctime_ns)
            fingerprint = self.cache.get(cache_key)
            if not fingerprint:
                fingerprint = digest(src)
                if len(self.cache) >= 1024:
                    self.cache.clear()
                self.cache[cache_key] = fingerprint
            target = self.safe(folder, fingerprint + suffix)
            if not target.is_file():
                folder.mkdir(parents=True, exist_ok=True)
                temp = folder / (uuid4().hex + ".part")
                try:
                    shutil.copyfile(src, temp)
                    if temp.stat().st_size != before.st_size or digest(temp) != fingerprint:
                        raise OSError("Reference changed while archiving it. Save again.")
                    os.replace(temp, target)
                finally:
                    temp.unlink(missing_ok=True)
            item["name"] = target.name
            item.setdefault("original_name", name)
            item["subfolder"] = folder.relative_to(self.root).as_posix()
            pins[relative] = target.name
        film.setdefault("assets", {})[target.name] = target.stat().st_size

    def controls(self, film, controls):
        if not isinstance(controls, dict):
            return
        for key in FIELDS:
            raw = controls.get(key)
            if not isinstance(raw, str) or not raw.strip():
                continue
            try:
                items = json.loads(raw)
            except ValueError:
                continue
            if isinstance(items, list):
                for item in items:
                    self.pin(film, item)
                controls[key] = json.dumps(items, ensure_ascii=False, separators=(",", ":"))

    def state(self, film):
        state = film["state"]
        film["missing"] = []
        self.controls(film, state.get("controls"))
        for values in (state.get("refs") or {}).values():
            self.controls(film, values)
        chat = state.get("chat") or {}
        for history in [chat, *(chat.get("archive") or []), *(state.get("retired") or [])]:
            for message in history.get("messages") or []:
                for image in message.get("images") or []:
                    self.pin(film, image, attachment=True)
        film["missing"] = list(dict.fromkeys(film["missing"]))

    def owned_directory(self, film):
        folder = self.folder(film["id"])
        if not folder.exists():
            return None
        for path in folder.iterdir():
            if (not path.is_file() or path.is_symlink() or not asset_name(path.name)
                    or path.name not in film.get("assets", {}) or path.stat().st_size != film["assets"][path.name]):
                raise ValueError("Unexpected files inside the film’s reference directory. Nothing deleted.")
        return folder
