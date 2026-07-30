/**
 * Skeleton & module manifests.
 *
 * A *skeleton* is a whole app spine (backend, a frontend variant, an MCP server,
 * shared ops). A *module* is a prebuilt pipeline or UI component copied verbatim.
 * Both are described by a manifest that tells the scaffold engine which files are
 * fixed (copied + templated), which are fill-slots (left for the agent), which
 * params they expect, and — for frontend modules — which UI-kit track they belong
 * to and what deps they add.
 */
import { z } from "zod";

export const ParamSpecSchema = z.object({
  key: z.string(),
  description: z.string().default(""),
  /** Optional default; if absent the param must be resolved before scaffolding. */
  default: z.union([z.string(), z.number(), z.boolean()]).optional(),
  required: z.boolean().default(false),
});
export type ParamSpec = z.infer<typeof ParamSpecSchema>;

export const UiTrackSchema = z.enum(["fluent", "tailwind", "agnostic"]);
export type UiTrack = z.infer<typeof UiTrackSchema>;

/** A file the agent must author later; described so the builder subagent knows its job. */
export const FillSlotSchema = z.object({
  /** Destination path (relative to the target app root), may use __name__ tokens. */
  path: z.string(),
  /** What the agent should produce here. Fed into the builder subagent prompt. */
  intent: z.string(),
  /** Optional: a catalog module path this slot should reuse instead of writing fresh. */
  reuseModule: z.string().optional(),
});
export type FillSlot = z.infer<typeof FillSlotSchema>;

export const SkeletonManifestSchema = z.object({
  kind: z.literal("skeleton"),
  name: z.string(),
  description: z.string().default(""),
  /** Root inside the skeletons/ dir that holds this skeleton's files. */
  root: z.string(),
  params: z.array(ParamSpecSchema).default([]),
  /**
   * Fixed files copied + templated. Globs are relative to `root`. If omitted,
   * ALL files under `root` (except fillSlots and manifest) are treated as fixed.
   */
  fixedFiles: z.array(z.string()).optional(),
  fillSlots: z.array(FillSlotSchema).default([]),
  /** python/npm deps this skeleton contributes (keys resolved via versions.json). */
  deps: z
    .object({
      python: z.array(z.string()).default([]),
      npm: z.array(z.string()).default([]),
    })
    .default({ python: [], npm: [] }),
});
export type SkeletonManifest = z.infer<typeof SkeletonManifestSchema>;

export const ModuleManifestSchema = z.object({
  kind: z.literal("module"),
  name: z.string(),
  side: z.enum(["backend", "frontend"]),
  description: z.string().default(""),
  root: z.string(),
  /** For frontend modules: which track this presentation belongs to. */
  track: UiTrackSchema.default("agnostic"),
  params: z.array(ParamSpecSchema).default([]),
  fixedFiles: z.array(z.string()).optional(),
  fillSlots: z.array(FillSlotSchema).default([]),
  /** Other module names this one depends on (e.g. a fluent panel needs the agnostic core). */
  requires: z.array(z.string()).default([]),
  deps: z
    .object({
      python: z.array(z.string()).default([]),
      npm: z.array(z.string()).default([]),
    })
    .default({ python: [], npm: [] }),
});
export type ModuleManifest = z.infer<typeof ModuleManifestSchema>;

export const AnyManifestSchema = z.discriminatedUnion("kind", [
  SkeletonManifestSchema,
  ModuleManifestSchema,
]);
export type AnyManifest = z.infer<typeof AnyManifestSchema>;

export function parseManifest(json: unknown, source: string): AnyManifest {
  const result = AnyManifestSchema.safeParse(json);
  if (!result.success) {
    throw new Error(
      `Invalid manifest at ${source}:\n${result.error.issues
        .map((i) => `  - ${i.path.join(".")}: ${i.message}`)
        .join("\n")}`,
    );
  }
  return result.data;
}
