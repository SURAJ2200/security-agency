export const EMAIL_TEMPLATE_KEYS = [
  "email_verification",
  "otp_verification",
  "password_reset",
  "user_invitation",
  "site_update",
] as const;

export type EmailTemplateKey = (typeof EMAIL_TEMPLATE_KEYS)[number];

export const COMMON_BRANDING_VARIABLES = [
  "companyName",
  "logoUrl",
  "primaryColor",
  "accentColor",
  "supportEmail",
  "footerText",
  "copyrightText",
  "appBaseUrl",
] as const;

export const ALLOWED_TEMPLATE_VARIABLES: Record<EmailTemplateKey, readonly string[]> = {
  email_verification: [
    ...COMMON_BRANDING_VARIABLES,
    "recipientName",
    "recipientEmail",
    "verificationUrl",
    "resendUrl",
    "expiresInMinutes",
    "securityNotice",
  ],
  otp_verification: [
    ...COMMON_BRANDING_VARIABLES,
    "recipientName",
    "recipientEmail",
    "otpCode",
    "purposeLabel",
    "expiresInMinutes",
    "securityWarning",
  ],
  password_reset: [
    ...COMMON_BRANDING_VARIABLES,
    "recipientName",
    "recipientEmail",
    "resetUrl",
    "expiresInMinutes",
    "otpCode",
    "securityNotice",
  ],
  user_invitation: [
    ...COMMON_BRANDING_VARIABLES,
    "recipientName",
    "recipientEmail",
    "inviterName",
    "organizationName",
    "roleName",
    "designation",
    "acceptUrl",
    "expiresAtLabel",
    "expiresInHours",
    "securityNotice",
  ],
  site_update: [
    ...COMMON_BRANDING_VARIABLES,
    "recipientName",
    "updateTitle",
    "updateSummary",
    "updateBody",
    "updateCategory",
    "updatePriority",
    "publishedAt",
    "portalUrl",
  ],
};

export function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeUrl(rawUrl: unknown): string {
  const value = String(rawUrl ?? "").trim();
  if (!value) return "#";
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  try {
    const parsed = new URL(value);
    if (["http:", "https:", "mailto:"].includes(parsed.protocol)) {
      return parsed.toString();
    }
  } catch {
    // Reject non-URL schemes
  }
  return "#";
}

export function sanitizeEmailHtml(html: string): string {
  return String(html || "")
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, "")
    .replace(/<iframe\b[^<]*(?:(?!<\/iframe>)<[^<]*)*<\/iframe>/gi, "")
    .replace(/<(object|embed|applet|form|base|meta|link)\b[^>]*\/?>/gi, "")
    .replace(/<\/(object|embed|applet|form|iframe|script)>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/javascript\s*:/gi, "")
    .replace(/vbscript\s*:/gi, "")
    .replace(/data\s*:\s*text\/html/gi, "");
}

export function extractTemplateVariables(text: string): string[] {
  const found = new Set<string>();
  const regex = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    found.add(match[1]);
  }
  return Array.from(found);
}

export function validateTemplateVariables(
  templateKey: EmailTemplateKey,
  subject: string,
  html: string,
  text: string,
): { valid: boolean; unknownVariables: string[]; dangerousContent: string[] } {
  const allowed = new Set<string>(ALLOWED_TEMPLATE_VARIABLES[templateKey]);
  const used = new Set([
    ...extractTemplateVariables(subject),
    ...extractTemplateVariables(html),
    ...extractTemplateVariables(text),
  ]);
  const unknownVariables = Array.from(used).filter((key) => !allowed.has(key));

  const dangerousContent: string[] = [];
  if (/<script\b/i.test(html)) dangerousContent.push("<script> tags are prohibited");
  if (/<iframe\b/i.test(html)) dangerousContent.push("<iframe> tags are prohibited");
  if (/\son[a-z]+\s*=/i.test(html)) dangerousContent.push("Inline event handlers (on*) are prohibited");
  if (/javascript\s*:/i.test(html)) dangerousContent.push("javascript: URLs are prohibited");

  return {
    valid: unknownVariables.length === 0 && dangerousContent.length === 0,
    unknownVariables,
    dangerousContent,
  };
}

export function isValidEmailAddress(email: string): boolean {
  const trimmed = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) && trimmed.length <= 254;
}

export function redactSensitiveForLogs(input: string): string {
  return String(input || "")
    .replace(/([?&](?:token|code|otp|secret)=)[^&\s"']+/gi, "$1[REDACTED]")
    .replace(/\b(\d{6})\b/g, (m, digits) => (input.toLowerCase().includes("otp") || input.toLowerCase().includes("code") ? "[REDACTED]" : digits))
    .replace(/(re_[a-zA-Z0-9_]{8,})/g, "[REDACTED_API_KEY]");
}

const SENSITIVE_META_KEYS = new Set([
  "otp",
  "otpCode",
  "code",
  "token",
  "rawToken",
  "resetToken",
  "inviteToken",
  "verificationToken",
  "resetUrl",
  "acceptUrl",
  "verificationUrl",
  "apiKey",
  "password",
  "secret",
]);

export function sanitizeMetadataForLogs(meta: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!meta) return {};
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SENSITIVE_META_KEYS.has(k)) continue;
    clean[k] = typeof v === "string" ? redactSensitiveForLogs(v) : v;
  }
  return clean;
}
