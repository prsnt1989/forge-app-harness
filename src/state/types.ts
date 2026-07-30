/**
 * Core state types for the harness TUI.
 *
 * The app is a small state machine over phases; each phase reads/writes a shared
 * Session that is persisted under .agent-harness/sessions/<id>/. The Ink app
 * renders the current phase and streams the brain's output; slash-commands and
 * the ChoicePicker mutate `choices` out-of-band.
 */
import type { Choices } from "../choices/schema.js";

export const PHASES = [
  "interview",
  "understanding",
  "plan",
  "approve",
  "build",
  "verify",
  "done",
] as const;
export type Phase = (typeof PHASES)[number];

export interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
  /** Optional tool/agent label for rendering activity lines. */
  meta?: string;
}

/** A single captured requirement from the interview. */
export interface Requirement {
  key: string;
  value: string;
}

/** A user of the app, captured during the interview. */
export interface Persona {
  name: string;
  role: string;
  goals: string[];
}

/** One step in a persona's journey through the app. */
export interface JourneyStep {
  action: string;
  /** The feature that serves this step (free text). */
  feature?: string;
  /** The catalog module that provides it, if mapped during planning. */
  module?: string;
}

/** A persona's end-to-end journey through the app. */
export interface Journey {
  persona: string;
  steps: JourneyStep[];
}

/** A field on a domain entity (drives the data model + synthetic data richness). */
export interface EntityField {
  name: string;
  type: string;
  note?: string;
}

/** A domain entity / table in the app's data model. */
export interface Entity {
  name: string;
  fields: EntityField[];
}

/** "build" = greenfield from scratch; "update" = change an app the harness already produced. */
export type SessionMode = "build" | "update";

export interface Session {
  id: string;
  createdAt: string;
  phase: Phase;
  /** Greenfield build vs. update-an-existing-app. Defaults to "build". */
  mode: SessionMode;
  /** The Claude Agent SDK session id, for resume across invocations. */
  sdkSessionId?: string;
  choices: Choices;
  /** Structured interview brief (misc facts not captured as persona/journey/entity). */
  brief: Requirement[];
  /** Personas who use the app (captured in the interview). */
  personas: Persona[];
  /** Each persona's user journey. */
  journeys: Journey[];
  /** The domain data model — entities with rich fields. */
  entities: Entity[];
  messages: ChatMessage[];
  understandingMd?: string;
  planMd?: string;
  /** Set once the user approves the plan. */
  approved: boolean;
  /** Absolute path to the generated app once built. */
  outputPath?: string;
}

export interface PhaseTransition {
  from: Phase;
  to: Phase;
  reason: string;
}
