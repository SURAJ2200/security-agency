export const passwordResetTemplateDefinition = {
  key: "password_reset" as const,
  name: "Password Reset",
  description: "Sends a single-use password reset link when a user requests password recovery.",
  defaultSubject: "Reset your {{companyName}} password",
  defaultHtml: `<h2 style="margin:0 0 12px 0;font-size:20px;line-height:28px;color:#0f172a;">Reset your password</h2>
<p style="margin:0 0 16px 0;">Hello {{recipientName}},</p>
<p style="margin:0 0 16px 0;">
  We received a request to reset the password for your <strong>{{companyName}}</strong> account (<strong>{{recipientEmail}}</strong>).
</p>
<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0;">
  <tr>
    <td style="border-radius:8px;background-color:{{primaryColor}};">
      <a href="{{resetUrl}}" style="display:inline-block;padding:12px 24px;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;border-radius:8px;">Reset Password</a>
    </td>
  </tr>
</table>
<p style="margin:0 0 12px 0;font-size:13px;color:#475569;">
  This reset link expires in <strong>{{expiresInMinutes}} minutes</strong> and can only be used once.
</p>
<p style="margin:0 0 12px 0;font-size:13px;color:#475569;">
  If the button does not work, copy and paste this URL:<br />
  <span style="word-break:break-all;color:#0f172a;">{{resetUrl}}</span>
</p>
<div style="margin-top:20px;padding:12px 14px;background-color:#fff7ed;border-left:3px solid #ea580c;border-radius:4px;font-size:13px;color:#7c2d12;">
  {{securityNotice}}
</div>`,
  defaultText: `Reset your {{companyName}} password

Hello {{recipientName}},

We received a request to reset the password for {{recipientEmail}}. Open the secure link below to choose a new password:

{{resetUrl}}

This reset link expires in {{expiresInMinutes}} minutes and works only once.

Security Notice: {{securityNotice}}
Support: {{supportEmail}}`,
  sampleData: {
    recipientName: "Neha Verma",
    recipientEmail: "neha.verma@example.com",
    resetUrl: "https://app.sentricore.local/reset-password?token=SAMPLE_PREVIEW_TOKEN",
    expiresInMinutes: "30",
    otpCode: "",
    securityNotice: "If you did not request a password reset, no action is needed and your current password remains secure.",
  },
};
