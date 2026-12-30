"""Rules that must be true before a scene can reach MAGI-2."""
from copy import deepcopy
import json
from types import SimpleNamespace
import unittest

from src import bridge, caption, scenes, writer


def sample():
    return dict(reply="One clip.", context="A woman waits by the door.", style="Warm film",
                environment="A station", lighting="Sunlight", camera="35 mm", ambience="Birdsong",
                subjects=[dict(name="Nina", appearance="Red coat", position="Doorway")],
                objects=[dict(name="Key", appearance="Brass", position="In her hand")],
                shots=[dict(start=0, end=3.5, action="She raises the key.", camera="Wide"),
                       dict(start=3.5, end=6.8, action="She turns.", camera="Medium"),
                       dict(start=6.8, end=10, action="She speaks.", camera="Close",
                            performances=[dict(subject=1, motion="Nina nods")],
                            props=[dict(object=1, change="The key falls")],
                            events=[dict(start=7, end=8, trigger="Release", effect="Fall", physics="Gravity")],
                            dialogue=[dict(start=7, end=9, speaker="Nina", text="À demain.")],
                            sounds=[dict(start=9, end=9.9, sound="Metal clink", sync="Landing")])])


def emit(value):
    return "# global_layer\n# dynamic_layer\n" + value


def info(**updates):
    return dict(dict(number=3, title="Door", seconds=10, timed=True, labels=[], stamp="a"), **updates)


class TestDirection(unittest.TestCase):
    def test_one_caption_three_cues(self):
        text = caption.build(sample(), info(quotes=["À demain."]), emit)
        layer = json.loads(text.splitlines()[-1])
        self.assertEqual(layer["global_layer"]["video_metadata"]["duration"], 10)
        cues = layer["dynamic_layer"]["timeline_segments"]
        self.assertEqual(len(cues), 3)
        self.assertEqual(cues[1]["segment_basic_info"]["timestamp_range"], "00:03.5-00:06.8")
        self.assertEqual(cues[2]["audio"]["dialogue_lines"][0]["text"], "À demain.")
        self.assertIn("<subject 1>", text)
        self.assertIn("<object 1>", text)
        self.assertEqual(caption.clock(65.25), "01:05.25")

    def test_uninterrupted_or_timed(self):
        answer = sample()
        with self.assertRaises(ValueError):
            caption.build(answer, info(timed=False), emit)
        with self.assertRaises(ValueError):
            caption.build(answer, info(count=4), emit)
        answer["shots"] = [dict(answer["shots"][0], end=10)]
        self.assertIn("Wide", caption.build(answer, info(timed=False), emit))
        with self.assertRaises(ValueError):
            caption.build(answer, info(), emit)

    def test_bad_timing(self):
        for start, end in [(3.49, 6.8), (3.51, 6.8), (3.5, 6.7), (3.5, float("inf")), (3.5, 3.5)]:
            answer = sample()
            answer["shots"][1].update(start=start, end=end)
            with self.assertRaises(ValueError):
                caption.build(answer, info(), emit)
        for key in ("dialogue", "events", "sounds"):
            answer = sample()
            answer["shots"][-1][key][0]["end"] = 11
            with self.assertRaises(ValueError):
                caption.build(answer, info(), emit)

    def test_lines_and_entities(self):
        answer = sample()
        with self.assertRaises(ValueError):
            caption.build(answer, info(quotes=["Merci."]), emit)
        answer["shots"][-1]["performances"][0]["subject"] = 5
        with self.assertRaises(ValueError):
            caption.build(answer, info(), emit)
        caption.reference_check("ref_2 and ref_1", [1, 2])
        for raw in ["ref_2", "@ref2"]:
            with self.assertRaises(ValueError):
                caption.reference_check(raw, [1])

    def test_paste_is_one_scene(self):
        text = "# global_layer\n\n## context\nΔύο γάτες\n# dynamic_layer"
        self.assertEqual(caption.paste(text + "\n", None), text)
        self.assertEqual(caption.paste("  An empty field.  ", None), "An empty field.")
        self.assertTrue(caption.paste('{"global_layer": {"context":"Rain"}}', emit).startswith("# global_layer"))
        for raw in ("", "A\n --- \nB", '{"word":4}', "{bad json"):
            with self.assertRaises(ValueError):
                caption.paste(raw, emit)

    def test_local_only(self):
        cls = type("H3OllamaModelConnection", (), {"h3_chat_completion": lambda self, payload: {},
                                                 "server_url": "http://127.0.0.1:11434", "model": "studio:latest"})
        llm = cls()
        writer.supported(llm)
        for url, model in [("https://example.org", "studio"), ("http://localhost", "studio:cloud"),
                           ("http://localhost", "studio-cloud:latest"), ("http://name@localhost:123", "test")]:
            llm.server_url, llm.model = url, model
            with self.assertRaises(ValueError):
                writer.supported(llm)
        with self.assertRaises(ValueError):
            writer.supported(SimpleNamespace())

    def test_context_and_size(self):
        ask = 'Three timed shots. Nina says "À demain."'
        messages = [dict(role="user", mode="prompt", text=ask)]
        payload = dict(messages=[dict(role="user", content=[dict(type="image_url", image_url={}),
                                                           dict(type="text", text="legacy rules")])])
        scope = info(parent="The door opens.")
        request, make, review = writer.instructions(payload, messages, scope, 32768)
        self.assertTrue(make and not review)
        self.assertIn("Target Scene 03", request["messages"][0]["content"])
        self.assertIn("The door opens.", request["messages"][0]["content"])
        self.assertNotIn("legacy rules", str(request))
        self.assertIn("image_url", str(request))
        self.assertEqual(scope["quotes"], ["À demain."])
        shots = request["response_format"]["json_schema"]["schema"]["properties"]["shots"]
        self.assertEqual((shots["minItems"], shots["maxItems"]), (3, 3))
        with self.assertRaises(ValueError):
            writer.instructions(payload, messages, info(), 4000)
        messages[0]["mode"] = "chat"
        chat, make, _ = writer.instructions(payload, messages, info(), 32768)
        self.assertFalse(make)
        self.assertEqual(chat["response_format"]["json_schema"]["schema"]["required"], ["reply"])

    def test_local_session_copy_and_change_in_flight(self):
        state = info()
        messages = [dict(role="user", mode="prompt", text="Use three shots")]
        session = SimpleNamespace(session_state=lambda _: {"messages":messages})

        class QwenLocalConnection:
            def h3_chat_completion(self, payload):
                return {"choices":[{"message":{"content":json.dumps(sample())}}]}

        provider = QwenLocalConnection()
        wrapped = writer.scene_writer(provider, session, "test", lambda:deepcopy(state), emit)
        payload = {"messages":[{"role":"user","content":"direction"}]}
        reply = json.loads(wrapped.h3_chat_completion(payload)["choices"][0]["message"]["content"])
        self.assertEqual(len(reply["prompts"]), 1)
        self.assertNotIn("h3_chat_completion", provider.__dict__)
        values = iter([state, info(stamp="changed")])
        changed = writer.scene_writer(provider, session, "test", lambda:next(values), emit)
        with self.assertRaisesRegex(ValueError, "changed"):
            changed.h3_chat_completion(payload)

    def test_frames(self):
        self.assertEqual([scenes.frame_count(s, 12.5) for s in (5, 10, 15)], [63, 125, 188])
        self.assertEqual(2 * scenes.frame_count(5, 25), 250)
        for n in (0, -1, 3601, float("nan")):
            with self.assertRaises(ValueError):
                scenes.length(n)


class TestGraph(unittest.TestCase):
    def setUp(self):
        def n(t, **ports):
            return dict(class_type=t, inputs=ports)
        self.graph = {
            "1":n("TFTC_MAGI2_Director", llm=["8",0]),
            "2":n("MAGI2HomeScenes", scenes=["1",0], name=["1",1], scene=["1",2], run="scene again",
                  fps=12.5, first_seed=["9",0]),
            "3":n("MAGI2HomeTextEncode", prompt=["2",0], references=["1",5]),
            "4":n("MAGI2HomeKSampler", positive=["3",0], seed=["2",2], latent_image=["2",1],
                  ref_latents=["5",0], steps=6),
            "5":n("MAGI2HomeEncodeReferences", references=["1",5]),
            "6":n("MAGI2HomeDecode", samples=["4",0], drop_last_frames=True),
            "7":n("MAGI2HomeSaveScene", scene=["2",3], samples=["4",0], images=["6",0], audio=["6",1]),
            "8":n("DirectorChatOllama", model="studio", api_key="untouched"),
            "9":n("PrimitiveInt", value=42),
            "10":n("PrimitiveInt", value=1000)}

    def test_branch_only(self):
        job = bridge.wiring(self.graph, "1")
        self.assertEqual(job["preview_id"], "4")
        state = bridge.render_state(self.graph, job)
        self.assertEqual(set(state), {"2","3","4","5","6","9"})
        self.assertEqual(state["4"]["values"], {"steps":6})

    def test_wrong_routes(self):
        for key, name, value in [("2","together",20), ("2","run","next scene"), ("3","references",None),
                                 ("6","drop_last_frames",False), ("7","images",["5",0]), ("4","seed",42)]:
            graph = deepcopy(self.graph)
            graph[key]["inputs"][name] = value
            with self.assertRaises(ValueError):
                bridge.wiring(graph, "1")
