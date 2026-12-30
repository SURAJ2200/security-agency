import { escapeHtml, sanitizeUrl } from "../../email-validation.js";
import type { EmailBranding } from "./email-branding.js";

export function renderEmailHeader(branding: EmailBranding): string {
  const safeName = escapeHtml(branding.companyName);
  const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(branding.primaryColor)
    ? branding.primaryColor
    : "#7f1d1d";
  const safeLogoUrl = branding.logoUrl ? sanitizeUrl(branding.logoUrl) : "";
  const logoHtml =
    safeLogoUrl && safeLogoUrl !== "#"
      ? `<img src="${escapeHtml(safeLogoUrl)}" alt="${safeName}" width="40" height="40" style="display:inline-block;vertical-align:middle;border-radius:8px;margin-right:12px;border:0;" />`
      : `<span style="display:inline-block;width:36px;height:36px;line-height:36px;text-align:center;border-radius:8px;background-color:rgba(255,255,255,0.16);color:#ffffff;font-weight:700;font-size:16px;margin-right:10px;vertical-align:middle;">${escapeHtml(
          branding.companyName.slice(0, 2).toUpperCase(),
        )}</span>`;

  return `
  <tr>
    <td style="background-color:${safeColor};padding:24px 28px;border-radius:12px 12px 0 0;">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
        <tr>
          <td style="vertical-align:middle;">
            ${logoHtml}
            <span style="color:#ffffff;font-size:18px;font-weight:700;letter-spacing:-0.01em;vertical-align:middle;">${safeName}</span>
          </td>
        </tr>
      </table>
    </td>
  </tr>`;
}
