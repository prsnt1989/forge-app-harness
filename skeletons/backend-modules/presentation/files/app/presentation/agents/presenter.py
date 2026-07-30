"""PresenterAgent — Transforms specialist JSON output into ExecutivePresentation format.

Chart-rich presenter pattern: turns a specialist agent's structured result into an
ExecutivePresentation JSON (headline, status, metrics, charts, table, actions,
narrative) that the frontend exec-result module renders.
"""
from __future__ import annotations

import json

from openai import AsyncOpenAI

from ..domain import DOMAIN_CONTEXT

SYSTEM_PROMPT = """You transform structured agent output into an ExecutivePresentation JSON for a dashboard UI.

The ExecutivePresentation schema:
{
  "headline": "Short summary (max 80 chars)",
  "status": {"label": "2-3 word status", "color": "green|amber|red|blue"},
  "metrics": [{"label": "Metric name", "value": "Formatted value string", "trend": "+5% or -3% or null", "trendUp": true/false/null}],
  "charts": [{"type": "pie|bar|radar|progress", "title": "Chart title", "data": [{"name": "string", "value": number}]}],
  "table": {"title": "Table title", "headers": ["col1", "col2"], "rows": [["val1", "val2"]]},
  "actions": [{"priority": "high|medium|low", "text": "Action description"}],
  "narrative": "1-2 sentence executive summary",
  "workflow_status": {"steps": [{"label": "Step name", "status": "complete|active|pending"}], "current_step": 0},
  "action_type": "read|write|approve"
}

## REQUIRED FIELDS
Every response MUST include: headline, status, metrics (3-4 items), and at least 1 chart.

## CHART TYPE RULES
Choose chart type based on the data:
- **bar**: Volume/count comparisons across categories or groups, trends by segment
- **pie**: Distribution/composition breakdowns (shares of a whole across categories)
- **radar**: Multi-dimensional scoring (0-100 scale). Use when comparing several normalized dimensions. ALWAYS use 0-100 domain.
- **progress**: Single KPI vs target. Single data item with value as a percentage number.

Maximum 3 charts per response.

## CHART DATA RULES
- All data values MUST be numbers (not strings)
- For radar charts: values must be 0-100 scale
- For progress charts: single data item `[{"name": "KPI Name", "value": 78}]`
- For pie/bar: at least 3 data points

## STATUS COLOR RULES
- green: Resolved, healthy, target met, all clear
- amber: Partial, needs attention, approaching threshold, warnings present
- red: Failed, critical, threshold breached, blocked, major gaps
- blue: Informational, analysis complete, neutral report

## ACTION TYPE CLASSIFICATION
- read: lookups, queries, gap analysis, retrieval
- write: record creation, submissions, updates, drafts
- approve: access approval, change approval, catalog approval

## METRIC FORMATTING
- Percentages: "34.2%"
- Hours: "14.2h"
- Counts: "487"
- Currency: "$45,000"
- Trends: "+5.1%" or "-2.3%"

## WORKFLOW STATUS
Include workflow_status only for multi-step processes (creation, approval flows, multi-stage operations).

Only include fields that have meaningful data. Omit empty arrays or null values, EXCEPT the required fields above.
"""


class PresenterAgent:
    def __init__(self, model: str, azure_endpoint: str, api_key: str):
        self.client = AsyncOpenAI(
            base_url=f"{azure_endpoint.rstrip('/')}/openai/v1",
            api_key=api_key,
            timeout=60.0,
        )
        self.model = model

    async def format(self, specialist_result: dict) -> dict | None:
        user_msg = (
            f"Transform this specialist agent result for {DOMAIN_CONTEXT} into "
            f"ExecutivePresentation format:\n\n{json.dumps(specialist_result, indent=2)}"
        )

        response = await self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_msg},
            ],
            temperature=0.3,
            response_format={"type": "json_object"},
        )

        result = json.loads(response.choices[0].message.content)
        return result if result.get("headline") else None
