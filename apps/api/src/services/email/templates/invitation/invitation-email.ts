export const invitationTemplateDefinition = {
  key: "user_invitation" as const,
  name: "User Invitation",
  description: "Universal invitation template across all roles (Admin, HR, Supervisor, Guard, Client).",
  defaultSubject: "You have been invited to {{companyName}} ({{roleName}})",
  defaultHtml: `<h2 style="margin:0 0 12px 0;font-size:20px;line-height:28px;color:#0f172a;">You have been invited to {{companyName}}</h2>
<p style="margin:0 0 16px 0;">Hello {{recipientName}},</p>
<p style="margin:0 0 16px 0;">
  <strong>{{inviterName}}</strong> has invited you to join <strong>{{organizationName}}</strong> on {{companyName}}.
</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin:16px 0;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;">
  <tr>
    <td style="padding:14px 18px;font-size:14px;line-height:22px;color:#334155;">
      <div><strong>Organization:</strong> {{organizationName}}</div>
      <div><strong>Assigned Role:</strong> {{roleName}}</div>
      <div><strong>Designation:</strong> {{designation}}</div>
      <div><strong>Account Email:</strong> {{recipientEmail}}</div>
    </td>
  </tr>
</table>
<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0;">
  <tr>
    <td style="border-radius:8px;background-color:{{primaryColor}};">
      <a href="{{acceptUrl}}" style="display:inline-block;padding:12px 24px;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;border-radius:8px;">Accept Invitation</a>
    </td>
  </tr>
</table>
<p style="margin:0 0 12px 0;font-size:13px;color:#475569;">
  This invitation expires in <strong>{{expiresInHours}} hours</strong> ({{expiresAtLabel}}) and can only be accepted once.
</p>
<p style="margin:0 0 12px 0;font-size:13px;color:#475569;">
  If the button does not work, copy and paste this URL:<br />
  <span style="word-break:break-all;color:#0f172a;">{{acceptUrl}}</span>
</p>
<div style="margin-top:20px;padding:12px 14px;background-color:#f8fafc;border-left:3px solid {{primaryColor}};border-radius:4px;font-size:13px;color:#475569;">
  {{securityNotice}}
</div>`,
  defaultText: `You have been invited to {{companyName}}

Hello {{recipientName}},

{{inviterName}} has invited you to join {{organizationName}} on {{companyName}}.

Organization: {{organizationName}}
Assigned Role: {{roleName}}
Designation: {{designation}}
Account Email: {{recipientEmail}}

Accept your invitation here:
{{acceptUrl}}

This invitation expires in {{expiresInHours}} hours ({{expiresAtLabel}}) and can only be used once.

Security Notice: {{securityNotice}}
Support: {{supportEmail}}`,
  sampleData: {
    recipientName: "Sandeep Yadav",
    recipientEmail: "sandeep.yadav@example.com",
    inviterName: "Priya Nair",
    organizationName: "RajCommando Security Services",
    roleName: "Field Supervisor",
    designation: "Area Supervisor",
    acceptUrl: "https://app.sentricore.local/accept-invitation?token=SAMPLE_PREVIEW_TOKEN",
    expiresInHours: "72",
    expiresAtLabel: "30 Dec 2026, 18:00 IST",
    securityNotice: "Accepting this invitation associates your account with the authorized role only. Onboarding verification policies remain enforced.",
  },
};
