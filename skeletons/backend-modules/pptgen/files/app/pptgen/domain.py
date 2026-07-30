"""Domain context for the pptgen pipeline (FILL-SLOT).

The builder agent refines DOMAIN_CONTEXT with a one-line description of the
organization and its business units, so the deck prompts speak the domain's
language. Keep it to raw context — NOT precomputed analysis or canned slide text.
The pipeline generates all slide content at runtime from live data.

Default is intentionally generic so the pipeline works before refinement.
"""
from __future__ import annotations

# A short noun phrase completing "You are a ... for {DOMAIN_CONTEXT}".
DOMAIN_CONTEXT: str = "the organization"

# Optional: template guideline overrides. Leave empty to use planner defaults.
# The builder agent may add domain-specific deck templates here.
TEMPLATE_GUIDELINE_OVERRIDES: dict[str, dict] = {}
