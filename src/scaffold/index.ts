/**
 * Public scaffold API: given a resolved skeleton/module selection + params,
 * deterministically materialize the fixed files into the target app dir and
 * report the fill-slots the builder subagent must author.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { log } from "../util/logger.js";
import { copySkeleton, ensureDir } from "./copy.js";
import type { FillSlot } from "./manifest.js";
import { renderName, type TemplateParams } from "./template.js";
import { SkeletonStore, type Versions } from "./skeletonStore.js";

export { SkeletonStore } from "./skeletonStore.js";
export * from "./manifest.js";
export { renderTemplate, renderName } from "./template.js";

export interface ScaffoldRequest {
  store: SkeletonStore;
  targetRoot: string;
  /** The app-spine skeletons to lay down (e.g. backend + a frontend variant). */
  skeletons: string[];
  /** Prebuilt modules to copy verbatim (closure is expanded automatically). */
  modules?: string[];
  /** Template params (project_name, ports, azure_*, brand, etc.). */
  params: TemplateParams;
  /**
   * Reconcile-only: never overwrite files that already exist at the target
   * (used by update mode so an existing app's files are preserved and only
   * newly-selected modules land). Applies to skeletons too, not just modules.
   */
  noOverwrite?: boolean;
}

export interface ScaffoldReport {
  targetRoot: string;
  written: string[];
  /** Every fill-slot across selected skeletons+modules, path-rendered, for the builder. */
  fillSlots: Array<FillSlot & { origin: string }>;
  /** Catalog module file roots (target-relative dirs) — used by the reuse-first hook. */
  moduleTargetPaths: string[];
}

/**
 * Guardrail config for build-phase file writes (mirrors AGENTS.md §6/§7): confine writes
 * to the output dir + refuse to rewrite prebuilt-module files (reuse-first). Consumed by the
 * scaffold outcome and enforced by the opencode `harness-guard` plugin.
 */
export interface BuildGuard {
  /** Absolute dir writes are confined to. */
  outputDir: string;
  /** Target-relative paths owned by prebuilt modules (reuse-first: don't rewrite). */
  moduleFixedPaths: string[];
}

/**
 * Turn versions.json pins into `dep_<name>` template params so a skeleton's
 * pyproject/package templates can inline the pinned version specifier.
 * e.g. python "agent-framework" ">=1.12.1" → params.dep_agent_framework = ">=1.12.1"
 */
export function versionParams(versions: Versions): TemplateParams {
  const out: TemplateParams = {};
  const add = (name: string, spec: string) => {
    const base = name
      .replace(/^@/, "") // scope sigil
      .replace(/\[.*?\]/g, "") // pip extras: fastapi[standard] → fastapi
      .replace(/[^a-zA-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") // trim leading/trailing separators
      .toLowerCase();
    out["dep_" + base] = spec;
  };
  for (const [name, spec] of Object.entries(versions.python)) add(name, spec);
  for (const [name, spec] of Object.entries(versions.npm)) add(name, spec);
  return out;
}

export function scaffold(req: ScaffoldRequest): ScaffoldReport {
  const { store, params } = req;
  const targetRoot = ensureDir(req.targetRoot);
  const allParams: TemplateParams = { ...versionParams(store.versions), ...params };

  const written: string[] = [];
  const fillSlots: Array<FillSlot & { origin: string }> = [];
  const moduleTargetPaths: string[] = [];

  // 1. App-spine skeletons.
  for (const name of req.skeletons) {
    const sk = store.getSkeleton(name);
    const excludes = sk.manifest.fillSlots.map((s) => renderName(s.path, allParams));
    const res = copySkeleton({
      sourceRoot: join(sk.absRoot, sk.manifest.root),
      targetRoot,
      params: allParams,
      include: sk.manifest.fixedFiles,
      exclude: excludes,
      noOverwrite: req.noOverwrite,
    });
    written.push(...res.written);
    for (const slot of sk.manifest.fillSlots) {
      fillSlots.push({ ...slot, path: renderName(slot.path, allParams), origin: name });
    }
    log.info(`scaffolded skeleton "${name}"`, { files: res.written.length });
  }

  // 2. Prebuilt modules (verbatim copy; closure includes `requires`).
  const modClosure = store.resolveModuleClosure(req.modules ?? []);
  for (const mod of modClosure) {
    const res = copySkeleton({
      sourceRoot: join(mod.absRoot, mod.manifest.root),
      targetRoot,
      params: allParams,
      include: mod.manifest.fixedFiles,
      exclude: mod.manifest.fillSlots.map((s) => renderName(s.path, allParams)),
      noOverwrite: true, // never clobber a spine file with a module file
    });
    written.push(...res.written);
    moduleTargetPaths.push(...res.written);
    for (const slot of mod.manifest.fillSlots) {
      fillSlots.push({
        ...slot,
        path: renderName(slot.path, allParams),
        origin: `module:${mod.manifest.name}`,
      });
    }
    log.info(`copied module "${mod.manifest.name}"`, { files: res.written.length });
  }

  // 3. Merge module/skeleton python deps into pyproject.toml (version-pinned).
  const pyDeps = new Set<string>();
  for (const name of req.skeletons) for (const d of store.getSkeleton(name).manifest.deps.python) pyDeps.add(d);
  for (const mod of modClosure) for (const d of mod.manifest.deps.python) pyDeps.add(d);
  mergePyprojectDeps(join(targetRoot, "pyproject.toml"), pyDeps, store.versions);

  // 4. Merge module/skeleton npm deps into the frontend package.json (version-pinned).
  const npmDeps = new Set<string>();
  for (const name of req.skeletons) for (const d of store.getSkeleton(name).manifest.deps.npm) npmDeps.add(d);
  for (const mod of modClosure) for (const d of mod.manifest.deps.npm) npmDeps.add(d);
  mergePackageJsonDeps(join(targetRoot, "package.json"), npmDeps, store.versions);

  return { targetRoot, written, fillSlots, moduleTargetPaths };
}

/** Add any missing deps (with version pins) to the generated pyproject.toml's dependency array. */
function mergePyprojectDeps(pyprojectPath: string, deps: Set<string>, versions: Versions): void {
  if (!deps.size || !existsSync(pyprojectPath)) return;
  const text = readFileSync(pyprojectPath, "utf8");
  const block = text.match(/dependencies\s*=\s*\[([\s\S]*?)\n\]/);
  if (!block) return;
  const existing = block[1];
  const has = (name: string) =>
    new RegExp(`["']${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[">=<\\[]`).test(existing);
  const additions: string[] = [];
  for (const dep of deps) {
    const bare = dep.replace(/\[.*?\]/g, "");
    if (has(dep) || has(bare)) continue;
    const pin = versions.python[dep] ?? versions.python[bare] ?? "";
    additions.push(`    "${dep}${pin}",`);
  }
  if (!additions.length) return;
  const rebuilt = text.replace(block[0], `dependencies = [${existing}\n${additions.join("\n")}\n]`);
  writeFileSync(pyprojectPath, rebuilt);
  log.info("merged module deps into pyproject.toml", { added: additions.length });
}

/** Add any missing npm deps (version-pinned from versions.json) to the frontend package.json. */
function mergePackageJsonDeps(pkgPath: string, deps: Set<string>, versions: Versions): void {
  if (!deps.size || !existsSync(pkgPath)) return;
  let pkg: { dependencies?: Record<string, string> };
  try {
    pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
  } catch {
    return;
  }
  pkg.dependencies ??= {};
  let added = 0;
  for (const dep of deps) {
    if (pkg.dependencies[dep]) continue;
    // Skip pure design-token classes etc. that aren't npm packages? All npm deps are packages.
    pkg.dependencies[dep] = versions.npm[dep] ?? "latest";
    added++;
  }
  if (!added) return;
  // Keep dependencies sorted for stable diffs.
  pkg.dependencies = Object.fromEntries(
    Object.entries(pkg.dependencies).sort(([a], [b]) => a.localeCompare(b)),
  );
  writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");
  log.info("merged module deps into package.json", { added });
}
