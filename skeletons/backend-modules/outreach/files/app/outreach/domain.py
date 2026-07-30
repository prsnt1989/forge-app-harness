"""Domain context for the outreach pipeline (FILL-SLOT).

The builder agent refines DOMAIN_CONTEXT with a one-line description of the
organization on whose behalf the outreach is sent, so strategist / copywriter /
agenda-builder / reviewer prompts speak the domain's language (e.g. "ACME Capital,
a private-markets investment firm" or "Northwind Health, a regional hospital
network"). Keep it to raw context — NOT canned email copy, value propositions, or
precomputed strategy. The pipeline generates all outreach content at runtime.

Default is intentionally generic so the pipeline works before refinement.
"""
from __future__ import annotations

# A short noun phrase completing "You are a ... strategist for {DOMAIN_CONTEXT}".
DOMAIN_CONTEXT: str = "the organization"
