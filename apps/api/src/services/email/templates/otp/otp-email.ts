export const otpTemplateDefinition = {
  key: "otp_verification" as const,
  name: "OTP Verification",
  description: "Delivers a one-time six-digit verification code for sensitive authentication actions.",
  defaultSubject: "Your {{companyName}} verification code",
  defaultHtml: `<h2 style="margin:0 0 12px 0;font-size:20px;line-height:28px;color:#0f172a;">One-Time Verification Code</h2>
<p style="margin:0 0 16px 0;">Hello {{recipientName}},</p>
<p style="margin:0 0 16px 0;">
  Use the verification code below for <strong>{{purposeLabel}}</strong> on <strong>{{companyName}}</strong>:
</p>
<div style="margin:24px 0;padding:18px 20px;text-align:center;background-color:#f8fafc;border:1px dashed #cbd5e1;border-radius:10px;">
  <span style="display:inline-block;font-family:'Courier New',Courier,monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#0f172a;">{{otpCode}}</span>
</div>
<p style="margin:0 0 12px 0;font-size:13px;color:#475569;">
  This code is valid for <strong>{{expiresInMinutes}} minutes</strong> and can only be used once.
</p>
<div style="margin-top:20px;padding:12px 14px;background-color:#fef2f2;border-left:3px solid #dc2626;border-radius:4px;font-size:13px;color:#7f1d1d;">
  <strong>Security Warning:</strong> {{securityWarning}}
</div>`,
  defaultText: `Your {{companyName}} verification code

Hello {{recipientName}},

Use this one-time verification code for {{purposeLabel}}:

{{otpCode}}

This code expires in {{expiresInMinutes}} minutes and can only be used once.

SECURITY WARNING: {{securityWarning}}
Support: {{supportEmail}}`,
  sampleData: {
    recipientName: "Rajesh Sharma",
    recipientEmail: "rajesh.sharma@example.com",
    otpCode: "482915",
    purposeLabel: "Account Verification",
    expiresInMinutes: "5",
    securityWarning: "Never share your OTP with anyone, including SentriCore administrators or support staff.",
  },
};
