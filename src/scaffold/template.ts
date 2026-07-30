/**
 * Dependency-light `{{param}}` templating for skeleton files and file names.
 *
 * The reference projects differ mostly in string constants: project name/slug,
 * ports, Azure deployment ids, CORS origins, brand colors. So a mustache-style
 * `{{key}}` substitution over both file *contents* and file *names* covers the
 * deterministic part of scaffolding without pulling in a template engine.
 *
 * Supported syntax:
 *   {{key}}            → params.key (String()'d); missing key throws unless allowMissing
 *   {{key|default}}    → params.key if present & non-empty, else the literal default
 *   __key__            → file-NAME token (see renderName), same lookup rules
 *
 * Escaping: `\{{` emits a literal `{{`.
 */

export type TemplateParams = Record<string, string | number | boolean | undefined>;

export interface RenderOptions {
  /** If true, unknown `{{keys}}` are left verbatim instead of throwing. */
  allowMissing?: boolean;
}

const TOKEN = /\\?\{\{\s*([\w.]+)\s*(?:\|([^}]*))?\}\}/g;

export function renderTemplate(
  input: string,
  params: TemplateParams,
  opts: RenderOptions = {},
): string {
  return input.replace(TOKEN, (match, key: string, fallback: string | undefined) => {
    if (match.startsWith("\\")) return match.slice(1); // escaped \{{ → {{
    const raw = params[key];
    const present = raw !== undefined && raw !== null && String(raw) !== "";
    if (present) return String(raw);
    if (fallback !== undefined) return fallback;
    if (opts.allowMissing) return match;
    throw new Error(`renderTemplate: missing param "${key}" (no default provided)`);
  });
}

/**
 * Render a path segment that uses `__key__` name tokens, e.g.
 *   `app/__project_slug__/main.py` → `app/acme_ops/main.py`
 *
 * Only tokens whose key is an actual param are substituted. This deliberately
 * leaves Python dunder files (`__init__.py`, `__main__.py`) untouched — they
 * look like name tokens but are not.
 */
export function renderName(name: string, params: TemplateParams): string {
  return name.replace(/__([\w.]+)__/g, (match, key: string) => {
    const raw = params[key];
    if (raw === undefined || raw === null || String(raw) === "") {
      return match; // not a declared param → leave verbatim (e.g. __init__)
    }
    return String(raw);
  });
}

/** True when a file path or content contains any template/name token. */
export function hasTokens(s: string): boolean {
  TOKEN.lastIndex = 0;
  return TOKEN.test(s) || /__[\w.]+__/.test(s);
}
