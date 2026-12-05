import { z } from "zod";
import { DEPLOYMENT_REQUEST_STATUSES, INCIDENT_SEVERITIES } from "./constants.js";
import { ROLES as ROLE_LIST } from "./roles.js";

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

export const contactLeadSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email(),
  phone: z.string().min(8).max(20),
  organization: z.string().min(2).max(200).optional(),
  message: z.string().min(10).max(2000),
  source: z.enum(["contact", "quotation", "whatsapp", "careers"]).default("contact"),
});

export const deploymentRequestSchema = z.object({
  industryType: z.string().min(2),
  organizationName: z.string().min(2),
  contactName: z.string().min(2),
  contactEmail: z.string().email(),
  contactPhone: z.string().min(8),
  locationAddress: z.string().min(5),
  city: z.string().min(2),
  state: z.string().min(2),
  pincode: z.string().min(4).max(12),
  guardsRequired: z.number().int().min(0).max(500),
  supervisorsRequired: z.number().int().min(0).max(100),
  genderPreference: z.enum(["any", "male", "female", "mixed"]).default("any"),
  shiftDurationHours: z.number().int().min(4).max(12),
  shiftType: z.enum(["day", "night", "rotational"]),
  coverageNotes: z.string().max(2000).optional(),
  startDate: z.string(),
  contractMonths: z.number().int().min(1).max(60),
  trainingRequirements: z.string().max(2000).optional(),
  additionalServices: z.array(z.string()).default([]),
  siteRequirements: z.string().max(4000).optional(),
  accessInstructions: z.string().max(2000).optional(),
});

export const attendanceCheckSchema = z.object({
  siteId: z.string().min(1),
  type: z.enum(["check_in", "check_out"]),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  accuracyMeters: z.number().optional(),
  qrToken: z.string().optional(),
  offlineQueuedAt: z.string().optional(),
});

export const leaveRequestSchema = z.object({
  leaveTypeId: z.string().min(1),
  startDate: z.string(),
  endDate: z.string(),
  reason: z.string().min(5).max(1000),
});

export const incidentSchema = z.object({
  siteId: z.string().min(1),
  category: z.string().min(2),
  severity: z.enum(INCIDENT_SEVERITIES),
  description: z.string().min(10).max(4000),
  isEmergency: z.boolean().default(false),
});

export const quotationSchema = z.object({
  deploymentRequestId: z.string().min(1),
  amount: z.number().positive(),
  currency: z.string().default("INR"),
  validUntil: z.string(),
  notes: z.string().max(4000).optional(),
  lineItems: z
    .array(
      z.object({
        description: z.string(),
        quantity: z.number().positive(),
        unitPrice: z.number().nonnegative(),
      }),
    )
    .min(1),
});

export const roleSchema = z.enum(ROLE_LIST);

export const cmsBlockUpdateSchema = z.object({
  key: z.string().min(1),
  content: z.record(z.unknown()),
  published: z.boolean().optional(),
});

export const deploymentStatusSchema = z.enum(DEPLOYMENT_REQUEST_STATUSES);

export type LoginInput = z.infer<typeof loginSchema>;
export type ContactLeadInput = z.infer<typeof contactLeadSchema>;
export type DeploymentRequestInput = z.infer<typeof deploymentRequestSchema>;
export type AttendanceCheckInput = z.infer<typeof attendanceCheckSchema>;
export type LeaveRequestInput = z.infer<typeof leaveRequestSchema>;
export type IncidentInput = z.infer<typeof incidentSchema>;

// Stage 1 — Foundation Schemas
export const organizationUpdateSchema = z.object({
  legal_name: z.string().min(2).max(200),
  display_name: z.string().min(2).max(200),
  tagline: z.string().max(300).optional().nullable(),
  registration_number: z.string().max(100).optional().nullable(),
  email: z.string().email().optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  website: z.string().max(200).optional().nullable(),
  registered_office: z.string().max(500).optional().nullable(),
  city: z.string().max(100).optional().nullable(),
  state: z.string().max(100).optional().nullable(),
  pin_code: z.string().max(12).optional().nullable(),
  gstin: z.string().max(20).optional().nullable(),
  pan: z.string().max(15).optional().nullable(),
  financial_year: z.string().max(20).optional().nullable(),
  currency: z.string().min(3).max(6).default("INR"),
  timezone: z.string().min(2).max(60).default("Asia/Kolkata"),
  logo_url: z.string().max(500000).optional().nullable(),
  invoice_branding: z.string().max(1000).optional().nullable(),
  letterhead_branding: z.string().max(1000).optional().nullable(),
});

export const branchSchema = z.object({
  code: z.string().min(2).max(30),
  name: z.string().min(2).max(160),
  address: z.string().max(400).optional().nullable(),
  city: z.string().min(2).max(100),
  state: z.string().min(2).max(100),
  pin_code: z.string().max(12).optional().nullable(),
  phone: z.string().max(30).optional().nullable(),
  email: z.string().email().optional().nullable().or(z.literal("")),
  manager_user_id: z.string().optional().nullable(),
  operating_region: z.string().max(100).optional().nullable(),
  status: z.enum(["active", "inactive", "archived"]).default("active"),
});

export const departmentSchema = z.object({
  code: z.string().min(2).max(30),
  name: z.string().min(2).max(160),
  branch_id: z.string().optional().nullable(),
  manager_user_id: z.string().optional().nullable(),
  description: z.string().max(500).optional().nullable(),
  status: z.enum(["active", "inactive", "archived"]).default("active"),
});

export const designationSchema = z.object({
  code: z.string().min(2).max(30),
  name: z.string().min(2).max(160),
  department_id: z.string().optional().nullable(),
  grade: z.string().max(40).optional().nullable(),
  description: z.string().max(500).optional().nullable(),
  required_qualifications: z.string().max(500).optional().nullable(),
  status: z.enum(["active", "inactive", "archived"]).default("active"),
});

export const adminUserInviteSchema = z.object({
  email: z.string().email(),
  full_name: z.string().min(2).max(160),
  phone: z.string().max(30).optional().nullable(),
  role: roleSchema,
  branch_id: z.string().optional().nullable(),
});

export const adminUserUpdateSchema = z.object({
  full_name: z.string().min(2).max(160).optional(),
  phone: z.string().max(30).optional().nullable(),
  role: roleSchema.optional(),
  branch_id: z.string().optional().nullable(),
  is_active: z.boolean().optional(),
  locale: z.enum(["en", "hi"]).optional(),
});

export const acceptInvitationSchema = z.object({
  token: z.string().min(10),
  password: z.string().min(8).max(128),
  full_name: z.string().min(2).max(160).optional(),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

export const passwordResetConfirmSchema = z.object({
  token: z.string().min(10),
  newPassword: z.string().min(8).max(128),
});

export const profileUpdateSchema = z.object({
  full_name: z.string().min(2).max(160),
  phone: z.string().max(30).optional().nullable(),
  locale: z.enum(["en", "hi"]).default("en"),
});

export const roleCreateSchema = z.object({
  code: z.string().min(2).max(50).regex(/^[a-z0-9_]+$/),
  name: z.string().min(2).max(100),
  description: z.string().max(300).optional().nullable(),
  scope: z.enum(["organization", "branch", "client", "site", "assigned", "own"]).default("branch"),
});

export const rolePermissionsUpdateSchema = z.object({
  permissions: z.record(z.array(z.string())),
});

export const systemSettingsUpdateSchema = z.object({
  company_timezone: z.string().min(2).max(60),
  currency: z.string().min(3).max(6),
  default_language: z.enum(["en", "hi"]),
  date_format: z.enum(["DD/MM/YYYY", "YYYY-MM-DD", "MM/DD/YYYY"]),
  financial_year_start_month: z.number().int().min(1).max(12),
  invoice_prefix: z.string().min(1).max(20),
  quotation_prefix: z.string().min(1).max(20),
  employee_prefix: z.string().min(1).max(20),
  max_upload_mb: z.number().int().min(1).max(50),
  attendance_geofence_default_m: z.number().int().min(20).max(5000),
  attendance_grace_minutes: z.number().int().min(0).max(120),
  require_maker_checker_payroll: z.boolean(),
  require_maker_checker_finance: z.boolean(),
});

export const securityPolicyUpdateSchema = z.object({
  enforce_mfa_admins: z.boolean(),
  session_timeout_minutes: z.number().int().min(15).max(1440),
  password_min_length: z.number().int().min(8).max(64),
  max_failed_logins: z.number().int().min(3).max(20),
  lockout_minutes: z.number().int().min(5).max(1440),
});

