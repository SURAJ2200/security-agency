import nodemailer, { type Transporter } from "nodemailer";
import type {
  EmailProviderAdapter,
  ProviderConfigurationStatus,
  SendEmailRequest,
  SendEmailResponse,
} from "./email-provider.js";

type SmtpTransport = Pick<Transporter, "verify" | "sendMail" | "close">;
export interface GmailSmtpProviderOptions {
  fromEmail?: string | null;
  fromName?: string | null;
  replyToEmail?: string | null;
  appBaseUrl?: string | null;
  transportFactory?: (options: { host: string; port: number; secure: boolean; requireTLS: boolean; auth: { user: string; pass: string } }) => SmtpTransport;
}

export class GmailSmtpProvider implements EmailProviderAdapter {
  readonly name = "gmail-smtp";
  constructor(private readonly options: GmailSmtpProviderOptions = {}) {}

  private user() { return (process.env.GMAIL_SMTP_USER ?? "").trim(); }
  private password() { return (process.env.GMAIL_SMTP_APP_PASSWORD ?? "").trim(); }
  private sender(override?: string | null) { return (override ?? this.options.fromEmail ?? this.user()).trim(); }
  private transport(): SmtpTransport {
    const factory = this.options.transportFactory ?? ((opts) => nodemailer.createTransport(opts));
    return factory({ host: "smtp.gmail.com", port: 587, secure: false, requireTLS: true, auth: { user: this.user(), pass: this.password() } });
  }
  isConfigured() { return Boolean(this.user() && this.password() && this.sender()); }
  getConfigurationStatus(overrides?: { fromEmail?: string | null; fromName?: string | null; replyToEmail?: string | null; appBaseUrl?: string | null; enabled?: boolean; domainVerificationStatus?: string | null }): ProviderConfigurationStatus {
    const fromEmail = this.sender(overrides?.fromEmail) || null;
    const missing: string[] = [];
    if (!this.user()) missing.push("GMAIL_SMTP_USER");
    if (!this.password()) missing.push("GMAIL_SMTP_APP_PASSWORD");
    if (!fromEmail) missing.push("EMAIL_FROM (or GMAIL_SMTP_USER)");
    const enabled = overrides?.enabled ?? true;
    const configured = missing.length === 0;
    return { provider: this.name, configured, enabled, status: !enabled ? "disabled" : configured ? "ready" : "unconfigured", missing,
      fromEmail, fromName: overrides?.fromName ?? this.options.fromName ?? null,
      replyToEmail: (overrides?.replyToEmail ?? this.options.replyToEmail ?? process.env.EMAIL_REPLY_TO ?? "").trim() || null,
      domainVerificationStatus: configured ? (overrides?.domainVerificationStatus || "not_applicable") : "unconfigured",
      appBaseUrl: (overrides?.appBaseUrl ?? this.options.appBaseUrl ?? process.env.APP_BASE_URL ?? process.env.FRONTEND_URL ?? "http://localhost:5173").trim().replace(/\/+$/, ""),
      webhookConfigured: false };
  }
  async verifyConnection(): Promise<{ ok: boolean; details: string }> {
    if (!this.isConfigured()) return { ok: false, details: `Gmail SMTP is not configured. Set ${this.getConfigurationStatus().missing.join(" and ")}.` };
    const transport = this.transport();
    try { await transport.verify(); return { ok: true, details: "Gmail SMTP connection and authentication verified." }; }
    catch (error) { return { ok: false, details: this.safeError(error) }; }
    finally { transport.close(); }
  }
  async send(request: SendEmailRequest): Promise<SendEmailResponse> {
    if (!this.isConfigured()) return { ok: false, status: "unconfigured", provider: this.name,
      error: `Gmail SMTP is not configured. Set ${this.getConfigurationStatus().missing.join(" and ")}.`, retryable: false };
    const transport = this.transport();
    try {
      const info = await transport.sendMail({ from: request.from || this.sender(), to: request.to, replyTo: request.replyTo || undefined,
        subject: request.subject, html: request.html, text: request.text });
      return { ok: true, status: "sent", provider: this.name, providerMessageId: info.messageId };
    } catch (error) { return { ok: false, status: "failed", provider: this.name, error: this.safeError(error), retryable: true }; }
    finally { transport.close(); }
  }
  private safeError(error: unknown): string {
    const raw = error instanceof Error ? error.message : "Unknown SMTP error";
    // Transport messages may echo auth values. Strip credential strings before surfacing or persisting them.
    return raw.split(this.password() || "\u0000").join("[redacted]").split(this.user() || "\u0000").join("[redacted]").slice(0, 500);
  }
}
