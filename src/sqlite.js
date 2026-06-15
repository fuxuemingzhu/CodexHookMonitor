import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { dbPath } from "./paths.js";

export function ensureStore(file = dbPath()) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  execSql(
    `
PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS sessions (
  session_id TEXT PRIMARY KEY,
  cwd TEXT,
  project_root TEXT,
  source TEXT,
  started_at TEXT,
  last_seen_at TEXT,
  model TEXT,
  codex_version TEXT
);
CREATE TABLE IF NOT EXISTS turns (
  turn_id TEXT PRIMARY KEY,
  session_id TEXT,
  prompt_hash TEXT,
  prompt_preview TEXT,
  started_at TEXT,
  stopped_at TEXT
);
CREATE TABLE IF NOT EXISTS hook_events (
  event_id TEXT PRIMARY KEY,
  session_id TEXT,
  turn_id TEXT,
  hook_event_name TEXT,
  tool_name TEXT,
  cwd TEXT,
  model TEXT,
  raw_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS tool_calls (
  tool_use_id TEXT PRIMARY KEY,
  session_id TEXT,
  turn_id TEXT,
  tool_name TEXT,
  input_json TEXT,
  input_preview TEXT,
  started_at TEXT
);
CREATE TABLE IF NOT EXISTS tool_results (
  tool_use_id TEXT PRIMARY KEY,
  response_json TEXT,
  success INTEGER,
  duration_ms INTEGER,
  output_snippet TEXT,
  finished_at TEXT
);
CREATE TABLE IF NOT EXISTS approval_events (
  event_id TEXT PRIMARY KEY,
  session_id TEXT,
  turn_id TEXT,
  tool_name TEXT,
  decision TEXT,
  source TEXT,
  reason TEXT,
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS token_usage (
  event_id TEXT PRIMARY KEY,
  session_id TEXT,
  turn_id TEXT,
  model TEXT,
  input_tokens INTEGER DEFAULT 0,
  cached_input_tokens INTEGER DEFAULT 0,
  output_tokens INTEGER DEFAULT 0,
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS memory_files (
  path TEXT PRIMARY KEY,
  hash TEXT,
  bytes INTEGER,
  preview TEXT,
  sensitive INTEGER DEFAULT 0,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS config_files (
  path TEXT PRIMARY KEY,
  kind TEXT,
  hash TEXT,
  bytes INTEGER,
  preview TEXT,
  updated_at TEXT
);
CREATE TABLE IF NOT EXISTS file_changes (
  id TEXT PRIMARY KEY,
  session_id TEXT,
  turn_id TEXT,
  path TEXT,
  added INTEGER DEFAULT 0,
  deleted INTEGER DEFAULT 0,
  source TEXT,
  created_at TEXT
);
CREATE TABLE IF NOT EXISTS risk_events (
  id TEXT PRIMARY KEY,
  session_id TEXT,
  turn_id TEXT,
  severity TEXT,
  rule_id TEXT,
  message TEXT,
  evidence TEXT,
  created_at TEXT
);
`,
    [],
    file,
  );
}

export function execSql(sql, params = [], file = dbPath()) {
  const args = [file, "-json"];
  if (params.length) args.push("-cmd", `.parameter init`);
  params.forEach((value, index) => {
    args.push("-cmd", `.parameter set ?${index + 1} ${sqliteLiteral(value)}`);
  });
  args.push(sql);
  const result = spawnSync("sqlite3", args, { encoding: "utf8" });
  if (result.status !== 0) {
    throw new Error(result.stderr || `sqlite3 exited ${result.status}`);
  }
  return result.stdout.trim() ? JSON.parse(result.stdout) : [];
}

export function runSql(sql, params = [], file = dbPath()) {
  execSql(sql, params, file);
}

export function one(sql, params = [], file = dbPath()) {
  return execSql(sql, params, file)[0] || null;
}

function sqliteLiteral(value) {
  if (value == null) return "null";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "null";
  if (typeof value === "boolean") return value ? "1" : "0";
  return `'${String(value).replaceAll("'", "''")}'`;
}
