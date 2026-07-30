"""Domain context for the presentation pipeline (FILL-SLOT).

The builder agent refines DOMAIN_CONTEXT with a one-line description of the
organization so the presenter speaks the domain's language when turning
specialist results into an ExecutivePresentation. Keep it to raw context — NOT
precomputed analysis or canned presentation text. The presenter generates all
headline/metric/chart content at runtime from the specialist result.

Default is intentionally generic so the pipeline works before refinement.
"""
from __future__ import annotations

# A short noun phrase completing "... specialist agent output for {DOMAIN_CONTEXT}".
DOMAIN_CONTEXT: str = "the organization"
