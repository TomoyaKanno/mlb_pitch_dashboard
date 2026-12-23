"""Verifies a saved season against its manifest and the data rules."""
from __future__ import annotations

import argparse
import hashlib
import json
from pathlib import Path

from .schema import SCHEMA_VERSION, Snapshot
from .storage import load_snapshot, season_dir
from .validation import SnapshotValidationError, snapshot_coverage, validate_snapshot


def load_checked_snapshot(data_dir: Path, season: int) -> Snapshot:
    """Load a season, or say what is wrong with its files."""
    root = season_dir(data_dir, season)
    manifest_path = root / "manifest.json"
    if not manifest_path.exists():
        raise SnapshotValidationError(f"missing manifest: {manifest_path}")
    try:
        manifest = json.loads(manifest_path.read_text())
    except json.JSONDecodeError as exc:
        raise SnapshotValidationError(f"invalid manifest: {exc}") from exc
    if manifest["schema_version"] != SCHEMA_VERSION:
        raise SnapshotValidationError("manifest has an unsupported schema version")
    if manifest["season"] != season:
        raise SnapshotValidationError("manifest belongs to another season")

    declared = manifest["files"]
    actual = {path.relative_to(root).as_posix() for path in root.rglob("*") if path.is_file()} - {"manifest.json"}
    if set(declared) != actual:
        raise SnapshotValidationError(
            f"manifest file set mismatch; missing={sorted(set(declared) - actual)}, "
            f"unexpected={sorted(actual - set(declared))}"
        )
    for name, expected in declared.items():
        if hashlib.sha256((root / name).read_bytes()).hexdigest() != expected["sha256"]:
            raise SnapshotValidationError(f"SHA-256 mismatch for {name}")

    snapshot = load_snapshot(data_dir, season)
    validate_snapshot(snapshot)
    for key, count in snapshot_coverage(snapshot).items():
        if manifest[key] != count:
            raise SnapshotValidationError(f"manifest {key} is {manifest[key]!r}, but snapshot contains {count}")
    return snapshot


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--season", required=True, type=int)
    parser.add_argument("--data-dir", required=True, type=Path)
    args = parser.parse_args()
    snapshot = load_checked_snapshot(args.data_dir, args.season)
    print(json.dumps({
        "season": args.season, "appearances": len(snapshot.appearances), **snapshot_coverage(snapshot),
    }, indent=2))


if __name__ == "__main__":
    main()
