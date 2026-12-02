"""Authored staging settings. The coverage manifest defines the roster (including variants)."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
STAGE = ROOT / "tmp/sculpt-stage"
entries = json.loads(Path(__file__).with_name("character-registry.json").read_text())
REGISTRY = {entry["id"]: entry for entry in entries}
coverage = json.loads((ROOT / "docs/sculpt-20261024/coverage.json").read_text())["rows"]
if len(entries) != len(REGISTRY) or {row["id"]: row["edition"] for row in coverage} != {
    key: entry["edition"] for key, entry in REGISTRY.items()
}:
    raise ValueError("Character registry differs from sculpt coverage")


def select_entries(args):
    ids = {arg[5:] for arg in args if arg.startswith("--id=")}
    packs = {arg[7:] for arg in args if arg.startswith("--pack=")}
    unknown = (ids - REGISTRY.keys()) | (packs - {r["edition"] for r in entries})
    if unknown:
        raise ValueError(f"Unknown sculpt selection: {sorted(unknown)}")
    return [r for r in entries if not (ids or packs) or r["id"] in ids or r["edition"] in packs]
