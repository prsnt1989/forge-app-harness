/**
 * Map a resolved Choices object into a concrete scaffold plan: which skeletons +
 * modules to lay down, and the template params to substitute. This is the bridge
 * from "what the user chose" to "what the scaffold engine copies".
 */
import type { TemplateParams } from "../scaffold/template.js";
import type { Choices } from "./schema.js";
import { frontendSkeletonFor } from "./resolve.js";

export interface ScaffoldPlan {
  skeletons: string[];
  modules: string[];
  params: TemplateParams;
}

/**
 * Ports are derived deterministically from a base so multiple apps don't collide.
 * Exported as the single source of truth reused by the build summary, the local-boot
 * verify gate, and the README template params.
 */
export function portsFor(c: Choices): { backend: number; frontend: number } {
  // Simple stable hash of the slug → an offset in [0, 40].
  let h = 0;
  for (const ch of c.project.slug) h = (h * 31 + ch.charCodeAt(0)) % 40;
  return { backend: 8000 + h, frontend: 3000 + h };
}

export function mapToParams(c: Choices): ScaffoldPlan {
  const ports = portsFor(c);
  // The CopilotKit frontend needs a second Node process (the AG-UI runtime bridge on
  // :4000) in addition to the vite dev server; the raw AG-UI frontend does not. The
  // README template is pure string substitution, so we pre-render the variant-correct
  // "run the frontend" steps here.
  const isCopilot = frontendSkeletonFor(c) === "copilotkit-fluent-frontend";
  const frontendRunSteps = isCopilot
    ? [
        "npm install",
        `npm run dev:copilot   # CopilotKit runtime on :4000 (separate terminal)`,
        `npm run dev            # http://localhost:${ports.frontend}`,
      ].join("\n")
    : ["npm install", `npm run dev            # http://localhost:${ports.frontend}`].join("\n");

  const params: TemplateParams = {
    project_name: c.project.name,
    project_slug: c.project.slug,
    backend_port: ports.backend,
    frontend_port: ports.frontend,
    azure_deployment: c.generatedApp.llm.deployment,
    azure_api_version: c.generatedApp.llm.apiVersion,
    datastore_backend: c.generatedApp.backend.datastore,
    session_store: c.generatedApp.backend.sessionStore,
    frontend_run_steps: frontendRunSteps,
    module_list_backend: c.generatedApp.modules.backend.join(", ") || "(none)",
    module_list_frontend: c.generatedApp.modules.frontend.join(", ") || "(none)",
  };

  const skeletons = ["maf-fastapi-backend", "ops-shared", frontendSkeletonFor(c)];

  // Backend modules come straight from the choice; frontend modules are prefixed
  // with the resolved UI track so the store selects the right presentation layer.
  // (The frontend module names in choices are track-agnostic labels; the store
  //  resolves the concrete module by name — build.ts handles track disambiguation.)
  const modules = [
    ...c.generatedApp.modules.backend,
    ...c.generatedApp.modules.frontend,
  ];

  return { skeletons, modules, params };
}
