import fs from "node:fs";
import { ensureStore, execSql } from "./sqlite.js";

export function exportJsonl(outputPath = "") {
  ensureStore();
  const rows = execSql(`SELECT * FROM hook_events ORDER BY created_at ASC`);
  const text = rows.map((row) => JSON.stringify(row)).join("\n") + (rows.length ? "\n" : "");
  if (outputPath) fs.writeFileSync(outputPath, text);
  return text;
}

export function exportMarkdown(outputPath = "") {
  ensureStore();
  const sessions = execSql(`
    SELECT s.*,
      (SELECT COUNT(*) FROM hook_events h WHERE h.session_id = s.session_id) AS event_count,
      (SELECT COUNT(*) FROM tool_calls t WHERE t.session_id = s.session_id) AS tool_count,
      (SELECT COUNT(*) FROM risk_events r WHERE r.session_id = s.session_id) AS risk_count
    FROM sessions s
    ORDER BY COALESCE(last_seen_at, started_at) DESC
    LIMIT 50`);
  const lines = ["# CodexHookMonitor Export", ""];
  for (const session of sessions) {
    lines.push(`## ${session.session_id}`);
    lines.push("");
    lines.push(`- Source: ${session.source || "unknown"}`);
    lines.push(`- CWD: ${session.cwd || ""}`);
    lines.push(`- Last Seen: ${session.last_seen_at || session.started_at || ""}`);
    lines.push(`- Events: ${session.event_count}`);
    lines.push(`- Tool Calls: ${session.tool_count}`);
    lines.push(`- Risks: ${session.risk_count}`);
    lines.push("");
    const events = execSql(
      `SELECT hook_event_name, tool_name, created_at, raw_json
       FROM hook_events WHERE session_id = ?1 ORDER BY created_at ASC LIMIT 200`,
      [session.session_id],
    );
    for (const event of events) {
      lines.push(`### ${event.created_at || ""} ${event.hook_event_name}${event.tool_name ? `: ${event.tool_name}` : ""}`);
      lines.push("");
      lines.push("```json");
      lines.push(prettyJson(event.raw_json));
      lines.push("```");
      lines.push("");
    }
  }
  const text = `${lines.join("\n")}\n`;
  if (outputPath) fs.writeFileSync(outputPath, text);
  return text;
}

function prettyJson(text) {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
}
