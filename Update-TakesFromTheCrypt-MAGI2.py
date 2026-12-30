#!/usr/bin/env python3
"""Update one verified Takes from the Crypt MAGI-2 installation from the latest public GitHub release."""
from __future__ import annotations

import argparse
import ast
import hashlib
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import stat
import sys
import tempfile
import urllib.request
from zipfile import BadZipFile, ZIP_DEFLATED, ZipFile

PACK = "ComfyUI-TakesFromTheCrypt-MAGI2"
REPO = "DaemonSK/" + PACK
NODE_IDS = ["TFTC_MAGI2_Director"]
MANIFEST = "tm2-pack.json"
ZIP = PACK + ".zip"
LIMIT = 16 * 1024 * 1024
PENDING = ".tm2-pending.zip"
BACKUP = ".tm2-rollback.zip"


def fetch(url, limit):
    req = urllib.request.Request(url, headers={"User-Agent": PACK + "-updater", "Accept": "application/vnd.github+json" if url.startswith("https://api.github.com/") else "application/octet-stream"})
    with urllib.request.urlopen(req, timeout=40) as r:
        if not r.url.startswith("https://"):
            raise ValueError("Insecure download redirect")
        data = r.read(limit + 1)
        if len(data) > limit:
            raise ValueError("Download exceeds size limit")
        return data


def version(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", value):
        raise ValueError("Unexpected release version")
    return tuple(map(int, value.split(".")))


def latest():
    record = json.loads(fetch("https://api.github.com/repos/" + REPO + "/releases/latest", 1024 * 1024))
    tag = record["tag_name"]
    if not tag.startswith("v") or record.get("draft") or record.get("prerelease"):
        raise ValueError("Not a stable release")
    version(tag[1:])
    asset = next((a for a in record["assets"] if a["name"] == ZIP), None)
    if not asset or not re.fullmatch(r"sha256:[a-f0-9]{64}", asset.get("digest") or ""):
        raise ValueError("GitHub has no verified release archive. Try again later.")
    url = "https://github.com/" + REPO + "/releases/download/" + tag + "/" + ZIP
    if asset.get("browser_download_url") != url:
        raise ValueError("Unexpected download location")
    return tag[1:], url, asset["digest"]


def managed(name):
    if not isinstance(name, str) or not re.fullmatch(r"[\w .-]+(?:/[\w .-]+)*", name):
        return False
    parts = PurePosixPath(name).parts
    if "/".join(parts) != name or any(x.startswith(".") or x.endswith((".", " ")) for x in parts):
        return False
    if len(parts) == 1:
        return name in {MANIFEST, "__init__.py", "pyproject.toml", "README.md", "LICENSE",
                        "LICENSE-Director-Chat.txt", "Update-TakesFromTheCrypt-MAGI2.py"}
    return (len(parts) == 2 and
            ((parts[0] == "src" and name.endswith(".py")) or
             (parts[0] == "web" and name.endswith((".js",".css"))) or
             (parts[0] == "docs" and name.endswith((".md",".png"))) or
             (parts[0] == "example_workflows" and name.endswith(".json"))))


def identity(manifest, code):
    info = json.loads(manifest)
    if info.get("name") != PACK or info.get("node_ids") != NODE_IDS:
        raise ValueError("Wrong node pack or node IDs")
    version(info.get("version"))
    names = info.get("managed")
    if not isinstance(names, list) or not all(managed(n) for n in names) or len({n.casefold() for n in names}) != len(names):
        raise ValueError("Invalid managed files")
    if not {MANIFEST, "__init__.py", "src/nodes.py", "web/extension.js"}.issubset(names):
        raise ValueError("Incomplete manifest")
    ids = [stmt.value.value for stmt in ast.parse(code).body
           if isinstance(stmt, ast.Assign) and isinstance(stmt.value, ast.Constant)
           and any(getattr(t,"id",None) == "NODE" for t in stmt.targets)]
    if ids != NODE_IDS:
        raise ValueError("Installed director ID differs from release")
    return info


def inside(root, name):
    if name not in (PENDING, BACKUP) and not managed(name):
        raise ValueError("Unmanaged update path")
    path = root.joinpath(*name.split("/"))
    if path.resolve() != path or path.is_symlink() or not path.is_relative_to(root):
        raise ValueError("Refusing to overwrite a linked file")
    return path


def installed(root):
    return identity(inside(root, MANIFEST).read_bytes(), inside(root, "src/nodes.py").read_bytes())


def read_zip(raw, digest=None):
    if digest and "sha256:" + hashlib.sha256(raw).hexdigest() != digest:
        raise ValueError("Release digest mismatch")
    files = {}
    total = 0
    with ZipFile(io.BytesIO(raw)) as z:
        if len(z.infolist()) > 256:
            raise ValueError("Too many files")
        for entry in z.infolist():
            name = entry.filename.removeprefix(PACK + "/")
            total += entry.file_size
            if (not entry.filename.startswith(PACK + "/") or not managed(name) or name in files
                    or stat.S_ISLNK(entry.external_attr >> 16) or total > LIMIT):
                raise ValueError("Unsafe update archive")
            files[name] = z.read(entry)
    info = identity(files[MANIFEST], files["src/nodes.py"])
    if set(info["managed"]) != set(files):
        raise ValueError("Release manifest does not match contents")
    return info, files


def candidates(paths):
    found = {}
    for entry in paths:
        for folder in (entry, entry / PACK, entry / "custom_nodes" / PACK, entry / "ComfyUI" / "custom_nodes" / PACK):
            if folder.name.casefold() != PACK.casefold():
                continue
            try:
                root = folder.resolve(strict=True)
                if inside(root, PENDING).is_file():
                    read_zip(inside(root, PENDING).read_bytes())
                else:
                    installed(root)
                found[os.path.normcase(str(root))] = root
            except (OSError, KeyError, ValueError, SyntaxError, BadZipFile, RuntimeError, TypeError):
                continue
    return list(found.values())


def locations():
    yield Path(__file__).absolute().parent
    yield Path.cwd()
    if os.getenv("COMFYUI_ROOT"):
        yield Path(os.environ["COMFYUI_ROOT"])
    base = os.environ.get("LOCALAPPDATA") if os.name == "nt" else os.environ.get("XDG_CONFIG_HOME")
    registry = (Path(base) if base else Path.home() / ".config") / "TakesFromTheCryptMAGI2" / "locations"
    for record in registry.glob("*.txt"):
        try:
            if record.stat().st_size < 4096:
                yield Path(record.read_text(encoding="utf-8").strip())
        except (OSError, UnicodeError):
            continue
    for name in ("", "Documents", "Desktop", "ComfyUI_windows_portable"):
        yield Path.home() / name


def choose(target=None, unattended=False):
    found = candidates([Path(target).expanduser()] if target else locations())
    if len(found) == 1:
        return found[0]
    if target or unattended or not sys.stdin.isatty():
        raise ValueError("Expected one verified installation. Pass --target followed by the pack folder.")
    if found:
        for i, root in enumerate(found, 1):
            print(f"{i}. {root}")
        n = int(input("Enter the installation number: "))
        if not 1 <= n <= len(found):
            raise ValueError("No matching installation")
        return found[n-1]
    return choose(input("Paste the pack or ComfyUI folder: ").strip().strip('"'), True)


def atomic(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=".tm2-", delete=False) as f:
        temp = Path(f.name)
        try:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        except BaseException:
            f.close()
            temp.unlink(missing_ok=True)
            raise
    try:
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def snapshot(root, current, additions=None):
    buf = io.BytesIO()
    with ZipFile(buf, "w", ZIP_DEFLATED) as z:
        for name in current["managed"]:
            path = inside(root, name)
            if path.stat().st_size > LIMIT:
                raise ValueError("Unexpectedly large installed file")
            z.writestr(PACK + "/" + name, path.read_bytes())
        if additions:
            # Keep the transaction inside one atomic file. A hard shutdown may
            # happen after writing new files but before switching the manifest.
            z.comment = json.dumps({k: hashlib.sha256(v).hexdigest() for k,v in additions.items()},
                                   separators=(",", ":")).encode()
    raw = buf.getvalue()
    read_zip(raw)
    return raw


def write_set(root, files, remove=()):
    for name in sorted(files, key=lambda n: n == MANIFEST):
        path = inside(root, name)
        if not path.exists() or path.read_bytes() != files[name]:
            atomic(path, files[name])
    for name in remove:
        inside(root, name).unlink(missing_ok=True)
    if installed(root) != json.loads(files[MANIFEST]) or any(inside(root,k).read_bytes() != v for k,v in files.items()):
        raise OSError("Update verification failed")


def recover(root):
    pending = inside(root, PENDING)
    if pending.exists():
        raw = pending.read_bytes()
        _, previous = read_zip(raw)
        with ZipFile(io.BytesIO(raw)) as z:
            additions = json.loads(z.comment or b"{}")
        if not isinstance(additions, dict) or any(
                not managed(k) or k in previous or not isinstance(d, str)
                or not re.fullmatch("[0-9a-f]{64}", d) for k,d in additions.items()):
            raise ValueError("Invalid pending update record")
        write_set(root, previous)
        for name, digest in additions.items():
            path = inside(root, name)
            if path.is_file() and path.stat().st_size <= LIMIT and hashlib.sha256(path.read_bytes()).hexdigest() == digest:
                path.unlink()
        pending.unlink()
        print("Recovered the previous version after an interrupted update.")


def apply(root, raw, expected, digest=None):
    recover(root)
    info, files = read_zip(raw, digest)
    if info["version"] != expected:
        raise ValueError("Release version mismatch")
    current = installed(root)
    added = set(files) - set(current["managed"])
    removed = set(current["managed"]) - set(files)
    for name in set(files) | removed:
        path = inside(root, name)
        if name in added and path.exists():
            raise ValueError("New file would overwrite a local file: " + name)
    pending = inside(root, PENDING)
    backup = inside(root, BACKUP)
    before = snapshot(root, current, {k: files[k] for k in added})
    atomic(pending, before)
    try:
        write_set(root, files, removed)
        os.replace(pending, backup)
    except BaseException:
        recover(root)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--target", help="Pack directory, custom_nodes, or ComfyUI directory")
    parser.add_argument("--yes", action="store_true", help="Proceed only with a unique, verified installation")
    flags = parser.add_mutually_exclusive_group()
    flags.add_argument("--check", action="store_true", help="Check versions without installing")
    flags.add_argument("--rollback", action="store_true", help="Restore the last local backup, offline")
    args = parser.parse_args()
    root = choose(args.target, args.yes or args.check)
    print("Selected", root)
    if args.check and inside(root, PENDING).exists():
        raise ValueError("Interrupted update. Run without --check to recover.")
    recover(root)
    current = installed(root)["version"]
    if args.rollback:
        raw = inside(root, BACKUP).read_bytes()
        new = read_zip(raw)[0]["version"]
        digest = None
    else:
        new, url, digest = latest()
        if version(current) >= version(new):
            print("Already current or newer.", current)
            return
    print("Installed", current, "→", new)
    if args.check:
        return
    if not args.yes and input("Close ComfyUI before changing this pack. Proceed? [y/N] ").strip().lower() not in ("y","yes"):
        print("Cancelled.")
        return
    if not args.rollback:
        raw = fetch(url, LIMIT)
    apply(root, raw, new, digest)
    print("Installed", new, "· Start ComfyUI and refresh the browser.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, TypeError, KeyError, BadZipFile, SyntaxError, EOFError) as exc:
        sys.exit("Update stopped. " + str(exc))
