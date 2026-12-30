import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GmailSmtpProvider } from "./gmail-smtp-provider.js";

const oldUser = process.env.GMAIL_SMTP_USER;
const oldPassword = process.env.GMAIL_SMTP_APP_PASSWORD;
beforeEach(() => { delete process.env.GMAIL_SMTP_USER; delete process.env.GMAIL_SMTP_APP_PASSWORD; });
afterEach(() => {
  vi.restoreAllMocks();
  if (oldUser === undefined) delete process.env.GMAIL_SMTP_USER; else process.env.GMAIL_SMTP_USER = oldUser;
  if (oldPassword === undefined) delete process.env.GMAIL_SMTP_APP_PASSWORD; else process.env.GMAIL_SMTP_APP_PASSWORD = oldPassword;
});

describe("GmailSmtpProvider", () => {
  it("reports missing server credentials without revealing values", async () => {
    const provider = new GmailSmtpProvider({ fromEmail: "" });
    const status = provider.getConfigurationStatus();
    expect(status.configured).toBe(false);
    expect(status.missing).toContain("GMAIL_SMTP_USER");
    expect(status.missing).toContain("GMAIL_SMTP_APP_PASSWORD");
    expect(JSON.stringify(status)).not.toContain("password");
  });

  it("returns a useful authentication failure and redacts credentials", async () => {
    process.env.GMAIL_SMTP_USER = "admin@example.com";
    process.env.GMAIL_SMTP_APP_PASSWORD = "secret-app-pass";
    const provider = new GmailSmtpProvider({ fromEmail: "admin@example.com",
      transportFactory: () => ({ verify: async () => { throw new Error("Invalid login secret-app-pass for admin@example.com"); }, sendMail: vi.fn(), close: vi.fn() }) as never });
    const result = await provider.verifyConnection();
    expect(result.ok).toBe(false);
    expect(result.details).toContain("Invalid login");
    expect(result.details).not.toContain("secret-app-pass");
    expect(result.details).not.toContain("admin@example.com");
  });

  it("sends successfully through the mocked STARTTLS transport", async () => {
    const sendMail = vi.fn().mockResolvedValue({ messageId: "smtp-message-1" });
    const factory = vi.fn((options) => {
      expect(options).toMatchObject({ host: "smtp.gmail.com", port: 587, secure: false, requireTLS: true });
      return { verify: vi.fn().mockResolvedValue(true), sendMail, close: vi.fn() } as never;
    });
    process.env.GMAIL_SMTP_USER = "admin@example.com";
    process.env.GMAIL_SMTP_APP_PASSWORD = "secret-app-pass";
    const provider = new GmailSmtpProvider({ fromEmail: "someone-else@example.com", transportFactory: factory });
    const result = await provider.send({ from: "SentriCore <spoofed@example.com>", to: "test@example.net", subject: "Test", html: "<p>Test</p>", text: "Test" });
    expect(result).toMatchObject({ ok: true, status: "sent", provider: "gmail-smtp", providerMessageId: "smtp-message-1" });
    expect(sendMail).toHaveBeenCalledOnce();
    expect(sendMail.mock.calls[0][0].from).toBe("admin@example.com");
    expect(JSON.stringify(result)).not.toContain("secret-app-pass");
  });
});
