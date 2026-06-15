# CodexHookMonitor

CodexHookMonitor is a local-first DevTools and flight recorder for Codex agents. It records official hook events, scans local Codex state, stores observations in SQLite, and serves a dashboard on `127.0.0.1`.

This MVP intentionally avoids binary patching, TLS interception, cloud sync, or hidden reasoning claims. It focuses on observable Codex surfaces: hooks, session files, memories, config, AGENTS.md, tool traces, token usage fields, and risk signals.

## What Works

- `chm hook <EventName>` ingests Codex hook JSON from stdin.
- `chm install` writes user-level hooks to `~/.codex/hooks.json` and backs up any existing file first.
- `chm scan` passively scans `$CODEX_HOME/sessions`, `$CODEX_HOME/archived_sessions`, `$CODEX_HOME/memories`, config files, hooks, and AGENTS.md.
- `chm doctor` checks Codex CLI, Codex home, hooks, sessions, memories, and dashboard URL.
- `chm open` starts the local dashboard.
- `chm otel` starts a minimal OTLP HTTP logs receiver on `127.0.0.1:4318/v1/logs`.
- `chm export` emits JSONL or Markdown.

## Quick Start

```bash
npm link
chm doctor
chm scan
chm open
```

Open [http://127.0.0.1:3847](http://127.0.0.1:3847).

## Install Hooks

```bash
chm install
```

The installer updates `~/.codex/hooks.json` with commands like:

```json
{
  "type": "command",
  "command": "codex-hook-monitor hook PreToolUse"
}
```

It covers `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `PermissionRequest`, `Stop`, compact events, and subagent start/stop events. After installing, review and trust hooks through Codex if prompted.

## OTel Token And Latency Events

Add this manually to `~/.codex/config.toml` when you want Codex to export local OTel logs:

```toml
[otel]
environment = "local"
exporter = { otlp-http = { endpoint = "http://127.0.0.1:4318/v1/logs", protocol = "json" } }
log_user_prompt = false
```

Then run:

```bash
chm otel
```

The receiver stores raw OTel records as `otel.*` events and extracts common token attributes such as `gen_ai.usage.input_tokens`, `gen_ai.usage.cached_input_tokens`, and `gen_ai.usage.output_tokens` into the token meter.

## Data Model

The local SQLite DB defaults to `~/.codex-hook-monitor/chm.sqlite` and includes:

- `sessions`
- `turns`
- `hook_events`
- `tool_calls`
- `tool_results`
- `approval_events`
- `token_usage`
- `memory_files`
- `config_files`
- `file_changes`
- `risk_events`

Raw hook events are retained so schema changes can be replayed later.

## Privacy Defaults

- Data stays local by default.
- Prompt previews are truncated and prompt hashes are stored for turn identity.
- Full raw hook payloads are stored locally for replay and export.
- Memory files are scanned for previews, hashes, byte counts, and sensitive-looking content.
- The dashboard binds to `127.0.0.1` only.

## Smoke Test

```bash
npm run test:smoke
```

The smoke test uses temporary `CODEX_HOME` and `CHM_HOME` directories, simulates a dangerous tool call, checks risk capture, and verifies export.

## Roadmap

- OTLP HTTP receiver for Codex token, latency, and API events.
- Diff attribution for `apply_patch` and file changes.
- Memory diff/provenance views.
- Context bloat analyzer for AGENTS.md, skills, MCP descriptions, and memories.
- Policy mode for explicit user-approved blocking rules.
- Packaged standalone binary.
