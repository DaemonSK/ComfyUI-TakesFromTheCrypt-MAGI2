"""Local writer schema and MAGI-2 caption validation. No inference here."""
from __future__ import annotations

import json
import math
import re

STRING = {"type": "string"}
NUMBER = {"type": "number"}


def fields(**props):
    return {"type": "object", "properties": props, "additionalProperties": False, "required": list(props)}


def rows(lo=0, hi=24, **props):
    return {"type": "array", "minItems": lo, "maxItems": hi, "items": fields(**props)}


def contract(timed, review=False, count=None):
    """Short field names keep local inference manageable. Expand to the official layers below."""
    n = count if timed else 1
    return fields(
        **({"review": {"type": "string", "enum": ["OK", "REDO", "STOP"]}} if review else {}),
        reply=STRING, context=STRING, style=STRING, environment=STRING, lighting=STRING,
        camera=STRING, ambience=STRING,
        subjects=rows(name=STRING, appearance=STRING, position=STRING),
        objects=rows(name=STRING, appearance=STRING, position=STRING),
        shots=rows(n or 2, n or 24, start=NUMBER, end=NUMBER, action=STRING, camera=STRING,
                   movement=STRING, focus=STRING, environment=STRING,
                   performances=rows(subject={"type": "integer"}, motion=STRING, expression=STRING,
                                     contact=STRING, position=STRING),
                   props=rows(object={"type": "integer"}, change=STRING, position=STRING),
                   events=rows(start=NUMBER, end=NUMBER, trigger=STRING, effect=STRING, physics=STRING),
                   dialogue=rows(start=NUMBER, end=NUMBER, speaker=STRING, text=STRING, delivery=STRING),
                   sounds=rows(start=NUMBER, end=NUMBER, sound=STRING, sync=STRING)))


def clock(number):
    minutes, ms = divmod(round(number * 1000), 60000)
    value = f"{minutes:02}:{ms / 1000:06.3f}".rstrip("0")
    return value + "0" if value.endswith(".") else value


def bounds(item, left, right, kind):
    try:
        start, end = float(item["start"]), float(item["end"])
    except (TypeError, ValueError, KeyError) as exc:
        raise ValueError(f"{kind} needs a start and end in seconds.") from exc
    if not (math.isfinite(start) and math.isfinite(end) and left <= start < end <= right):
        raise ValueError(f"{kind} {start:g}–{end:g}s is outside {left:g}–{right:g}s. Retry with simpler timing.")
    return start, end, clock(start) + "-" + clock(end)


def array(data, name):
    items = data.get(name, [])
    if not isinstance(items, list) or not all(isinstance(item, dict) for item in items):
        raise ValueError("Expected a list for " + name)
    return items


def words(row, key):
    value = row.get(key, "")
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"The writer omitted {key}. Retry or paste a caption.")
    return value.strip()


def reference_check(text, labels):
    missing = {int(i) for i in re.findall(r"(?i)(?:\bref_|@ref)(\d+)\b", text)} - set(labels)
    if missing:
        raise ValueError("Missing visual or sound reference " + ", ".join(f"ref_{i}" for i in sorted(missing)))


def validate_ids(text, cast, objects):
    for kind, number in re.findall(r"<(subject|object) (\d+)>", text):
        if not 1 <= int(number) <= len(cast if kind == "subject" else objects):
            raise ValueError(f"The writer used an unknown <{kind} {number}>.")


def identifier(kind, value, items):
    if not isinstance(value, int) or value not in range(1, len(items)+1):
        raise ValueError(f"The writer used an unknown {kind} number. Try again.")
    return f"<{kind} {value}>"


def build(answer, info, formatter):
    """One timed clip. A segment never becomes a ComfyUI queue entry."""
    shots = array(answer, "shots")
    seconds = float(info["seconds"])
    timed = info["timed"]
    if not shots or timed and len(shots) < 2 or not timed and len(shots) != 1:
        raise ValueError("The writer returned the wrong number of camera shots. Retry the prompt.")
    if info.get("count") and len(shots) != info["count"]:
        raise ValueError(f"Expected {info['count']} camera shots. Ask again or paste your own caption.")
    cast, objects = array(answer, "subjects"), array(answer, "objects")
    layer = {"context": words(answer, "context"),
             "aesthetics": {"style": answer.get("style")},
             "audio_baseline": {"ambience": answer.get("ambience")},
             "video_metadata": {"duration": seconds, "aspect_ratio": info.get("aspect", "")},
             "lighting_baseline": {"conditions": answer.get("lighting")},
             "environment_baseline": {"background_setting": answer.get("environment")},
             "camera_cinematography": {"overall_camera_style": answer.get("camera")}}
    for key, items, kind in (("alive_subjects_static", cast, "subject"), ("objects_static", objects, "object")):
        layer[key] = [{kind + "_id": f"<{kind} {i}>", "description": words(item, "name"),
                       "position": item.get("position"),
                       **({"visual_attributes": {"appearance_details": item.get("appearance")}}
                          if kind == "subject" else {"shape_and_color": item.get("appearance")})}
                      for i, item in enumerate(items, 1)]
    segments, last, event_number = [], 0, 0
    for i, shot in enumerate(shots, 1):
        start, end, span = bounds(shot, 0, seconds, f"Shot {i}")
        if abs(start - last) > .0001:
            raise ValueError(f"Shot {i} must start at {last:g}s. Check for overlaps or gaps.")
        last = end
        segment = {"segment_basic_info": {
            "timestamp_range": span, "segment_description": words(shot, "action"),
            "active_background": shot.get("environment"), "camera_delta": {
                "focus": shot.get("focus"), "composition": words(shot, "camera"),
                "camera_movement": {"type": shot.get("movement")}}}}
        segment["alive_subjects"] = [
            {"subject_id": identifier("subject", row.get("subject"), cast), "timestamp": span,
             "spatial_position": {"location": row.get("position")},
             "action": {"primary_action": words(row, "motion"), "interaction": row.get("contact"),
                        "facial_expression": row.get("expression")}} for row in array(shot, "performances")]
        segment["objects"] = [
            {"object_id": identifier("object", row.get("object"), objects), "timestamp": span,
             "dynamic_state": {"state_change": words(row, "change")},
             "spatial_position": {"location": row.get("position")}} for row in array(shot, "props")]
        events, speech, sounds = [], [], []
        for event in array(shot, "events"):
            event_number += 1
            events.append({"event_id": f"event {event_number}",
                           "timestamp_range": bounds(event, start, end, "Event")[2],
                           "trigger": event.get("trigger"), "effect_outcome": event.get("effect"),
                           "physics": event.get("physics")})
        for d in array(shot, "dialogue"):
            speech.append({"timestamp": bounds(d, start, end, "Speech")[2],
                           "speaker": words(d, "speaker"), "text": words(d, "text"),
                           "delivery": d.get("delivery")})
        for sound in array(shot, "sounds"):
            sounds.append({"timestamp": bounds(sound, start, end, "Sound")[2],
                           "sound_description": words(sound, "sound"), "visual_sync": sound.get("sync")})
        segment["causal_events"] = events
        segment["audio"] = {"dialogue_lines": speech, "special_audio_events": sounds}
        segments.append(segment)
    if abs(last - seconds) > .0001:
        raise ValueError(f"The last shot ends at {last:g}s. This scene needs {seconds:g}s. Try again.")
    if info.get("first"):
        # The opening image already establishes identity, style, layout and lighting.
        layer = {"context": layer["context"], "video_metadata": layer["video_metadata"],
                 "audio_baseline": layer["audio_baseline"]}
    data = {"global_layer": layer, "dynamic_layer": {"timeline_segments": segments}}
    text = formatter(json.dumps(data, ensure_ascii=False, allow_nan=False)).strip()
    if not text or not text.startswith("# global_layer") or "# dynamic_layer" not in text:
        raise ValueError("Mamad's prompt formatter returned an unexpected layout.")
    validate_ids(text, cast, objects)
    reference_check(text, info.get("labels", ()))
    for quote in info.get("quotes", []):
        if quote.casefold() not in text.casefold():
            raise ValueError("The writer changed a requested quote. Retry or paste the exact wording.")
    return text


def paste(raw, formatter):
    text = str(raw or "").strip().replace("\r\n", "\n")
    if text.startswith("{") or text.startswith(chr(96) * 3 + "json"):
        if text.startswith(chr(96) * 3):
            text = text[7:].removesuffix(chr(96)*3).strip()
        try:
            obj = json.loads(text)
        except ValueError as exc:
            raise ValueError("The JSON is incomplete. Paste a complete MAGI-2 caption or plain text.") from exc
        if not isinstance(obj, dict) or not ("global_layer" in obj or "dynamic_layer" in obj):
            raise ValueError("Expected MAGI-2 caption layers.")
        text = formatter(text).strip()
    if not text or re.search(r"(?m)^[ \t]*-{3,}[ \t]*$", text):
        raise ValueError("Paste one caption without --- scene separators.")
    return text
