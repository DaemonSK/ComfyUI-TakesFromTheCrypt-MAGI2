"""Per-run local Director Chat adapter. No global modifications to the provider or other graphs."""
from __future__ import annotations

import json
import re
from copy import copy
from urllib.parse import urlsplit
from .caption import build, contract, fields, STRING

CHAT = """You are a film director working with a local MAGI-2 artist. Discuss their idea, blocking,
lenses, timing, dialogue or continuity in their language. Respond conversationally in reply.
Wait for the Prompt button to produce a caption. Keep the answer concise."""

DIRECT = """Direct ONE local MAGI-2 video. Return a JSON object matching the supplied schema.
Write a short reply to the director. Put the actual visual description in the remaining fields.
Follow the latest direction and preserve the user's exact quoted dialogue, language and speaker.
The selected scene alone is the target. History is background. Do not replay an earlier scene.
Describe stable cast, scale, texture, clothing, layout, light direction, lens, depth and ambience once.
List individual subjects and props in order. Reference them by one-based index in performances
and props, and <subject 1>, <object 1> in prose. Describe what moves, what touches what, weight,
momentum, reaction, resulting position, camera framing, focus and screen direction. Keep identity,
props and positions consistent across shots. Give each shot a visible action with a beginning and end.
Use numeric seconds, local to THIS clip. Every shot starts where the previous ends. Each event,
sound and spoken line starts and finishes within its shot. Keep sounds synchronized to visible causes.
Allow time to speak. Use the actual words without quotation marks in dialogue.text.
Keep empty lists for unused categories. Never invent speakers, references or dialogue.
Each shot has start, end, action, camera, movement, focus, environment, performances, props, events,
dialogue and sounds. Use ref_N only for listed connected media. Chat attachments and review frames
are context only. Avoid code blocks, scene headers, extra captions, commentary and negative prompts."""


def supported(llm):
    name = type(llm).__name__
    if name == "H3OllamaModelConnection":
        url = urlsplit(llm.server_url)
        if (url.scheme not in ("http", "https") or url.hostname not in ("localhost", "127.0.0.1", "::1")
                or url.username or url.password or re.search(r"(?i)(:cloud|-cloud)(?:$|:)", llm.model)):
            raise ValueError("Choose a local Ollama model served on loopback. Hosted models are disabled.")
    elif name not in ("QwenLocalConnection", "ClipLLMConnection"):
        raise ValueError("Connect Director Chat's local Ollama or Qwen writer, or paste a prompt.")
    if not callable(getattr(llm, "h3_chat_completion", None)):
        raise ValueError("This version of Director Chat has an incompatible provider.")


def target_text(info):
    text = f"Target Scene {info['number']:02} ({info['title']}). One clip, from 0 to {info['seconds']:g} seconds. "
    if info["timed"]:
        how_many = str(info["count"]) if info.get("count") else "two or more"
        text += f"Add timed shots. Use {how_many} distinct camera shots inside this time window. "
    else:
        text += "Use exactly ONE uninterrupted camera shot. No internal cut. "
    if info.get("aspect"):
        text += "Frame for the " + str(info["aspect"]) + " aspect ratio. "
    if info.get("first"):
        text += "Start on the supplied first frame. Describe only changes from that frame, motion and sound. "
    if info.get("parent"):
        text += "Continue from the selected take's final state. Do not replay its action. "
        text += "All seconds are new footage. Earlier take for context only:\n"
        previous = info["parent"]
        text += (previous[:1100] + "\n…\n" + previous[-1800:] if len(previous) > 2900 else previous) + "\n"
    else:
        text += "This clip starts a fresh chain. "
    text += "Connected media: " + (", ".join(info.get("roles") or []) or "none") + ". "
    return text


def transcript(messages, payload):
    """Retain the user's actual text and the media prepared by Director Chat, excluding H3-only rules."""
    prepared = iter(m["content"] for m in payload["messages"] if m["role"] == "user")
    turns = []
    for m in messages:
        if m.get("error"):
            continue
        if m["role"] == "assistant":
            turns.append({"role": "assistant", "content": str(m.get("text") or "Previous draft.")[:2400]})
            continue
        old = next(prepared, "")
        text = str(m.get("text") or "(see attached media)")
        parts = old[:-1] if isinstance(old, list) else []
        if m.get("frames"):
            text += "\nThe last frames show the selected source in order, ending on its last frame."
        if m is messages[-1] and "[AUTO " in str(m.get("note", "")):
            text += "\n" + str(m["note"])[str(m["note"]).index("[AUTO "):]
        if parts:
            text = [*parts, {"type": "text", "text": text}]
        turns.append({"role": "user", "content": text})
    return turns


def cost(turn):
    parts = turn["content"]
    if isinstance(parts, str):
        return 12 + len(parts.encode()) // 3
    return 12 + sum(len(p.get("text", "").encode()) // 3 if p["type"] == "text" else 1024 for p in parts)


def instructions(payload, messages, info, ctx):
    asked = messages[-1]
    note = str(asked.get("note") or "")
    make = asked.get("mode") in ("prompt", "continue") or "[AUTO " in note or asked.get("auto")
    review = make and "REVIEW:" in note
    text = asked.get("text", "")
    if asked.get("mode") == "continue" and info.get("candidate"):
        info.update(parent=info["candidate"], first=False)
    if "[AUTO 1/" in note and not asked.get("frames"):
        info.update(parent="", first=bool(info.get("opening_image")))
    if "[AUTO FINAL CHECK" in note and info.get("advance"):
        info["number"] -= 1
        info["title"] = f"Scene {info['number']}"
    if make and info["timed"]:
        amount = re.search(r"(?i)\b([1-9]\d?|two|three|four|five|six|seven|eight|nine|ten)\s+(?:timed\s+)?(?:camera\s+)?shots?\b", text)
        if amount:
            n = amount.group(1).lower()
            count = int(n) if n.isnumeric() else "zero one two three four five six seven eight nine ten".split().index(n)
            if 2 <= count <= 24:
                info["count"] = count
    if make:
        info["quotes"] = re.findall(r'(?i)(?:say(?:s)?|shouts?|whispers?|asks?|replies|yells?|line)\s*[:,]?\s*["“]([^"”\n]+)["”]', text)
    schema = contract(info["timed"], review, info.get("count")) if make else fields(reply=STRING)
    scope = target_text(info)
    system = (DIRECT if make else CHAT) + "\n" + scope
    if review:
        system += ("\nFirst classify the selected take in review as OK, REDO or STOP. In reply, explain in one line. "
                   "On REDO, write the corrected version of the take you just reviewed, from its original "
                   "start instead of continuing it. On STOP, no description will be used.")
        if "[AUTO FINAL CHECK" in note:
            system += " Final review only. For OK, there is no next scene."
    if info.get("style"):
        system += "\nThe director's style preferences:\n" + info["style"] + "\nThe target scene and MAGI-2 JSON format above always apply."
    turns = transcript(messages, payload)
    if not turns or turns[-1]["role"] != "user":
        raise ValueError("No current direction for this scene.")
    if make:
        content = turns[-1]["content"]
        if isinstance(content, str):
            turns[-1]["content"] = content + "\n\n" + scope
        else:
            content.append({"type": "text", "text": scope})
    limit = max(int(payload.get("max_tokens") or 2000), 12288 if make else 512)
    # Reserve the output first. Keep the most recent context plus original media when possible.
    system = {"role": "system", "content": system}
    room = int(ctx or 32768) - limit - cost(system) - len(json.dumps(schema)) // 3 - 512
    while sum(map(cost, turns)) > room and len(turns) > 2:
        first = 1 if isinstance(turns[0]["content"], list) else 0
        del turns[first:min(first + 2, len(turns) - 1)]
    if sum(map(cost, turns)) > room:
        raise ValueError("The writer needs more context. Use 32768 or higher, shorten the chat or remove attachments.")
    fmt = {"type": "json_schema", "json_schema": {"name": "magi2_direction", "strict": True, "schema": schema}}
    return dict(payload, messages=[system, *turns], response_format=fmt, max_tokens=limit,
                temperature=min(float(payload.get("temperature", .4)), .35)), make, review


def scene_writer(llm, director, session, context, formatter):
    supported(llm)
    local = copy(llm)
    if local is llm or not callable(getattr(director, "session_state", None)):
        raise RuntimeError("The installed Director Chat does not support isolated sessions.")
    complete = local.h3_chat_completion

    def send(payload):
        messages = director.session_state(session).get("messages") or []
        if not messages:
            raise RuntimeError("Director session ended. Reopen this film.")
        info = context()
        request, make, review = instructions(payload, messages, info, getattr(local, "context_length", None))
        result = complete(request)
        choice = result["choices"][0]
        if choice.get("finish_reason") in ("length", "max_tokens"):
            raise ValueError("Incomplete writer reply. Increase Max tokens or turn off thinking and retry.")
        if context()["stamp"] != info["stamp"]:
            raise ValueError("The active scene or settings changed. Prompt again to use the new selection.")
        try:
            answer = json.loads(choice["message"]["content"].strip())
            if not isinstance(answer, dict):
                raise ValueError
        except (ValueError, KeyError, TypeError) as exc:
            raise ValueError("Incomplete writer JSON. The last draft is safe. Retry or paste your own caption.") from exc
        reply = str(answer.get("reply") or "").strip()
        if review:
            verdict = str(answer.get("review") or "").upper()
            if verdict not in ("OK", "REDO", "STOP"):
                raise ValueError("Missing review verdict. Review the saved take manually.")
            reply = f"REVIEW: {verdict} - " + re.sub(r"^REVIEW:\s*\w+\s*[-:]?\s*", "", reply, flags=re.I)
            if verdict == "STOP" or verdict == "OK" and "[AUTO FINAL CHECK" in messages[-1].get("note", ""):
                make = False
        options = [build(answer, info, formatter)] if make else []
        data = json.dumps(dict(reply=reply or "Draft ready.", prompts=options), ensure_ascii=False)
        return dict(result, choices=[dict(choice, message=dict(choice["message"], content=data))])

    local.h3_chat_completion = send
    return local
