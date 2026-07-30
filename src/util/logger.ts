/**
 * Tiny leveled logger. In the Ink TUI, stdout is owned by the renderer, so
 * harness diagnostics go to stderr (which Ink leaves alone) and to the
 * per-session build.log when a log file is attached.
 */
import { appendFileSync } from "node:fs";

export type LogLevel = "debug" | "info" | "warn" | "error";

const ORDER: Record<LogLevel, number> = { debug: 0, info: 1, warn: 2, error: 3 };

let threshold: LogLevel = (process.env.HARNESS_LOG_LEVEL as LogLevel) || "info";
let logFile: string | undefined;

export function setLogLevel(level: LogLevel): void {
  threshold = level;
}

export function attachLogFile(path: string | undefined): void {
  logFile = path;
}

function emit(level: LogLevel, msg: string, extra?: unknown): void {
  if (ORDER[level] < ORDER[threshold]) return;
  const line =
    `[${level.toUpperCase()}] ${msg}` +
    (extra !== undefined ? ` ${safeStringify(extra)}` : "");
  process.stderr.write(line + "\n");
  if (logFile) {
    try {
      appendFileSync(logFile, line + "\n");
    } catch {
      /* best-effort */
    }
  }
}

function safeStringify(v: unknown): string {
  try {
    return typeof v === "string" ? v : JSON.stringify(v);
  } catch {
    return String(v);
  }
}

export const log = {
  debug: (m: string, e?: unknown) => emit("debug", m, e),
  info: (m: string, e?: unknown) => emit("info", m, e),
  warn: (m: string, e?: unknown) => emit("warn", m, e),
  error: (m: string, e?: unknown) => emit("error", m, e),
};
