"""No two frontend modules whose names differ only in case (0.12.0).

CI and the box are Linux, where `Festive.tsx` and `festive.ts` are two files.
On Windows they are one: `import './Festive'` found `festive.ts` and the build
broke on the dev PC (fixed by renaming to `Snowfall.tsx`). This test sees the
clash on any OS. Stylesheets don't count: they're imported with their `.css`.
"""

from __future__ import annotations

from collections import defaultdict
from pathlib import Path

SRC = Path(__file__).resolve().parents[2] / "frontend" / "src"
MODULE_SUFFIXES = {".ts", ".tsx", ".js", ".jsx"}


def test_no_module_names_that_differ_only_in_case() -> None:
    by_name: dict[str, list[str]] = defaultdict(list)
    for path in SRC.rglob("*"):
        if path.is_file() and path.suffix in MODULE_SUFFIXES:
            stem = path.relative_to(SRC).with_suffix("").as_posix()
            by_name[stem.lower()].append(path.relative_to(SRC).as_posix())
    clashes = {k: v for k, v in by_name.items() if len(v) > 1}
    assert not clashes, f"Rename one of each: {clashes}"
