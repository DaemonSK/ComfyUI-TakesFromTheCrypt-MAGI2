"""Offline test of Director Chat's native Ollama request and Mamad's formatter and references.

Run under the ComfyUI interpreter with paths to the Mamad pack, ComfyUI and Director Chat.
The final local HTTP call is replaced by a deterministic response. No models are loaded.
"""
from pathlib import Path
import importlib.util
import io
import json
import os
import sys
import tempfile
from types import SimpleNamespace
from unittest.mock import patch

pack,core,chat = map(lambda x:Path(x).resolve(), sys.argv[1:4])
root = Path(__file__).resolve().parents[1]
sys.path[:0] = [str(root), str(core), str(root/"tests")]
sys.argv = ["main.py","--cpu"]
os.environ.update(CUDA_VISIBLE_DEVICES="-1", HF_HUB_OFFLINE="1", TRANSFORMERS_OFFLINE="1")


def offline(event,args):
    if event=="socket.connect" and isinstance(args[1],tuple):
        raise RuntimeError("The test is offline.")


def module(name, directory):
    spec=importlib.util.spec_from_file_location(name, directory/"__init__.py")
    result=importlib.util.module_from_spec(spec)
    sys.modules[name]=result
    spec.loader.exec_module(result)
    return result


sys.addaudithook(offline)
with tempfile.TemporaryDirectory() as work:
    from comfy.cli_args import args
    args.cpu=True
    args.base_directory=work
    import folder_paths
    folder_paths.set_input_directory(work)
    folder_paths.set_output_directory(work)
    import nodes
    import torch

    assert not torch.cuda.is_available()
    director=module("qa_director",chat)
    mamad=module("qa_home",pack)
    nodes.NODE_CLASS_MAPPINGS.update(mamad.NODE_CLASS_MAPPINGS)
    from src import bridge, caption, writer
    from test_nodes import sample, info
    data = sample()
    picture = torch.zeros(1,64,96,3)
    audio = {"sample_rate":24000, "waveform":torch.zeros(1,2,72000)}
    video = torch.zeros(72,64,96,3)
    bundle = dict(pictures=[picture,None],videos=[video],video_audios=[audio],audios=[audio,None])
    refs=bridge.references()
    prior=refs.add(image=picture)
    labels = {"references":'[{"name":"picture.png","label":"Wardrobe"}]',
              "video_refs":'[{"name":"footage.mp4","label":"Camera"}]',
              "audio_refs":'[{"name":"voice.wav","label":"Voice"}]'}
    native=bridge.combined(prior,bundle,labels)
    assert [g.kind for g in native.groups]==["image","image","video","audio"]
    assert native.groups[2].audio and native.groups[2].video_fps==24
    assert native.groups[2].audio.seconds==3
    assert bridge.roles(prior,labels)=={1:"image",2:"Picture 1 Wardrobe",3:"Video 1 Camera",4:"Audio 1 Voice"}
    try:
        bridge.combined(prior,dict(bundle,pictures=[None]),labels)
        raise AssertionError("an absent reference must not shift other numbers")
    except ValueError as ex:
        assert "slot 1" in str(ex)
    base=director.llm_providers.H3OllamaModelConnection("http://127.0.0.1:11434","test","",False,False,32768,1200)
    messages=[{"role":"user","mode":"prompt","text":'Three timed shots. Nina says "À demain."'}]
    state=SimpleNamespace(session_state=lambda _:{"messages":messages})
    view=info(labels=[1,2,3,4],roles=["ref_2 = Picture 1 Wardrobe"],aspect="16:9")
    data["context"]="Use ref_2 for Nina’s coat."
    local=writer.scene_writer(base,state,"session",lambda:dict(view),bridge.formatter)
    def accept(req,timeout):
        assert req.full_url=="http://127.0.0.1:11434/api/chat"
        body=json.loads(req.data)
        assert not body["keep_alive"] and not body["think"] and not body["stream"]
        assert body["options"]["num_ctx"]==32768 and body["options"]["num_predict"]>=12288
        assert body["format"]["properties"]["shots"]["minItems"]==3
        assert timeout==1200
        system=body["messages"][0]["content"]
        assert "Target Scene 03" in system and "ref_2 = Picture 1 Wardrobe" in system
        assert "MAGI-2" in system and "H3" not in system
        answer={"message":{"content":json.dumps(data,ensure_ascii=False)},"done":True}
        return io.BytesIO(json.dumps(answer).encode())
    with patch("urllib.request.urlopen",accept):
        out=director.prompt_chat.answer(local,"ignored",messages,[],2000,seconds=10.0)
    print("Ollama adapter returned", str(out)[:74])
    assert "À demain." in str(out) and "# global_layer" in str(out)
    assert "timeline_segments3" in str(out).replace(" ","")
    result=caption.build(data,dict(view,first=True),bridge.formatter)
    assert "lighting_baseline" not in result and "dynamic_layer" in result
    print("PASS: actual provider payload, local formatter, timed cues, four references, first-frame guidance.")
