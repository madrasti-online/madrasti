const SENSITIVE_KEY =
  /(password|passwd|secret|token|api[_-]?key|authorization|refresh|access[_-]?token|jwt|private[_-]?key|credential|ssn|card[_-]?number|cvv)/i;

const PEM_RE = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/i;
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const PHONE_RE = /(?:\+?\d{1,3}[\s-]?)?(?:\(?\d{2,4}\)?[\s-]?)?\d{3,4}[\s-]?\d{3,4}/g;

/** Tables that must never return row samples (auth / billing / secrets / PII-heavy). */
export const BLOCKED_SAMPLE_TABLES = new Set([
  "users",
  "user_roles",
  "refresh_tokens",
  "password_reset_tokens",
  "oauth_accounts",
  "oauth_identities",
  "api_keys",
  "payment_methods",
  "payments",
  "invoices",
  "stripe_customers",
  "audit_logs",
  "sessions",
  "platform_settings",
  "platform_hr_settings",
  "account_documents",
  "bank_transfer_requests",
]);

export function isBlockedSampleTable(table: string): boolean {
  return BLOCKED_SAMPLE_TABLES.has(table.toLowerCase());
}

function redactString(value: string): string {
  if (PEM_RE.test(value)) return "[redacted]";
  return value.replace(EMAIL_RE, "[email]").replace(PHONE_RE, (m) => (m.replace(/\D/g, "").length >= 8 ? "[phone]" : m));
}

function settingName(row: Record<string, unknown>): string {
  for (const field of ["key", "setting_key", "name"]) {
    const value = row[field];
    if (typeof value === "string" && value) return value;
  }
  return "";
}

export function sanitizeValue(key: string, value: unknown): unknown {
  if (SENSITIVE_KEY.test(key)) {
    return value == null || value === "" ? value : "[redacted]";
  }
  if (typeof value === "string") {
    if (PEM_RE.test(value)) return "[redacted]";
    if (value.length > 500) {
      return redactString(value.slice(0, 500)) + "…";
    }
    return redactString(value);
  }
  if (Buffer.isBuffer(value)) {
    return `[binary ${value.length} bytes]`;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((v, i) => sanitizeValue(String(i), v));
  }
  if (value && typeof value === "object") {
    return sanitizeRow(value as Record<string, unknown>);
  }
  return value;
}

export function sanitizeRow(row: Record<string, unknown>): Record<string, unknown> {
  const secretSetting = SENSITIVE_KEY.test(settingName(row));
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (secretSetting && (k === "value" || k === "setting_value")) {
      out[k] = v == null || v === "" ? v : "[redacted]";
      continue;
    }
    out[k] = sanitizeValue(k, v);
  }
  return out;
}
