/**
 * Discovers skeletons and modules on disk and exposes them to the choices +
 * build layers. A "store" is the `skeletons/` directory shipped with the harness.
 *
 * Layout it expects:
 *   skeletons/versions.json
 *   skeletons/<skeleton>/skeleton.manifest.json
 *   skeletons/backend-modules/<module>/module.manifest.json
 *   skeletons/frontend-modules/{_agnostic,fluent,tailwind}/<module>/module.manifest.json
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { log } from "../util/logger.js";
import {
  parseManifest,
  type ModuleManifest,
  type SkeletonManifest,
} from "./manifest.js";

export interface Versions {
  python: Record<string, string>;
  npm: Record<string, string>;
}

export interface LoadedSkeleton {
  manifest: SkeletonManifest;
  /** Absolute path to the skeleton's file root. */
  absRoot: string;
  /** Absolute path to the manifest file. */
  manifestPath: string;
}

export interface LoadedModule {
  manifest: ModuleManifest;
  absRoot: string;
  manifestPath: string;
}

export class SkeletonStore {
  readonly storeRoot: string;
  private skeletons = new Map<string, LoadedSkeleton>();
  private modules = new Map<string, LoadedModule>();
  private _versions?: Versions;

  constructor(storeRoot?: string) {
    this.storeRoot = storeRoot ?? defaultStoreRoot();
  }

  get versions(): Versions {
    if (!this._versions) {
      const p = join(this.storeRoot, "versions.json");
      const raw = JSON.parse(readFileSync(p, "utf8"));
      this._versions = { python: raw.python ?? {}, npm: raw.npm ?? {} };
    }
    return this._versions;
  }

  /** Scan the store for all manifests. Idempotent. */
  load(): this {
    this.skeletons.clear();
    this.modules.clear();
    for (const file of findManifests(this.storeRoot)) {
      const json = JSON.parse(readFileSync(file, "utf8"));
      const manifest = parseManifest(json, file);
      const absRoot = dirname(file);
      if (manifest.kind === "skeleton") {
        this.skeletons.set(manifest.name, { manifest, absRoot, manifestPath: file });
      } else {
        this.modules.set(manifest.name, { manifest, absRoot, manifestPath: file });
      }
    }
    log.debug("SkeletonStore.load", {
      skeletons: [...this.skeletons.keys()],
      modules: [...this.modules.keys()],
    });
    return this;
  }

  getSkeleton(name: string): LoadedSkeleton {
    const s = this.skeletons.get(name);
    if (!s) {
      throw new Error(
        `Unknown skeleton "${name}". Known: ${[...this.skeletons.keys()].join(", ") || "(none)"}`,
      );
    }
    return s;
  }

  getModule(name: string): LoadedModule {
    const m = this.modules.get(name);
    if (!m) {
      throw new Error(
        `Unknown module "${name}". Known: ${[...this.modules.keys()].join(", ") || "(none)"}`,
      );
    }
    return m;
  }

  hasModule(name: string): boolean {
    return this.modules.has(name);
  }

  listSkeletons(): SkeletonManifest[] {
    return [...this.skeletons.values()].map((s) => s.manifest);
  }

  listModules(side?: "backend" | "frontend"): ModuleManifest[] {
    return [...this.modules.values()]
      .map((m) => m.manifest)
      .filter((m) => !side || m.side === side);
  }

  /** Full detail for one module (for the list_modules tool). */
  moduleDetail(name: string): string | undefined {
    const m = this.modules.get(name);
    if (!m) return undefined;
    const man = m.manifest;
    const track = man.track && man.track !== "agnostic" ? ` [${man.track}]` : "";
    const requires = man.requires.length ? `\n  requires: ${man.requires.join(", ")}` : "";
    return `${man.name} (${man.side}${track})\n  ${man.description}${requires}`;
  }

  /**
   * A compact one-line-per-module catalog for injection into the interview/plan
   * system context, so the brain can propose reusable modules instead of guessing.
   */
  catalogSummary(): string {
    const firstSentence = (d: string) => {
      const s = (d || "").split(/(?<=[.!?])\s/)[0].trim();
      return s.length > 160 ? s.slice(0, 157) + "…" : s || "(no description)";
    };
    const line = (m: ModuleManifest) => {
      const track = m.track && m.track !== "agnostic" ? ` [${m.track}]` : "";
      return `- ${m.name}${track}: ${firstSentence(m.description)}`;
    };
    const backend = this.listModules("backend").map(line);
    const frontend = this.listModules("frontend").map(line);
    const parts: string[] = [];
    if (backend.length) parts.push("Backend modules:", ...backend);
    if (frontend.length) parts.push("Frontend modules (pick the track matching the UI kit):", ...frontend);
    return parts.join("\n");
  }

  /** Resolve a module + its transitive `requires` into an ordered, deduped list. */
  resolveModuleClosure(names: string[]): LoadedModule[] {
    const seen = new Set<string>();
    const out: LoadedModule[] = [];
    const visit = (name: string) => {
      if (seen.has(name)) return;
      seen.add(name);
      const mod = this.getModule(name);
      for (const req of mod.manifest.requires) visit(req);
      out.push(mod);
    };
    for (const n of names) visit(n);
    return out;
  }
}

function defaultStoreRoot(): string {
  // dist/cli.js and src/scaffold/skeletonStore.ts both resolve relative to the
  // package root, where `skeletons/` lives as a sibling.
  const here = dirname(fileURLToPath(import.meta.url));
  // Walk up until we find a dir containing skeletons/versions.json.
  let dir = here;
  for (let i = 0; i < 6; i++) {
    const candidate = join(dir, "skeletons", "versions.json");
    if (existsSync(candidate)) return join(dir, "skeletons");
    dir = dirname(dir);
  }
  // Fallback: package-root/skeletons from dist/.
  return join(here, "..", "skeletons");
}

function findManifests(root: string): string[] {
  const out: string[] = [];
  if (!existsSync(root)) return out;
  const recurse = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const abs = join(dir, entry.name);
      if (entry.isDirectory()) {
        recurse(abs);
      } else if (
        entry.name === "skeleton.manifest.json" ||
        entry.name === "module.manifest.json"
      ) {
        out.push(abs);
      }
    }
  };
  recurse(root);
  return out;
}

export function fileMTime(p: string): number {
  try {
    return statSync(p).mtimeMs;
  } catch {
    return 0;
  }
}
