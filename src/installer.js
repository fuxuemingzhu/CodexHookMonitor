import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { codexHome, nowIso, safeJsonParse } from "./paths.js";

const HOOK_EVENTS = ["UserPromptSubmit", "PreToolUse", "PostToolUse", "PermissionRequest", "Stop", "PreCompact", "PostCompact", "SubagentStart", "SubagentStop"];

export function installHooks(options = {}) {
  const home = options.codexHome || codexHome();
  fs.mkdirSync(home, { recursive: true });
  const hooksPath = path.join(home, "hooks.json");
  const existing = fs.existsSync(hooksPath) ? safeJsonParse(fs.readFileSync(hooksPath, "utf8"), {}) : {};
  if (fs.existsSync(hooksPath)) {
    fs.copyFileSync(hooksPath, `${hooksPath}.bak.${Date.now()}`);
  }
  const merged = mergeHooks(existing);
  fs.writeFileSync(hooksPath, `${JSON.stringify(merged, null, 2)}\n`);
  return {
    hooks_path: hooksPath,
    installed_events: HOOK_EVENTS,
    otel_hint: `[otel]
environment = "local"
exporter = { otlp-http = { endpoint = "http://127.0.0.1:4318/v1/logs", protocol = "json" } }
log_user_prompt = false`,
  };
}

function mergeHooks(existing) {
  const out = { ...existing, hooks: { ...(existing.hooks || {}) } };
  for (const event of HOOK_EVENTS) {
    const matcher = ["PreToolUse", "PostToolUse", "PermissionRequest"].includes(event) ? ".*" : undefined;
    const command = `codex-hook-monitor hook ${event}`;
    const entry = {
      ...(matcher ? { matcher } : {}),
      hooks: [{ type: "command", command }],
    };
    const current = Array.isArray(out.hooks[event]) ? out.hooks[event] : [];
    const already = JSON.stringify(current).includes(command);
    out.hooks[event] = already ? current : [...current, entry];
  }
  return out;
}

export function doctor() {
  const home = codexHome();
  const hooksPath = path.join(home, "hooks.json");
  const configPath = path.join(home, "config.toml");
  const codexVersion = spawnSync("codex", ["--version"], { encoding: "utf8" });
  const hooksText = fs.existsSync(hooksPath) ? fs.readFileSync(hooksPath, "utf8") : "";
  const installed = HOOK_EVENTS.filter((event) => hooksText.includes(`hook ${event}`));
  return {
    checked_at: nowIso(),
    codex_cli: codexVersion.status === 0 ? codexVersion.stdout.trim() : "not found",
    codex_home: home,
    hooks_path: hooksPath,
    hooks_installed: installed.length,
    hooks_expected: HOOK_EVENTS.length,
    config_path: configPath,
    config_exists: fs.existsSync(configPath),
    sessions_exists: fs.existsSync(path.join(home, "sessions")),
    memories_exists: fs.existsSync(path.join(home, "memories")),
    dashboard: "http://127.0.0.1:3847",
  };
}
