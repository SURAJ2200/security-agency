import type { EmailTemplateKey } from "../email-validation.js";
import { invitationTemplateDefinition } from "./invitation/invitation-email.js";
import { otpTemplateDefinition } from "./otp/otp-email.js";
import { passwordResetTemplateDefinition } from "./password-reset/password-reset-email.js";
import { siteUpdateTemplateDefinition } from "./site-updates/site-update-email.js";
import { verificationTemplateDefinition } from "./verification/verification-email.js";

export interface BuiltInEmailTemplate {
  key: EmailTemplateKey;
  name: string;
  description: string;
  defaultSubject: string;
  defaultHtml: string;
  defaultText: string;
  sampleData: Record<string, string>;
}

export const BUILT_IN_EMAIL_TEMPLATES: Record<EmailTemplateKey, BuiltInEmailTemplate> = {
  email_verification: verificationTemplateDefinition,
  otp_verification: otpTemplateDefinition,
  password_reset: passwordResetTemplateDefinition,
  user_invitation: invitationTemplateDefinition,
  site_update: siteUpdateTemplateDefinition,
};

export function getBuiltInTemplate(key: EmailTemplateKey): BuiltInEmailTemplate {
  return BUILT_IN_EMAIL_TEMPLATES[key];
}

export function listBuiltInTemplates(): BuiltInEmailTemplate[] {
  return [
    verificationTemplateDefinition,
    otpTemplateDefinition,
    passwordResetTemplateDefinition,
    invitationTemplateDefinition,
    siteUpdateTemplateDefinition,
  ];
}
