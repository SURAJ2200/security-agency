export const siteUpdateTemplateDefinition = {
  key: "site_update" as const,
  name: "Site Update Notification",
  description: "Optional email digest sent when an administrator publishes an important site update.",
  defaultSubject: "[{{companyName}}] {{updateTitle}}",
  defaultHtml: `<div style="margin:0 0 12px 0;">
  <span style="display:inline-block;padding:4px 10px;border-radius:999px;background-color:#f1f5f9;color:#334155;font-size:12px;font-weight:600;text-transform:uppercase;">{{updateCategory}} • {{updatePriority}}</span>
</div>
<h2 style="margin:0 0 12px 0;font-size:20px;line-height:28px;color:#0f172a;">{{updateTitle}}</h2>
<p style="margin:0 0 16px 0;">Hello {{recipientName}},</p>
<p style="margin:0 0 12px 0;font-weight:600;color:#334155;">{{updateSummary}}</p>
<div style="margin:16px 0;padding:16px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;white-space:pre-line;color:#1e293b;">
  {{updateBody}}
</div>
<p style="margin:0 0 16px 0;font-size:12px;color:#64748b;">Published: {{publishedAt}}</p>
<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:20px 0;">
  <tr>
    <td style="border-radius:8px;background-color:{{primaryColor}};">
      <a href="{{portalUrl}}" style="display:inline-block;padding:12px 24px;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;border-radius:8px;">Open Portal</a>
    </td>
  </tr>
</table>`,
  defaultText: `[{{updateCategory}} | {{updatePriority}}] {{updateTitle}}

Hello {{recipientName}},

{{updateSummary}}

{{updateBody}}

Published: {{publishedAt}}
Open Portal: {{portalUrl}}
Support: {{supportEmail}}`,
  sampleData: {
    recipientName: "Operations Team",
    updateTitle: "Scheduled Attendance Policy Sync & Shift Roster Improvements",
    updateSummary: "Updated IST shift boundary tracking and improved supervisor verification speed.",
    updateBody: "Starting Monday 00:00 IST, all overnight attendance punches automatically resolve under the shift start IST duty date.",
    updateCategory: "Operational",
    updatePriority: "High",
    publishedAt: "27 Dec 2026, 18:30 IST",
    portalUrl: "https://app.sentricore.local/login",
  },
};
