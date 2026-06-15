import os from "node:os";
import path from "node:path";

export function expandHome(value) {
  if (!value) return value;
  if (value === "~") return os.homedir();
  if (value.startsWith("~/")) return path.join(os.homedir(), value.slice(2));
  return value;
}

export function codexHome() {
  return expandHome(process.env.CODEX_HOME || "~/.codex");
}

export function chmHome() {
  return expandHome(process.env.CHM_HOME || "~/.codex-hook-monitor");
}

export function dbPath() {
  return process.env.CHM_DB || path.join(chmHome(), "chm.sqlite");
}

export function nowIso() {
  return new Date().toISOString();
}

export function safeJsonParse(text, fallback = null) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export function stablePreview(value, max = 180) {
  if (value == null) return "";
  const text = typeof value === "string" ? value : JSON.stringify(value);
  return text.replace(/\s+/g, " ").trim().slice(0, max);
}
