/** Message + specialist-data shapes for the presentational ChatPanel. */

export interface ValidationIssue {
  severity: 'critical' | 'warning' | 'suggestion'
  category?: string
  component?: string
  message: string
  suggestion?: string
}

/**
 * Optional rich payload an assistant message can carry: generated SQL, a summary
 * table, insights, validation issues, and follow-up prompt chips. All fields are
 * optional — the renderer shows only what's present.
 */
export interface SpecialistData {
  kind?: string
  sql?: string
  explanation?: string
  summary_table?: { headers: string[]; rows: string[][] }
  insights?: string[]
  follow_up_questions?: string[]
  row_count?: number
  issues?: ValidationIssue[]
  overall_score?: number
  passed?: boolean
  strengths?: string[]
  summary?: string
}

export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  timestamp?: Date
  phase?: string
  specialistData?: SpecialistData
}
