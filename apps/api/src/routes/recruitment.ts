import { brandedJob } from "@sentricore/shared";
import { z } from "zod";
import { Hono } from "hono";
import { db, id, nowIso } from "../db/index.js";
import { requireAdmin, requireAuth, requirePermission } from "../middleware/auth.js";
import { auditExtended } from "../services/audit.js";
import { allocateEmployeeDisplayCode } from "../services/display-id.js";

export const recruitmentRoutes = new Hono();

recruitmentRoutes.use("*", requireAuth, requireAdmin);

const APP_STAGES = [
  "applied",
  "screening",
  "shortlisted",
  "interview_scheduled",
  "interviewed",
  "selected",
  "verification",
  "onboarding",
  "hired",
  "rejected",
] as const;

recruitmentRoutes.get("/jobs", requirePermission("recruitment", "view"), async (c) => {
  const jobs = await db
    .prepare(
      `SELECT j.*, b.name as branch_name,
         (SELECT COUNT(*) FROM job_applications a WHERE a.job_listing_id = j.id) as applicant_count
       FROM job_listings j
       LEFT JOIN branches b ON b.id = j.branch_id
       ORDER BY j.created_at DESC`,
    )
    .all();
  return c.json({ jobs: jobs.map(brandedJob) });
});

const optionalText = z.string().nullish().transform(value => value?.trim() ? value : null);
const jobInput = z.object({
  title: z.string().trim().min(1),
  location: z.string().trim().min(1),
  description: z.string().refine(value => !!value.trim()),
  designation: optionalText,
  vacancies: z.number().int().positive().max(2147483647).nullish(),
  qualifications: optionalText,
  salary_range: optionalText,
  branch_id: optionalText,
  closing_date: optionalText,
}).transform(brandedJob);

recruitmentRoutes.post("/jobs", requirePermission("recruitment", "create"), async (c) => {
  const user = c.get("user");
  const parsed = jobInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Invalid job details" }, 400);
  const body = parsed.data;
  const jobId = id("job_");
  const jobCode = `JOB-${id("").slice(0, 6).toUpperCase()}`;
  await db.prepare(
    `INSERT INTO job_listings (
       id, job_code, organization_id, branch_id, title, designation, location, vacancies,
       qualifications, salary_range, description, closing_date, status, published, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', 1, ?)`,
  ).run(
    jobId,
    jobCode,
    user.organization_id,
    body.branch_id ?? user.branch_id ?? null,
    body.title,
    body.designation,
    body.location,
    body.vacancies ?? null,
    body.qualifications ?? null,
    body.salary_range ?? null,
    body.description,
    body.closing_date ?? null,
    nowIso(),
  );
  await auditExtended({
    actorUserId: user.id,
    action: "job_created",
    entityType: "job_listing",
    entityId: jobId,
    organizationId: user.organization_id,
    newValue: { jobCode, title: body.title },
  });
  return c.json({ id: jobId, jobCode }, 201);
});

recruitmentRoutes.put("/jobs/:id", requirePermission("recruitment", "edit"), async (c) => {
  const user = c.get("user");
  const parsed = jobInput.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: "Invalid job details" }, 400);
  const job = parsed.data;
  const jobId = c.req.param("id");
  const result = await db.prepare(
    `UPDATE job_listings SET title = ?, designation = ?, location = ?, vacancies = ?,
      salary_range = ?, qualifications = ?, description = ?
     WHERE id = ? AND organization_id = ?`,
  ).run(job.title, job.designation, job.location, job.vacancies ?? null,
    job.salary_range, job.qualifications, job.description, jobId, user.organization_id);
  if (!result.changes) return c.json({ error: "Job not found" }, 404);
  await auditExtended({
    actorUserId: user.id, action: "job_updated", entityType: "job_listing",
    entityId: jobId, organizationId: user.organization_id, newValue: { title: job.title },
  });
  return c.json({ id: jobId });
});

recruitmentRoutes.post("/jobs/:id/toggle-publish", requirePermission("recruitment", "publish"), async (c) => {
  const jobId = c.req.param("id");
  const job = await db.prepare(`SELECT published FROM job_listings WHERE id = ?`).get(jobId) as
    | { published: number }
    | undefined;
  if (!job) return c.json({ error: "Job not found" }, 404);
  const next = job.published === 1 ? 0 : 1;
  await db.prepare(`UPDATE job_listings SET published = ?, status = ? WHERE id = ?`).run(
    next,
    next === 1 ? "open" : "closed",
    jobId,
  );
  return c.json({ published: next === 1 });
});

recruitmentRoutes.get("/applications", requirePermission("recruitment", "view"), async (c) => {
  const stage = c.req.query("stage");
  let sql = `
    SELECT a.*, j.title as job_title, j.designation as job_designation
    FROM job_applications a
    JOIN job_listings j ON j.id = a.job_listing_id
    WHERE 1=1
  `;
  const params: unknown[] = [];
  if (stage && stage !== "all") {
    sql += ` AND COALESCE(a.stage, 'applied') = ?`;
    params.push(stage);
  }
  sql += ` ORDER BY a.created_at DESC`;
  return c.json({ applications: await db.prepare(sql).all(...params) });
});

recruitmentRoutes.post("/applications", requirePermission("recruitment", "create"), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as {
    jobListingId: string;
    applicantName: string;
    email: string;
    phone: string;
    experienceYears?: number;
    qualifications?: string;
    source?: string;
    notes?: string;
  };
  if (!body.jobListingId || !body.applicantName || !body.email || !body.phone) {
    return c.json({ error: "jobListingId, applicantName, email, and phone are required" }, 400);
  }
  const appId = id("app_");
  const appCode = `APP-${id("").slice(0, 6).toUpperCase()}`;
  await db.prepare(
    `INSERT INTO job_applications (
       id, applicant_code, job_listing_id, applicant_name, email, phone, experience_years, qualifications, source, stage, status, notes, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'applied', 'submitted', ?, ?)`,
  ).run(
    appId,
    appCode,
    body.jobListingId,
    body.applicantName,
    body.email,
    body.phone,
    body.experienceYears ?? 0,
    body.qualifications ?? null,
    body.source ?? "admin_entry",
    body.notes ?? null,
    nowIso(),
  );
  return c.json({ id: appId, applicantCode: appCode }, 201);
});

recruitmentRoutes.post("/applications/:id/stage", requirePermission("recruitment", "edit"), async (c) => {
  const appId = c.req.param("id");
  const { stage } = (await c.req.json().catch(() => ({}))) as { stage?: string };
  if (!stage || !APP_STAGES.includes(stage as (typeof APP_STAGES)[number])) {
    return c.json({ error: "Invalid candidate stage" }, 400);
  }
  await db.prepare(`UPDATE job_applications SET stage = ?, status = ? WHERE id = ?`).run(stage, stage, appId);
  await auditExtended({
    actorUserId: c.get("user").id,
    action: "candidate_stage_updated",
    entityType: "job_application",
    entityId: appId,
    newValue: { stage },
  });
  return c.json({ ok: true, stage });
});

recruitmentRoutes.get("/interviews", requirePermission("recruitment", "view"), async (c) => {
  const rows = await db
    .prepare(
      `SELECT i.*, a.applicant_name, a.email, a.phone, j.title as job_title, u.full_name as interviewer_name
       FROM interviews i
       JOIN job_applications a ON a.id = i.application_id
       JOIN job_listings j ON j.id = a.job_listing_id
       LEFT JOIN users u ON u.id = i.interviewer_id
       ORDER BY i.scheduled_at DESC`,
    )
    .all();
  return c.json({ interviews: rows });
});

recruitmentRoutes.post("/interviews", requirePermission("recruitment", "create"), async (c) => {
  const user = c.get("user");
  const body = (await c.req.json().catch(() => ({}))) as {
    applicationId: string;
    scheduledAt: string;
    interviewType?: string;
    location?: string;
  };
  if (!body.applicationId || !body.scheduledAt) {
    return c.json({ error: "applicationId and scheduledAt are required" }, 400);
  }
  const intId = id("int_");
  await db.transaction(async () => {
    await db.prepare(
      `INSERT INTO interviews (id, application_id, interviewer_id, scheduled_at, interview_type, location, result)
       VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
    ).run(intId, body.applicationId, user.id, body.scheduledAt, body.interviewType ?? "in_person", body.location ?? "Branch Office");
    await db.prepare(`UPDATE job_applications SET stage = 'interview_scheduled', status = 'interview_scheduled' WHERE id = ?`).run(
      body.applicationId,
    );
  })();
  return c.json({ id: intId }, 201);
});

recruitmentRoutes.post("/interviews/:id/result", requirePermission("recruitment", "edit"), async (c) => {
  const intId = c.req.param("id");
  const body = (await c.req.json().catch(() => ({}))) as {
    result: "passed" | "failed";
    score?: number;
    feedback?: string;
  };
  const interview = await db.prepare(`SELECT application_id FROM interviews WHERE id = ?`).get(intId) as
    | { application_id: string }
    | undefined;
  if (!interview) return c.json({ error: "Interview not found" }, 404);

  await db.transaction(async () => {
    await db.prepare(`UPDATE interviews SET result = ?, score = ?, feedback = ? WHERE id = ?`).run(
      body.result,
      body.score ?? null,
      body.feedback ?? null,
      intId,
    );
    const nextStage = body.result === "passed" ? "selected" : "rejected";
    await db.prepare(`UPDATE job_applications SET stage = ?, status = ? WHERE id = ?`).run(
      nextStage,
      nextStage,
      interview.application_id,
    );
  })();
  return c.json({ ok: true });
});

recruitmentRoutes.post("/applications/:id/convert-to-employee", requirePermission("employees", "create"), async (c) => {
  const user = c.get("user");
  const appId = c.req.param("id");
  const appRow = await db
    .prepare(
      `SELECT a.*, j.designation, j.branch_id
       FROM job_applications a
       JOIN job_listings j ON j.id = a.job_listing_id
       WHERE a.id = ?`,
    )
    .get(appId) as
    | {
        id: string;
        applicant_name: string;
        email: string;
        phone: string;
        designation: string | null;
        branch_id: string | null;
        converted_employee_id: string | null;
      }
    | undefined;

  if (!appRow) return c.json({ error: "Application not found" }, 404);
  if (appRow.converted_employee_id) {
    return c.json({ error: "Candidate has already been converted to an employee" }, 409);
  }

  const empId = id("emp_");
  const branchId = appRow.branch_id || user.branch_id;
  const designation = appRow.designation || "Security Guard";

  const empCode = await db.transaction(async () => {
    const allocatedCode = await allocateEmployeeDisplayCode(designation);
    await db.prepare(
      `INSERT INTO employees (
         id, organization_id, branch_id, employee_code, full_name, designation, phone, email,
         status, training_status, verification_status, hire_date, source_application_id
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', 'pending', 'pending', ?, ?)`,
    ).run(
      empId,
      user.organization_id,
      branchId,
      allocatedCode,
      appRow.applicant_name,
      designation,
      appRow.phone,
      appRow.email,
      new Date().toISOString().slice(0, 10),
      appRow.id,
    );
    await db.prepare(
      `UPDATE job_applications SET stage = 'hired', status = 'hired', converted_employee_id = ? WHERE id = ?`,
    ).run(empId, appId);
    return allocatedCode;
  })();

  await auditExtended({
    actorUserId: user.id,
    action: "candidate_converted_to_employee",
    entityType: "employee",
    entityId: empId,
    organizationId: user.organization_id,
    branchId,
    newValue: { employeeCode: empCode, applicationId: appId },
  });

  return c.json({ employeeId: empId, employeeCode: empCode }, 201);
});
