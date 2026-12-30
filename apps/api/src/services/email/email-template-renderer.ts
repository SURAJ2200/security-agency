import { db, id, nowIso } from "../../db/index.js";
import {
  ALLOWED_TEMPLATE_VARIABLES,
  type EmailTemplateKey,
  escapeHtml,
  sanitizeEmailHtml,
  sanitizeUrl,
  validateTemplateVariables,
} from "./email-validation.js";
import { getBuiltInTemplate, listBuiltInTemplates } from "./templates/index.js";
import { wrapInBaseEmailLayout } from "./templates/layouts/base-layout.js";
import { type EmailBranding, resolveEmailBranding } from "./templates/layouts/email-branding.js";

export interface ResolvedTemplateRecord {
  id: string;
  templateKey: EmailTemplateKey;
  name: string;
  description: string;
  subjectTemplate: string;
  htmlTemplate: string;
  textTemplate: string;
  allowedVariables: readonly string[];
  isActive: boolean;
  version: number;
  isCustomized: boolean;
  updatedAt: string | null;
}

const URL_VARIABLE_KEYS = new Set([
  "verificationUrl",
  "resendUrl",
  "resetUrl",
  "acceptUrl",
  "portalUrl",
  "logoUrl",
  "appBaseUrl",
]);

function interpolateTemplate(
  rawTemplate: string,
  values: Record<string, string>,
  mode: "html" | "text" | "subject",
): string {
  return rawTemplate.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_match, key: string) => {
    const val = values[key] ?? "";
    if (mode === "html") {
      if (URL_VARIABLE_KEYS.has(key)) {
        return escapeHtml(sanitizeUrl(val));
      }
      return escapeHtml(val);
    }
    return String(val);
  });
}

function scopeKeyFor(organizationId?: string | null): string {
  return organizationId?.trim() ? organizationId.trim() : "global";
}

export async function ensureDefaultTemplatesSeeded(organizationId?: string | null): Promise<void> {
  const scopeKey = scopeKeyFor(organizationId);
  const now = nowIso();
  for (const tpl of listBuiltInTemplates()) {
    const existing = (await db
      .prepare(`SELECT id FROM email_templates WHERE scope_key = ? AND template_key = ? LIMIT 1`)
      .get(scopeKey, tpl.key)) as { id: string } | undefined;
    if (!existing) {
      await db
        .prepare(
          `INSERT INTO email_templates
           (id, scope_key, organization_id, template_key, name, description, subject_template, html_template, text_template, allowed_variables_json, is_active, version, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 1, ?, ?)
           ON CONFLICT (scope_key, template_key) DO NOTHING`,
        )
        .run(
          id("etpl_"),
          scopeKey,
          organizationId ?? null,
          tpl.key,
          tpl.name,
          tpl.description,
          tpl.defaultSubject,
          tpl.defaultHtml,
          tpl.defaultText,
          JSON.stringify(ALLOWED_TEMPLATE_VARIABLES[tpl.key]),
          now,
          now,
        );
    }
  }
}

export async function getResolvedTemplate(
  templateKey: EmailTemplateKey,
  organizationId?: string | null,
): Promise<ResolvedTemplateRecord> {
  const builtIn = getBuiltInTemplate(templateKey);
  const scopeKey = scopeKeyFor(organizationId);

  const row = (await db
    .prepare(
      `SELECT id, name, description, subject_template, html_template, text_template, is_active, version, updated_at
       FROM email_templates
       WHERE scope_key IN (?, 'global') AND template_key = ?
       ORDER BY CASE WHEN scope_key = ? THEN 0 ELSE 1 END
       LIMIT 1`,
    )
    .get(scopeKey, templateKey, scopeKey)) as
    | {
        id: string;
        name: string;
        description: string | null;
        subject_template: string;
        html_template: string;
        text_template: string;
        is_active: number;
        version: number;
        updated_at: string | null;
      }
    | undefined;

  if (!row) {
    return {
      id: `builtin_${templateKey}`,
      templateKey,
      name: builtIn.name,
      description: builtIn.description,
      subjectTemplate: builtIn.defaultSubject,
      htmlTemplate: builtIn.defaultHtml,
      textTemplate: builtIn.defaultText,
      allowedVariables: ALLOWED_TEMPLATE_VARIABLES[templateKey],
      isActive: true,
      version: 1,
      isCustomized: false,
      updatedAt: null,
    };
  }

  const isCustomized =
    row.subject_template !== builtIn.defaultSubject ||
    row.html_template !== builtIn.defaultHtml ||
    row.text_template !== builtIn.defaultText;

  return {
    id: row.id,
    templateKey,
    name: row.name || builtIn.name,
    description: row.description || builtIn.description,
    subjectTemplate: row.subject_template,
    htmlTemplate: row.html_template,
    textTemplate: row.text_template,
    allowedVariables: ALLOWED_TEMPLATE_VARIABLES[templateKey],
    isActive: Number(row.is_active) === 1,
    version: Number(row.version) || 1,
    isCustomized,
    updatedAt: row.updated_at,
  };
}

export async function renderEmailFromTemplate(input: {
  templateKey: EmailTemplateKey;
  organizationId?: string | null;
  variables: Record<string, unknown>;
  overrideDraft?: {
    subjectTemplate?: string;
    htmlTemplate?: string;
    textTemplate?: string;
  };
}): Promise<{
  subject: string;
  html: string;
  text: string;
  isActive: boolean;
  branding: EmailBranding;
}> {
  const branding = await resolveEmailBranding(input.organizationId);
  const template = await getResolvedTemplate(input.templateKey, input.organizationId);

  const subjectTpl = input.overrideDraft?.subjectTemplate ?? template.subjectTemplate;
  const htmlTpl = sanitizeEmailHtml(input.overrideDraft?.htmlTemplate ?? template.htmlTemplate);
  const textTpl = input.overrideDraft?.textTemplate ?? template.textTemplate;

  const mergedVars: Record<string, string> = {
    companyName: branding.companyName,
    logoUrl: branding.logoUrl,
    primaryColor: branding.primaryColor,
    accentColor: branding.accentColor,
    supportEmail: branding.supportEmail,
    footerText: branding.footerText,
    copyrightText: branding.copyrightText,
    appBaseUrl: branding.appBaseUrl,
  };

  for (const allowedKey of ALLOWED_TEMPLATE_VARIABLES[input.templateKey]) {
    if (input.variables[allowedKey] !== undefined && input.variables[allowedKey] !== null) {
      mergedVars[allowedKey] = String(input.variables[allowedKey]);
    } else if (mergedVars[allowedKey] === undefined) {
      mergedVars[allowedKey] = "";
    }
  }

  const subject = interpolateTemplate(subjectTpl, mergedVars, "subject").trim();
  const bodyHtml = interpolateTemplate(htmlTpl, mergedVars, "html");
  const text = interpolateTemplate(textTpl, mergedVars, "text").trim();
  const html = wrapInBaseEmailLayout({ branding, subject, bodyHtml });

  return {
    subject,
    html,
    text,
    isActive: template.isActive,
    branding,
  };
}

export async function saveEmailTemplate(input: {
  organizationId: string;
  templateKey: EmailTemplateKey;
  name?: string;
  subjectTemplate: string;
  htmlTemplate: string;
  textTemplate: string;
  isActive?: boolean;
  changeNote?: string;
  actorUserId: string;
}): Promise<ResolvedTemplateRecord> {
  const validation = validateTemplateVariables(
    input.templateKey,
    input.subjectTemplate,
    input.htmlTemplate,
    input.textTemplate,
  );
  if (!validation.valid) {
    const reasons = [
      ...(validation.unknownVariables.length
        ? [`Unsupported variables: ${validation.unknownVariables.join(", ")}`]
        : []),
      ...validation.dangerousContent,
    ];
    throw new Error(reasons.join("; "));
  }

  await ensureDefaultTemplatesSeeded(input.organizationId);
  const scopeKey = scopeKeyFor(input.organizationId);
  const sanitizedHtml = sanitizeEmailHtml(input.htmlTemplate);
  const now = nowIso();

  const existing = (await db
    .prepare(
      `SELECT id, version, subject_template, html_template, text_template
       FROM email_templates WHERE scope_key = ? AND template_key = ? LIMIT 1`,
    )
    .get(scopeKey, input.templateKey)) as
    | {
        id: string;
        version: number;
        subject_template: string;
        html_template: string;
        text_template: string;
      }
    | undefined;

  if (!existing) {
    throw new Error("Template record could not be resolved");
  }

  const nextVersion = Number(existing.version || 1) + 1;

  await db.transaction(async () => {
    await db
      .prepare(
        `INSERT INTO email_template_versions
         (id, template_id, version, subject_template, html_template, text_template, change_note, changed_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id("etver_"),
        existing.id,
        existing.version,
        existing.subject_template,
        existing.html_template,
        existing.text_template,
        input.changeNote || "Saved revision",
        input.actorUserId,
        now,
      );

    await db
      .prepare(
        `UPDATE email_templates
         SET name = COALESCE(?, name),
             subject_template = ?,
             html_template = ?,
             text_template = ?,
             is_active = ?,
             version = ?,
             updated_by = ?,
             updated_at = ?
         WHERE id = ?`,
      )
      .run(
        input.name?.trim() || null,
        input.subjectTemplate.trim(),
        sanitizedHtml,
        input.textTemplate.trim(),
        input.isActive === false ? 0 : 1,
        nextVersion,
        input.actorUserId,
        now,
        existing.id,
      );
  })();

  return getResolvedTemplate(input.templateKey, input.organizationId);
}

export async function restoreDefaultEmailTemplate(input: {
  organizationId: string;
  templateKey: EmailTemplateKey;
  actorUserId: string;
}): Promise<ResolvedTemplateRecord> {
  const builtIn = getBuiltInTemplate(input.templateKey);
  return saveEmailTemplate({
    organizationId: input.organizationId,
    templateKey: input.templateKey,
    name: builtIn.name,
    subjectTemplate: builtIn.defaultSubject,
    htmlTemplate: builtIn.defaultHtml,
    textTemplate: builtIn.defaultText,
    isActive: true,
    changeNote: "Restored system default template",
    actorUserId: input.actorUserId,
  });
}
