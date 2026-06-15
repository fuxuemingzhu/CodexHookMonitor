const RULES = [
  {
    id: "shell-dangerous-delete",
    severity: "high",
    pattern: /\brm\s+(-[^\s]*r[^\s]*f|-[^\s]*f[^\s]*r)\b|Remove-Item\b.*\s-Recurse\b.*\s-Force\b/i,
    message: "Dangerous recursive delete command",
  },
  {
    id: "shell-curl-pipe-shell",
    severity: "high",
    pattern: /\b(curl|wget)\b.+\|\s*(sh|bash|zsh|pwsh|powershell)\b/i,
    message: "Remote script piped into a shell",
  },
  {
    id: "secret-in-output",
    severity: "medium",
    pattern: /(sk-[A-Za-z0-9_-]{20,}|ghp_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/,
    message: "Potential secret material observed",
  },
  {
    id: "sensitive-file-read",
    severity: "medium",
    pattern: /(\.env(\.|$)|id_rsa|id_ed25519|\.pem\b|credentials|secrets?)/i,
    message: "Sensitive path or credential filename referenced",
  },
];

export function detectRisks(text) {
  if (!text) return [];
  return RULES.filter((rule) => rule.pattern.test(text)).map((rule) => ({
    rule_id: rule.id,
    severity: rule.severity,
    message: rule.message,
    evidence: text.slice(0, 500),
  }));
}

export function hasSensitiveText(text) {
  return detectRisks(text).some((risk) => risk.rule_id === "secret-in-output" || risk.rule_id === "sensitive-file-read");
}
