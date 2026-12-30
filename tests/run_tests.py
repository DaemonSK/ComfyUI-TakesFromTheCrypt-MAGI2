"""Run portable tests without importing ComfyUI, loading models or contacting services."""
import argparse
from pathlib import Path
import sys
import unittest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--group", action="append", choices=("nodes", "frontend", "all"))
    parser.add_argument("--final", action="store_true")
    args = parser.parse_args()
    tests = Path(__file__).resolve().parent
    sys.path.insert(0, str(tests.parent))
    sys.dont_write_bytecode = True
    if args.group == ["frontend"] and not args.final:
        print("Run node --test tests/test_ui.mjs")
        return 0
    suite = unittest.defaultTestLoader.discover(str(tests), "test_*.py")
    return 0 if unittest.TextTestRunner(verbosity=2).run(suite).wasSuccessful() else 1


if __name__ == "__main__":
    raise SystemExit(main())
