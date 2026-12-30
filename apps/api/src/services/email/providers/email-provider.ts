export type EmailProviderName = "resend" | "gmail-smtp";

export interface SendEmailRequest {
  from: string;
  to: string | string[];
  replyTo?: string | null;
  subject: string;
  html: string;
  text: string;
  idempotencyKey?: string;
  tags?: Array<{ name: string; value: string }>;
}

export interface SendEmailResponse {
  ok: boolean;
  status: "sent" | "unconfigured" | "failed";
  provider: string;
  providerMessageId?: string;
  error?: string;
  httpStatus?: number;
  retryable?: boolean;
}

export interface ProviderConfigurationStatus {
  provider: string;
  configured: boolean;
  enabled: boolean;
  status: "ready" | "unconfigured" | "disabled";
  missing: string[];
  fromEmail: string | null;
  fromName: string | null;
  replyToEmail: string | null;
  domainVerificationStatus: string;
  appBaseUrl: string;
  webhookConfigured: boolean;
}

export interface EmailProviderAdapter {
  readonly name: string;
  isConfigured(): boolean;
  getConfigurationStatus(overrides?: {
    fromEmail?: string | null;
    fromName?: string | null;
    replyToEmail?: string | null;
    appBaseUrl?: string | null;
    enabled?: boolean;
    domainVerificationStatus?: string | null;
  }): ProviderConfigurationStatus;
  send(request: SendEmailRequest): Promise<SendEmailResponse>;
  verifyDomain?(fromEmail?: string | null): Promise<{ status: string; details?: string }>;
  verifyConnection?(): Promise<{ ok: boolean; details: string }>;
}
