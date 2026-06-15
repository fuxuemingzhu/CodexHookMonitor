import { ingestHookPayload, readStdin } from "./ingest.js";
import { scanCodexState } from "./scanner.js";
import { installHooks, doctor } from "./installer.js";
import { exportJsonl, exportMarkdown } from "./exporter.js";
import { startServer } from "./server.js";
import { startOtelServer } from "./otel.js";
import { ensureStore } from "./sqlite.js";
import { dbPath } from "./paths.js";

export async function main(argv) {
  const [command = "help", ...args] = argv;
  if (command === "hook") return commandHook(args);
  if (command === "scan") return commandScan();
  if (command === "install") return commandInstall();
  if (command === "doctor" || command === "status") return commandDoctor();
  if (command === "export") return commandExport(args);
  if (command === "open" || command === "server") return commandOpen(args);
  if (command === "otel") return commandOtel(args);
  if (command === "help" || command === "--help" || command === "-h") return printHelp();
  throw new Error(`Unknown command: ${command}\nRun chm help.`);
}

function commandHook(args) {
  const eventName = args[0] || "";
  const result = ingestHookPayload(readStdin(), eventName);
  process.stdout.write(`${JSON.stringify({ ok: true, ...result })}\n`);
}

function commandScan() {
  console.log(JSON.stringify(scanCodexState(), null, 2));
}

function commandInstall() {
  const result = installHooks();
  console.log(`Installed CodexHookMonitor hooks at ${result.hooks_path}`);
  console.log("");
  console.log("Optional OTel config snippet for ~/.codex/config.toml:");
  console.log(result.otel_hint);
  console.log("");
  console.log("Run `codex /hooks` or the Codex hooks UI to review and trust the hooks if prompted.");
}

function commandDoctor() {
  ensureStore();
  const result = doctor();
  console.log("CodexHookMonitor Doctor");
  console.log(`Codex CLI: ${result.codex_cli}`);
  console.log(`Codex Home: ${result.codex_home}`);
  console.log(`Database: ${dbPath()}`);
  console.log(`Hooks: ${result.hooks_installed}/${result.hooks_expected} installed`);
  console.log(`Config: ${result.config_exists ? "found" : "missing"} (${result.config_path})`);
  console.log(`Sessions: ${result.sessions_exists ? "found" : "missing"}`);
  console.log(`Memories: ${result.memories_exists ? "found" : "missing"}`);
  console.log(`Dashboard: ${result.dashboard}`);
}

function commandExport(args) {
  const format = args.includes("--md") || args.includes("--markdown") ? "md" : "jsonl";
  const outputIndex = args.findIndex((arg) => arg === "-o" || arg === "--output");
  const output = outputIndex >= 0 ? args[outputIndex + 1] : "";
  const text = format === "md" ? exportMarkdown(output) : exportJsonl(output);
  if (output) console.log(`Exported ${format} to ${output}`);
  else process.stdout.write(text);
}

function commandOpen(args) {
  const portArg = args.find((arg) => arg.startsWith("--port="));
  const port = portArg ? Number(portArg.split("=")[1]) : 3847;
  startServer({ port, openBrowser: args.includes("--browser") });
}

function commandOtel(args) {
  const portArg = args.find((arg) => arg.startsWith("--port="));
  const port = portArg ? Number(portArg.split("=")[1]) : 4318;
  startOtelServer({ port });
}

function printHelp() {
  console.log(`CodexHookMonitor

Usage:
  chm install              Install user-level Codex hooks
  chm doctor               Check Codex, hooks, state paths, and dashboard URL
  chm scan                 Scan $CODEX_HOME sessions, memories, config, AGENTS.md
  chm hook <EventName>     Ingest one Codex hook JSON payload from stdin
  chm open [--browser]     Start local dashboard on http://127.0.0.1:3847
  chm otel                 Start OTLP HTTP logs receiver on 127.0.0.1:4318
  chm export [--md] [-o]   Export observed events as JSONL or Markdown

Environment:
  CODEX_HOME               Defaults to ~/.codex
  CHM_HOME                 Defaults to ~/.codex-hook-monitor
  CHM_DB                   Defaults to $CHM_HOME/chm.sqlite
`);
}
