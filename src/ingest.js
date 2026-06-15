import fs from "node:fs";
import { ensureStore, runSql } from "./sqlite.js";
import { nowIso, safeJsonParse, stablePreview } from "./paths.js";
import { hash, id } from "./ids.js";
import { detectRisks } from "./risk.js";

export function readStdin() {
  return fs.readFileSync(0, "utf8");
}

export function ingestHookPayload(payload, eventNameFromArg = "") {
  ensureStore();
  const now = nowIso();
  const raw = typeof payload === "string" ? payload : JSON.stringify(payload);
  const event = typeof payload === "string" ? safeJsonParse(payload, {}) : payload;
  const hookEventName = event.hook_event_name || eventNameFromArg || "Unknown";
  const sessionId = event.session_id || event.sessionId || "unknown";
  const turnId = inferTurnId(event, sessionId);
  const toolName = event.tool_name || event.toolName || event.tool?.name || "";
  const eventId = id("evt", `${now}:${hookEventName}:${sessionId}:${raw}`);

  upsertSession({ sessionId, event, now });
  maybeUpsertTurn({ turnId, sessionId, event, now, hookEventName });

  runSql(
    `INSERT OR IGNORE INTO hook_events
      (event_id, session_id, turn_id, hook_event_name, tool_name, cwd, model, raw_json, created_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)`,
    [eventId, sessionId, turnId, hookEventName, toolName, event.cwd || "", event.model || "", raw, now],
  );

  if (hookEventName === "PreToolUse") {
    upsertToolCall({ event, sessionId, turnId, toolName, now });
  }
  if (hookEventName === "PostToolUse") {
    upsertToolResult({ event, now });
  }
  if (hookEventName === "PermissionRequest") {
    upsertApproval({ eventId, event, sessionId, turnId, toolName, now });
  }
  if (hookEventName === "Stop") {
    runSql(`UPDATE turns SET stopped_at = COALESCE(stopped_at, ?1) WHERE turn_id = ?2`, [now, turnId]);
  }
  ingestTokenUsage({ eventId, event, sessionId, turnId, now });
  ingestRisks({ event, sessionId, turnId, eventId, now });

  return { event_id: eventId, session_id: sessionId, turn_id: turnId, hook_event_name: hookEventName };
}

function upsertSession({ sessionId, event, now }) {
  runSql(
    `INSERT INTO sessions (session_id, cwd, project_root, source, started_at, last_seen_at, model, codex_version)
      VALUES (?1, ?2, ?3, ?4, ?5, ?5, ?6, ?7)
      ON CONFLICT(session_id) DO UPDATE SET
        cwd = COALESCE(NULLIF(excluded.cwd, ''), sessions.cwd),
        project_root = COALESCE(NULLIF(excluded.project_root, ''), sessions.project_root),
        last_seen_at = excluded.last_seen_at,
        model = COALESCE(NULLIF(excluded.model, ''), sessions.model),
        codex_version = COALESCE(NULLIF(excluded.codex_version, ''), sessions.codex_version)`,
    [
      sessionId,
      event.cwd || "",
      event.project_root || event.projectRoot || "",
      "hook",
      now,
      event.model || "",
      event.codex_version || event.codexVersion || "",
    ],
  );
}

function maybeUpsertTurn({ turnId, sessionId, event, now, hookEventName }) {
  const prompt = event.prompt || event.user_prompt || event.message || "";
  const startedAt = hookEventName === "UserPromptSubmit" ? now : "";
  runSql(
    `INSERT INTO turns (turn_id, session_id, prompt_hash, prompt_preview, started_at, stopped_at)
      VALUES (?1, ?2, ?3, ?4, COALESCE(NULLIF(?5, ''), ?6), NULL)
      ON CONFLICT(turn_id) DO UPDATE SET
        prompt_hash = COALESCE(NULLIF(excluded.prompt_hash, ''), turns.prompt_hash),
        prompt_preview = COALESCE(NULLIF(excluded.prompt_preview, ''), turns.prompt_preview),
        started_at = COALESCE(turns.started_at, excluded.started_at)`,
    [turnId, sessionId, prompt ? hash(prompt) : "", stablePreview(prompt), startedAt, now],
  );
}

function upsertToolCall({ event, sessionId, turnId, toolName, now }) {
  const toolUseId = event.tool_use_id || event.toolUseId || id("tool", `${sessionId}:${turnId}:${toolName}:${JSON.stringify(event.tool_input || event.input || event)}`);
  const input = event.tool_input ?? event.input ?? event.tool?.input ?? {};
  runSql(
    `INSERT INTO tool_calls
      (tool_use_id, session_id, turn_id, tool_name, input_json, input_preview, started_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
      ON CONFLICT(tool_use_id) DO UPDATE SET
        input_json = excluded.input_json,
        input_preview = excluded.input_preview`,
    [toolUseId, sessionId, turnId, toolName, JSON.stringify(input), stablePreview(input, 300), now],
  );
}

function upsertToolResult({ event, now }) {
  const sessionId = event.session_id || "unknown";
  const turnId = inferTurnId(event, sessionId);
  const toolName = event.tool_name || event.toolName || "";
  const toolUseId = event.tool_use_id || event.toolUseId || id("tool", `${sessionId}:${turnId}:${toolName}:${JSON.stringify(event.tool_input || event.input || {})}`);
  const response = event.tool_response ?? event.response ?? event.result ?? {};
  const success = event.success === false || event.error ? 0 : 1;
  runSql(
    `INSERT INTO tool_results
      (tool_use_id, response_json, success, duration_ms, output_snippet, finished_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6)
      ON CONFLICT(tool_use_id) DO UPDATE SET
        response_json = excluded.response_json,
        success = excluded.success,
        duration_ms = excluded.duration_ms,
        output_snippet = excluded.output_snippet,
        finished_at = excluded.finished_at`,
    [toolUseId, JSON.stringify(response), success, Number(event.duration_ms || event.durationMs || 0), stablePreview(response, 500), now],
  );
}

function upsertApproval({ eventId, event, sessionId, turnId, toolName, now }) {
  runSql(
    `INSERT OR REPLACE INTO approval_events
      (event_id, session_id, turn_id, tool_name, decision, source, reason, created_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
    [eventId, sessionId, turnId, toolName, event.decision || "", event.source || "", event.reason || event.message || "", now],
  );
}

function ingestTokenUsage({ eventId, event, sessionId, turnId, now }) {
  const usage = event.usage || event.token_usage || event.response?.usage || event.tool_response?.usage || {};
  const input = usage.input_tokens || usage.prompt_tokens || usage.input || 0;
  const cached = usage.cached_input_tokens || usage.cached_tokens || 0;
  const output = usage.output_tokens || usage.completion_tokens || usage.output || 0;
  if (!input && !cached && !output) return;
  runSql(
    `INSERT OR REPLACE INTO token_usage
      (event_id, session_id, turn_id, model, input_tokens, cached_input_tokens, output_tokens, created_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
    [eventId, sessionId, turnId, event.model || "", input, cached, output, now],
  );
}

function ingestRisks({ event, sessionId, turnId, eventId, now }) {
  const text = JSON.stringify({
    tool_name: event.tool_name,
    tool_input: event.tool_input ?? event.input,
    tool_response: event.tool_response ?? event.response,
    prompt: event.prompt || event.user_prompt,
  });
  for (const risk of detectRisks(text)) {
    runSql(
      `INSERT OR IGNORE INTO risk_events
        (id, session_id, turn_id, severity, rule_id, message, evidence, created_at)
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
      [id("risk", `${eventId}:${risk.rule_id}`), sessionId, turnId, risk.severity, risk.rule_id, risk.message, risk.evidence, now],
    );
  }
}

function inferTurnId(event, sessionId) {
  if (event.turn_id || event.turnId) return event.turn_id || event.turnId;
  const transcript = event.transcript_path || event.transcriptPath || "";
  const prompt = event.prompt || event.user_prompt || "";
  const basis = event.current_turn_id || event.request_id || event.invocation_id || prompt || transcript || sessionId;
  return id("turn", `${sessionId}:${basis}`);
}
