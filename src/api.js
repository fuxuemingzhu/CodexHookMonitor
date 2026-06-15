import { ensureStore, execSql, one } from "./sqlite.js";

export function apiData() {
  ensureStore();
  return {
    summary: one(`
      SELECT
        (SELECT COUNT(*) FROM sessions) AS sessions,
        (SELECT COUNT(*) FROM hook_events) AS events,
        (SELECT COUNT(*) FROM tool_calls) AS tool_calls,
        (SELECT COUNT(*) FROM risk_events) AS risks,
        (SELECT COALESCE(SUM(input_tokens), 0) FROM token_usage) AS input_tokens,
        (SELECT COALESCE(SUM(cached_input_tokens), 0) FROM token_usage) AS cached_input_tokens,
        (SELECT COALESCE(SUM(output_tokens), 0) FROM token_usage) AS output_tokens
    `),
    sessions: execSql(`
      SELECT s.*,
        (SELECT COUNT(*) FROM hook_events h WHERE h.session_id = s.session_id) AS event_count,
        (SELECT COUNT(*) FROM tool_calls t WHERE t.session_id = s.session_id) AS tool_count,
        (SELECT COUNT(*) FROM risk_events r WHERE r.session_id = s.session_id) AS risk_count
      FROM sessions s
      ORDER BY COALESCE(s.last_seen_at, s.started_at) DESC
      LIMIT 100
    `),
    events: execSql(`
      SELECT hook_event_name, tool_name, session_id, turn_id, cwd, model, created_at, raw_json
      FROM hook_events
      ORDER BY created_at DESC
      LIMIT 500
    `),
    tools: execSql(`
      SELECT t.*, r.success, r.duration_ms, r.output_snippet, r.finished_at
      FROM tool_calls t
      LEFT JOIN tool_results r USING (tool_use_id)
      ORDER BY COALESCE(r.finished_at, t.started_at) DESC
      LIMIT 200
    `),
    risks: execSql(`SELECT * FROM risk_events ORDER BY created_at DESC LIMIT 100`),
    memories: execSql(`SELECT * FROM memory_files ORDER BY updated_at DESC LIMIT 200`),
    configs: execSql(`SELECT * FROM config_files ORDER BY kind ASC, updated_at DESC LIMIT 100`),
    tokens: execSql(`
      SELECT model,
        SUM(input_tokens) AS input_tokens,
        SUM(cached_input_tokens) AS cached_input_tokens,
        SUM(output_tokens) AS output_tokens,
        COUNT(*) AS events
      FROM token_usage
      GROUP BY model
      ORDER BY (SUM(input_tokens) + SUM(output_tokens)) DESC
    `),
  };
}
