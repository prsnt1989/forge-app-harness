from __future__ import annotations

from ..schemas import OutreachRequest, OutreachStrategy, FollowUpPlan, FollowUpStep, OutreachChannel


CADENCE_RULES = {
    "Tier 1": {
        "label": "Tier 1 — High Touch (7-day cycle)",
        "total_days": 28,
        "steps": [
            FollowUpStep(day_offset=0, action="Send initial outreach email", channel=OutreachChannel.EMAIL, content_hint="Personalized intro with key value proposition"),
            FollowUpStep(day_offset=1, action="Send LinkedIn connection request", channel=OutreachChannel.LINKEDIN, content_hint="Brief note referencing the email"),
            FollowUpStep(day_offset=3, action="Follow-up email with additional insight", channel=OutreachChannel.EMAIL, content_hint="Share relevant news or case study", condition="if no response"),
            FollowUpStep(day_offset=7, action="Phone call to office", channel=OutreachChannel.PHONE, content_hint="Reference emails, offer meeting", condition="if no response"),
            FollowUpStep(day_offset=10, action="LinkedIn message with event invite", channel=OutreachChannel.LINKEDIN, content_hint="Invite to upcoming event hosted by the organization"),
            FollowUpStep(day_offset=14, action="Executive-level email from a senior leader of the organization", channel=OutreachChannel.EMAIL, content_hint="Escalated outreach from Director level", condition="if no response"),
            FollowUpStep(day_offset=21, action="In-person meeting at industry event", channel=OutreachChannel.EVENT, content_hint="Arrange introduction at shared event", condition="if attending same event"),
            FollowUpStep(day_offset=28, action="Final follow-up with new value angle", channel=OutreachChannel.EMAIL, content_hint="Fresh angle or news trigger"),
        ],
        "escalation": "Escalate to Director of BD after Day 14 with no response",
    },
    "Tier 2": {
        "label": "Tier 2 — Moderate Touch (10-day cycle)",
        "total_days": 40,
        "steps": [
            FollowUpStep(day_offset=0, action="Send initial outreach email", channel=OutreachChannel.EMAIL, content_hint="Personalized intro with relevance to the organization"),
            FollowUpStep(day_offset=3, action="LinkedIn connection request", channel=OutreachChannel.LINKEDIN, content_hint="Professional connection request"),
            FollowUpStep(day_offset=7, action="Follow-up email", channel=OutreachChannel.EMAIL, content_hint="Value-add content or case study", condition="if no response"),
            FollowUpStep(day_offset=14, action="Phone call", channel=OutreachChannel.PHONE, content_hint="Brief introduction call", condition="if no response"),
            FollowUpStep(day_offset=21, action="Email with event or content invite", channel=OutreachChannel.EMAIL, content_hint="Webinar, report, or event invitation"),
            FollowUpStep(day_offset=30, action="Final outreach with new trigger", channel=OutreachChannel.EMAIL, content_hint="New news or market development angle", condition="if no response"),
            FollowUpStep(day_offset=40, action="Move to nurture track", channel=OutreachChannel.EMAIL, content_hint="Quarterly newsletter inclusion"),
        ],
        "escalation": "Escalate to senior BD after Day 21 with no response",
    },
    "Tier 3": {
        "label": "Tier 3 — Light Touch (14-day cycle)",
        "total_days": 56,
        "steps": [
            FollowUpStep(day_offset=0, action="Send initial outreach email", channel=OutreachChannel.EMAIL, content_hint="Brief intro with an overview of the organization"),
            FollowUpStep(day_offset=7, action="Follow-up email", channel=OutreachChannel.EMAIL, content_hint="Relevant sector insight", condition="if no response"),
            FollowUpStep(day_offset=21, action="Content share via email", channel=OutreachChannel.EMAIL, content_hint="Industry report or update from the organization", condition="if no response"),
            FollowUpStep(day_offset=42, action="Re-engagement email", channel=OutreachChannel.EMAIL, content_hint="New development or trigger event", condition="if no response"),
            FollowUpStep(day_offset=56, action="Archive — move to long-term nurture", channel=OutreachChannel.EMAIL, content_hint="Add to quarterly update list"),
        ],
        "escalation": "No escalation — move to nurture track after Day 56",
    },
}

PAUSE_CONDITIONS = [
    "Prospect explicitly declines engagement",
    "Prospect requests to be contacted at a later date",
    "Regulatory or compliance concern identified",
    "Internal leadership change at the organization affecting the relationship",
    "Prospect enters active discussions with competitor (reassess strategy)",
]


class SchedulerAgent:
    async def plan(self, request: OutreachRequest, strategy: OutreachStrategy) -> FollowUpPlan:
        tier = strategy.tier if strategy.tier in CADENCE_RULES else "Tier 3"
        rules = CADENCE_RULES[tier]

        return FollowUpPlan(
            cadence_label=rules["label"],
            total_duration_days=rules["total_days"],
            steps=rules["steps"],
            escalation_trigger=rules["escalation"],
            pause_conditions=PAUSE_CONDITIONS,
        )
