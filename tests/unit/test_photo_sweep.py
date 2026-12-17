"""ops/photo_sweep.py: orphans are found, receipts are never swept (#268)."""

from __future__ import annotations

import os
import time
from pathlib import Path

from ops.photo_sweep import find_orphans


def _old_file(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b"x")
    old = time.time() - 3 * 86400
    os.utime(path, (old, old))


def test_orphan_photos_are_found_but_receipts_never(tmp_path: Path) -> None:
    _old_file(tmp_path / "2026/12/known.jpg")
    _old_file(tmp_path / "2026/12/orphan.jpg")
    _old_file(tmp_path / "receipts/2026/no-row-yet.pdf")

    orphans = find_orphans(tmp_path, {"2026/12/known.jpg"}, cutoff=time.time() - 3600)

    assert [p.relative_to(tmp_path).as_posix() for p in orphans] == ["2026/12/orphan.jpg"]
