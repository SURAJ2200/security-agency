export const verificationTemplateDefinition = {
  key: "email_verification" as const,
  name: "Email Verification",
  description: "Confirms a user's email address with a time-limited verification link.",
  defaultSubject: "Verify your {{companyName}} email address",
  defaultHtml: `<h2 style="margin:0 0 12px 0;font-size:20px;line-height:28px;color:#0f172a;">Verify your email address</h2>
<p style="margin:0 0 16px 0;">Hello {{recipientName}},</p>
<p style="margin:0 0 16px 0;">
  Welcome to <strong>{{companyName}}</strong>. Please confirm that <strong>{{recipientEmail}}</strong> is your email address so your account security alerts and portal notifications reach you reliably.
</p>
<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0;">
  <tr>
    <td style="border-radius:8px;background-color:{{primaryColor}};">
      <a href="{{verificationUrl}}" style="display:inline-block;padding:12px 24px;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;border-radius:8px;">Verify Email Address</a>
    </td>
  </tr>
</table>
<p style="margin:0 0 12px 0;font-size:13px;color:#475569;">
  This verification link expires in <strong>{{expiresInMinutes}} minutes</strong>.
</p>
<p style="margin:0 0 12px 0;font-size:13px;color:#475569;">
  If the button does not work, copy and paste this link into your browser:<br />
  <span style="word-break:break-all;color:#0f172a;">{{verificationUrl}}</span>
</p>
<p style="margin:0 0 12px 0;font-size:13px;color:#475569;">
  Link expired? You can request a fresh verification email anytime here: <a href="{{resendUrl}}" style="color:{{primaryColor}};">Resend verification email</a>.
</p>
<div style="margin-top:20px;padding:12px 14px;background-color:#f8fafc;border-left:3px solid {{primaryColor}};border-radius:4px;font-size:13px;color:#475569;">
  {{securityNotice}}
</div>`,
  defaultText: `Verify your email address — {{companyName}}

Hello {{recipientName}},

Welcome to {{companyName}}. Please verify your email address ({{recipientEmail}}) by opening the link below:

{{verificationUrl}}

This verification link expires in {{expiresInMinutes}} minutes.

Need a new verification link? Visit: {{resendUrl}}

Security Notice: {{securityNotice}}
Support: {{supportEmail}}`,
  sampleData: {
    recipientName: "Amit Kumar",
    recipientEmail: "amit.kumar@example.com",
    verificationUrl: "https://app.sentricore.local/verify-email?token=SAMPLE_PREVIEW_TOKEN",
    resendUrl: "https://app.sentricore.local/verify-email",
    expiresInMinutes: "60",
    securityNotice: "If you did not create or update this account, please ignore this message or contact support.",
  },
};
