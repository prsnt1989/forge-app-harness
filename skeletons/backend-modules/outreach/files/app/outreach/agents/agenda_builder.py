from __future__ import annotations

import json
from typing import Any

from openai import AsyncAzureOpenAI

from ..domain import DOMAIN_CONTEXT
from ..schemas import OutreachRequest, OutreachStrategy, MeetingAgenda, TalkingPoint

# NOTE: the body below contains literal JSON braces, so it is kept a plain string.
# Only the brace-free intro line is an f-string carrying DOMAIN_CONTEXT.
SYSTEM_PROMPT = f"You are a meeting preparation specialist for {DOMAIN_CONTEXT}.\n" + """Create a structured meeting agenda that positions the organization's value to the prospect.

Rules:
- Duration: 30-60 minutes depending on engagement stage
- Include 3-5 talking points, each with an angle specific to the organization
- Suggest an ice-breaker based on recent news about the prospect
- List materials the organization should prepare (fact sheets, case studies, etc.)
- Suggest appropriate attendees from both sides
- Include pre-meeting actions (research, prep materials, etc.)

Output JSON:
{
  "title": "Meeting title",
  "duration_minutes": 45,
  "objectives": ["objective 1", "objective 2"],
  "talking_points": [
    {
      "topic": "topic name",
      "context": "background context",
      "suggested_question": "question to ask",
      "org_angle": "how the organization addresses this"
    }
  ],
  "materials_to_prepare": ["material 1", "material 2"],
  "attendees_suggested": ["role 1 (Organization)", "role 2 (Prospect)"],
  "pre_meeting_actions": ["action 1", "action 2"],
  "ice_breaker": "opening conversation topic"
}

Only output JSON."""


class AgendaBuilderAgent:
    def __init__(self, model: str, azure_endpoint: str, api_key: str):
        self.client = AsyncAzureOpenAI(
            azure_endpoint=azure_endpoint,
            api_key=api_key,
            api_version="2024-12-01-preview",
        )
        self.model = model

    async def build(self, request: OutreachRequest, strategy: OutreachStrategy, data_context: dict[str, Any]) -> MeetingAgenda:
        user_msg = self._build_message(request, strategy, data_context)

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
        return self._parse_agenda(raw)

    def _build_message(self, request: OutreachRequest, strategy: OutreachStrategy, data_context: dict[str, Any]) -> str:
        parts = [
            f"Prospect: {request.company_name}",
            f"Contact: {request.contact_name} ({request.contact_role})",
            f"Engagement Stage: {strategy.engagement_stage}",
            f"Tier: {strategy.tier}",
            f"Tone: {strategy.tone.value}",
            f"Key Angles: {', '.join(strategy.key_angles)}",
            f"Value Propositions: {', '.join(strategy.value_propositions)}",
        ]

        if request.context:
            parts.append(f"\nIMPORTANT — User feedback from prior attempt (address these issues in the agenda):\n{request.context}")

        company = data_context.get("company")
        if company:
            parts.append(f"\nCompany: {company.name}, {company.sector}")
            parts.append(f"Description: {company.description}")

        news = data_context.get("news", [])
        if news:
            parts.append(f"\nRecent news (for ice-breaker):")
            for n in news[:3]:
                parts.append(f"  - {n.title}")

        return "\n".join(parts)

    def _parse_agenda(self, raw: dict) -> MeetingAgenda:
        talking_points = []
        for tp in raw.get("talking_points", []):
            talking_points.append(TalkingPoint(
                topic=tp.get("topic", ""),
                context=tp.get("context", ""),
                suggested_question=tp.get("suggested_question", ""),
                org_angle=tp.get("org_angle", ""),
            ))

        return MeetingAgenda(
            title=raw.get("title", "Introductory Meeting"),
            duration_minutes=raw.get("duration_minutes", 45),
            objectives=raw.get("objectives", []),
            talking_points=talking_points,
            materials_to_prepare=raw.get("materials_to_prepare", []),
            attendees_suggested=raw.get("attendees_suggested", []),
            pre_meeting_actions=raw.get("pre_meeting_actions", []),
            ice_breaker=raw.get("ice_breaker", ""),
        )
