"""Domain context for the reportgen pipeline (FILL-SLOT).

The builder agent refines these constants so report prompts, authorship, and
footers speak the domain's language. Keep them to raw context — NOT precomputed
analysis or canned report text. The pipeline generates all narrative content at
runtime from live data.

Defaults are intentionally generic so the pipeline works before refinement.
"""
from __future__ import annotations

# A short noun phrase completing "You are a ... analyst/planner for {DOMAIN_CONTEXT}".
# e.g. "a Canadian aerospace landing-gear manufacturer" or "a hospital IT service desk".
DOMAIN_CONTEXT: str = "the organization"

# Name credited as the author of generated documents / spreadsheets.
REPORT_AUTHOR: str = "the organization"

# Footer text stamped on generated documents.
REPORT_FOOTER: str = "the organization — Internal Confidential"
