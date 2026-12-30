import { createHmac, timingSafeEqual } from "node:crypto";
import type {
  EmailProviderAdapter,
  ProviderConfigurationStatus,
  SendEmailRequest,
  SendEmailResponse,
} from "./email-provider.js";

export interface ResendProviderOptions {
  apiKey?: string | null;
  fromEmail?: string | null;
  fromName?: string | null;
  replyToEmail?: string | null;
  webhookSecret?: string | null;
  appBaseUrl?: string | null;
  fetchImpl?: typeof fetch;
}

export class ResendProvider implements EmailProviderAdapter {
  readonly name = "resend";
  private readonly options: ResendProviderOptions;

  constructor(options: ResendProviderOptions = {}) {
    this.options = options;
  }

  private getApiKey(): string {
    return (this.options.apiKey ?? process.env.RESEND_API_KEY ?? "").trim();
  }

  private getFromEmail(override?: string | null): string {
    return (override ?? this.options.fromEmail ?? process.env.EMAIL_FROM ?? "").trim();
  }

  private getReplyTo(override?: string | null): string | null {
    const val = (override ?? this.options.replyToEmail ?? process.env.EMAIL_REPLY_TO ?? "").trim();
    return val || null;
  }

  private getAppBaseUrl(override?: string | null): string {
    return (
      override ??
      this.options.appBaseUrl ??
      process.env.APP_BASE_URL ??
      process.env.FRONTEND_URL ??
      process.env.WEB_ORIGIN ??
      "http://localhost:5173"
    )
      .trim()
      .replace(/\/+$/, "");
  }

  private getWebhookSecret(): string {
    return (this.options.webhookSecret ?? process.env.EMAIL_WEBHOOK_SECRET ?? "").trim();
  }

  isConfigured(): boolean {
    return Boolean(this.getApiKey() && this.getFromEmail());
  }

  getConfigurationStatus(overrides?: {
    fromEmail?: string | null;
    fromName?: string | null;
    replyToEmail?: string | null;
    appBaseUrl?: string | null;
    enabled?: boolean;
    domainVerificationStatus?: string | null;
  }): ProviderConfigurationStatus {
    const apiKey = this.getApiKey();
    const fromEmail = this.getFromEmail(overrides?.fromEmail) || null;
    const replyToEmail = this.getReplyTo(overrides?.replyToEmail);
    const appBaseUrl = this.getAppBaseUrl(overrides?.appBaseUrl);
    const enabled = overrides?.enabled ?? true;
    const missing: string[] = [];

    if (!apiKey) missing.push("RESEND_API_KEY");
    if (!fromEmail) missing.push("EMAIL_FROM");

    const configured = missing.length === 0;
    const status: "ready" | "unconfigured" | "disabled" = !enabled
      ? "disabled"
      : configured
        ? "ready"
        : "unconfigured";

    return {
      provider: this.name,
      configured,
      enabled,
      status,
      missing,
      fromEmail,
      fromName: overrides?.fromName ?? this.options.fromName ?? null,
      replyToEmail,
      domainVerificationStatus: configured
        ? (overrides?.domainVerificationStatus || "unknown")
        : "unconfigured",
      appBaseUrl,
      webhookConfigured: Boolean(this.getWebhookSecret()),
    };
  }

  async send(request: SendEmailRequest): Promise<SendEmailResponse> {
    const apiKey = this.getApiKey();
    const from = (request.from || this.getFromEmail()).trim();
    if (!apiKey || !from) {
      return {
        ok: false,
        status: "unconfigured",
        provider: this.name,
        error: "Email provider is not configured (missing RESEND_API_KEY or EMAIL_FROM).",
        retryable: false,
      };
    }

    const fetchFn = this.options.fetchImpl ?? fetch;
    const recipients = Array.isArray(request.to) ? request.to : [request.to];
    const body: Record<string, unknown> = {
      from,
      to: recipients,
      subject: request.subject,
      html: request.html,
      text: request.text,
    };
    const replyTo = request.replyTo ?? this.getReplyTo();
    if (replyTo) body.reply_to = replyTo;
    if (request.tags?.length) body.tags = request.tags;

    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    };
    if (request.idempotencyKey) {
      headers["Idempotency-Key"] = request.idempotencyKey.slice(0, 256);
    }

    try {
      const response = await fetchFn("https://api.resend.com/emails", {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(12000),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        id?: string;
        message?: string;
        name?: string;
      };

      if (!response.ok) {
        const retryable = response.status === 429 || response.status >= 500;
        return {
          ok: false,
          status: "failed",
          provider: this.name,
          httpStatus: response.status,
          error: payload?.message || `Resend API error (${response.status})`,
          retryable,
        };
      }

      return {
        ok: true,
        status: "sent",
        provider: this.name,
        providerMessageId: payload.id,
        httpStatus: response.status,
      };
    } catch (error) {
      return {
        ok: false,
        status: "failed",
        provider: this.name,
        error: error instanceof Error ? error.message : "Network error communicating with Resend",
        retryable: true,
      };
    }
  }

  async verifyDomain(fromEmail?: string | null): Promise<{ status: string; details?: string }> {
    const apiKey = this.getApiKey();
    const sender = this.getFromEmail(fromEmail);
    if (!apiKey || !sender) {
      return { status: "unconfigured", details: "Set RESEND_API_KEY and EMAIL_FROM first." };
    }

    const emailMatch = sender.match(/<([^>]+)>/)?.[1] ?? sender;
    const domain = emailMatch.split("@")[1]?.toLowerCase().trim();
    if (!domain) {
      return { status: "failed", details: "Sender address does not contain a valid domain." };
    }

    const fetchFn = this.options.fetchImpl ?? fetch;
    try {
      const response = await fetchFn("https://api.resend.com/domains", {
        method: "GET",
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: AbortSignal.timeout(8000),
      });
      if (!response.ok) {
        return { status: "unknown", details: `Unable to query Resend domains (${response.status}).` };
      }
      const json = (await response.json().catch(() => ({}))) as {
        data?: Array<{ name?: string; status?: string }>;
      };
      const matched = json.data?.find((d) => d.name?.toLowerCase() === domain);
      if (!matched) {
        return { status: "pending", details: `Domain ${domain} was not found in your Resend account.` };
      }
      return { status: matched.status || "unknown", details: `Resend domain status: ${matched.status}` };
    } catch (error) {
      return {
        status: "unknown",
        details: error instanceof Error ? error.message : "Failed to verify domain",
      };
    }
  }
}

export function verifyResendWebhookSignature(input: {
  payload: string;
  svixId: string | undefined;
  svixTimestamp: string | undefined;
  svixSignature: string | undefined;
  secret?: string | null;
  toleranceSeconds?: number;
}): { valid: boolean; reason?: string } {
  const secret = (input.secret ?? process.env.EMAIL_WEBHOOK_SECRET ?? "").trim();
  if (!secret) {
    return { valid: false, reason: "EMAIL_WEBHOOK_SECRET is not configured" };
  }
  if (!input.svixId || !input.svixTimestamp || !input.svixSignature) {
    return { valid: false, reason: "Missing webhook signature headers" };
  }

  const ts = Number(input.svixTimestamp);
  const tolerance = input.toleranceSeconds ?? 300;
  if (!Number.isFinite(ts) || Math.abs(Math.floor(Date.now() / 1000) - ts) > tolerance) {
    return { valid: false, reason: "Webhook timestamp outside tolerance window" };
  }

  const rawSecret = secret.startsWith("whsec_") ? secret.slice(6) : secret;
  const key = Buffer.from(rawSecret, "base64");
  const signedContent = `${input.svixId}.${input.svixTimestamp}.${input.payload}`;
  const expectedSig = createHmac("sha256", key).update(signedContent).digest("base64");

  const candidates = input.svixSignature
    .split(" ")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => (part.includes(",") ? part.split(",")[1] : part));

  for (const sig of candidates) {
    if (!sig) continue;
    try {
      const a = Buffer.from(sig, "utf8");
      const b = Buffer.from(expectedSig, "utf8");
      if (a.length === b.length && timingSafeEqual(a, b)) {
        return { valid: true };
      }
    } catch {
      // ignore invalid encoding
    }
  }
  return { valid: false, reason: "Invalid webhook signature" };
}
