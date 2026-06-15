import fs from "node:fs";
import path from "node:path";
import { ensureStore, runSql } from "./sqlite.js";
import { codexHome, nowIso, safeJsonParse, stablePreview } from "./paths.js";
import { hash, id } from "./ids.js";
import { hasSensitiveText } from "./risk.js";

export function scanCodexState(options = {}) {
  ensureStore();
  const home = options.codexHome || codexHome();
  const summary = {
    codex_home: home,
    sessions: 0,
    memories: 0,
    configs: 0,
    missing: [],
  };

  scanSessions(home, summary);
  scanMemories(home, summary);
  scanConfigFiles(home, process.cwd(), summary);
  return summary;
}

function scanSessions(home, summary) {
  for (const dir of [path.join(home, "sessions"), path.join(home, "archived_sessions")]) {
    if (!fs.existsSync(dir)) {
      summary.missing.push(dir);
      continue;
    }
    for (const file of walkFiles(dir, [".jsonl", ".json"])) {
      const stat = fs.statSync(file);
      const sessionId = sessionIdFromFile(file);
      runSql(
        `INSERT INTO sessions (session_id, cwd, project_root, source, started_at, last_seen_at, model, codex_version)
          VALUES (?1, '', '', ?2, ?3, ?4, '', '')
          ON CONFLICT(session_id) DO UPDATE SET last_seen_at = excluded.last_seen_at`,
        [sessionId, file.includes("archived_sessions") ? "archived_session_file" : "session_file", stat.birthtime.toISOString(), stat.mtime.toISOString()],
      );
      scanTranscript(file, sessionId);
      summary.sessions += 1;
    }
  }
}

function scanTranscript(file, sessionId) {
  const text = fs.readFileSync(file, "utf8");
  const lines = file.endsWith(".jsonl") ? text.split(/\r?\n/).filter(Boolean) : [text];
  for (const [index, line] of lines.entries()) {
    const obj = safeJsonParse(line, null);
    if (!obj) continue;
    const eventName = obj.type || obj.event || obj.hook_event_name || "transcript";
    const eventId = id("evt", `${file}:${index}:${line}`);
    const turnId = id("turn", `${sessionId}:${obj.turn_id || obj.request_id || obj.timestamp || Math.floor(index / 8)}`);
    runSql(
      `INSERT OR IGNORE INTO hook_events
        (event_id, session_id, turn_id, hook_event_name, tool_name, cwd, model, raw_json, created_at)
        VALUES (?1, ?2, ?3, ?4, ?5, '', ?6, ?7, ?8)`,
      [eventId, sessionId, turnId, eventName, obj.tool_name || obj.name || "", obj.model || "", JSON.stringify(obj), obj.timestamp || nowIso()],
    );
  }
}

function scanMemories(home, summary) {
  const dir = path.join(home, "memories");
  if (!fs.existsSync(dir)) {
    summary.missing.push(dir);
    return;
  }
  for (const file of walkFiles(dir, [".md", ".json", ".jsonl", ".txt"])) {
    const text = fs.readFileSync(file, "utf8");
    const stat = fs.statSync(file);
    runSql(
      `INSERT INTO memory_files (path, hash, bytes, preview, sensitive, updated_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6)
        ON CONFLICT(path) DO UPDATE SET
          hash = excluded.hash,
          bytes = excluded.bytes,
          preview = excluded.preview,
          sensitive = excluded.sensitive,
          updated_at = excluded.updated_at`,
      [file, hash(text), stat.size, stablePreview(text, 260), hasSensitiveText(text) ? 1 : 0, stat.mtime.toISOString()],
    );
    summary.memories += 1;
  }
}

function scanConfigFiles(home, cwd, summary) {
  const candidates = [
    [path.join(home, "config.toml"), "user_config"],
    [path.join(home, "hooks.json"), "user_hooks"],
    [path.join(home, "AGENTS.md"), "global_agents"],
    [path.join(cwd, ".codex", "config.toml"), "project_config"],
    [path.join(cwd, ".codex", "hooks.json"), "project_hooks"],
    ...agentFiles(cwd).map((file) => [file, "project_agents"]),
  ];
  for (const [file, kind] of candidates) {
    if (!fs.existsSync(file)) continue;
    const text = fs.readFileSync(file, "utf8");
    const stat = fs.statSync(file);
    runSql(
      `INSERT INTO config_files (path, kind, hash, bytes, preview, updated_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6)
        ON CONFLICT(path) DO UPDATE SET
          kind = excluded.kind,
          hash = excluded.hash,
          bytes = excluded.bytes,
          preview = excluded.preview,
          updated_at = excluded.updated_at`,
      [file, kind, hash(text), stat.size, stablePreview(text, 320), stat.mtime.toISOString()],
    );
    summary.configs += 1;
  }
}

function agentFiles(cwd) {
  const out = [];
  let current = cwd;
  for (let i = 0; i < 8; i += 1) {
    const candidate = path.join(current, "AGENTS.md");
    if (fs.existsSync(candidate)) out.push(candidate);
    const parent = path.dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return out;
}

function sessionIdFromFile(file) {
  return path.basename(file).replace(/\.(jsonl|json)$/i, "");
}

function* walkFiles(root, extensions) {
  const entries = fs.readdirSync(root, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(root, entry.name);
    if (entry.isDirectory()) yield* walkFiles(full, extensions);
    if (entry.isFile() && extensions.some((ext) => full.endsWith(ext))) yield full;
  }
}
