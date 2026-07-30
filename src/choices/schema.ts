/**
 * The choices/config schema (`agent-harness.json`), zod-validated.
 *
 * This is the single structured description of everything swappable about a
 * generated app: the harness brain, and the generated app's backend, LLM,
 * frontend, skills, prebuilt modules, synthetic-data policy, and deploy target.
 * The interview fills it; `/model`, `/provider`, `/ui`, `/stack` mutate it; the
 * resolver + mapToParams turn it into concrete skeleton/module selections.
 */
import { z } from "zod";

export const ProjectSchema = z.object({
  name: z.string().min(1).describe("Human-readable app name"),
  slug: z
    .string()
    .regex(/^[a-z][a-z0-9_]*$/, "slug must be snake_case, starting with a letter")
    .describe("snake_case package/id slug"),
  outputDir: z.string().describe("Where the generated app is written (relative or absolute)"),
});

export const HarnessBrainSchema = z.object({
  provider: z
    .enum(["anthropic", "azure", "openai", "google", "bedrock", "openai-compatible"])
    .default("anthropic")
    .describe("Which LLM provider runs the CLI brain"),
  model: z.string().default("").describe("Model id override; blank uses the provider default"),
  baseURL: z.string().default("").describe("Base URL for the openai-compatible provider"),
  maxSteps: z.number().int().positive().default(24).describe("Agent-loop step cap (stopWhen)"),
  reasoningEffort: z
    .enum(["minimal", "low", "medium", "high"])
    .optional()
    .describe("Opt-in OpenAI/Azure reasoning effort; unset = provider default (no reasoning surfaced)"),
});

export const McpServerSchema = z.object({
  name: z.string(),
  kind: z.enum(["bing-search", "domain-mock"]).default("domain-mock"),
  count: z.number().int().positive().default(1),
});

export const BackendSchema = z.object({
  framework: z.literal("maf-fastapi").default("maf-fastapi"),
  python: z.string().default("3.11"),
  datastore: z.enum(["none", "sqlite", "postgres"]).default("none"),
  sessionStore: z.enum(["memory", "json-file"]).default("memory"),
  hitlApproval: z.boolean().default(false),
  mcpServers: z.array(McpServerSchema).default([]),
});

export const LlmSchema = z.object({
  provider: z.enum(["azure-openai", "openai"]).default("azure-openai"),
  clientClass: z.string().default("OpenAIChatCompletionClient"),
  deployment: z.string().default("gpt-5.4-mini"),
  apiVersion: z.string().default("2025-03-01-preview"),
});

export const FrontendSchema = z.object({
  buildTool: z.literal("vite-react-ts").default("vite-react-ts"),
  uiKit: z.enum(["fluent9", "tailwind-shadcn", "tailwind"]).default("fluent9"),
  aguiTransport: z.enum(["copilotkit-bridge", "raw-agui-sse"]).default("copilotkit-bridge"),
  charts: z.enum(["recharts", "none"]).default("recharts"),
  graph: z.enum(["reactflow-dagre", "none"]).default("none"),
});

export const SkillsSchema = z.object({
  enabled: z.boolean().default(false),
  packages: z.array(z.string()).default([]),
});

export const ModulesSchema = z.object({
  backend: z.array(z.string()).default([]),
  frontend: z.array(z.string()).default([]),
});

export const SyntheticDataSchema = z.object({
  mode: z.enum(["llm-generated-raw", "static-seed"]).default("llm-generated-raw"),
  rowsPerTable: z.tuple([z.number().int(), z.number().int()]).default([15, 25]),
});

export const DeploySchema = z.object({
  target: z.enum(["azure-container-apps", "compose-only"]).default("azure-container-apps"),
  scripts: z.array(z.string()).default(["deploy.sh", "redeploy.sh"]),
  compose: z.boolean().default(true),
});

export const GeneratedAppSchema = z.object({
  backend: BackendSchema.prefault({}),
  llm: LlmSchema.prefault({}),
  frontend: FrontendSchema.prefault({}),
  skills: SkillsSchema.prefault({}),
  modules: ModulesSchema.prefault({}),
  syntheticData: SyntheticDataSchema.prefault({}),
  deploy: DeploySchema.prefault({}),
});

export const ChoicesSchema = z.object({
  version: z.literal(1).default(1),
  project: ProjectSchema,
  harnessBrain: HarnessBrainSchema.prefault({}),
  generatedApp: GeneratedAppSchema.prefault({}),
});

export type Choices = z.infer<typeof ChoicesSchema>;
export type Project = z.infer<typeof ProjectSchema>;
export type HarnessBrain = z.infer<typeof HarnessBrainSchema>;
export type GeneratedApp = z.infer<typeof GeneratedAppSchema>;
export type Frontend = z.infer<typeof FrontendSchema>;
export type Backend = z.infer<typeof BackendSchema>;
export type Llm = z.infer<typeof LlmSchema>;

/**
 * Parse a partial/user-supplied config into a fully-defaulted Choices.
 * `project` is required (name/slug/outputDir); everything else defaults.
 */
export function parseChoices(input: unknown): Choices {
  return ChoicesSchema.parse(input);
}

export function safeParseChoices(input: unknown) {
  return ChoicesSchema.safeParse(input);
}
