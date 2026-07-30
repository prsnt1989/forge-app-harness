"""Agent Skills (progressive-disclosure, agentskills.io style).

Skills live as ``SKILL.md`` packages under ``backend/skills/``. This module:

- builds a :class:`SkillsProvider` that can be attached to MAF agents so the model
  can ``load_skill`` / ``read_skill_resource`` on demand (progressive disclosure);
- exposes :func:`list_advertised_skills` — the L1 metadata (name, description,
  phase) for the UI skills panel, read directly from the frontmatter;
- exposes :func:`skill_body_for_phase` — injects a skill's body into a specialist's
  system prompt when specialists use direct JSON-mode calls (not tool-calling).
"""
from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

import yaml

from agent_framework import SkillsProvider

logger = logging.getLogger(__name__)

_SKILLS_DIR = Path(__file__).resolve().parent.parent / "skills"


def build_skills_provider() -> SkillsProvider | None:
    """Build a SkillsProvider from the on-disk skill packages, or None if absent."""
    if not _SKILLS_DIR.exists():
        return None
    try:
        return SkillsProvider.from_paths(str(_SKILLS_DIR))
    except Exception as e:  # noqa: BLE001
        logger.warning("Failed to build skills provider: %s", e)
        return None


def _parse_frontmatter(md_path: Path) -> dict[str, Any] | None:
    text = md_path.read_text()
    if not text.startswith("---"):
        return None
    parts = text.split("---", 2)
    if len(parts) < 3:
        return None
    try:
        return yaml.safe_load(parts[1]) or {}
    except yaml.YAMLError:
        return None


def _skill_body(md_path: Path) -> str:
    """Return the markdown body of a SKILL.md (everything after the frontmatter)."""
    text = md_path.read_text()
    if text.startswith("---"):
        parts = text.split("---", 2)
        if len(parts) >= 3:
            return parts[2].strip()
    return text.strip()


def _phases_for(metadata: dict[str, Any]) -> list[str]:
    """Resolve the phase list for a skill (supports `phases: [..]` and legacy `phase`)."""
    phases = metadata.get("phases")
    if isinstance(phases, list) and phases:
        return [str(p) for p in phases]
    phase = metadata.get("phase")
    return [str(phase)] if phase else []


def list_advertised_skills() -> list[dict[str, Any]]:
    """Return L1 skill metadata for the UI: name, description, phase, phases."""
    skills: list[dict[str, Any]] = []
    if not _SKILLS_DIR.exists():
        return skills
    for skill_md in sorted(_SKILLS_DIR.glob("*/SKILL.md")):
        fm = _parse_frontmatter(skill_md)
        if not fm or "name" not in fm:
            continue
        metadata = fm.get("metadata") or {}
        phases = _phases_for(metadata)
        skills.append(
            {
                "name": fm["name"],
                "description": fm.get("description", ""),
                "phase": metadata.get("phase") or (phases[0] if phases else None),
                "phases": phases,
            }
        )
    return skills


# Cache: phase -> skill body (built once from disk).
_phase_body_cache: dict[str, str] | None = None


def skill_body_for_phase(phase: str) -> str | None:
    """Return the SKILL.md body whose phases include `phase`, or None."""
    global _phase_body_cache
    if _phase_body_cache is None:
        cache: dict[str, str] = {}
        if _SKILLS_DIR.exists():
            for skill_md in sorted(_SKILLS_DIR.glob("*/SKILL.md")):
                fm = _parse_frontmatter(skill_md)
                if not fm:
                    continue
                body = _skill_body(skill_md)
                for p in _phases_for(fm.get("metadata") or {}):
                    cache.setdefault(p, body)
        _phase_body_cache = cache
    return _phase_body_cache.get(phase)
