import { z } from "zod";
import { DEPLOYMENT_REQUEST_STATUSES, INCIDENT_SEVERITIES } from "./constants.js";
import { ROLES as ROLE_LIST } from "./roles.js";

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
});

export const signupAccountTypes = ["employee", "supervisor", "client"] as const;

export const signupEmailSchema = z.string().trim().email("Enter a valid email address").max(180);
export const signupPhoneSchema = z.string().regex(/^[0-9]{10}$/, "Enter exactly 10 digits.");

export const signupSchema = z
  .object({
    fullName: z.string().trim().min(2, "Enter at least 2 characters for your name.")
      .max(160, "Use at most 160 characters for your name.")
      .regex(/^\p{L}[\p{L}\p{M} .’'‌‍-]*$/u, "Enter your name without numbers or special symbols."),
    email: signupEmailSchema,
    phone: signupPhoneSchema,
    password: z.string().min(8, "Use at least 8 characters for your password.")
      .max(128, "Use at most 128 characters for your password.")
      .regex(/\S/, "Your password cannot contain only spaces."),
    confirmPassword: z.string().min(1, "Re-enter your password.").max(128, "Passwords do not match."),
    accountType: z.enum(signupAccountTypes),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const bootstrapAdminSchema = z
  .object({
    organizationName: z.string().trim().min(2, "Organization name is required").max(180),
    legalName: z.string().trim().max(200).optional(),
    branchName: z.string().trim().min(2, "Branch name is required").max(150).default("Headquarters"),
    branchCity: z.string().trim().min(2, "City is required").max(100),
    branchState: z.string().trim().min(2, "State is required").max(100),
    fullName: z.string().trim().min(2, "Full name is required").max(160),
    email: z.string().trim().email("Enter a valid email address").max(180),
    phone: z.string().trim().min(8, "Valid phone number is required").max(20),
    password: z.string().min(8, "Password must be at least 8 characters").max(128),
    confirmPassword: z.string().min(8, "Confirm your password").max(128),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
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
  industryType: z.string().trim().min(2),
  organizationName: z.string().trim().min(2),
  contactName: z.string().trim().min(2),
  contactEmail: z.string().trim().email(),
  contactPhone: z.string().trim().min(8),
  locationAddress: z.string().trim().min(5),
  city: z.string().trim().min(2),
  state: z.string().trim().min(2),
  pincode: z.string().trim().min(4).max(12),
  guardsRequired: z.coerce.number().int().min(0).max(500),
  supervisorsRequired: z.coerce.number().int().min(0).max(100),
  genderPreference: z.enum(["any", "male", "female", "mixed"]).default("any"),
  shiftDurationHours: z.coerce.number().int().min(4).max(24),
  shiftType: z.enum(["day", "night", "rotational"]),
  coverageNotes: z.string().trim().max(2000).optional().nullable(),
  startDate: z.string().trim().default(""),
  contractMonths: z.coerce.number().int().min(1).max(60),
  trainingRequirements: z.string().trim().max(2000).optional().nullable(),
  additionalServices: z.array(z.string()).default([]),
  siteRequirements: z.string().trim().max(4000).optional().nullable(),
  accessInstructions: z.string().trim().max(2000).optional().nullable(),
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

export const quotationLineItemSchema = z.object({
  id: z.string().optional(),
  category: z.enum(["guard", "supervisor", "service"]).default("service"),
  designation: z.string().max(120).optional().default(""),
  description: z.string().min(1).max(500),
  quantity: z.number().positive(),
  unitPrice: z.number().nonnegative(),
  billingUnit: z.string().max(60).optional().default("Per Month"),
  isManpowerLocked: z.boolean().optional().default(false),
});

export type QuotationLineItem = z.infer<typeof quotationLineItemSchema>;

export const quotationSchema = z.object({
  deploymentRequestId: z.string().min(1),
  mode: z.enum(["draft", "finalize"]).default("finalize"),
  leadId: z.string().optional().nullable(),
  siteSurveyId: z.string().optional().nullable(),
  salesExecutiveId: z.string().optional().nullable(),
  quotationDate: z.string().optional(),
  validUntil: z.string().min(1),
  serviceTitle: z.string().max(200).optional().default("Manned Guarding & Security Services"),
  serviceStartDate: z.string().optional(),
  contractMonths: z.number().int().min(1).max(120).default(12),
  billingCycle: z.enum(["monthly", "quarterly", "annual", "one_time"]).default("monthly"),
  discountType: z.enum(["fixed", "percent"]).default("fixed"),
  discountValue: z.number().min(0).default(0),
  taxTreatment: z.enum(["gst_18", "igst_18", "gst_5", "exempt"]).default("gst_18"),
  amount: z.number().nonnegative().optional(),
  currency: z.string().default("INR"),
  paymentTerms: z.string().max(2000).optional().nullable(),
  serviceTerms: z.string().max(4000).optional().nullable(),
  notes: z.string().max(4000).optional().nullable(),
  internalRemarks: z.string().max(2000).optional().nullable(),
  manpowerOverrideReason: z.string().max(1000).optional().nullable(),
  lineItems: z.array(quotationLineItemSchema).min(1),
});

export function calculateQuotationTotals(input: {
  lineItems: Array<{ quantity: number; unitPrice: number }>;
  discountType?: "fixed" | "percent";
  discountValue?: number;
  taxTreatment?: "gst_18" | "igst_18" | "gst_5" | "exempt";
  contractMonths?: number;
  billingCycle?: "monthly" | "quarterly" | "annual" | "one_time";
}) {
  const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const subtotal = round2(
    input.lineItems.reduce((sum, item) => sum + Number(item.quantity || 0) * Number(item.unitPrice || 0), 0),
  );
  const discountType = input.discountType || "fixed";
  const rawDiscount = Math.max(0, Number(input.discountValue || 0));
  const discountAmount =
    discountType === "percent"
      ? round2((subtotal * Math.min(rawDiscount, 100)) / 100)
      : round2(Math.min(rawDiscount, subtotal));
  const taxableAmount = round2(Math.max(0, subtotal - discountAmount));
  const taxTreatment = input.taxTreatment || "gst_18";
  const taxRate = taxTreatment === "exempt" ? 0 : taxTreatment === "gst_5" ? 5 : 18;
  const taxAmount = round2((taxableAmount * taxRate) / 100);
  const monthlyTotal = round2(taxableAmount + taxAmount);
  const months = Math.max(1, Number(input.contractMonths || 12));
  const contractTotal = input.billingCycle === "one_time" ? monthlyTotal : round2(monthlyTotal * months);
  return {
    subtotal,
    discountAmount,
    taxableAmount,
    taxRate,
    taxAmount,
    monthlyTotal,
    contractTotal,
  };
}

export const contractSchema = z
  .object({
    quotationId: z.string().min(1),
    mode: z.enum(["draft", "submit_for_approval"]).default("submit_for_approval"),
    contractTitle: z.string().min(3).max(200),
    contractType: z.string().min(2).max(120).default("Security Services Agreement"),
    contractDate: z.string().min(1),
    startDate: z.string().min(1),
    endDate: z.string().min(1),
    contractMonths: z.number().int().min(1).max(120),
    serviceType: z.string().min(2).max(160).default("Manned Guarding & Security Services"),
    billingCycle: z.enum(["monthly", "quarterly", "annual", "one_time"]).default("monthly"),
    noticePeriodDays: z.number().int().min(0).max(365).default(30),
    renewalTerms: z.string().max(2000).optional().nullable(),
    paymentTerms: z.string().min(2).max(2000),
    paymentDueDays: z.number().int().min(0).max(180).default(15),
    billingFrequency: z.string().max(60).default("monthly"),
    scopeOfServices: z.string().min(3).max(4000),
    dutyHours: z.string().max(1000).optional().nullable(),
    attendanceRequirements: z.string().max(1000).optional().nullable(),
    replacementPolicy: z.string().max(2000).optional().nullable(),
    clientResponsibilities: z.string().max(2000).optional().nullable(),
    agencyResponsibilities: z.string().max(2000).optional().nullable(),
    slaRequirements: z.string().max(2000).optional().nullable(),
    terminationConditions: z.string().max(2000).optional().nullable(),
    renewalConditions: z.string().max(2000).optional().nullable(),
    additionalTerms: z.string().max(4000).optional().nullable(),
    internalRemarks: z.string().max(2000).optional().nullable(),
    customerRepName: z.string().max(160).optional().nullable(),
    customerRepDesignation: z.string().max(160).optional().nullable(),
    companyRepName: z.string().max(160).optional().nullable(),
    companyRepDesignation: z.string().max(160).optional().nullable(),
    supportingDocument: z.string().max(500000).optional().nullable(),
    signedDocument: z.string().max(500000).optional().nullable(),
    customerSignedAt: z.string().optional().nullable(),
    companySignedAt: z.string().optional().nullable(),
  })
  .refine((d) => d.endDate >= d.startDate, {
    message: "Contract end date must be on or after start date",
    path: ["endDate"],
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

// Foundation Schemas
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
  designation: z.string().max(120).optional().nullable(),
  branch_id: z.string().optional().nullable(),
  client_id: z.string().optional().nullable(),
  employee_id: z.string().optional().nullable(),
  allow_existing_user: z.boolean().optional(),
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

// Supervisor Portal Validation Schemas
export const supervisorSiteIssueSchema = z.object({
  issueType: z.enum([
    "insufficient_manpower",
    "equipment_shortage",
    "uniform_issue",
    "site_access_problem",
    "security_concern",
    "duty_requirement_change",
    "other",
  ]),
  priority: z.enum(["low", "medium", "high", "critical"]).default("medium"),
  description: z.string().min(5).max(2000),
});

export const supervisorObservationSchema = z.object({
  siteId: z.string().min(1),
  category: z.enum([
    "punctuality",
    "uniform_compliance",
    "duty_performance",
    "equipment_issue",
    "training_requirement",
    "site_conduct",
  ]),
  observationDate: z.string().min(8),
  severity: z.enum(["info", "minor", "serious"]).default("info"),
  description: z.string().min(5).max(2000),
  evidencePath: z.string().max(500).optional().nullable(),
  escalateToOps: z.boolean().default(false),
});

export const supervisorShiftChangeSchema = z.object({
  siteId: z.string().min(1),
  shiftId: z.string().min(1),
  employeeId: z.string().optional().nullable(),
  newEmployeeId: z.string().optional().nullable(),
  changeType: z.enum([
    "shift_change",
    "timing_adjustment",
    "temporary_reassignment",
    "additional_manpower",
    "shift_swap",
    "emergency_coverage",
  ]),
  effectiveDate: z.string().min(8),
  requestedStartTime: z.string().optional().nullable(),
  requestedEndTime: z.string().optional().nullable(),
  additionalManpower: z.number().int().min(0).max(50).optional().default(0),
  reason: z.string().min(5).max(1000),
});

export const supervisorManualAttendanceSchema = z
  .object({
    employeeId: z.string().min(1),
    siteId: z.string().min(1),
    shiftId: z.string().optional().nullable(),
    dutyDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable(),
    type: z.enum(["check_in", "check_out", "both"]),
    reportedAt: z.string().min(8).optional(),
    checkInAt: z.string().min(8).optional().nullable(),
    checkOutAt: z.string().min(8).optional().nullable(),
    checkInId: z.string().optional().nullable(),
    reason: z.enum([
      "phone_unavailable",
      "gps_failed",
      "internet_unavailable",
      "qr_failed",
      "account_inaccessible",
      "missing_punch",
      "wrong_timing",
      "other",
    ]),
    notes: z.string().min(3).max(1000),
    evidenceNotes: z.string().max(1000).optional().nullable(),
    evidencePath: z.string().max(500).optional().nullable(),
  })
  .refine(
    (d) =>
      d.type === "both"
        ? Boolean(d.checkInAt && d.checkOutAt)
        : Boolean(d.reportedAt || (d.type === "check_in" ? d.checkInAt : d.checkOutAt)),
    { message: "Actual confirmed timestamp(s) are required for manual attendance" },
  );

export const supervisorDailyReportSchema = z.object({
  siteId: z.string().min(1),
  reportDate: z.string().min(8),
  observations: z.string().max(4000).default(""),
  problems: z.string().max(4000).default(""),
  actionsTaken: z.string().max(4000).default(""),
  equipmentIssues: z.string().max(2000).default(""),
  manpowerRequirements: z.string().max(2000).default(""),
  instructions: z.string().max(2000).default(""),
  recommendations: z.string().max(2000).default(""),
  pendingFollowup: z.string().max(2000).default(""),
  photoPaths: z.array(z.string()).default([]),
});

export const clientServiceRequestCreateSchema = z.object({
  siteId: z.string().optional().nullable(),
  companyName: z.string().trim().min(2, "Company name is required").max(200),
  contactPerson: z.string().trim().min(2, "Contact person is required").max(160),
  phoneNumber: z.string().trim().min(8, "Valid phone number is required").max(20),
  emailAddress: z.string().trim().email("Valid email address is required").max(180),
  serviceType: z.string().trim().min(2, "Select a service type").max(120),
  industryType: z.string().trim().min(2, "Select an industry type").max(120),
  serviceLocation: z.string().trim().min(5, "Complete service location is required").max(500),
  city: z.string().trim().min(2, "City is required").max(100),
  state: z.string().trim().min(2, "State is required").max(100),
  pincode: z.string().trim().min(4, "PIN code is required").max(12),
  guardsNotSure: z.boolean().default(false),
  guardsRequired: z.coerce.number().int().min(0).max(500).default(0),
  supervisorsRequired: z.coerce.number().int().min(0).max(100).default(0),
  shiftRequirements: z.string().trim().min(2, "Shift requirements are required").max(200),
  expectedStartDate: z.string().trim().min(4, "Expected start date is required").max(40),
  expectedDurationMonths: z.coerce.number().int().min(1).max(60).default(12),
  additionalRequirements: z.string().trim().max(3000).optional().nullable(),
  supportingAttachments: z
    .array(z.object({ fileName: z.string().max(220), objectKey: z.string().max(400) }))
    .max(10)
    .default([]),
  priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),
});

export type ClientServiceRequestCreateInput = z.infer<typeof clientServiceRequestCreateSchema>;

// ── Maintenance Mode (Super Admin only) ──────────────────────────────────
// Persisted in system_settings under key "maintenance.config". The optional
// restoreAt is the admin-declared expected restoration time (ISO string or
// null) — it is shown to visitors as-is; no countdown is ever fabricated.
export const maintenanceSettingsUpdateSchema = z.object({
  enabled: z.boolean(),
  title: z.string().trim().min(2, "Title is required").max(120),
  message: z.string().trim().min(10, "Message must be at least 10 characters").max(1000),
  restoreAt: z
    .string()
    .trim()
    .max(40)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || !Number.isNaN(Date.parse(v)), {
      message: "Restoration time must be a valid date",
    }),
});

export type MaintenanceSettingsInput = z.infer<typeof maintenanceSettingsUpdateSchema>;

