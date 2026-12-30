import { escapeHtml } from "../../email-validation.js";
import type { EmailBranding } from "./email-branding.js";

export function renderEmailFooter(branding: EmailBranding): string {
  const safeSupport = escapeHtml(branding.supportEmail);
  const safeFooter = escapeHtml(branding.footerText);
  const safeCopyright = escapeHtml(branding.copyrightText);

  return `
  <tr>
    <td style="background-color:#f8fafc;padding:20px 28px;border-top:1px solid #e2e8f0;border-radius:0 0 12px 12px;">
      <p style="margin:0 0 8px 0;font-size:12px;line-height:18px;color:#475569;">
        ${safeFooter}
      </p>
      <p style="margin:0 0 8px 0;font-size:12px;line-height:18px;color:#475569;">
        Need help? Contact <a href="mailto:${safeSupport}" style="color:#7f1d1d;text-decoration:underline;">${safeSupport}</a>
      </p>
      <p style="margin:0;font-size:11px;line-height:16px;color:#94a3b8;">
        ${safeCopyright}
      </p>
    </td>
  </tr>`;
}
