import http from "node:http";
import { spawn } from "node:child_process";
import { apiData } from "./api.js";
import { scanCodexState } from "./scanner.js";

export function startServer({ host = "127.0.0.1", port = 3847, openBrowser = false } = {}) {
  const server = http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);
    try {
      if (url.pathname === "/api/state") return json(res, apiData());
      if (url.pathname === "/api/scan" && req.method === "POST") return json(res, scanCodexState());
      if (url.pathname === "/" || url.pathname === "/index.html") return html(res, page());
      return notFound(res);
    } catch (error) {
      res.writeHead(500, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: error.message }));
    }
  });

  server.listen(port, host, () => {
    const url = `http://${host}:${port}`;
    console.log(`CodexHookMonitor dashboard: ${url}`);
    if (openBrowser) openUrl(url);
  });
  return server;
}

function json(res, data) {
  res.writeHead(200, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(data));
}

function html(res, text) {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(text);
}

function notFound(res) {
  res.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
  res.end("not found");
}

function openUrl(url) {
  const command = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  spawn(command, args, { detached: true, stdio: "ignore" }).unref();
}

function page() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>CodexHookMonitor</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #f7f7f4;
      --ink: #1f2523;
      --muted: #68706b;
      --line: #d9ddd5;
      --panel: #ffffff;
      --accent: #0b6b61;
      --warn: #b3261e;
      --soft: #eef2ec;
      font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    }
    @media (prefers-color-scheme: dark) {
      :root { --bg: #111513; --ink: #ecefeb; --muted: #a8b0aa; --line: #303833; --panel: #191f1c; --soft: #202822; }
    }
    * { box-sizing: border-box; }
    body { margin: 0; background: var(--bg); color: var(--ink); }
    header { padding: 22px 28px 14px; border-bottom: 1px solid var(--line); background: var(--panel); position: sticky; top: 0; z-index: 2; }
    h1 { font-size: 24px; margin: 0 0 4px; letter-spacing: 0; }
    .sub { color: var(--muted); font-size: 13px; }
    main { padding: 18px 28px 36px; max-width: 1440px; margin: 0 auto; }
    .toolbar { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; margin-top: 14px; }
    button, select { border: 1px solid var(--line); background: var(--panel); color: var(--ink); border-radius: 6px; padding: 8px 10px; font: inherit; }
    button.primary { background: var(--accent); color: white; border-color: var(--accent); }
    .grid { display: grid; gap: 14px; }
    .metrics { grid-template-columns: repeat(7, minmax(120px, 1fr)); margin: 16px 0; }
    .metric { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 12px; min-height: 76px; }
    .metric b { display: block; font-size: 24px; line-height: 1.1; overflow-wrap: anywhere; }
    .metric span { color: var(--muted); font-size: 12px; }
    .layout { grid-template-columns: minmax(280px, 360px) 1fr; align-items: start; }
    section { margin-bottom: 14px; }
    h2 { font-size: 15px; margin: 0 0 9px; }
    .panel { background: var(--panel); border: 1px solid var(--line); border-radius: 8px; padding: 14px; }
    .list { display: grid; gap: 8px; }
    .row { border: 1px solid var(--line); background: var(--soft); border-radius: 8px; padding: 10px; cursor: pointer; }
    .row.active { outline: 2px solid var(--accent); }
    .row-title { font-weight: 650; overflow-wrap: anywhere; }
    .row-meta, .muted { color: var(--muted); font-size: 12px; }
    .tabs { display: flex; gap: 6px; margin-bottom: 12px; flex-wrap: wrap; }
    .tab[aria-selected="true"] { background: var(--accent); color: white; border-color: var(--accent); }
    .timeline { display: grid; gap: 10px; }
    .event { border-left: 3px solid var(--accent); padding: 8px 10px; background: var(--soft); border-radius: 0 8px 8px 0; }
    .event.risk { border-color: var(--warn); }
    pre { white-space: pre-wrap; overflow-wrap: anywhere; background: color-mix(in srgb, var(--panel), black 4%); border: 1px solid var(--line); border-radius: 6px; padding: 9px; max-height: 280px; overflow: auto; font-size: 12px; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { text-align: left; border-bottom: 1px solid var(--line); padding: 8px; vertical-align: top; overflow-wrap: anywhere; }
    th { color: var(--muted); font-weight: 600; }
    .badge { display: inline-flex; align-items: center; min-height: 20px; padding: 1px 7px; border-radius: 999px; background: var(--soft); border: 1px solid var(--line); font-size: 12px; }
    .bad { color: var(--warn); }
    @media (max-width: 920px) {
      header, main { padding-left: 16px; padding-right: 16px; }
      .metrics, .layout { grid-template-columns: 1fr; }
    }
  </style>
</head>
<body>
  <header>
    <h1>CodexHookMonitor</h1>
    <div class="sub">DevTools for Codex agents. Local events, tools, memory, context, tokens, and risk signals.</div>
    <div class="toolbar">
      <button class="primary" id="scan">Scan Codex State</button>
      <button id="refresh">Refresh</button>
      <select id="sessionFilter" aria-label="Session filter"></select>
    </div>
  </header>
  <main>
    <div class="grid metrics" id="metrics"></div>
    <div class="grid layout">
      <aside class="panel">
        <h2>Sessions</h2>
        <div class="list" id="sessions"></div>
      </aside>
      <div>
        <div class="tabs">
          <button class="tab" data-tab="timeline" aria-selected="true">Timeline</button>
          <button class="tab" data-tab="tools">Tools</button>
          <button class="tab" data-tab="tokens">Tokens</button>
          <button class="tab" data-tab="memory">Memory</button>
          <button class="tab" data-tab="context">Context</button>
          <button class="tab" data-tab="risks">Risks</button>
        </div>
        <section class="panel" id="content"></section>
      </div>
    </div>
  </main>
  <script>
    let state = null;
    let activeTab = "timeline";
    let activeSession = "all";

    const $ = (id) => document.getElementById(id);
    const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const fmt = (n) => Number(n || 0).toLocaleString();

    async function load() {
      state = await fetch("/api/state").then((r) => r.json());
      render();
    }

    function render() {
      renderMetrics();
      renderSessions();
      renderContent();
    }

    function renderMetrics() {
      const s = state.summary || {};
      $("metrics").innerHTML = [
        ["Sessions", s.sessions],
        ["Events", s.events],
        ["Tool Calls", s.tool_calls],
        ["Risks", s.risks],
        ["Input Tokens", s.input_tokens],
        ["Cached", s.cached_input_tokens],
        ["Output", s.output_tokens],
      ].map(([label, value]) => '<div class="metric"><b>' + fmt(value) + '</b><span>' + label + '</span></div>').join("");
    }

    function renderSessions() {
      $("sessionFilter").innerHTML = '<option value="all">All sessions</option>' + state.sessions.map((s) => '<option value="' + esc(s.session_id) + '">' + esc(s.session_id) + '</option>').join("");
      $("sessionFilter").value = activeSession;
      $("sessions").innerHTML = state.sessions.map((s) => {
        const active = s.session_id === activeSession ? " active" : "";
        return '<div class="row' + active + '" data-session="' + esc(s.session_id) + '"><div class="row-title">' + esc(s.session_id) + '</div><div class="row-meta">' + esc(s.source || "") + ' · ' + esc(s.last_seen_at || s.started_at || "") + '</div><div><span class="badge">' + fmt(s.event_count) + ' events</span> <span class="badge">' + fmt(s.tool_count) + ' tools</span> <span class="badge">' + fmt(s.risk_count) + ' risks</span></div></div>';
      }).join("") || '<div class="muted">No sessions yet. Run chm scan or install hooks.</div>';
      document.querySelectorAll("[data-session]").forEach((el) => el.onclick = () => { activeSession = el.dataset.session; render(); });
    }

    function filtered(rows) {
      return activeSession === "all" ? rows : rows.filter((r) => r.session_id === activeSession);
    }

    function renderContent() {
      if (activeTab === "timeline") return renderTimeline();
      if (activeTab === "tools") return renderTools();
      if (activeTab === "tokens") return renderTokens();
      if (activeTab === "memory") return renderMemory();
      if (activeTab === "context") return renderContext();
      if (activeTab === "risks") return renderRisks();
    }

    function renderTimeline() {
      const rows = filtered(state.events).slice(0, 160);
      $("content").innerHTML = '<h2>Session Timeline</h2><div class="timeline">' + rows.map((e) => {
        const raw = pretty(e.raw_json);
        return '<details class="event"><summary><b>' + esc(e.hook_event_name) + '</b> ' + esc(e.tool_name || "") + ' <span class="muted">' + esc(e.created_at || "") + '</span></summary><div class="muted">' + esc(e.session_id) + ' · ' + esc(e.turn_id || "") + '</div><pre>' + esc(raw) + '</pre></details>';
      }).join("") + '</div>';
    }

    function renderTools() {
      const rows = filtered(state.tools);
      $("content").innerHTML = '<h2>Tool Activity</h2>' + table(["Tool", "Input", "Success", "Duration", "Output"], rows.map((r) => [r.tool_name, r.input_preview, r.success === null ? "" : (r.success ? "yes" : "no"), r.duration_ms ? r.duration_ms + " ms" : "", r.output_snippet]));
    }

    function renderTokens() {
      $("content").innerHTML = '<h2>Token Meter</h2>' + table(["Model", "Input", "Cached", "Output", "Events"], state.tokens.map((r) => [r.model || "unknown", fmt(r.input_tokens), fmt(r.cached_input_tokens), fmt(r.output_tokens), fmt(r.events)]));
    }

    function renderMemory() {
      $("content").innerHTML = '<h2>Memory Center</h2>' + table(["File", "Bytes", "Sensitive", "Updated", "Preview"], state.memories.map((r) => [r.path, fmt(r.bytes), r.sensitive ? "check" : "no", r.updated_at, r.preview]));
    }

    function renderContext() {
      $("content").innerHTML = '<h2>Context Inspector</h2>' + table(["Kind", "File", "Bytes", "Updated", "Preview"], state.configs.map((r) => [r.kind, r.path, fmt(r.bytes), r.updated_at, r.preview]));
    }

    function renderRisks() {
      const rows = filtered(state.risks);
      $("content").innerHTML = '<h2>Risk Alerts</h2>' + table(["Severity", "Rule", "Message", "When", "Evidence"], rows.map((r) => [r.severity, r.rule_id, r.message, r.created_at, r.evidence]));
    }

    function table(headers, rows) {
      return '<table><thead><tr>' + headers.map((h) => '<th>' + esc(h) + '</th>').join("") + '</tr></thead><tbody>' + rows.map((row) => '<tr>' + row.map((c) => '<td>' + esc(c) + '</td>').join("") + '</tr>').join("") + '</tbody></table>';
    }

    function pretty(text) {
      try { return JSON.stringify(JSON.parse(text), null, 2); } catch { return text || ""; }
    }

    document.querySelectorAll(".tab").forEach((button) => button.onclick = () => {
      activeTab = button.dataset.tab;
      document.querySelectorAll(".tab").forEach((b) => b.setAttribute("aria-selected", String(b === button)));
      renderContent();
    });
    $("refresh").onclick = load;
    $("scan").onclick = async () => { await fetch("/api/scan", { method: "POST" }); await load(); };
    $("sessionFilter").onchange = (e) => { activeSession = e.target.value; render(); };
    load();
  </script>
</body>
</html>`;
}
