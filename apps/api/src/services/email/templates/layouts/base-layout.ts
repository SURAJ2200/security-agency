import { escapeHtml } from "../../email-validation.js";
import type { EmailBranding } from "./email-branding.js";
import { renderEmailFooter } from "./email-footer.js";
import { renderEmailHeader } from "./email-header.js";

export function wrapInBaseEmailLayout(input: {
  branding: EmailBranding;
  subject: string;
  bodyHtml: string;
}): string {
  const safeTitle = escapeHtml(input.subject);
  const header = renderEmailHeader(input.branding);
  const footer = renderEmailFooter(input.branding);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${safeTitle}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background-color:#ffffff;border-radius:12px;border:1px solid #e2e8f0;box-shadow:0 1px 3px rgba(15,23,42,0.06);">
          ${header}
          <tr>
            <td style="padding:28px;font-size:15px;line-height:24px;color:#1e293b;">
              ${input.bodyHtml}
            </td>
          </tr>
          ${footer}
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}
