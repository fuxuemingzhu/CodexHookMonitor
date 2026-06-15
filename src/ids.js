import crypto from "node:crypto";

export function hash(value) {
  return crypto.createHash("sha256").update(String(value ?? "")).digest("hex");
}

export function id(prefix, value) {
  return `${prefix}_${hash(value).slice(0, 24)}`;
}
