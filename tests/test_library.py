"""Film, take, export and update safeguards. All paths are private temporary folders."""
import contextlib
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import zipfile

from src import install, library as L, media, scenes

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("tm2_updater", ROOT / "Update-TakesFromTheCrypt-MAGI2.py")
up = importlib.util.module_from_spec(spec)
spec.loader.exec_module(up)


class Archive(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name).resolve()
        self.inputs = self.root / "input"
        self.inputs.mkdir()
        self.lib = L.Library(self.root / "output", self.inputs)
        self.film = self.lib.change(dict(action="new", name="La dernière séance 🎬"))
        self.key = self.film["id"]
        self.first = self.film["current"]

    def change(self, action, **data):
        result = self.lib.change(dict(action=action, id=self.key, revision=self.film["revision"], **data))
        self.film = result
        return result

    def test_selection_revisions_and_recovery(self):
        stale = self.film["revision"]
        self.change("rename", name="Snow")
        with self.assertRaises(ValueError):
            self.lib.change(dict(action="rename", id=self.key, revision=stale, name="Outdated"))
        self.change("add")
        self.assertEqual(L.current(self.film)["mode"], "continue")
        self.change("remove", scene=self.first)
        self.assertTrue(self.film["scenes"][0]["removed"])
        self.change("restore", scene=self.first)
        self.assertEqual(L.current(self.film)["id"], self.first)
        self.change("title", scene=self.first, name="雪")
        self.assertEqual(self.lib.load(self.key)["scenes"][0]["name"], "雪")

    def test_other_instance(self):
        other = L.Library(self.lib.output)
        self.lib.acquire(self.key)
        try:
            with self.assertRaises(ValueError):
                other.change(dict(action="add", id=self.key, revision=self.film["revision"]))
            with self.assertRaises(ValueError):
                self.change("delete", confirm=self.film["name"])
        finally:
            self.lib.release(self.key)
        self.assertEqual(len(other.load(self.key)["scenes"]), 1)

    def test_ownership_confirmation_and_exports(self):
        source = self.inputs / "film.png"
        source.write_bytes(b"reference")
        r = json.dumps([{"name":"film.png","label":"location"}])
        state = dict(controls={"references":r}, refs={self.first:{"references":r}})
        self.change("save", state=state)
        self.assertEqual(len(self.film["assets"]),1)
        copies = self.lib.inputs.folder(self.key)
        self.assertEqual(len(list(copies.iterdir())),1)
        export = media.output_dir(self.lib, "Films/Clip_Bin") / "Movie.mp4"
        export.parent.mkdir(parents=True)
        export.write_bytes(b"Always keep this.")
        with self.assertRaises(ValueError):
            self.change("delete", confirm="wrong")
        unrelated = self.lib.directory(self.key) / "notes.txt"
        unrelated.write_text("owner file")
        with self.assertRaises(ValueError):
            self.change("delete", confirm=self.film["name"])
        unrelated.unlink()
        self.change("delete", confirm=self.film["name"])
        self.assertFalse(copies.exists())
        self.assertFalse(self.lib.directory(self.key).exists())
        self.assertTrue(source.is_file())
        self.assertEqual(export.read_bytes(),b"Always keep this.")

    def test_paths(self):
        for name in ("../Films", "magi2_scenes/test","TM2_Work","/var/log","C:\\tmp", "a//b","a/.."):
            with self.assertRaises(ValueError):
                media.output_dir(self.lib,name)
        for key in ("../","1","A"*32,"1"*31,None):
            with self.assertRaises(ValueError):
                self.lib.directory(key)

    def test_restart_after_native_save(self):
        home = self.lib.native(self.key)
        directory = home/"scenes"
        directory.mkdir(parents=True)
        rid = L.uid()
        job = dict(job=rid, film=self.key, scene=self.first, source=None, prompt="Une fleur.",
                   slot=1, after="", prior_ids=[], seconds=5, timed=False)
        take = dict(id="0123456789ab",file="scene_01_take_1",scene=1,take=1,after="",text=job["prompt"],
                    seconds=5,frames=63,fps=12.5,width=192,height=128,seed=2**64-10)
        pending = self.lib.directory(self.key) / "pending.json"
        L.write_json(pending,job)
        for suffix in scenes.MEDIA:
            (directory/(take["file"]+suffix)).write_bytes(b"frames")
        L.write_json(home/"scenes.json", {"takes":[take],"movies":{}})
        reopened = L.Library(self.lib.output)
        self.film = reopened.load(self.key)
        record = L.take(self.film,rid)
        self.assertEqual(record["duration"],5.04)
        self.assertEqual(record["seed_text"],str(take["seed"]))
        self.assertFalse(pending.exists())
        L.write_json(pending,job)
        self.assertEqual(len(L.current(reopened.load(self.key))["takes"]),1)
        self.change("remove",scene=self.first)
        self.assertTrue(reopened.file(self.film,rid).is_file())
        self.change("restore",scene=self.first)
        self.change("select",scene=self.first,take=rid)
        foreign = directory/"scene_01_take_07.mp4"
        foreign.write_bytes(b"foreign")
        with self.assertRaises(ValueError):
            self.change("delete",confirm=self.film["name"])
        foreign.unlink()
        self.change("delete",confirm=self.film["name"])
        self.assertFalse(home.exists())


class Updater(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name).resolve()
        self.root = self.base / "Cinéma" / "ComfyUI" / "custom_nodes" / up.PACK
        self.root.mkdir(parents=True)
        self.files = {"src/nodes.py":b'NODE = "TFTC_MAGI2_Director"\n',"__init__.py":b"# test\n",
                      "web/extension.js":b"// original\n", up.MANIFEST:b""}
        self.pack("1.0.0")
        up.write_set(self.root,self.files)

    def pack(self, version):
        self.files[up.MANIFEST] = json.dumps(dict(name=up.PACK, version=version, node_ids=up.NODE_IDS,
                                                  managed=list(self.files))).encode()
        raw = io.BytesIO()
        with zipfile.ZipFile(raw,"w") as archive:
            for path,data in self.files.items():
                archive.writestr(up.PACK + "/" + path,data)
        return raw.getvalue()

    def test_discovery_updates_and_rollback(self):
        with patch.dict(os.environ, {"LOCALAPPDATA":str(self.base), "XDG_CONFIG_HOME":str(self.base)}):
            install.remember(self.root)
            self.assertIn(self.root, up.candidates(up.locations()))
        self.assertEqual(up.choose(str(self.root.parents[1])),self.root)
        note = self.root/"user.json"
        note.write_bytes(b"saved locally")
        self.files["web/extension.js"]=b"// new\n"
        self.files["src/new.py"]=b"# added"
        raw=self.pack("1.1.0")
        with self.assertRaises(ValueError):
            up.apply(self.root,raw,"1.1.0","sha256:"+"0"*64)
        up.apply(self.root,raw,"1.1.0","sha256:"+hashlib.sha256(raw).hexdigest())
        self.assertEqual(up.installed(self.root)["version"],"1.1.0")
        backup = (self.root/up.BACKUP).read_bytes()
        up.apply(self.root,backup,"1.0.0")
        self.assertEqual(up.installed(self.root)["version"],"1.0.0")
        self.assertFalse((self.root/"src/new.py").exists())
        self.assertEqual(note.read_bytes(),b"saved locally")

    def test_wrong_archive(self):
        self.files["src/nodes.py"] = b'NODE = "Other"\n'
        with self.assertRaises(ValueError):
            up.read_zip(self.pack("1.1.0"))
        for path in ["../path", "src/../file.py", "docs/user.env", "custom_nodes/a.py","/tmp/work.py"]:
            self.assertFalse(up.managed(path))

    def test_interrupted_update(self):
        self.files["web/new.js"]=b"new"
        up.atomic(self.root/up.PENDING,up.snapshot(self.root,up.installed(self.root),{"web/new.js":b"new"}))
        up.atomic(self.root/"web/new.js",b"new")
        up.atomic(self.root/"web/extension.js",b"broken")
        with contextlib.redirect_stdout(io.StringIO()):
            up.recover(self.root)
        self.assertFalse((self.root/"web/new.js").exists())
        self.assertEqual((self.root/"web/extension.js").read_bytes(),b"// original\n")
