"""ChartValidatorAgent — Validates charts for analytical soundness before including in reports.

Charts-in-doc extension: the DocContentWriter may emit charts on a DocSection; this
agent reviews them and the supervisor drops any that are not analytically sound.
"""
from __future__ import annotations

import json

from openai import AsyncOpenAI

SYSTEM_PROMPT = """You are a data visualization expert reviewing charts for a management report.

For each chart, evaluate whether it is analytically sound and would provide genuine insight to a decision-maker.

## Validation Rules
REJECT a chart if:
- It has fewer than 3 data points (exception: progress/gauge charts can have 1)
- All values are 0 or null
- All values are identical (no differentiation to visualize)
- The chart type is wrong for the data:
  - Pie: should NOT have >7 categories or negative values
  - Radar: must have ≥3 dimensions and values on 0-100 scale
  - Bar: should NOT have only 1 bar
  - Line: should NOT have <3 time points
- The title is misleading or doesn't match the data
- The chart is redundant (same data already shown in another chart)
- The chart doesn't tell a clear story (what insight does it provide?)

APPROVE a chart if:
- Data points are diverse and meaningful
- Chart type matches data characteristics
- Title is accurate and descriptive
- A decision-maker would gain actionable insight from it

For each chart, output:
{
  "charts": [
    {
      "index": 0,
      "valid": true/false,
      "reason": "Why approved or rejected",
      "suggested_fix": "How to fix if invalid, or null if valid"
    }
  ]
}
"""


class ChartValidatorAgent:
    def __init__(self, model: str, azure_endpoint: str, api_key: str):
        self.client = AsyncOpenAI(
            base_url=f"{azure_endpoint.rstrip('/')}/openai/v1",
            api_key=api_key,
            timeout=60.0,
        )
        self.model = model

    async def validate(self, charts: list[dict]) -> list[dict]:
        if not charts:
            return []

        user_msg = f"""Validate these {len(charts)} charts for analytical soundness:

{json.dumps(charts, indent=2)}"""

        response = await self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": SYSTEM_PROMPT},
                {"role": "user", "content": user_msg},
            ],
            temperature=0.2,
            response_format={"type": "json_object"},
        )
        result = json.loads(response.choices[0].message.content)
        return result.get("charts", [])
