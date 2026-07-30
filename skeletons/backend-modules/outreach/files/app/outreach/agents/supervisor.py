from __future__ import annotations

import logging
from typing import Any, Callable, Awaitable

from ..schemas import OutreachSpec, OutreachRequest, OutreachMetadata
from .strategist import StrategistAgent
from .copywriter import CopywriterAgent
from .agenda_builder import AgendaBuilderAgent
from .scheduler import SchedulerAgent
from .reviewer import ReviewerAgent

logger = logging.getLogger(__name__)

MAX_REPAIR_ITERATIONS = 2

ProgressCallback = Callable[[str, str], Awaitable[None]]


class OutreachSupervisor:
    def __init__(self, model: str, azure_endpoint: str, api_key: str):
        self.strategist = StrategistAgent(model=model, azure_endpoint=azure_endpoint, api_key=api_key)
        self.copywriter = CopywriterAgent(model=model, azure_endpoint=azure_endpoint, api_key=api_key)
        self.agenda_builder = AgendaBuilderAgent(model=model, azure_endpoint=azure_endpoint, api_key=api_key)
        self.scheduler = SchedulerAgent()
        self.reviewer = ReviewerAgent(model=model, azure_endpoint=azure_endpoint, api_key=api_key)

    async def generate(
        self,
        request: OutreachRequest,
        data_context: dict[str, Any],
        on_progress: ProgressCallback | None = None,
    ) -> OutreachSpec:
        logger.info("OutreachSupervisor: starting for company=%s", request.company_name)

        async def _progress(step: str, status: str):
            if on_progress:
                await on_progress(step, status)

        await _progress("strategist", "running")
        strategy = await self.strategist.strategize(request, data_context)
        logger.info("Strategist: tone=%s, %d angles, %d channels", strategy.tone.value, len(strategy.key_angles), len(strategy.channels))
        await _progress("strategist", "done")

        await _progress("copywriter", "running")
        emails = await self.copywriter.draft(request, strategy, data_context)
        logger.info("Copywriter: drafted %d emails", len(emails))
        await _progress("copywriter", "done")

        agenda = None
        if request.include_meeting_agenda:
            await _progress("agenda_builder", "running")
            agenda = await self.agenda_builder.build(request, strategy, data_context)
            logger.info("AgendaBuilder: %d talking points", len(agenda.talking_points))
            await _progress("agenda_builder", "done")

        follow_up = None
        if request.include_follow_up_plan:
            await _progress("scheduler", "running")
            follow_up = await self.scheduler.plan(request, strategy)
            logger.info("Scheduler: %s, %d steps", follow_up.cadence_label, len(follow_up.steps))
            await _progress("scheduler", "done")

        await _progress("reviewer", "running")
        review = await self.reviewer.review(strategy, emails, agenda, follow_up, request)
        logger.info("Reviewer: score=%d, pass=%s, issues=%d", review.overall_score, review.pass_threshold, len(review.issues))

        await _progress("reviewer", "done")

        for i in range(MAX_REPAIR_ITERATIONS):
            if review.pass_threshold:
                break
            logger.info("Repair: iteration %d — revising emails", i + 1)
            await _progress("repair", "running")
            try:
                emails = await self.copywriter.revise(emails, review, strategy, data_context)
                review = await self.reviewer.review(strategy, emails, agenda, follow_up, request)
                logger.info("Reviewer (post-repair): score=%d, pass=%s", review.overall_score, review.pass_threshold)
                await _progress("repair", "done")
            except Exception as e:
                logger.warning("Repair iteration %d failed: %s", i + 1, e)
                await _progress("repair", "done")
                break

        return OutreachSpec(
            title=f"Outreach Plan: {request.company_name}",
            strategy=strategy,
            emails=emails,
            meeting_agenda=agenda,
            follow_up_plan=follow_up,
            review=review,
            metadata=OutreachMetadata(
                prospect_company=request.company_name,
                contact_name=request.contact_name,
            ),
        )
