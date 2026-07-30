"""Schemas for the Outreach Specialist multi-agent pipeline."""
from __future__ import annotations

from enum import Enum

from pydantic import BaseModel


class OutreachChannel(str, Enum):
    EMAIL = "email"
    PHONE = "phone"
    IN_PERSON = "in_person"
    LINKEDIN = "linkedin"
    EVENT = "event"
    REFERRAL = "referral"


class OutreachTone(str, Enum):
    FORMAL = "formal"
    CONSULTATIVE = "consultative"
    EXECUTIVE = "executive"
    TECHNICAL = "technical"
    WARM_INTRO = "warm_intro"


class EmailType(str, Enum):
    INITIAL_CONTACT = "initial_contact"
    FOLLOW_UP = "follow_up"
    MEETING_REQUEST = "meeting_request"
    VALUE_PROPOSITION = "value_proposition"
    EVENT_INVITATION = "event_invitation"


# ─── Request ──────────────────────────────────────────────────────────────────

class OutreachRequest(BaseModel):
    company_name: str
    contact_name: str = ""
    contact_role: str = ""
    email_types: list[EmailType] = [EmailType.INITIAL_CONTACT]
    include_meeting_agenda: bool = True
    include_follow_up_plan: bool = True
    context: str = ""
    audience: str = "External - Prospect"


# ─── Sub-agent Output Models ─────────────────────────────────────────────────

class ChannelRecommendation(BaseModel):
    channel: OutreachChannel
    priority: int
    rationale: str
    timing: str = ""


class OutreachStrategy(BaseModel):
    prospect_summary: str = ""
    engagement_stage: str = ""
    tier: str = "Tier 2"
    tone: OutreachTone = OutreachTone.EXECUTIVE
    key_angles: list[str] = []
    value_propositions: list[str] = []
    channels: list[ChannelRecommendation] = []
    timing_rationale: str = ""
    risk_factors: list[str] = []
    competitor_context: str = ""


class EmailDraft(BaseModel):
    email_type: EmailType
    subject: str
    greeting: str
    body: str
    closing: str
    call_to_action: str
    personalization_notes: list[str]
    estimated_word_count: int = 0


class TalkingPoint(BaseModel):
    topic: str
    context: str
    suggested_question: str
    org_angle: str


class MeetingAgenda(BaseModel):
    title: str
    duration_minutes: int = 45
    objectives: list[str]
    talking_points: list[TalkingPoint]
    materials_to_prepare: list[str]
    attendees_suggested: list[str]
    pre_meeting_actions: list[str]
    ice_breaker: str


class FollowUpStep(BaseModel):
    day_offset: int
    action: str
    channel: OutreachChannel
    content_hint: str
    condition: str = ""


class FollowUpPlan(BaseModel):
    cadence_label: str
    total_duration_days: int
    steps: list[FollowUpStep]
    escalation_trigger: str
    pause_conditions: list[str]


class ReviewIssue(BaseModel):
    category: str
    severity: str
    location: str
    description: str
    fix_instruction: str


class ReviewResult(BaseModel):
    overall_score: int
    pass_threshold: bool
    tone_assessment: str
    compliance_notes: list[str]
    effectiveness_rating: str
    issues: list[ReviewIssue]
    suggestions: list[str]


# ─── Final Output ────────────────────────────────────────────────────────────

class OutreachMetadata(BaseModel):
    generated_by: str = "the organization"
    classification: str = "Internal - Confidential"
    prospect_company: str = ""
    contact_name: str = ""


class OutreachSpec(BaseModel):
    title: str
    date: str = ""
    strategy: OutreachStrategy
    emails: list[EmailDraft]
    meeting_agenda: MeetingAgenda | None = None
    follow_up_plan: FollowUpPlan | None = None
    review: ReviewResult
    metadata: OutreachMetadata = OutreachMetadata()
