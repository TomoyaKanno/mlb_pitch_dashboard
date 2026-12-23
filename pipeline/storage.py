"""Reads and writes one season's files on the data branch."""
from __future__ import annotations

import hashlib
import json
import os
import tempfile
from collections import defaultdict
from collections.abc import Callable, Iterable, Iterator
from pathlib import Path
from typing import Any

from .schema import (
    SCHEMA_VERSION,
    AppearanceRecord,
    FetchStateRecord,
    GameRecord,
    NextGameRecord,
    Record,
    RosterPitcherRecord,
    Snapshot,
)


def season_dir(data_dir: Path, season: int) -> Path:
    return data_dir / "seasons" / str(season)


def _read_months[R: Record](folder: Path, record: type[R]) -> Iterator[R]:
    for path in sorted(folder.glob("*.jsonl")):
        for number, line in enumerate(path.read_text().splitlines(), start=1):
            try:
                yield record.from_dict(json.loads(line))
            except (TypeError, ValueError) as error:
                raise ValueError(f"invalid record in {path}:{number}: {error}") from error


def _read_document[R: Record](path: Path, season: int, rows: str, record: type[R]) -> Iterator[R]:
    payload = json.loads(path.read_text())
    if payload["schema_version"] != SCHEMA_VERSION:
        raise ValueError(f"unsupported schema version in {path}")
    if payload["season"] != season:
        raise ValueError(f"{path} belongs to another season")
    return map(record.from_dict, payload[rows])


def _indexed[K, R](rows: Iterable[R], key: Callable[[R], K], label: str) -> dict[K, R]:
    result: dict[K, R] = {}
    for row in rows:
        if key(row) in result:
            raise ValueError(f"duplicate {label} {key(row)}")
        result[key(row)] = row
    return result


def load_snapshot(data_dir: Path, season: int) -> Snapshot:
    """One season as saved, or an empty one that has never been refreshed."""
    root = season_dir(data_dir, season)
    if not root.exists():
        return Snapshot(season=season)
    return Snapshot(
        season=season,
        games=_indexed(_read_months(root / "games", GameRecord), lambda row: row.game_pk, "game"),
        appearances=_indexed(
            _read_months(root / "appearances", AppearanceRecord), lambda row: row.key, "appearance",
        ),
        fetch_state=_indexed(
            _read_document(root / "fetch-state.json", season, "games", FetchStateRecord),
            lambda row: row.game_pk, "fetch state",
        ),
        next_games=_indexed(
            _read_document(root / "next-games.json", season, "games", NextGameRecord),
            lambda row: row.team_id, "next game for team",
        ),
        roster_pitchers=_indexed(
            _read_document(root / "roster-pitchers.json", season, "pitchers", RosterPitcherRecord),
            lambda row: row.key, "roster pitcher",
        ),
    )


def _months[R: (GameRecord, AppearanceRecord)](
    folder: str, rows: Iterable[R], order: Callable[[R], tuple[Any, ...]],
) -> dict[str, str]:
    """One JSON Lines file for each month, so a refresh rewrites only recent ones."""
    months: dict[str, list[str]] = defaultdict(list)
    for row in sorted(rows, key=order):
        months[row.game_date[:7]].append(json.dumps(row.to_dict(), sort_keys=True, separators=(",", ":")) + "\n")
    return {f"{folder}/{month}.jsonl": "".join(lines) for month, lines in months.items()}


def _document[R: Record](season: int, name: str, rows: Iterable[R], order: Callable[[R], Any]) -> str:
    return _pretty({
        "schema_version": SCHEMA_VERSION,
        "season": season,
        name: [row.to_dict() for row in sorted(rows, key=order)],
    })


def _pretty(payload: dict[str, Any]) -> str:
    return json.dumps(payload, indent=2, sort_keys=True) + "\n"


def _atomic_write(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile("w", dir=path.parent, delete=False) as handle:
        handle.write(content)
    os.replace(handle.name, path)


def write_snapshot(snapshot: Snapshot, refresh: dict[str, Any], data_dir: Path) -> None:
    """Save a season and a manifest that records the refresh and every file's hash."""
    root, season = season_dir(data_dir, snapshot.season), snapshot.season
    files = {
        **_months("games", snapshot.games.values(), lambda row: (row.game_date, row.game_pk)),
        **_months(
            "appearances", snapshot.appearances.values(),
            lambda row: (row.game_date, row.game_pk, row.team_id, row.appearance_order),
        ),
        "fetch-state.json": _document(season, "games", snapshot.fetch_state.values(), lambda row: row.game_pk),
        "next-games.json": _document(season, "games", snapshot.next_games.values(), lambda row: row.team_name),
        # Depth-chart order, then everyone else by name.
        "roster-pitchers.json": _document(
            season, "pitchers", snapshot.roster_pitchers.values(),
            lambda row: (row.team_name, row.depth_order is None, row.depth_order or 0, row.pitcher_name),
        ),
    }
    for old_path in root.glob("*/*.jsonl"):
        if old_path.relative_to(root).as_posix() not in files:
            old_path.unlink()
    for name, content in files.items():
        _atomic_write(root / name, content)
    _atomic_write(root / "manifest.json", _pretty({
        "schema_version": SCHEMA_VERSION,
        "season": season,
        **refresh,
        "files": {
            name: {"bytes": len(content.encode()), "sha256": hashlib.sha256(content.encode()).hexdigest()}
            for name, content in files.items()
        },
    }))
