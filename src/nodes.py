"""ComfyUI V3 console. The installed packs own the chat, sampler, preview and video codecs."""
from __future__ import annotations

import asyncio
import json
import logging
import sys

from aiohttp import web
from comfy_api.v0_0_2 import ComfyAPI, ComfyExtension, io
from comfy_execution.utils import current_prompt_id

from . import bridge, caption, media, scenes
from .assets import take_references
from .bridge import dependency, module, native, formatter
from .library import Library, current, previous, take, uid, valid
from .writer import scene_writer

NODE = "TFTC_MAGI2_Director"
log = logging.getLogger("TFTC.MAGI2")
_lib = None
jobs = {}
sources = {}


def release_source(lib, session):
    """Only retire bins allocated by this server for this chat."""
    with lib.lock:
        source = sources.pop(session, None)
        if source:
            media.cleanup(lib, source[0])


def library():
    global _lib
    if _lib is None:
        import folder_paths
        _lib = Library(folder_paths.get_output_directory(), folder_paths.get_input_directory())
    return _lib


def prepare_queue(data):
    graph = data.get("prompt") or {}
    for key, entry in graph.items():
        if entry.get("class_type") != NODE:
            continue
        inputs = entry["inputs"]
        state = json.loads(inputs.get("chat_state") or "{}")
        state["_tm2_job"] = uid()
        state.pop("_tm2_sampler", None)
        try:
            state["_tm2_sampler"] = bridge.wiring(graph, key)["preview_id"]
        except (ValueError, KeyError, TypeError):
            pass  # give a precise wiring error in execute
        inputs["chat_state"] = json.dumps(state, ensure_ascii=False)
    return data


def begin(lib, graph, node_id, state, prompt_id):
    context = state.get("tm2") or {}
    key = valid(context.get("film"))
    item = valid(context.get("scene"))
    ticket = valid(state.get("_tm2_job"))
    session = valid(context.get("session"))
    if sum(n.get("class_type") == NODE for n in graph.values()) != 1:
        raise ValueError("Run one MAGI-2 Director per queue entry.")
    wired = bridge.wiring(graph, str(node_id))
    with lib.lock:
        if key in lib.busy:
            raise ValueError("This film is already rendering. Wait for it to finish.")
        film = lib.load(key)
        z = current(film)
        if z["id"] != item or z["removed"]:
            raise ValueError("Scene changed before the prompt started. Reopen the film.")
        advance = bool(context.get("advance"))
        prior = z if advance else previous(film, z)
        source = prior["active"] if prior else None
        if source != context.get("source") or z["active"] != context.get("take"):
            raise ValueError("Source changed before the prompt started. Reselect the take.")
        if context.get("mode") and z["mode"] != context["mode"]:
            raise ValueError("The scene transition changed. Check the selection.")
        job = dict(job=ticket, film=key, scene=item, node=str(node_id), session=session,
                   advance=advance, source=source, run=str(prompt_id), **wired)
        if any(other["session"] == session for other in jobs.values()):
            raise ValueError("This console already has a running job.")
        lib.acquire(key)
        jobs[str(prompt_id)] = job
        return job


def route_take(lib, job, prompt, continued, messages, external, bundle, graph, extra):
    refs = bridge.combined(external, bundle, job["settings"])
    if refs.groups and not job["has_refs"]:
        raise ValueError("Connect the Director's MAGI-2 media to Text Encode and Encode References.")
    prompt = prompt.strip().replace("\r\n", "\n")
    caption.reference_check(prompt, refs.numbers())
    with lib.lock:
        film = lib.load(job["film"])
        z = current(film)
        if z["id"] != job["scene"] or z["removed"]:
            raise ValueError("This draft belongs to a different scene.")
        last = next((m for m in reversed(messages) if m.get("role") == "assistant"), {})
        review = last.get("review") or {}
        if job["advance"] and review.get("verdict") == "redo" and review.get("clip") == str(job["source"]) + ".mp4":
            job["redo"] = job["source"]
            job["source"] = take(film, job["source"])["source"]
            continued = bool(job["source"])
        if continued and not job["source"]:
            raise ValueError("Continue requires a rendered previous scene. Choose Cut or restore its source.")
        if not continued:
            job["source"] = None
        job["seconds"], job["timed"] = bridge.defaults(film, z, job["default_seconds"])
        job["metadata"] = bridge.metadata(graph, extra)
        job["render"] = bridge.render_state(graph, job)
        job["signature"] = bridge.fingerprint([job["render"], job["settings"], job["source"], prompt])
        job["prompt"] = prompt
        script, name, slot = scenes.prepare(lib, native(), film, job)
        job["submitted"] = True
        return io.NodeOutput(script, name, slot, bundle, prompt, refs)


class Director(io.ComfyNode):
    @classmethod
    def define_schema(cls):
        return io.Schema(
            node_id=NODE, display_name="Takes from the Crypt · MAGI-2",
            category="Director Chat", is_output_node=True,
            description="The Pines Director Console. Write one local MAGI-2 scene, choose a take or direct a film.",
            search_aliases=["MAGI-2", "Takes from the Crypt", "Pines", "Director Console"],
            hidden=[io.Hidden.unique_id, io.Hidden.prompt, io.Hidden.extra_pnginfo],
            inputs=[
                io.Custom("LLMMODEL").Input("llm", optional=True),
                io.Float.Input("seconds_per_scene", optional=True, force_input=True, default=10, min=.1, max=3600),
                io.Custom("MAGI2_REFERENCES,MAGI2_REF_SPEC").Input("external_media", optional=True),
                io.Image.Input("first_frame", optional=True),
                io.String.Input("system_prompt", multiline=True, dynamic_prompts=False,
                                default="Help me direct short cinematic shots. Discuss the setup, then write one concrete video prompt when asked."),
                io.Boolean.Input("wait_for_chat", default=True),
                io.Int.Input("max_tokens", default=2000, min=256, max=16000),
                io.String.Input("chat_state", multiline=True, dynamic_prompts=False, default=""),
                io.Boolean.Input("reasoning", default=False),
                io.Combo.Input("skill", options=["none"]),
                io.String.Input("references", dynamic_prompts=False, default="[]"),
                io.String.Input("script", dynamic_prompts=False, default="{}"),
                io.Combo.Input("system_preset", options=["User"]),
                io.Boolean.Input("director_craft", default=False),
                io.Boolean.Input("send_video", default=False),
                io.String.Input("audio_refs", dynamic_prompts=False, default="[]"),
                io.String.Input("video_refs", dynamic_prompts=False, default="[]"),
                io.Boolean.Input("saver", default=False)],
            outputs=[io.String.Output("scenes"), io.String.Output("name"), io.Int.Output("scene"),
                     io.Custom("DIRECTOR_CHAT_REFS").Output("references"), io.String.Output("edit_prompt"),
                     io.Custom("MAGI2_REFERENCES").Output("media")])

    @classmethod
    def validate_inputs(cls, skill="none", system_preset="User"):
        return True

    @classmethod
    def fingerprint_inputs(cls, **kwargs):
        return float("nan")

    @classmethod
    def execute(cls, **kwargs):
        base = dependency("DirectorChat")
        native()
        lib = library()
        graph = cls.hidden.prompt
        pid = current_prompt_id.get()
        state = json.loads(kwargs.get("chat_state") or "{}")
        if not state.get("tm2"):
            raise ValueError("Create or open a film in the MAGI-2 Director first.")
        job = begin(lib, graph, cls.hidden.unique_id, state, pid)
        session_id = "tm2-" + job["session"]
        external = bridge.references().bundle(kwargs.pop("external_media", None))
        first = kwargs.pop("first_frame", None) is not None
        job["default_seconds"] = kwargs.get("seconds_per_scene") or 10.
        job["aspect"] = str(state["tm2"].get("aspect") or "")[:20]
        if not kwargs.get("wait_for_chat", True) and not state.get("go"):
            # Repeated queue entries use only the selected scene, even after importing a chat.
            with lib.lock:
                film = lib.load(job["film"])
                active = current(film)
                if not active["active"]:
                    raise ValueError("Select a take in this scene or turn on Wait for the chat to draft it.")
                state.update(chosen=take(film, active["active"])["prompt"], cont=active["mode"] == "continue")
                kwargs["chat_state"] = json.dumps(state, ensure_ascii=False)
        if kwargs.get("wait_for_chat", True) and not state.get("go"):
            if kwargs.get("llm") is None:
                raise ValueError("Connect a local Director Chat writer or use Paste prompt to render directly.")
            def context():
                return bridge.context(lib, job, external, first, kwargs)
            kwargs["llm"] = scene_writer(kwargs["llm"], sys.modules[base.__module__], session_id, context, formatter)
        # A per-execution subclass keeps upstream state and routes, with no global patch.
        class Session(base):
            @classmethod
            def _out(inner, prompt, how, calls, messages, *args, **opts):
                settings = {k: kwargs[k] for k in ("references", "audio_refs", "video_refs", "system_prompt",
                            "system_preset", "director_craft", "reasoning", "max_tokens", "saver", "send_video")
                            if k in kwargs}
                for name, field in (("refs", "references"), ("audios", "audio_refs"), ("videos", "video_refs")):
                    if name in opts:
                        settings[field] = take_references(settings.get(field), opts[name])
                with lib.lock:
                    controls = lib.load(job["film"]).get("state", {}).get("controls", {})
                    for k in ("system_prompt", "system_preset", "director_craft", "reasoning", "saver", "send_video"):
                        if k in controls:
                            settings[k] = controls[k]
                job["settings"] = settings
                result = super()._out(prompt, how, calls, messages, *args, **opts)
                if len(result.result) != 4:
                    raise RuntimeError("Director Chat's outputs have changed. Check for an update.")
                return route_take(lib, job, result.result[0], result.result[2], messages, external,
                                  result.result[3], graph, cls.hidden.extra_pnginfo)
        Session.hidden = cls.hidden
        return Session.execute(unique_id=session_id, **kwargs)


class Capture(ComfyAPI.Caching.CacheProvider):
    """Use only the prompt lifecycle. Never store or return inference cache entries."""
    def __init__(self):
        super().__init__()
        self.started = {}

    def on_prompt_start(self, prompt_id):
        # A provider or model can fail before Director.execute runs. Scope that failure
        # to its own browser and release its preview source even in that case.
        from server import PromptServer
        server = PromptServer.instance
        get_queue = getattr(getattr(server, "prompt_queue", None), "get_current_queue_volatile", None)
        if not get_queue:
            return
        running, _ = get_queue()
        for item in running:
            if str(item[1]) != str(prompt_id):
                continue
            for entry in item[2].values():
                if entry.get("class_type") != NODE:
                    continue
                try:
                    state = json.loads(entry["inputs"]["chat_state"])
                    context = state["tm2"]
                    session = valid(context["session"])
                    event = dict(film=valid(context["film"]), session=session, run=str(prompt_id))
                    event["preview_id"] = state.get("_tm2_sampler")
                except (KeyError, ValueError, TypeError):
                    continue
                self.started[str(prompt_id)] = event
                server.send_sync("tm2.started", event)
                return

    def should_cache(self, context, value=None):
        return False

    async def on_lookup(self, context):
        return None

    async def on_store(self, context, value):
        pass

    def on_prompt_end(self, prompt_id):
        started = self.started.pop(str(prompt_id), None)
        job = jobs.get(str(prompt_id))
        if not job:
            if started:
                from server import PromptServer
                release_source(library(), started["session"])
                PromptServer.instance.send_sync("tm2.completed", started)
            return
        lib = library()
        event = dict(film=job["film"], session=job["session"], run=str(prompt_id))
        try:
            if job.get("submitted"):
                film = scenes.capture(lib, job)
                event.update(take=job["job"], scene=film["current"], revision=film["revision"])
        except scenes.NoMatchingClip as exc:
            event["error"] = str(exc)
        except Exception as exc:
            log.exception("TFTC could not archive the render")
            event["error"] = str(exc)
        finally:
            with lib.lock:
                jobs.pop(str(prompt_id), None)
                lib.release(job["film"])
            try:
                release_source(lib, job["session"])
            except OSError:
                log.warning("Could not release source bin", exc_info=True)
            from server import PromptServer
            PromptServer.instance.send_sync("tm2.completed", event)


def command(data):
    if data["action"] == "caption":
        return caption.paste(data.get("text"), formatter)
    lib = library()
    if data["action"] in {"open", "rejoin"}:
        with lib.lock:
            film = lib.load(data["id"])
            # Only live server memory can authorize a rejoin. Never trust a
            # session saved in a workflow, a sidecar, or a stale film record.
            film.pop("running", None)
            for job in jobs.values():
                if job["film"] == film["id"]:
                    film["running"] = {k: job[k] for k in ("run", "session", "advance", "preview_id", "preview_warning") if k in job}
                    if data["action"] == "rejoin":
                        if data.get("run") != job["run"]:
                            raise ValueError("The running job changed. Refresh the film first.")
                        from server import PromptServer
                        event = dict(film=film["id"], owner=valid(data["owner"]), **film["running"])
                        PromptServer.instance.send_sync("tm2.rejoined", event)
                    break
            return film
    if data["action"] == "release":
        release_source(lib, valid(data["session"]))
        return None
    if data["action"] == "assemble":
        return media.assemble(lib, native(), data)
    if data["action"] == "source":
        with lib.lock:
            film = lib.load(data["id"])
            source = valid(data["take"])
            session = valid(data["session"])
            release_source(lib, session)
            token = uid()
            sources[session] = (token, film["id"])
            try:
                return dict(bin=media.stage(lib, module("DirectorChat"), film, source, token))
            except Exception:
                release_source(lib, session)
                raise
    if data["action"] == "delete":
        with lib.lock:
            film = lib.checked(data)
            if data.get("confirm") == film["name"] and film["id"] not in lib.busy:
                for session, (_, key) in list(sources.items()):
                    if key == film["id"]:
                        release_source(lib, session)
            return lib.change(data)
    if data["action"] == "takeState":
        with lib.lock:
            film = lib.load(data["id"])
            record = take(film, data["take"])
            from .library import read
            tags = read(lib.file(film, record["id"], ".json"))
            return {**tags.get("tm2_settings", {}), "render": tags.get("render", {}),
                    "seconds": record["seconds"], "timed": record["timed"]}
    return lib.change(data)


async def api_command(request):
    if request.headers.get("X-TM2") != "1" or request.content_type != "application/json":
        raise web.HTTPForbidden()
    try:
        data = await request.json()
        result = await asyncio.to_thread(command, data)
        return web.json_response({"ok": True, "result": result})
    except Exception as exc:
        return web.json_response({"ok": False, "error": str(exc)}, status=400)


async def video(request):
    try:
        lib = library()
        f = lib.load(request.match_info["film"])
        item = take(f, request.match_info["take"])
        path = lib.file(f, item["id"])
        if not path.is_file():
            raise web.HTTPNotFound()
        return web.FileResponse(path)
    except (ValueError, KeyError, OSError):
        raise web.HTTPNotFound()


class CryptExtension(ComfyExtension):
    async def get_node_list(self):
        return [Director]

    async def on_load(self):
        from server import PromptServer
        server = PromptServer.instance
        if hasattr(server, "app"):
            from .install import remember
            remember()
        await ComfyAPI().caching.register_provider(Capture())
        server.add_on_prompt_handler(prepare_queue)
        server.routes.post("/tftc_magi2/command")(api_command)
        server.routes.get("/tftc_magi2/media/{film}/{take}")(video)
