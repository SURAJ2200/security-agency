# SentriCore Security & Integrated Services

**Smarter Security. Stronger Protection.**

Full-stack security agency & integrated workforce ERP platform connecting five interfaces on one unified backend and database:
- **Public Website**
- **Admin Command Center**
- **Client Portal**
- **Employee Portal** (Dynamic RBAC Workspace + Bilingual Simple Field Guard App)
- **Supervisor Portal**

---

## 📦 Project Overview & Tech Stack

- **Frontend**: React 19, Vite, TypeScript, React Router, Tailwind CSS, TanStack Query, Zod, Recharts, Lucide React
- **Backend**: Node.js, Hono REST API, TypeScript, Zod validation, RBAC + Branch/Client/Site isolation, audit logging
- **Database**: PostgreSQL (`pg`) — local PostgreSQL (`sentricore` database for DBeaver inspection in `NODE_ENV=development`) and Supabase PostgreSQL (`DATABASE_URL` pooler in `NODE_ENV=production` / Vercel), plus Supabase RLS migrations under `supabase/migrations/`
- **Monorepo**: `pnpm` workspaces (`apps/api`, `apps/web`, `packages/shared`)

---

## ⚙️ Prerequisites & Local Setup

- **Node.js** >= 20
- **pnpm** >= 9
- **PostgreSQL** >= 12 (local PostgreSQL for DBeaver integration, or Supabase Postgres)

```bash
# 1. Create local PostgreSQL database (connectable via DBeaver on 127.0.0.1:5432)
createdb -h 127.0.0.1 -U postgres sentricore

# 2. Install dependencies
pnpm install

# 3. Build shared package (types, roles, permissions, Zod schemas)
pnpm --filter @sentricore/shared build

# 4. Configure environment
cp .env.example .env

# 5. Start frontend (http://localhost:5173) + API (http://localhost:8787)
pnpm dev
```

On first API boot (when `SENTRICORE_ALLOW_DEMO_SEED=1`), `apps/api/src/db/schema.sql` executes automatically against PostgreSQL and seeds demo organizations, sites, contracts, shifts, and accounts. You can also execute `apps/api/src/db/schema.sql` directly inside DBeaver or Supabase SQL Editor.

### Available Scripts

| Script | Description |
|---|---|
| `pnpm dev` | Start both frontend (`apps/web`) and backend (`apps/api`) in development mode |
| `pnpm build` | Build `@sentricore/shared`, then `@sentricore/api` and `@sentricore/web` |
| `pnpm lint` | Run linting across packages |
| `pnpm smoke` | Run shell smoke script (`scripts/smoke.sh`) |
| `pnpm --filter @sentricore/shared build` | Build shared package only |

---

## 👤 Demo Accounts & Login Routes

Password for seeded demo accounts: `Demo@12345`

| Email | Role | Login URL |
|---|---|---|
| `admin@demo.sentricore.local` | Super Admin | `/login/admin` |
| `sales@demo.sentricore.local` | Sales Manager | `/login/admin` |
| `ops@demo.sentricore.local` | Operations Manager | `/login/admin` |
| `finance@demo.sentricore.local` | Finance Manager | `/login/admin` |
| `hr@demo.sentricore.local` | HR Manager | `/login/admin` |
| `client@demo.sentricore.local` | Client Org Admin | `/login/client` |
| `supervisor@demo.sentricore.local` | Field Supervisor | `/login/supervisor` |
| `guard@demo.sentricore.local` | Security Guard | `/login/employee` |

---

## 🏗️ Monorepo Structure & Auth Architecture

```
security/
├── apps/
│   ├── api/                 # Hono REST API, auth/RBAC middleware, PostgreSQL schema & workflow routes
│   └── web/                 # React 19 + Vite + TypeScript SPA (Public, Admin, Client, Employee, Supervisor portals)
├── api/                     # Vercel Serverless Functions entrypoints routing /api/* to Hono
├── packages/
│   └── shared/              # Roles, granular permissions, nav items, constants, Zod schemas
├── supabase/
│   └── migrations/          # Production PostgreSQL schema & Row Level Security migrations
├── scripts/                 # smoke.sh utility script
├── vercel.json              # Vercel monorepo build & SPA/API routing config
├── .env.example             # Environment variable template
└── package.json             # Workspace scripts
```

### Security & Auth Model
1. Browser authenticates via `/api/auth/login` (supports account suspension & brute-force lockout protection, invitations, and password reset).
2. Opaque session tokens are SHA-256 hashed in `sessions` and verified via deny-by-default `requireAuthByDefault`.
3. Granular RBAC checks enforce module permissions and data scopes:
   - **Organization / Branch** (Admin roles)
   - **Client Membership & Site Scopes** (`client_account_memberships`, `user_site_scopes`)
   - **Supervisor Site Assignments** (`supervisor_site_assignments` with active status and effective date bounds)
   - **Employee Self-Service Identity** (`user.employee_id`)
4. PostgreSQL Row Level Security policies in `supabase/migrations/` provide database-level tenant and site isolation in Supabase deployments.

---

## 🧭 Admin Command Center

- Covers all 21 module groups (`command_center`, `organization`, `crm`, `clients`, `employees`, `recruitment`, `deployments`, `rosters`, `attendance`, `replacements`, `hr`, `operations`, `incidents`, `payroll`, `finance`, `inventory`, `compliance`, `reports`, `cms`, `communications`, `administration`).
- Includes Dynamic RBAC & Access Management (custom roles, module/action matrix, portal access, user overrides, role dashboard configuration, audit logs).
- Admin Operations routes include Supervisor site assignment & revocation (`GET/POST /api/operations/admin/site-assignments`, `POST /api/operations/admin/site-assignments/:id/revoke`), daily report review, manual attendance approval, shift change approval, and corrective action closure.

### Core API Namespaces
- **Auth**: `/api/auth/*` (`login`, `logout`, `session`, `profile`, `change-password`, `password-reset-request`, `password-reset-confirm`, `accept-invitation`)
- **Command Center**: `/api/command/*` (`overview`, `live`, `tasks`, `approvals`, `activity`)
- **Organization & Administration**: `/api/organization`, `/api/branches`, `/api/departments`, `/api/designations`, `/api/admin/rbac/*`, `/api/admin/*`
- **Sales & CRM**: `/api/leads/*`, `/api/deployment-requests/*`, `/api/crm/*`
- **Clients**: `/api/clients/admin/*`, `/api/client/*`
- **Employees & Recruitment**: `/api/employees/admin/*`, `/api/recruitment/*`
- **Deployments & Rosters**: `/api/deployments/*`, `/api/rosters/*`
- **Attendance, HR & Replacements**: `/api/attendance/*`, `/api/hr/admin/*`, `/api/leave/*`, `/api/replacements/*`
- **Operations, Incidents & Supervisor**: `/api/operations/admin/*`, `/api/incidents/*`, `/api/supervisor/*`
- **Payroll & Finance**: `/api/payroll/*`, `/api/finance/*`
- **Inventory, Compliance, CMS, Communications & Reports**: `/api/inventory/admin/*`, `/api/compliance/admin/*`, `/api/cms/*`, `/api/communications/admin/*`, `/api/reports/*`, `/api/notifications/*`, `/api/uploads/*`

---

## 🏢 Client Portal (20 Modules)

### Architecture & Isolation
- **Frontend**: Domain-organized page modules (`ClientFoundationPages.tsx`, `ClientCommercialPages.tsx`, `ClientWorkforcePages.tsx`, `ClientAttendanceServicesPages.tsx`, `ClientOperationsIncidentsPages.tsx`, `ClientBillingDocumentsPages.tsx`, `ClientSupportNotificationsPages.tsx`, `ClientDashboardReportsPages.tsx`) inside `ClientLayout` (`/app/client/*`), with organization/site context selectors and permission-gated UI.
- **Backend**: Domain route modules under `apps/api/src/routes/client/` (`foundation.ts`, `commercial.ts`, `workforce.ts`, `attendance-services.ts`, `operations-incidents.ts`, `billing-documents.ts`, `support-notifications.ts`, `dashboard-reports.ts`) behind `client-scope.ts`.
- **Roles**:
  - `client_org_admin`: Organization-wide access for their authorized `client_id`.
  - `client_site_manager`: Site-scoped strictly via `user_site_scopes`; cannot modify billing/commercial contracts unless delegated.
- **Field Privacy**: Projections omit employee Aadhaar, PAN, bank accounts, private addresses, salary/payslips, internal quotation margins (`internal_remarks`), patrol/site `qr_token`s, hidden incidents (`client_visible = 0`), and internal staff notes (`is_internal = 1`).

### Modules & Routes
1. Dashboard & Live Operations (`/app/client/dashboard`, `/app/client/dashboard/live`)
2. My Organization (`/app/client/organization`)
3. My Sites & Site Details (`/app/client/sites`, `/app/client/sites/:siteId`)
4. Deployment Requests (`/app/client/deployment-requests`)
5. Quotations (`/app/client/quotations`)
6. Contracts (`/app/client/contracts`)
7. Deployments (`/app/client/deployments`)
8. Security Workforce (`/app/client/workforce`)
9. Duty Roster (`/app/client/rosters`)
10. Attendance (`/app/client/attendance`)
11. Service Requests (`/app/client/service-requests`)
12. Replacements (`/app/client/replacements`)
13. Patrols and Inspections (`/app/client/operations`)
14. Incidents and Emergencies (`/app/client/incidents`)
15. Billing and Payments (`/app/client/billing`)
16. Complaints and Support (`/app/client/support`)
17. Documents (`/app/client/documents`)
18. Reports and Analytics (`/app/client/reports`)
19. Notifications (`/app/client/notifications`)
20. Account Settings (`/app/client/settings`)

### Key Client Workflows
- **Site Onboarding & Updates**: Submit `new_site`/`update_site` -> Admin reviews -> updates `client_sites`.
- **Quotations & Contracts**: Submit 6-step deployment request -> accept/reject/request revision on issued quotations -> view active contracts & request renewals.
- **Workforce, Attendance & Billing**: Rate workforce, dispute attendance (preserving original logs), request replacements, view submitted inspections, and submit invoice payment proofs (`pending` until Finance verification).

---

## 👷 Employee Portal (Dynamic RBAC + Bilingual Simple Guard App)

### Specification & Security
- **Two Integrated Modes**:
  - **Simple Field Guard Portal** (`security_guard`, `workforce_employee`): Bilingual **Hindi (`hi`) & English (`en`)** interface with optional Web Speech audio assistance, responsive mobile-first cards + full-width collapsible desktop sidebar (`SimpleEmployeeLayout.tsx`).
  - **Dynamic RBAC Employee Portal** (HR, Finance, Sales, Operations staff): Sidebar, widgets, modules, and data scope computed dynamically from effective permissions (`EmployeeLayout.tsx`, `DynamicEmployeePortal.tsx`).
- **Identity & Privacy**: All `/api/employee/*` endpoints resolve `employee_id` solely from authenticated `user.employee_id`, block Admin/Client routes (`403`), hide `draft` payroll runs, and isolate sensitive grievances (`is_sensitive = 1`).
- **Key Workflows**:
  - Daily GPS/QR check-in & check-out (overnight shift support + offline queue syncing as `needs_review`).
  - Attendance problem/correction submission, 3-step leave request & withdrawal, released payslips + digital QR ID card.
  - Patrol checkpoint verification, operational tasks inside Duty Shifts (`GET /api/employee/duty`), and Emergency Help (explicit India `112` call button separate from SentriCore alert queue).

### Employee Quick Guide (English)
1. Login at `/login/employee` (supports Hindi / English selector).
2. On Home, tap **Start Duty** / **End Duty** (allow GPS or enter site QR token `SITE-DEMO-QR-001`).
3. Open **Duty Shifts** to check post location, **Open Map**, **Call Supervisor**, and Supervisor-assigned tasks.
4. Submit **Leave**, view **Payslips & ID**, report **Incidents/Help** (`112` for public emergencies), or update language/audio in **My Profile**.

### कर्मचारी त्वरित गाइड (हिंदी)
1. `/login/employee` पर अपना ईमेल और पासवर्ड डालकर लॉगिन करें (ऊपर हिंदी/EN भाषा चुन सकते हैं)।
2. होम स्क्रीन पर **ड्यूटी शुरू करें** / **ड्यूटी खत्म करें** दबाएं और लोकेशन की अनुमति दें।
3. **ड्यूटी शिफ्ट** में साइट पता, **नक्शा खोलें**, **सुपरवाइज़र को कॉल करें** और आवंटित कार्य देखें।
4. **छुट्टी**, **सैलरी पर्ची व पहचान पत्र**, **घटना रिपोर्ट / आपातकालीन सहायता (`112`)** और **मेरी प्रोफाइल** से भाषा व ऑडियो सहायता बदलें।

---

## 🛡️ Supervisor Portal (11 Modules)

### Architecture & Responsive Layout
- **Frontend**: `SupervisorLayout.tsx` + 4 page bundles (`SupervisorFoundationPages.tsx`, `SupervisorSitesWorkforceShiftsPages.tsx`, `SupervisorAttendanceLeaveReplacementsPages.tsx`, `SupervisorOperationsIncidentsReportsPages.tsx`) with Hindi/English (`supervisor-i18n.ts`), Light/Dark theme, site filter dropdown, slide-over header Notification Panel, Employee Self-Service portal switcher (when linked), desktop collapsible navy sidebar (`1024px+`), tablet drawer (`768px–1023px`), and mobile bottom navigation (`Home`, `Sites`, `Attendance`, `Incidents`, `More`).
- **Backend**: Modular routes under `apps/api/src/routes/supervisor/*.ts` behind `attachSupervisorScope` (`apps/api/src/middleware/supervisor-scope.ts`) + PostgreSQL RLS policy definitions in `supabase/migrations/20261207000001_supervisor_portal.sql`.

### Modules & Routes
1. **Dashboard** (`/app/supervisor/dashboard`) — Database-driven operational KPIs, live site coverage Recharts bar chart, upcoming shifts, recent incidents, daily report status, quick actions, and Operations contacts.
2. **Assigned Sites** (`/app/supervisor/sites`, `/app/supervisor/sites/:siteId`) — Assigned site list with coverage %, 8-tab site command view (`Overview`, `Workforce`, `Duty Shifts`, `Attendance`, `Patrols`, `Inspections`, `Incidents`, `Daily Reports`), and issue reporting to Operations (omitting contracts/billing).
3. **My Workforce** (`/app/supervisor/workforce`) — Filtered operational workforce list & employee profile drawer (excluding salary, bank, IFSC, UAN, ESIC, private address, and Aadhaar) + workforce observations escalated to Ops/HR.
4. **Duty Shifts** (`/app/supervisor/duty-shifts`) — Daily/Weekly/Monthly/Site/Shift roster views + overlap/leave-validated shift change requests to Operations.
5. **Attendance** (`/app/supervisor/attendance`) — Daily/live verification (`verify` with `recorded_at` preservation and `409` duplicate block), flags/clarifications, employee correction recommendations, manual attendance fallback requests (requiring Ops approval), monthly summary, overtime recommendations, and scoped CSV exports.
6. **Leave Requests** (`/app/supervisor/leave`) — Operational impact & affected shift inspection, recommendation workflow (`recommend_approve` / `recommend_reject` / `clarification`); final approval gated behind `supervisor.leave.approve_final`.
7. **Replacements** (`/app/supervisor/replacements`) — Uncovered shift tracking, replacement requests, eligible verified/non-conflicting candidate finder, and candidate recommendations; final assignment executed by Operations.
8. **Patrols & Inspections** (`/app/supervisor/operations`) — 4 internal tabs: Patrol Monitoring (with missed patrol flagging, QR secrets omitted), 12-point Site Inspections (camera/file signed photo upload, local offline drafts, auto corrective actions), Guard Task assignment (synced to Employee Duty Shifts), and Corrective Actions progress updates.
9. **Incident Reports** (`/app/supervisor/incidents`) — Emergency Alerts acknowledgement banner + `112` India call info, incident reporting, client-visible timeline updates, escalations to Operations, and role-gated incident closure (`supervisor.incidents.close_final`).
10. **Daily Reports** (`/app/supervisor/reports`) — Auto-populated daily site metrics, unique `(site_id, supervisor_user_id, report_date)` enforcement, immutable `daily_site_report_versions`, Operations review workflow (`accepted` / `returned_for_correction`), CSV exports & Print/PDF.
11. **My Profile** (`/app/supervisor/profile`) — Supervisor identity, assigned sites, reporting Operations Manager, contact change requests, language/theme/notification preferences, Employee Portal switcher, and clean logout draft cleanup.

### Supervisor Permissions (`@sentricore/shared`)
- **Granted to `field_supervisor`**: `supervisor.dashboard.read`, `supervisor.sites.read`, `supervisor.sites.report_issue`, `supervisor.workforce.read`, `supervisor.workforce.observe`, `supervisor.rosters.read`, `supervisor.rosters.request_change`, `supervisor.attendance.read`, `supervisor.attendance.verify`, `supervisor.attendance.flag`, `supervisor.attendance.request_correction`, `supervisor.attendance.manual_request`, `supervisor.attendance.overtime_recommend`, `supervisor.leave.review`, `supervisor.replacements.request`, `supervisor.replacements.recommend`, `supervisor.patrols.read`, `supervisor.patrols.flag`, `supervisor.tasks.assign`, `supervisor.inspections.create`, `supervisor.inspections.submit`, `supervisor.corrective_actions.update`, `supervisor.incidents.create`, `supervisor.incidents.update`, `supervisor.incidents.escalate`, `supervisor.emergencies.acknowledge`, `supervisor.reports.create`, `supervisor.reports.submit`, `supervisor.reports.export`.
- **Separately Gated Final Approvals (`403` for default `field_supervisor`)**: `supervisor.leave.approve_final`, `supervisor.replacements.approve_final`, `supervisor.attendance.approve_correction_final`, `supervisor.incidents.close_final`, `supervisor.daily_reports.approve_final`.

### Cross-Portal End-to-End Integration Summary
- **Assignment & Revocation**: Operations assigns/revokes site assignments -> immediately scopes/blocks supervisor access.
- **Attendance & Corrections**: Employee checks in -> Supervisor verifies/flags -> Admin attendance & Client summary update; Employee correction -> Supervisor recommends -> HR/Operations resolves.
- **Leave & Replacements**: Employee requests leave -> Supervisor checks shift impact & recommends -> HR approves -> shift flagged uncovered -> Supervisor recommends eligible candidate -> Operations assigns -> Employee & Client coverage update.
- **Patrols, Tasks & Inspections**: Supervisor assigns guard task -> visible in Employee Duty Shifts -> Guard completes; Supervisor submits failed 12-point inspection -> creates corrective action & client summary -> Admin closes after supervisor remediation.
- **Incidents & Daily Reports**: Guard raises emergency -> Supervisor acknowledges & escalates -> Operations resolves; Daily report loads live operational totals -> Operations accepts or returns for correction.

### Supervisor User Guide
1. Sign in at `/login/supervisor` (English or हिंदी).
2. Use the top site filter to switch between all assigned sites or a single site.
3. Monitor live guard coverage on **Dashboard** and tap any KPI to open **Attendance**, **Leave Requests**, **Replacements**, **Patrols & Inspections**, or **Incident Reports**.
4. For medical/fire/police emergencies in India, call **112** directly in addition to acknowledging and escalating SentriCore alerts.
5. Before shift handover, open **Daily Reports**, review auto-populated totals, add site observations, and submit to Operations.

---

## 📊 Current Delivery Status & External Wiring

### Completed in Local Demo Runtime
- Public Website CMS, Admin Command Center (21 modules + Dynamic RBAC), Client Portal (20 modules), Employee Portal (Dynamic RBAC + Simple Guard 10 modules), and Supervisor Portal (11 modules).
- All packages compile cleanly via `pnpm build` (`@sentricore/shared`, `@sentricore/api`, `@sentricore/web`).

### Requires External Credentials / Production Wiring
- **Supabase Postgres, Auth, Storage & Realtime**: Set `DATABASE_URL` (Supabase session/transaction pooler) along with `NODE_ENV=production` on Vercel. Optionally configure `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` for Supabase Storage/Auth SDK features.
- **Email / SMS / WhatsApp / Push Gateways**: Set `EMAIL_*`, `SMS_*`, `WHATSAPP_*` keys in `.env` for live external dispatch (development adapters record honest queued logs).
- **Maps Geocoding / Tiles**: Configure `MAPS_API_KEY` (manual latitude/longitude entry supported locally).

---

## 📦 Vercel Deployment & Hardening Checklist

```bash
# Build shared, API, and static web assets (configured in vercel.json)
pnpm build

# Start standalone API server (non-Vercel hosting)
node apps/api/dist/index.js
```

### Deploying to Vercel
1. Connect the repository in Vercel (`vercel.json` is preconfigured with `buildCommand: "pnpm build"` and `outputDirectory: "apps/web/dist"`).
2. Add environment variables in Vercel Project Settings -> Environment Variables:
   - `NODE_ENV=production`
   - `DATABASE_URL` (Supabase PostgreSQL pooler URI)
   - `JWT_SECRET`, `UPLOAD_SIGNING_SECRET`, `SENTRICORE_ALLOW_DEMO_SEED` (`1` only if demo seed desired)
   - `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
   - `EMAIL_PROVIDER`, `EMAIL_FROM`, `EMAIL_PASSWORD`
3. Restrict CORS `WEB_ORIGIN` / `FRONTEND_URL` to your production domain, enforce TLS and strong passwords/MFA on privileged roles, never expose `SUPABASE_SERVICE_ROLE_KEY` or `DATABASE_URL` to browsers, and enable Supabase PITR backups.
