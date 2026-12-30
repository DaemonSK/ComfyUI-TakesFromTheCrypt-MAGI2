"""Let the portable updater find this installation after ComfyUI discovers it."""
from __future__ import annotations

import hashlib
import logging
import os
from pathlib import Path
import tempfile


def registry():
    base = os.environ.get("LOCALAPPDATA") if os.name == "nt" else os.environ.get("XDG_CONFIG_HOME")
    return (Path(base) if base else Path.home() / ".config") / "TakesFromTheCryptMAGI2" / "locations"


def remember(root=None):
    """No network or model scans. Each distinct installation gets one short local path record."""
    root = Path(root or Path(__file__).parent.parent)
    if root.name.casefold() != "comfyui-takesfromthecrypt-magi2" or not (root/"tm2-pack.json").is_file():
        return
    try:
        db = registry()
        db.mkdir(parents=True, exist_ok=True)
        path = str(root.absolute())
        key = hashlib.sha256(os.path.normcase(str(root.resolve())).encode("utf-8")).hexdigest()[:20]
        record = db / (key + ".txt")
        if record.is_file() and record.read_text(encoding="utf-8") == path:
            return
        with tempfile.NamedTemporaryFile("w", dir=db, encoding="utf-8", delete=False) as f:
            temp = Path(f.name)
            f.write(path)
        try:
            os.replace(temp, record)
        finally:
            temp.unlink(missing_ok=True)
    except (OSError, ValueError):
        logging.getLogger("TFTC").warning("Updater location could not be recorded. Use --target if needed.")
