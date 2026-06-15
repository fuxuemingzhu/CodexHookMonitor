import http from "node:http";
import { ingestHookPayload } from "./ingest.js";

export function startOtelServer({ host = "127.0.0.1", port = 4318 } = {}) {
  const server = http.createServer(async (req, res) => {
    if (req.method !== "POST" || req.url !== "/v1/logs") {
      res.writeHead(404);
      res.end();
      return;
    }
    try {
      const body = await readBody(req);
      const count = ingestOtelLogs(JSON.parse(body || "{}"));
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, records: count }));
    } catch (error) {
      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: error.message }));
    }
  });
  server.listen(port, host, () => {
    console.log(`CodexHookMonitor OTLP HTTP receiver: http://${host}:${port}/v1/logs`);
  });
  return server;
}

export function ingestOtelLogs(payload) {
  let count = 0;
  for (const resourceLog of payload.resourceLogs || []) {
    const resource = attrs(resourceLog.resource?.attributes);
    for (const scopeLog of resourceLog.scopeLogs || resourceLog.instrumentationLibraryLogs || []) {
      for (const record of scopeLog.logRecords || []) {
        const attributes = { ...resource, ...attrs(record.attributes) };
        const body = otelValue(record.body);
        const event = {
          session_id: attributes["codex.session_id"] || attributes.session_id || attributes["service.instance.id"] || "otel",
          turn_id: attributes["codex.turn_id"] || attributes.turn_id || "",
          hook_event_name: `otel.${attributes["event.name"] || attributes.name || record.severityText || "log"}`,
          model: attributes["gen_ai.request.model"] || attributes.model || attributes["codex.model"] || "",
          tool_name: attributes["gen_ai.tool.name"] || attributes.tool_name || "",
          cwd: attributes["process.command_args"] || "",
          usage: {
            input_tokens: num(attributes["gen_ai.usage.input_tokens"] || attributes.input_tokens || body?.usage?.input_tokens),
            cached_input_tokens: num(attributes["gen_ai.usage.cached_input_tokens"] || attributes.cached_input_tokens || body?.usage?.cached_input_tokens),
            output_tokens: num(attributes["gen_ai.usage.output_tokens"] || attributes.output_tokens || body?.usage?.output_tokens),
          },
          otel: { attributes, body, observedTimeUnixNano: record.observedTimeUnixNano, timeUnixNano: record.timeUnixNano },
        };
        ingestHookPayload(event, event.hook_event_name);
        count += 1;
      }
    }
  }
  return count;
}

function attrs(values = []) {
  return Object.fromEntries(values.map((item) => [item.key, otelValue(item.value)]));
}

function otelValue(value) {
  if (!value || typeof value !== "object") return value;
  if ("stringValue" in value) return value.stringValue;
  if ("intValue" in value) return Number(value.intValue);
  if ("doubleValue" in value) return Number(value.doubleValue);
  if ("boolValue" in value) return Boolean(value.boolValue);
  if ("bytesValue" in value) return value.bytesValue;
  if ("kvlistValue" in value) return attrs(value.kvlistValue.values || []);
  if ("arrayValue" in value) return (value.arrayValue.values || []).map(otelValue);
  return value;
}

function num(value) {
  const number = Number(value || 0);
  return Number.isFinite(number) ? number : 0;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 5_000_000) {
        reject(new Error("request too large"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}
