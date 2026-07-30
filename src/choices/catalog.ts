/**
 * The choice catalog: the human-facing menus behind /model, /provider, /ui,
 * /stack, plus the default profile the interview starts from. The Ink
 * ChoicePicker renders `CatalogGroup.options`; selecting one patches the
 * corresponding path in the Choices object.
 */
import type { Choices } from "./schema.js";

export interface CatalogOption {
  value: string;
  label: string;
  description: string;
}

export interface CatalogGroup {
  /** Slash command that opens this picker, e.g. "model". */
  command: string;
  title: string;
  /** Dot-path into Choices this option sets (for single-value groups). */
  path: string;
  options: CatalogOption[];
}

/** Default generated-app stack = what 4 of the 6 reference apps use. */
export const DEFAULT_CHOICES: Omit<Choices, "project"> = {
  version: 1,
  harnessBrain: { provider: "anthropic", model: "", baseURL: "", maxSteps: 24 },
  generatedApp: {
    backend: {
      framework: "maf-fastapi",
      python: "3.11",
      datastore: "none",
      sessionStore: "memory",
      hitlApproval: false,
      mcpServers: [],
    },
    llm: {
      provider: "azure-openai",
      clientClass: "OpenAIChatCompletionClient",
      deployment: "gpt-5.4-mini",
      apiVersion: "2025-03-01-preview",
    },
    frontend: {
      buildTool: "vite-react-ts",
      uiKit: "fluent9",
      aguiTransport: "copilotkit-bridge",
      charts: "recharts",
      graph: "none",
    },
    skills: { enabled: false, packages: [] },
    modules: { backend: [], frontend: [] },
    syntheticData: { mode: "llm-generated-raw", rowsPerTable: [15, 25] },
    deploy: { target: "azure-container-apps", scripts: ["deploy.sh", "redeploy.sh"], compose: true },
  },
};

export const CATALOG: CatalogGroup[] = [
  {
    command: "provider",
    title: "Harness brain provider",
    path: "harnessBrain.provider",
    options: [
      { value: "anthropic", label: "Anthropic", description: "Claude via Anthropic API key" },
      { value: "azure", label: "Azure OpenAI", description: "GPT deployments on Azure" },
      { value: "openai", label: "OpenAI", description: "OpenAI API directly" },
      { value: "google", label: "Google Gemini", description: "Gemini via Google AI" },
    ],
  },
  {
    command: "model",
    title: "Harness brain model (blank = provider default)",
    path: "harnessBrain.model",
    options: [
      { value: "", label: "Provider default", description: "Use the recommended model for the provider" },
      { value: "claude-opus-4-8", label: "Claude Opus 4.8", description: "Most capable (anthropic/bedrock)" },
      { value: "claude-sonnet-4-5", label: "Claude Sonnet 4.5", description: "Fast, strong (anthropic/bedrock)" },
      { value: "gpt-5.4-mini", label: "GPT-5.4 mini", description: "Azure/OpenAI default" },
      { value: "gpt-4o", label: "GPT-4o", description: "Legacy Azure/OpenAI" },
      { value: "gemini-2.5-flash", label: "Gemini 2.5 Flash", description: "Google default" },
    ],
  },
  {
    command: "appllm",
    title: "Generated-app LLM provider",
    path: "generatedApp.llm.provider",
    options: [
      { value: "azure-openai", label: "Azure OpenAI", description: "Default across all reference apps" },
      { value: "openai", label: "OpenAI (direct)", description: "Same MAF seam, direct OpenAI creds" },
    ],
  },
  {
    command: "ui",
    title: "Frontend UI kit",
    path: "generatedApp.frontend.uiKit",
    options: [
      { value: "fluent9", label: "Fluent UI 9", description: "Default; pairs with CopilotKit bridge" },
      { value: "tailwind", label: "Tailwind", description: "Leaner; pairs with raw AG-UI SSE" },
      { value: "tailwind-shadcn", label: "Tailwind + shadcn", description: "Tailwind with shadcn-style primitives" },
    ],
  },
  {
    command: "transport",
    title: "Agent-UI transport",
    path: "generatedApp.frontend.aguiTransport",
    options: [
      { value: "copilotkit-bridge", label: "CopilotKit bridge", description: "Node runtime bridging AG-UI → CopilotKit" },
      { value: "raw-agui-sse", label: "Raw AG-UI SSE", description: "Direct SSE client, no CopilotKit runtime" },
    ],
  },
  {
    command: "datastore",
    title: "Backend datastore",
    path: "generatedApp.backend.datastore",
    options: [
      { value: "none", label: "None", description: "In-memory only" },
      { value: "sqlite", label: "SQLite", description: "aiosqlite; persisted local DB" },
      { value: "postgres", label: "Postgres", description: "Managed Postgres via DSN" },
    ],
  },
];

export function catalogGroup(command: string): CatalogGroup | undefined {
  return CATALOG.find((g) => g.command === command);
}
