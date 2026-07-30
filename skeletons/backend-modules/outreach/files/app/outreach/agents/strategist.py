from __future__ import annotations

import json
from typing import Any

from openai import AsyncAzureOpenAI

from ..domain import DOMAIN_CONTEXT
from ..schemas import OutreachRequest, OutreachStrategy, ChannelRecommendation, OutreachChannel, OutreachTone

# NOTE: the body below contains literal JSON braces, so it is kept a plain string.
# Only the brace-free intro line is an f-string carrying DOMAIN_CONTEXT.
SYSTEM_PROMPT = f"You are a business development strategist for {DOMAIN_CONTEXT}.\n" + """Given a prospect profile, CRM data, recent news, and competitive context, recommend an engagement strategy.

Your output determines the tone, channel priority, timing, and key angles for outreach.

Rules:
- Tier 1 prospects (score >= 85): recommend executive tone, multi-channel, aggressive timing
- Tier 2 prospects (score 70-84): consultative tone, email-first, moderate timing
- Tier 3 prospects (score < 70): formal tone, email only, patient timing
- Always reference specific news or events to justify timing
- Include 3-5 key angles that connect prospect's business to the organization's value
- Identify 2-4 value propositions specific to the organization and relevant to this prospect
- Note competitive risks (rival approaches)

Output JSON:
{
  "prospect_summary": "2-3 sentence summary of the prospect and their relevance to the organization",
  "engagement_stage": "current stage from CRM",
  "tier": "Tier 1|Tier 2|Tier 3",
  "tone": "formal|consultative|executive|technical|warm_intro",
  "key_angles": ["angle1", "angle2", ...],
  "value_propositions": ["vp1", "vp2", ...],
  "channels": [
    {"channel": "email|phone|in_person|linkedin|event|referral", "priority": 1, "rationale": "...", "timing": "..."}
  ],
  "timing_rationale": "why now is the right time",
  "risk_factors": ["risk1", "risk2"],
  "competitor_context": "what competitors are doing with this prospect"
}

Only output JSON."""


class StrategistAgent:
    def __init__(self, model: str, azure_endpoint: str, api_key: str):
        self.client = AsyncAzureOpenAI(
            azure_endpoint=azure_endpoint,
            api_key=api_key,
            api_version="2024-12-01-preview",
        )
        self.model = model

    async def strategize(self, request: OutreachRequest, data_context: dict[str, Any]) -> OutreachStrategy:
        user_msg = self._build_user_message(request, data_context)

        response = await self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_msg},
            ],
            temperature=0.4,
            response_format={"type": "json_object"},
        )

        raw = json.loads(response.choices[0].message.content)
        return self._parse_strategy(raw)

    def _build_user_message(self, request: OutreachRequest, data_context: dict[str, Any]) -> str:
        parts = [f"Prospect: {request.company_name}"]
        if request.contact_name:
            parts.append(f"Contact: {request.contact_name} ({request.contact_role})")
        if request.context:
            parts.append(f"\nIMPORTANT — User feedback from prior attempt (address these issues):\n{request.context}")

        if data_context.get("source") == "web_discovery":
            parts.append(
                "\nDATA SOURCE — WEB RESEARCH (NOT INTERNAL CRM): This prospect is not yet "
                "in our CRM; the profile below was gathered from live web research. Do NOT "
                "assert prior relationship, CRM stage, or internal engagement history. Frame "
                "the outreach as a first-touch introduction and keep company-specific claims "
                "to what a public profile would support."
            )

        company = data_context.get("company")
        if company:
            parts.append(f"\nCompany Profile:")
            parts.append(f"  Sector: {company.sector} / {company.sub_sector}")
            parts.append(f"  HQ: {company.hq}")
            parts.append(f"  Revenue: {company.revenue}")
            parts.append(f"  Employees: {company.employees}")
            parts.append(f"  Engagement Status: {company.engagement_status}")
            parts.append(f"  Relevance Score: {company.relevance_score}/100")
            parts.append(f"  Tier: {company.tier}")
            parts.append(f"  Description: {company.description}")

        crm = data_context.get("crm_record")
        if crm and not crm.get("error"):
            parts.append(f"\nCRM Record:")
            parts.append(f"  SF Stage: {crm.get('sf_stage')}")
            parts.append(f"  Owner: {crm.get('sf_owner')}")
            parts.append(f"  Last Contact: {crm.get('last_contact')}")

        score = data_context.get("prospect_score")
        if score and not score.get("error"):
            dims = score.get("dimensions", {})
            parts.append(f"\nProspect Score: {score.get('overall_score')}")
            parts.append(f"  Strategic Fit: {dims.get('strategic_fit')}")
            parts.append(f"  Growth: {dims.get('growth_trajectory')}")
            parts.append(f"  Regulatory Readiness: {dims.get('regulatory_readiness')}")
            parts.append(f"  Relationship Strength: {dims.get('relationship_strength')}")

        news = data_context.get("news", [])
        if news:
            parts.append(f"\nRecent News ({len(news)} articles):")
            for n in news[:5]:
                parts.append(f"  - [{n.sentiment}] {n.title} ({n.source}, {n.date})")

        competitive = data_context.get("competitive")
        if competitive:
            parts.append(f"\nCompetitive Context: competitive benchmarking data available")

        return "\n".join(parts)

    def _parse_strategy(self, raw: dict) -> OutreachStrategy:
        channels = []
        for ch in raw.get("channels", []):
            try:
                channels.append(ChannelRecommendation(
                    channel=OutreachChannel(ch["channel"]),
                    priority=ch.get("priority", 1),
                    rationale=ch.get("rationale", ""),
                    timing=ch.get("timing", ""),
                ))
            except (ValueError, KeyError):
                continue

        try:
            tone = OutreachTone(raw.get("tone", "formal"))
        except ValueError:
            tone = OutreachTone.FORMAL

        return OutreachStrategy(
            prospect_summary=raw.get("prospect_summary", ""),
            engagement_stage=raw.get("engagement_stage", "Unknown"),
            tier=raw.get("tier", "Tier 3"),
            tone=tone,
            key_angles=raw.get("key_angles", []),
            value_propositions=raw.get("value_propositions", []),
            channels=channels,
            timing_rationale=raw.get("timing_rationale", ""),
            risk_factors=raw.get("risk_factors", []),
            competitor_context=raw.get("competitor_context", ""),
        )
