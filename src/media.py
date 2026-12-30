"""Use native MAGI-2 clips and uncompressed sound for the final movie."""
from __future__ import annotations

import os
import re
import shutil
import tempfile
from pathlib import Path
from .library import read, safe, take, valid, write_json

WORK = "TM2_Work"


def output_dir(lib, name):
    parts = str(name).replace("\\", "/").split("/")
    if (not all(re.fullmatch(r"[\w .-]{1,96}", p) and p == p.strip(" .") for p in parts)
            or len(parts) > 6 or parts[0].lower() in
            {"magi2_scenes", "takesfromthecryptmagi2", "takesfromthecrypt", WORK.lower()}):
        raise ValueError("Choose a relative export folder outside the archive.")
    return safe(lib.output, *parts)


def stage(lib, director, film, source, token):
    """The upstream Review action may move its input. Give it only a disposable copy."""
    t = take(film, source)
    name = WORK + "/" + valid(token)
    directory = safe(lib.output, WORK, token)
    clips = safe(directory, "clips")
    clips.mkdir(parents=True, exist_ok=False)
    file = source + ".mp4"
    origin = lib.file(film, source)
    if not origin.is_file():
        raise ValueError("Selected take is missing. Restore the media or choose another take.")
    shutil.copyfile(origin, safe(clips, file))
    # Director Chat consults this value if the optional legacy pack is also installed.
    legacy = getattr(director, "_clip_bin_module", lambda: None)()
    write_json(directory / "bin.json", dict(session=getattr(legacy, "SESSION_START", ""), next=2, finals=[],
               clips=[dict(file=file, prompt=t["prompt"], duration=t["duration"],
                           **{"continue": bool(t["source"])})]))
    return name


def cleanup(lib, token):
    directory = safe(lib.output, WORK, valid(token))
    if directory.exists():
        for path in directory.rglob("*"):
            if path.resolve() != path or path.is_symlink():
                raise ValueError("Linked files inside review folder")
        shutil.rmtree(directory)
        try:
            directory.parent.rmdir()
        except OSError:
            pass


def selected_takes(film):
    records, previous = [], None
    for z in film["scenes"]:
        if z["removed"]:
            continue
        if not z["active"]:
            raise ValueError("Each scene needs a take. Remove empty scenes or finish rendering.")
        t = take(film, z["active"])
        if (z["mode"] == "continue" and (not previous or t["source"] != previous)
                or z["mode"] == "cut" and t["source"]):
            raise ValueError("Resolve the continuity warnings before assembling.")
        previous = t["id"]
        records.append(t)
    if not records:
        raise ValueError("Select a take in at least one scene.")
    if len({(t["width"], t["height"], t["fps"]) for t in records}) != 1:
        raise ValueError("Select takes with the same dimensions and frame rate.")
    return records


def verify(movie, frames, fps, embed):
    import av
    with av.open(str(movie)) as stream:
        video = stream.streams.video[0]
        if not stream.streams.audio or video.frames != frames or abs(float(video.average_rate) - fps) > .01:
            raise ValueError("The assembled video or sound failed verification.")
        if abs(float(video.duration * video.time_base) - frames / fps) > .01:
            raise ValueError("Movie duration did not match the selected takes.")
        if embed and not stream.metadata.get("workflow"):
            raise ValueError("No workflow metadata in the exported movie.")
        if not embed:
            for tags in [stream.metadata, *(s.metadata for s in stream.streams)]:
                if {"prompt", "workflow", "comment", "description"} & {k.lower() for k in tags}:
                    raise ValueError("Clean export failed metadata check.")


def assemble(lib, mod, data):
    with lib.lock:
        key = valid(data["id"])
        f = lib.checked(data)
        records = selected_takes(f)
        directory = output_dir(lib, data.get("bin", "Films/Clip_Bin"))
        directory.mkdir(parents=True, exist_ok=True)
        lib.acquire(key)
    try:
        with tempfile.TemporaryDirectory(dir=directory, prefix=".tm2-") as tmp:
            paths = [str(lib.file(f, r["id"])) for r in records]
            waves = [mod.read_wave(str(lib.file(f, r["id"], ".wav"))) for r in records]
            if len({(v.shape[0], rate) for v, rate in waves}) != 1:
                raise ValueError("Selected takes have different audio formats.")
            frames, fps = [r["frames"] for r in records], records[0]["fps"]
            clean = Path(tmp) / "movie.mp4"
            embed = data.get("embed") is True
            tags = {}
            if embed:
                info = read(lib.file(f, records[-1]["id"], ".json"))
                tags = {k: info[k] for k in ("workflow", "prompt") if k in info}
                if not tags.get("workflow"):
                    raise ValueError("Workflow metadata was unavailable for this take.")
            mod.join(paths, mod.one_sound(waves, frames, fps), str(clean), fps, tags)
            verify(clean, sum(frames), fps, embed)
            base = re.sub(r'[<>:"/\\|?*\x00-\x1f]', "_", str(data.get("name") or f["name"]).removesuffix(".mp4"))
            base = base[:140].strip(" .")
            if not base or re.fullmatch(r"(?i)(con|prn|aux|nul|com\d|lpt\d)(\..*)?", base):
                raise ValueError("Choose a usable movie name.")
            side = None
            if data.get("prompts") is True:
                side = Path(tmp) / "prompts.txt"
                side.write_text("\n\n".join(f"Scene {i:02} · {r['seconds']:g}s\n{r['prompt']}"
                                             for i, r in enumerate(records, 1)), encoding="utf-8")
            with lib.lock:
                for i in range(1, 100000):
                    stem = base if i == 1 else f"{base}_{i}"
                    movie = safe(directory, stem + ".mp4")
                    text = safe(directory, stem + ".prompts.txt")
                    if text.exists():
                        continue
                    try:
                        with movie.open("xb"):
                            pass
                    except FileExistsError:
                        continue
                    break
                else:
                    raise ValueError("Choose a different export name")
                side_owned = False
                try:
                    if side:
                        with text.open("xb"):
                            side_owned = True
                        os.replace(side, text)
                    os.replace(clean, movie)
                except OSError:
                    movie.unlink(missing_ok=True)
                    if side_owned:
                        text.unlink(missing_ok=True)
                    raise
                film = lib.load(key)
                film["exports"].append(movie.relative_to(lib.output).as_posix())
                film.setdefault("export_bytes", {})[film["exports"][-1]] = movie.stat().st_size
                return lib.commit(film)
    finally:
        with lib.lock:
            lib.release(key)
