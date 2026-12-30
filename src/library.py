"""Film manifests are owned by this extension. All paths are derived from opaque IDs."""
from __future__ import annotations

import json
from contextlib import contextmanager
import os
import re
import shutil
import threading
import time
import uuid
from pathlib import Path

from .assets import FIELDS, Inputs


def uid():
    return uuid.uuid4().hex


def valid(value):
    if not isinstance(value, str) or not re.fullmatch("[a-f0-9]{32}", value):
        raise ValueError("Invalid film, scene or take ID")
    return value


def label(value):
    value = str(value or "").strip()
    if not value or len(value) > 160 or any(ord(c) < 32 for c in value):
        raise ValueError("Enter a name between 1 and 160 characters")
    return value


def safe(root, *parts):
    root = Path(root).resolve()
    target = root.joinpath(*parts)
    if not target.is_relative_to(root) or target.resolve() != target or ".." in target.parts:
        raise ValueError("Refusing a linked or external path")
    return target


def write_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = path.with_name(uid() + ".part")
    try:
        with temp.open("x", encoding="utf-8") as file:
            json.dump(data, file, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
            file.flush()
            os.fsync(file.fileno())
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def scene(name, mode="cut"):
    return dict(id=uid(), name=label(name), mode=mode, removed=False, active=None, takes=[])


def find(items, key):
    for item in items:
        if item["id"] == key:
            return item
    raise ValueError("Item unavailable. Reopen the film.")


def current(film):
    return find(film["scenes"], film["current"])


def previous(film, item):
    prior = None
    for other in film["scenes"]:
        if other["id"] == item["id"]:
            return prior
        if not other["removed"]:
            prior = other
    raise ValueError("Scene no longer exists")


def take(film, key):
    return find([t for z in film["scenes"] for t in z["takes"]], valid(key))


def new_film(name):
    first = scene("Opening shot")
    return dict(schema=1, id=uid(), name=label(name), scenes=[first], current=first["id"],
                revision=0, updated=time.time(), exports=[], state={})


def write_state(film, data):
    state = data.get("state")
    if state is not None:
        if not isinstance(state, dict):
            raise ValueError("Invalid console state")
        film["state"] = state


class Library:
    def __init__(self, output, inputs=None):
        self.output = Path(output).resolve()
        self.inputs = Inputs(inputs, safe) if inputs else None
        self.root = safe(self.output, "TakesFromTheCryptMAGI2", "films")
        self.lock = threading.RLock()
        self.busy = set()
        self._leases = {}

    def directory(self, key):
        return safe(self.output, "TakesFromTheCryptMAGI2", "films", valid(key))


    def native(self, key):
        return safe(self.output, "magi2_scenes", "tm2_" + valid(key))

    def acquire(self, key):
        """Hold an OS lease until Save Scene finishes, including across ComfyUI instances."""
        if key in self.busy:
            raise ValueError("This film is already in use. Wait for it to finish.")
        path = safe(self.directory(key), ".writer")
        f = path.open("a+b")
        try:
            if os.name == "nt":
                import msvcrt
                f.seek(0)
                msvcrt.locking(f.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            f.close()
            raise ValueError("Another ComfyUI instance is writing this film.") from exc
        self._leases[key] = f
        self.busy.add(key)

    def release(self, key):
        self.busy.discard(key)
        f = self._leases.pop(key, None)
        if f:
            f.close()

    @contextmanager
    def editing(self, key):
        if not key or key in self.busy:
            yield
            return
        self.acquire(key)
        try:
            yield
        finally:
            self.release(key)

    def load(self, key):
        with self.lock:
            directory = self.directory(key)
            film = read(safe(directory, "film.json"))
            if film.get("schema") != 1 or film.get("id") != key:
                raise ValueError("Unrecognized film format")
            pending = safe(directory, "pending.json")
            if pending.exists() and key not in self.busy:
                with self.editing(key):
                    film = self.recover(read(safe(directory, "film.json"))) if pending.exists() else film
            return film

    def recover(self, film):
        from .scenes import match
        pending = safe(self.directory(film["id"]), "pending.json")
        job = read(pending)
        if job["film"] != film["id"]:
            raise ValueError("Unrecognized render record")
        if not any(t["id"] == job["job"] for z in film["scenes"] for t in z["takes"]):
            native = match(self, job)
            if native:
                film = self.publish(film, job, native)
        pending.unlink(missing_ok=True)
        return film

    def commit(self, film):
        if self.inputs:
            self.inputs.state(film)
        film["revision"] += 1
        film["updated"] = time.time()
        write_json(safe(self.directory(film["id"]), "film.json"), film)
        return film

    def file(self, film, tid, suffix=".mp4"):
        if suffix == ".json":
            return safe(self.directory(film["id"]), "media", valid(tid) + suffix)
        if suffix not in (".mp4", ".wav", ".end.mkv", ".latent"):
            raise ValueError("Unexpected media type")
        record = take(film, tid)
        return safe(self.native(film["id"]), "scenes", basename(record) + suffix)

    @staticmethod
    def select_settings(film, target, record, settings):
        state = film["state"]
        state.setdefault("timing", {})[target["id"]] = {
            "seconds": record["seconds"], "timed": record["timed"]}
        refs = {k: settings[k] for k in FIELDS if k in settings}
        if refs:
            state.setdefault("refs", {})[target["id"]] = refs
            state.setdefault("controls", {}).update(refs)
        if isinstance(state.get("chat"), dict):
            state["chat"].update(chosen=record["prompt"], cont=bool(record["source"]), go=False)

    def summaries(self):
        results = []
        for path in self.root.glob("*/film.json"):
            try:
                f = self.load(path.parent.name)
                results.append(dict(id=f["id"], name=f["name"], updated=f["updated"],
                                    count=sum(not z["removed"] for z in f["scenes"]),
                                    size=sum(t["bytes"] for z in f["scenes"] for t in z["takes"]) +
                                         sum(f.get("assets", {}).values()) + f.get("working_bytes", 0)))
            except (OSError, ValueError, KeyError):
                continue
        return sorted(results, key=lambda a: a["updated"], reverse=True)

    def checked(self, data):
        film = self.load(data["id"])
        if film["revision"] != data.get("revision"):
            raise ValueError("This film changed in another tab. Reopen it before editing.")
        return film

    def change(self, data):
        with self.lock:
            key = data.get("id") if data["action"] not in ("list", "new", "open") else None
            if key and key not in self.busy:
                self.load(key)  # recover after a restart before checking a revision
            if key in self.busy and data["action"] != "save":
                raise ValueError("Wait for the current render or export to finish")
            with self.editing(key):
                return self._change(data)

    def _change(self, data):
        action = data["action"]
        with self.lock:
            if action == "list":
                return self.summaries()
            if action == "new":
                film = new_film(data["name"])
                write_state(film, data)
                return self.commit(film)
            if action == "open":
                return self.load(data["id"])
            film = self.checked(data)
            key = film["id"]
            items = film["scenes"]
            if action == "delete":
                if data.get("confirm") != film["name"]:
                    raise ValueError("Type the exact film name to delete")
                directory = self.directory(key)
                # Only allow files named by the manifest, even when a foreign file is an MP4.
                allowed = {directory / "film.json", directory / "media", directory / ".writer"}
                for item in items:
                    for record in item["takes"]:
                        allowed.add(self.file(film, record["id"], ".json"))
                for path in directory.rglob("*"):
                    if (path not in allowed or path.resolve() != path or path.is_symlink()
                            or path.is_dir() != (path == directory / "media")):
                        raise ValueError("Unexpected files or links inside film folder. Nothing deleted.")
                assets = self.inputs.owned_directory(film) if self.inputs else None
                from .scenes import owned_native
                native = owned_native(self, film)
                # Windows cannot rename directories with an open lock file.
                if os.name == "nt":
                    self.release(key)
                moved = []
                try:
                    for path in (directory, assets, native):
                        if path is not None:
                            tomb = path.with_name(".deleting-" + uid())
                            path.rename(tomb)
                            moved.append((path, tomb))
                except OSError:
                    for path, tomb in reversed(moved):
                        tomb.rename(path)
                    raise
                for _, tomb in moved:
                    shutil.rmtree(tomb)
                return None
            write_state(film, data)
            if action == "rename":
                film["name"] = label(data["name"])
            elif action == "add":
                last = next((z for z in reversed(items) if not z["removed"]), None)
                z = scene(data.get("name") or f"Scene {len(items)+1}", "continue" if last else "cut")
                items.append(z)
                film["current"] = z["id"]
            elif action == "save":
                pass
            elif action in {"scene", "restore", "remove", "title", "mode", "select"}:
                z = find(items, valid(data["scene"]))
                if z["removed"] and action != "restore":
                    raise ValueError("Restore the scene first")
                if action == "remove":
                    z["removed"] = True
                    visible = [a for a in items if not a["removed"]]
                    film["current"] = next((a["id"] for a in items[items.index(z)+1:] if not a["removed"]),
                                           visible[-1]["id"] if visible else None)
                else:
                    z["removed"] = False
                    film["current"] = z["id"]
                    if action == "title":
                        z["name"] = label(data["name"])
                    if action == "mode":
                        if data["mode"] not in ("cut", "continue"):
                            raise ValueError("Unknown transition")
                        z["mode"] = data["mode"]
                    if action == "select":
                        chosen = find(z["takes"], valid(data["take"]))
                        if not self.file(film, chosen["id"]).is_file():
                            raise ValueError("Selected take is missing. Restore the media before selecting it.")
                        z["active"] = chosen["id"]
                        z["mode"] = "continue" if chosen["source"] else "cut"
                        tags = read(self.file(film, chosen["id"], ".json"))
                        self.select_settings(film, z, chosen, tags.get("tm2_settings") or {})
            else:
                raise ValueError("Unknown action")
            return self.commit(film)

    def publish(self, film, job, native):
        tid = valid(job["job"])
        target = find(film["scenes"], job["scene"])
        if job.get("redo"):
            find(target["takes"], job["redo"])["rejected"] = True
        if job.get("advance") and not job.get("redo"):
            following = scene(f"Scene {len(film['scenes'])+1}", "continue" if job["source"] else "cut")
            film["scenes"].insert(film["scenes"].index(target)+1, following)
            target = following
        film["current"] = target["id"]
        settings = job.get("settings", {})
        if self.inputs:
            self.inputs.controls(film, settings)
        info = dict(job.get("metadata") or {}, tm2_settings=settings, render=job.get("render", {}))
        write_json(self.file(film, tid, ".json"), info)
        record = dict(id=tid, at=time.time(), source=job.get("source"), prompt=job["prompt"],
                      duration=native["frames"] / native["fps"], timed=job["timed"],
                      native=native["id"], slot=native["scene"], number=native["take"],
                      prior=target["active"], rejected=False, context=True, seed_text=str(native["seed"]),
                      **{k: native[k] for k in ("seconds", "frames", "width", "height", "fps", "seed")})
        target["takes"].append(record)
        movie = self.file(film, tid)
        record["video_bytes"] = movie.stat().st_size
        record["bytes"] = sum(p.stat().st_size for p in (movie, self.file(film, tid, ".end.mkv"),
                              self.file(film, tid, ".latent"), self.file(film, tid, ".wav")) if p.is_file())
        target["active"] = tid
        target["mode"] = "continue" if record["source"] else "cut"
        self.select_settings(film, target, record, settings)
        from .scenes import working_movies
        movies = working_movies(self, film)
        film["working_bytes"] = sum(p.stat().st_size for p in movies if p.is_file())
        film["movies"] = [p.name for p in movies]
        return self.commit(film)


def basename(record):
    return f"scene_{int(record['slot']):02}_take_{int(record['number'])}"
