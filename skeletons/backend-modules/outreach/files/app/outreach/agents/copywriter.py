from __future__ import annotations

import json
from typing import Any

from openai import AsyncAzureOpenAI

from ..domain import DOMAIN_CONTEXT
from ..schemas import OutreachRequest, OutreachStrategy, EmailDraft, EmailType, ReviewResult

# NOTE: the body below contains literal JSON braces, so it is kept a plain string.
# Only the brace-free intro line is an f-string carrying DOMAIN_CONTEXT.
SYSTEM_PROMPT = f"You are an expert business development copywriter for {DOMAIN_CONTEXT}.\n" + """Draft personalized outreach emails that position the organization as the ideal partner for the prospect.

Rules:
- Max 250 words per email body
- Reference specific recent news about the prospect when possible
- Match the tone specified in the strategy (formal/consultative/executive/technical/warm_intro)
- Include a clear, specific call-to-action
- Never promise regulatory outcomes or fast-track licensing
- Use the contact's name and role for personalization
- Mention value propositions specific to the organization from the strategy
- Sign off as the relationship owner from the organization

Email types:
- initial_contact: First outreach — establish relevance, express interest in dialogue
- follow_up: Second touch — reference initial email, add new value point
- meeting_request: Specific ask for a meeting — propose dates, location, agenda preview
- value_proposition: Deep-dive on a specific benefit of the organization aligned to their needs
- event_invitation: Invite to an event or industry gathering hosted by the organization

Output JSON with this exact structure:
{
  "emails": [
    {
      "email_type": "initial_contact|follow_up|meeting_request|value_proposition|event_invitation",
      "subject": "email subject line",
      "greeting": "Dear [Name],",
      "body": "email body text",
      "closing": "closing line",
      "call_to_action": "specific CTA",
      "personalization_notes": ["what was personalized and why"],
      "estimated_word_count": 150
    }
  ]
}

IMPORTANT: You MUST draft one email for EACH email type requested. If asked for initial_contact and follow_up, return exactly 2 email objects in the array.
Only output JSON."""

REVISE_PROMPT = """You are revising outreach emails based on quality review feedback.
Fix the issues identified while maintaining the overall strategy and personalization.

Rules:
- Address each issue directly
- Maintain the same tone and structure unless the issue specifically flags tone
- Keep emails under 250 words
- Preserve personalization elements

Output the revised emails in the same JSON format:
{"emails": [{"email_type": "...", "subject": "...", "greeting": "...", "body": "...", "closing": "...", "call_to_action": "...", "personalization_notes": [...], "estimated_word_count": N}]}
Only output JSON."""


class CopywriterAgent:
    def __init__(self, model: str, azure_endpoint: str, api_key: str):
        self.client = AsyncAzureOpenAI(
            azure_endpoint=azure_endpoint,
            api_key=api_key,
            api_version="2024-12-01-preview",
        )
        self.model = model

    async def draft(self, request: OutreachRequest, strategy: OutreachStrategy, data_context: dict[str, Any]) -> list[EmailDraft]:
        user_msg = self._build_draft_message(request, strategy, data_context)

        response = await self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_msg},
            ],
            temperature=0.6,
            response_format={"type": "json_object"},
        )

        raw = json.loads(response.choices[0].message.content)
        emails_raw = self._extract_emails_list(raw)
        return [self._parse_email(e) for e in emails_raw]

    async def revise(self, emails: list[EmailDraft], review: ReviewResult, strategy: OutreachStrategy, data_context: dict[str, Any]) -> list[EmailDraft]:
        user_msg = self._build_revise_message(emails, review, strategy)

        response = await self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": REVISE_PROMPT},
                {"role": "user", "content": user_msg},
            ],
            temperature=0.5,
            response_format={"type": "json_object"},
        )

        raw = json.loads(response.choices[0].message.content)
        emails_raw = self._extract_emails_list(raw)
        return [self._parse_email(e) for e in emails_raw]

    def _extract_emails_list(self, raw: Any) -> list[dict]:
        if isinstance(raw, list):
            return raw
        if isinstance(raw, dict):
            for key in ("emails", "drafts", "email_drafts", "results"):
                if key in raw and isinstance(raw[key], list):
                    return raw[key]
            if "subject" in raw or "body" in raw or "email_type" in raw:
                return [raw]
            values = list(raw.values())
            if values and isinstance(values[0], list):
                return values[0]
        return [raw] if raw else []

    def _build_draft_message(self, request: OutreachRequest, strategy: OutreachStrategy, data_context: dict[str, Any]) -> str:
        parts = [
            f"Prospect: {request.company_name}",
            f"Contact: {request.contact_name} ({request.contact_role})",
            f"Email types to draft: {', '.join(t.value for t in request.email_types)}",
            f"\nStrategy:",
            f"  Tone: {strategy.tone.value}",
            f"  Key Angles: {', '.join(strategy.key_angles)}",
            f"  Value Props: {', '.join(strategy.value_propositions)}",
            f"  Prospect Summary: {strategy.prospect_summary}",
        ]

        if request.context:
            parts.append(f"\nIMPORTANT — User feedback from prior attempt (address these issues in the emails):\n{request.context}")

        company = data_context.get("company")
        if company:
            parts.append(f"\nCompany: {company.name}, {company.sector}, HQ: {company.hq}")
            parts.append(f"CEO: {company.ceo}")

        crm = data_context.get("crm_record")
        if crm and not crm.get("error"):
            parts.append(f"Relationship owner: {crm.get('sf_owner', 'BD Team')}")
            parts.append(f"Last contact: {crm.get('last_contact', 'No prior contact')}")

        news = data_context.get("news", [])
        if news:
            parts.append(f"\nRecent news to reference:")
            for n in news[:3]:
                parts.append(f"  - {n.title} ({n.source}, {n.date})")

        return "\n".join(parts)

    def _build_revise_message(self, emails: list[EmailDraft], review: ReviewResult, strategy: OutreachStrategy) -> str:
        parts = [
            f"Original tone: {strategy.tone.value}",
            f"Review score: {review.overall_score}/10",
            f"\nIssues to fix:",
        ]
        for issue in review.issues:
            parts.append(f"  - [{issue.severity}] {issue.location}: {issue.description}")
            parts.append(f"    Fix: {issue.fix_instruction}")

        parts.append(f"\nOriginal emails:")
        for email in emails:
            parts.append(f"\n--- {email.email_type.value} ---")
            parts.append(f"Subject: {email.subject}")
            parts.append(f"Body: {email.body}")

        return "\n".join(parts)

    def _parse_email(self, raw: dict) -> EmailDraft:
        try:
            email_type = EmailType(raw.get("email_type", "initial_contact"))
        except ValueError:
            email_type = EmailType.INITIAL_CONTACT

        return EmailDraft(
            email_type=email_type,
            subject=raw.get("subject", ""),
            greeting=raw.get("greeting", ""),
            body=raw.get("body", ""),
            closing=raw.get("closing", ""),
            call_to_action=raw.get("call_to_action", ""),
            personalization_notes=raw.get("personalization_notes", []),
            estimated_word_count=raw.get("estimated_word_count", len(raw.get("body", "").split())),
        )
