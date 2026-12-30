"""Mamad/Director Chat compatibility boundary and queue-time connection checks."""
from __future__ import annotations

import hashlib
import json
import re
import sys
from . import scenes
from .library import current, take

SAMPLERS = ("MAGI2HomeKSampler", "MAGI2HomeKSamplerAdvanced")


def dependency(name):
    import nodes
    if name not in nodes.NODE_CLASS_MAPPINGS:
        raise RuntimeError(f"Missing {name}. Install ComfyUI-MAGI2-Mamad 2.8.2 and ComfyUI-Director-Chat 1.3.0.")
    return nodes.NODE_CLASS_MAPPINGS[name]


def module(node):
    return sys.modules[dependency(node).__module__]


def native():
    mod = module("MAGI2HomeScenes")
    if (getattr(mod, "AGAIN", "") != "scene again" or getattr(mod, "FOLDER", "") != "magi2_scenes"
            or not all(callable(getattr(mod, name, None)) for name in
                       ("parse", "choose", "join", "one_sound", "read_wave"))):
        raise ValueError("This edition needs a compatible MAGI-2 Home Scenes implementation.")
    return mod


def formatter(raw):
    mod = module("MAGI2HomePrompt")
    if not callable(getattr(mod, "from_answer", None)):
        raise ValueError("Mamad's prompt formatter has changed. Check for an update.")
    return mod.from_answer(raw)


def references():
    mod = module("MAGI2HomeEncodeReferences")
    if not getattr(mod, "R", None) or not hasattr(mod.R, "Bundle"):
        raise ValueError("This edition needs a compatible MAGI-2 Home Encode References.")
    return mod.R


def combined(external, bundle, selected=None):
    """Build the very same native bundle for both text and audiovisual encoding."""
    refs = references()
    result = external or refs.Bundle()
    # Director Chat leaves an empty slot on read errors. Dropping that slot
    # would shift every subsequent ref_N onto the wrong subject or sound.
    if selected:
        for field, raw in (("pictures","references"), ("videos","video_refs"), ("audios","audio_refs")):
            expected = json.loads(selected.get(raw) or "[]")
            for i, item in enumerate(expected):
                if item and item.get("name") and (i >= len(bundle[field]) or bundle[field][i] is None):
                    raise ValueError(f"Cannot read {field} slot {i+1}. Restore or replace that reference.")
    for image in bundle["pictures"]:
        if image is not None:
            result = refs.add(result, image=image)
    for video, audio in zip(bundle["videos"], bundle["video_audios"]):
        if video is not None:
            result = refs.add(result, video=video, audio=audio, fps=24.)
    for audio in bundle["audios"]:
        if audio is not None:
            result = refs.add(result, audio=audio)
    refs.check(result.groups)
    return result


def roles(external, controls):
    roles = {n: g.kind for n, g in zip(external.numbers(), external.groups)} if external else {}
    for key, kind in (("references", "Picture"), ("video_refs", "Video"), ("audio_refs", "Audio")):
        items = json.loads(controls.get(key) or "[]")
        for i, item in enumerate(items, 1):
            if item and item.get("name"):
                label = str(item.get("label") or "")[:80]
                roles[max(roles, default=0)+1] = f"{kind} {i} {label}".strip()
    return roles


def wiring(graph, key):
    """Resolve this exact branch. A second sampler or director may exist in a different workflow."""
    def one(kind, **ports):
        choices = [k for k, n in graph.items() if n.get("class_type") in
                   (kind if isinstance(kind, tuple) else (kind,)) and
                   all(n["inputs"].get(p) == list(v) for p, v in ports.items())]
        if len(choices) != 1:
            raise ValueError(f"Expected one connected {kind} via {', '.join(ports)}. Open the MAGI-2 example.")
        return choices[0]
    scene = one("MAGI2HomeScenes", scenes=(key, 0), name=(key, 1), scene=(key, 2))
    fields = graph[scene]["inputs"]
    if fields.get("run") != "scene again" or str(fields.get("every_scene", "")).strip():
        raise ValueError("Set MAGI-2 Home Scenes to 'scene again' and leave every_scene empty.")
    if fields.get("together", 0) != 0:
        raise ValueError("Set Home Scenes → together to 0. For camera cuts in the same clip, use Add timed shots.")
    if fields.get("first_frame") and fields.get("first_frame") != graph[key]["inputs"].get("first_frame"):
        raise ValueError("Connect the same first frame to both the Director and Home Scenes.")
    if graph[key]["inputs"].get("first_frame") and not fields.get("first_frame"):
        raise ValueError("Also connect the first frame to Home Scenes.")
    text = one("MAGI2HomeTextEncode", prompt=(scene, 0))
    sampler = one(SAMPLERS, positive=(text, 0), latent_image=(scene, 1), seed=(scene, 2))
    decoder = one("MAGI2HomeDecode", samples=(sampler, 0))
    if graph[decoder]["inputs"].get("drop_last_frames", True) is not True:
        raise ValueError("Enable drop_last_frames on MAGI-2 Home Decode.")
    one("MAGI2HomeSaveScene", scene=(scene, 3), images=(decoder, 0), audio=(decoder, 1), samples=(sampler, 0))
    refs = graph[text]["inputs"].get("references")
    enc = graph[sampler]["inputs"].get("ref_latents")
    if refs or enc:
        if refs != [key, 5] or enc != [one("MAGI2HomeEncodeReferences", references=(key, 5)), 0]:
            raise ValueError("Feed both MAGI-2 encoders from the same Director media output.")
    return {"preview_id": sampler, "has_refs": bool(refs), "home": scene}


def defaults(film, item, seconds):
    timing = (film["state"].get("timing") or {}).get(item["id"], {})
    return scenes.length(timing.get("seconds") or seconds or 10), bool(timing.get("timed"))


def context(lib, job, external, first, fallback):
    with lib.lock:
        film = lib.load(job["film"])
        z = current(film)
        if z["id"] != job["scene"] or z["removed"]:
            raise ValueError("The scene changed during the request. Prompt again.")
        visible = [s for s in film["scenes"] if not s["removed"]]
        index = visible.index(z) + 1 + int(job["advance"])
        seconds, timed = defaults(film, z, job["default_seconds"])
        title = f"Scene {index}" if job["advance"] else z["name"]
        if re.fullmatch(r"Scene \d+", title):
            title = f"Scene {index}"
        controls = {**fallback, **film["state"].get("controls", {})}
        media = roles(external, controls)
        parent = job.get("source") if job["advance"] or z["mode"] == "continue" else None
        preset = str(controls.get("system_preset") or "User")
        if not preset.startswith("★ "):
            preset = "User"
        style = module("DirectorChat").resolve_system(preset, controls.get("system_prompt") or "",
                                                      bool(controls.get("director_craft")))
        stamp = [style, film["id"], z["id"], z["active"], index, title, seconds, timed, z["mode"], parent,
                 *(controls.get(k) for k in ("references", "video_refs", "audio_refs", "system_prompt"))]
        return dict(stamp=stamp, number=index, title=title, seconds=seconds, timed=timed,
                    first=bool(first and not parent), parent=take(film, parent)["prompt"] if parent else "",
                    candidate=take(film, job["source"])["prompt"] if job.get("source") else "",
                    opening_image=bool(first), advance=job["advance"],
                    roles=[f"ref_{n} = {role}" for n, role in media.items()], labels=list(media),
                    style=style, aspect=job.get("aspect"))


def render_state(graph, job):
    """Only store the render chain's settings. Never persist provider credentials as presets."""
    types = ("MAGI2HomeKSampler", "MAGI2HomeKSamplerAdvanced", "MAGI2HomeLoadModel", "MAGI2HomeTextEncode",
             "MAGI2HomeLoadLoRA", "MAGI2HomeScenes", "MAGI2HomeDecode", "MAGI2HomeEncodeReferences",
             "VAELoader", "ResolutionSelectorLive", "PrimitiveInt", "PrimitiveFloat")
    # Traverse only this take's upstream model and settings. Do not capture
    # unrelated primitives, other samplers, or the writer and its inputs.
    reachable = set()
    todo = [job["preview_id"]]
    todo.extend(k for k, n in graph.items() if n.get("class_type") == "MAGI2HomeDecode"
                and n["inputs"].get("samples") == [job["preview_id"], 0])
    while todo:
        key = todo.pop()
        if key in reachable or graph.get(key, {}).get("class_type") not in types:
            continue
        reachable.add(key)
        todo.extend(str(v[0]) for v in graph[key]["inputs"].values() if isinstance(v, list) and len(v) == 2)
    return {k: {"type": n["class_type"], "values": {p: v for p, v in n["inputs"].items()
            if isinstance(v, (int, float, str, bool)) and p not in ("prompt", "scenes", "name")}}
            for k, n in graph.items() if k in reachable}


def metadata(graph, extra):
    """Detect common secret-bearing fields before optionally embedding the reviewed graph."""
    from comfy.cli_args import args
    if args.disable_metadata:
        return {}
    # Execution mutates entries with is_changed=[NaN]. Keep only the public prompt format.
    prompt = json.loads(json.dumps({key: {k: v for k, v in entry.items() if k in
                                 ("class_type", "inputs", "_meta")} for key, entry in graph.items()}))
    workflow = json.loads(json.dumps((extra or {}).get("workflow")))
    for node in prompt.values():
        inputs = node.get("inputs", {})
        for k in list(inputs):
            if re.search(r"(?i)(api_?key|password|credential|secret|access_?token)", k):
                inputs[k] = ""
    if workflow:
        for node in workflow.get("nodes", []):
            for attr in ("widgets_values_named", "widgets_values"):
                values = node.get(attr)
                if isinstance(values, dict):
                    for name in values:
                        if re.search(r"(?i)(api_?key|password|credential|secret|access_?token)", name):
                            values[name] = ""
            if node.get("type") == "DirectorChatOllama" and isinstance(node.get("widgets_values"), list) and len(node["widgets_values"]) >= 3:
                node["widgets_values"][2] = ""
    return {"prompt": prompt, "workflow": workflow}


def fingerprint(data):
    return hashlib.sha256(json.dumps(data, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
