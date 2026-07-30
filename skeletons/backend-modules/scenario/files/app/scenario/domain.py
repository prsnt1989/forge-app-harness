"""Domain context and tunable taxonomy for the scenario pipeline (FILL-SLOT).

This is the single place the builder agent tunes the scenario module to a domain.
It backs BOTH packages: the quantitative engine (app/scenario) and the LLM
pipeline (app/scenario_llm).

The builder agent refines:
  - DOMAIN_CONTEXT: a one-line description of the organization, used in every
    agent's system prompt so the analysis speaks the domain's language.
  - DOMAIN_PROFILE: a richer framing block (business units, product lines,
    programs, key suppliers, sites, and the terminology analysts should use).
  - SCENARIO_CATEGORIES / CATEGORY_ALIASES: the product/material category
    taxonomy the engine reasons over.

Keep all of this to RAW domain context — never precomputed analysis or canned
findings. The pipeline generates all scenario analysis at runtime from live data.

Beyond this file, the deterministic calculators (demand_analyzer,
inventory_simulator, supply_evaluator, production_checker, kpi_projector) and the
LLM planner's scenario_type taxonomy are domain logic the builder also tunes per
domain. Defaults below are intentionally generic so the pipeline works before
refinement.
"""
from __future__ import annotations

# A short noun phrase completing "You are a supply chain analyst for {DOMAIN_CONTEXT}".
DOMAIN_CONTEXT: str = "the organization"

# Optional richer framing appended to the analyst / LLM system prompts. The builder
# agent fills this with the organization's business units, product lines, programs,
# key suppliers, sites, and the terminology / framing analysts should use.
DOMAIN_PROFILE: str = (
    "Reference the organization's actual business units, product lines, programs, "
    "suppliers, and sites by name when they appear in the scenario data, and frame "
    "findings in the organization's own supply-chain terminology."
)

# The product/material category taxonomy the scenario engine reasons over. The builder
# agent tunes this to the domain (e.g. aerospace part families, CPG SKUs, pharma lines).
SCENARIO_CATEGORIES: list[str] = ["Category A", "Category B", "Category C"]

# Optional fuzzy aliases mapping loose category names the LLM might emit to a canonical
# SCENARIO_CATEGORIES value (or None to ignore that alias). Builder fills per domain.
# Default is empty — the normalizer still does exact + fuzzy matching against
# SCENARIO_CATEGORIES without any aliases.
CATEGORY_ALIASES: dict[str, str | None] = {}
