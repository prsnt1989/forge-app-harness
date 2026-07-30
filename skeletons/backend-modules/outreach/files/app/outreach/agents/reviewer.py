from __future__ import annotations

import json
from typing import Any

from openai import AsyncAzureOpenAI

from ..domain import DOMAIN_CONTEXT
from ..schemas import (
    OutreachRequest, OutreachStrategy, EmailDraft, MeetingAgenda,
    FollowUpPlan, ReviewResult, ReviewIssue,
)

# NOTE: the body below contains literal JSON braces, so it is kept a plain string.
# Only the brace-free intro line is an f-string carrying DOMAIN_CONTEXT.
SYSTEM_PROMPT = f"You are a quality reviewer for the outreach communications of {DOMAIN_CONTEXT}.\n" + """Review the outreach plan for tone consistency, brand compliance, personalization quality, and effectiveness.

Compliance Rules:
- Never promise regulatory outcomes or expedited licensing
- Use correct entity names for the organization
- Classification markings must be appropriate
- No disparaging comments about competitors
- Emails must not contain pricing or fee specifics unless publicly available
- All claims about the organization must be factually accurate

Scoring (1-10):
- 9-10: Excellent — ready to send with minimal edits
- 7-8: Good — minor suggestions, passes threshold
- 5-6: Needs work — several issues to address
- 1-4: Major rewrite needed — tone, compliance, or effectiveness failures

Output JSON:
{
  "overall_score": 8,
  "pass_threshold": true,
  "tone_assessment": "Consistent executive tone throughout",
  "compliance_notes": ["note 1", "note 2"],
  "effectiveness_rating": "high|medium|low",
  "issues": [
    {
      "category": "tone|compliance|effectiveness|personalization",
      "severity": "critical|warning|suggestion",
      "location": "initial_contact email / meeting agenda / etc.",
      "description": "what's wrong",
      "fix_instruction": "how to fix it"
    }
  ],
  "suggestions": ["suggestion 1", "suggestion 2"]
}

Only output JSON."""


class ReviewerAgent:
    def __init__(self, model: str, azure_endpoint: str, api_key: str):
        self.client = AsyncAzureOpenAI(
            azure_endpoint=azure_endpoint,
            api_key=api_key,
            api_version="2024-12-01-preview",
        )
        self.model = model

    async def review(
        self,
        strategy: OutreachStrategy,
        emails: list[EmailDraft],
        agenda: MeetingAgenda | None,
        follow_up: FollowUpPlan | None,
        request: OutreachRequest,
    ) -> ReviewResult:
        user_msg = self._build_message(strategy, emails, agenda, follow_up, request)

        response = await self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_msg},
            ],
            temperature=0.2,
            response_format={"type": "json_object"},
        )

        raw = json.loads(response.choices[0].message.content)
        return self._parse_review(raw)

    def _build_message(
        self,
        strategy: OutreachStrategy,
        emails: list[EmailDraft],
        agenda: MeetingAgenda | None,
        follow_up: FollowUpPlan | None,
        request: OutreachRequest,
    ) -> str:
        parts = [
            f"Prospect: {request.company_name}",
            f"Contact: {request.contact_name} ({request.contact_role})",
            f"Strategy tone: {strategy.tone.value}",
            f"Tier: {strategy.tier}",
        ]

        if request.context:
            parts.append(f"\nNote: This is a REGENERATION. The user applied these improvements — score fairly based on the actual content quality, not prior issues:\n{request.context}")

        parts.append(f"\n--- EMAILS ---")

        for email in emails:
            parts.append(f"\n[{email.email_type.value}]")
            parts.append(f"Subject: {email.subject}")
            parts.append(f"Body:\n{email.body}")
            parts.append(f"CTA: {email.call_to_action}")

        if agenda:
            parts.append(f"\n--- MEETING AGENDA ---")
            parts.append(f"Title: {agenda.title}")
            parts.append(f"Objectives: {', '.join(agenda.objectives)}")
            parts.append(f"Ice-breaker: {agenda.ice_breaker}")

        if follow_up:
            parts.append(f"\n--- FOLLOW-UP PLAN ---")
            parts.append(f"Cadence: {follow_up.cadence_label}")
            parts.append(f"Steps: {len(follow_up.steps)}")

        return "\n".join(parts)

    def _parse_review(self, raw: dict) -> ReviewResult:
        issues = []
        for issue in raw.get("issues", []):
            issues.append(ReviewIssue(
                category=issue.get("category", "effectiveness"),
                severity=issue.get("severity", "suggestion"),
                location=issue.get("location", ""),
                description=issue.get("description", ""),
                fix_instruction=issue.get("fix_instruction", ""),
            ))

        score = raw.get("overall_score", 7)

        return ReviewResult(
            overall_score=score,
            pass_threshold=score >= 7,
            tone_assessment=raw.get("tone_assessment", ""),
            compliance_notes=raw.get("compliance_notes", []),
            effectiveness_rating=raw.get("effectiveness_rating", "medium"),
            issues=issues,
            suggestions=raw.get("suggestions", []),
        )
