"""Normalize fuzzy LLM category names to valid enum values."""
from __future__ import annotations

import difflib

from ..scenario.domain import CATEGORY_ALIASES, SCENARIO_CATEGORIES

# The canonical category taxonomy and its fuzzy aliases are domain-tunable and live
# in scenario/domain.py (the single fill-slot for both scenario packages).
VALID_CATEGORIES = list(SCENARIO_CATEGORIES)

_VALID_LOWER = [v.lower() for v in VALID_CATEGORIES]


def normalize_categories(raw_categories: list) -> list[str]:
    """Normalize LLM category names to valid enum values."""
    if not raw_categories:
        return []

    normalized: set[str] = set()

    for raw in raw_categories:
        if not isinstance(raw, str) or not raw.strip():
            continue

        parts = _split_compound(raw.strip())

        for part in parts:
            matched = _match_single(part.strip())
            if matched:
                normalized.add(matched)

    return list(normalized)


def _split_compound(text: str) -> list[str]:
    """Split compound category strings like 'Landing Gear and Hydraulics'."""
    for sep in [" and ", " & ", ",", ";", "/"]:
        if sep in text:
            return [p.strip() for p in text.split(sep) if p.strip()]
    return [text]


def _match_single(part: str) -> str | None:
    """Match a single category name to a valid enum value."""
    part_lower = part.lower()

    # Direct match
    for i, valid_lower in enumerate(_VALID_LOWER):
        if part_lower == valid_lower:
            return VALID_CATEGORIES[i]

    # Alias lookup
    if part_lower in CATEGORY_ALIASES:
        return CATEGORY_ALIASES[part_lower]

    # Fuzzy match
    matches = difflib.get_close_matches(part_lower, _VALID_LOWER, n=1, cutoff=0.6)
    if matches:
        idx = _VALID_LOWER.index(matches[0])
        return VALID_CATEGORIES[idx]

    return None
