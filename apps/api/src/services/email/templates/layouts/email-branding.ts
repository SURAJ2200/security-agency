import { BRAND } from "@sentricore/shared";
import { db, nowIso } from "../../../../db/index.js";

export interface EmailBranding {
  companyName: string;
  logoUrl: string;
  primaryColor: string;
  accentColor: string;
  supportEmail: string;
  footerText: string;
  copyrightText: string;
  appBaseUrl: string;
}

export function getDefaultEmailBranding(): EmailBranding {
  const year = new Date().getUTCFullYear();
  const appBaseUrl = (
    process.env.APP_BASE_URL ||
    process.env.FRONTEND_URL ||
    process.env.WEB_ORIGIN ||
    "http://localhost:5173"
  )
    .trim()
    .replace(/\/+$/, "");

  return {
    companyName: BRAND.name,
    logoUrl: "",
    primaryColor: "#7f1d1d",
    accentColor: "#0f172a",
    supportEmail: "support@rajcommando.com",
    footerText:
      "This is an automated security & workforce management notification. Please do not share sensitive verification codes or links.",
    copyrightText: `© ${year} ${BRAND.name}. All rights reserved.`,
    appBaseUrl,
  };
}

export async function resolveEmailBranding(organizationId?: string | null): Promise<EmailBranding> {
  const defaults = getDefaultEmailBranding();
  if (!organizationId) return defaults;

  const row = (await db
    .prepare(
      `SELECT company_name, logo_url, primary_color, accent_color, support_email, footer_text, copyright_text
       FROM email_branding_settings WHERE organization_id = ? LIMIT 1`,
    )
    .get(organizationId)) as
    | {
        company_name?: string | null;
        logo_url?: string | null;
        primary_color?: string | null;
        accent_color?: string | null;
        support_email?: string | null;
        footer_text?: string | null;
        copyright_text?: string | null;
      }
    | undefined;

  const providerRow = (await db
    .prepare(`SELECT app_base_url FROM email_provider_settings WHERE organization_id = ? LIMIT 1`)
    .get(organizationId)) as { app_base_url?: string | null } | undefined;

  if (!row && !providerRow?.app_base_url) return defaults;

  return {
    companyName: row?.company_name?.trim() || defaults.companyName,
    logoUrl: row?.logo_url?.trim() || defaults.logoUrl,
    primaryColor: row?.primary_color?.trim() || defaults.primaryColor,
    accentColor: row?.accent_color?.trim() || defaults.accentColor,
    supportEmail: row?.support_email?.trim() || defaults.supportEmail,
    footerText: row?.footer_text?.trim() || defaults.footerText,
    copyrightText: row?.copyright_text?.trim() || defaults.copyrightText,
    appBaseUrl: (providerRow?.app_base_url || defaults.appBaseUrl).trim().replace(/\/+$/, ""),
  };
}

export async function upsertEmailBranding(
  organizationId: string,
  input: Partial<EmailBranding>,
  actorUserId: string,
): Promise<EmailBranding> {
  const current = await resolveEmailBranding(organizationId);
  const next = {
    companyName: input.companyName?.trim() || current.companyName,
    logoUrl: input.logoUrl !== undefined ? input.logoUrl.trim() : current.logoUrl,
    primaryColor: input.primaryColor?.trim() || current.primaryColor,
    accentColor: input.accentColor?.trim() || current.accentColor,
    supportEmail: input.supportEmail?.trim() || current.supportEmail,
    footerText: input.footerText?.trim() || current.footerText,
    copyrightText: input.copyrightText?.trim() || current.copyrightText,
  };

  await db
    .prepare(
      `INSERT INTO email_branding_settings
       (organization_id, company_name, logo_url, primary_color, accent_color, support_email, footer_text, copyright_text, updated_by, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (organization_id) DO UPDATE SET
         company_name = EXCLUDED.company_name,
         logo_url = EXCLUDED.logo_url,
         primary_color = EXCLUDED.primary_color,
         accent_color = EXCLUDED.accent_color,
         support_email = EXCLUDED.support_email,
         footer_text = EXCLUDED.footer_text,
         copyright_text = EXCLUDED.copyright_text,
         updated_by = EXCLUDED.updated_by,
         updated_at = EXCLUDED.updated_at`,
    )
    .run(
      organizationId,
      next.companyName,
      next.logoUrl || null,
      next.primaryColor,
      next.accentColor,
      next.supportEmail,
      next.footerText,
      next.copyrightText,
      actorUserId,
      nowIso(),
    );

  return resolveEmailBranding(organizationId);
}
