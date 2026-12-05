# SentriCore Security & Integrated Services

**Smarter Security. Stronger Protection.**

Production-oriented security agency + workforce management platform.

---

## 📦 Project Overview

Full-stack security management platform with role-gated portals, CMS-driven content, CRM workflows, employee attendance, payroll, invoicing, and deployment request management. Local development uses **Vite + React + TypeScript** frontend, **Hono API** with Zod validation and RBAC, and **SQLite** (mirrors Supabase/Postgres schema + RLS migrations). Production can wire to Supabase and real messaging providers.

---

## ⚙️ Prerequisites

- **Node.js** >= 20
- **pnpm** >= 9
- Git

---

## 🛠️ Installation

```bash
# 1. Clone & install
git clone <repo-url>
cd security
pnpm install

# 2. Build the shared package (types, utils)
pnpm --filter @sentricore/shared build

# 3. Environment configuration
cp .env.example .env
# Edit .env with your credentials (Supabase keys, email/SMS/WhatsApp providers, etc.)

# 4. Start development
pnpm dev
```

---

## 🌐 Running the Project

| Service | Command | URL |
|---------|---------|-----|
| Frontend (Vite) | `pnpm --filter @sentricore/web run dev` | http://localhost:5173 |
| API (Hono) | `pnpm --filter @sentricore/api run dev` | http://localhost:8787 |
| Both (concurrent) | `pnpm dev` | — |

---

## 👤 User guide (from docs/USER_GUIDE.md)

### Clients

1. Login at `/login/client`
2. Review assigned workforce (non-sensitive fields only)
3. Check attendance exports
4. Track deployment request status
5. Raise complaints/tickets and view invoices

### Employees / guards

1. Login at `/login/employee`
2. Check today’s site and shift
3. Check in/out with GPS and optional site QR (`SITE-DEMO-QR-001`)
4. Submit leave requests
5. Use emergency assistance only for genuine emergencies — alerts designated staff, does not auto-call public emergency services

### Supervisors

1. Login as `supervisor@demo.sentricore.local`
2. Monitor sites and uncovered shifts
3. Approve leave, create replacements, log patrols/inspections
4. Investigate and resolve incidents

### Admins

1. Login as admin/sales/ops/finance/hr demo users
2. Process CRM workflow A end-to-end
3. Run payroll drafts and finance approvals
4. Edit CMS blocks, inventory, recruitment and compliance trackers

## 🏗️ Architecture (from docs/ARCHITECTURE.md)

### Runtime

- `apps/web`: Vite React SPA with React Router portals and public marketing site
- `apps/api`: Hono REST API, session auth, RBAC, workflow services
- `packages/shared`: roles, brand constants, Zod schemas
- `supabase/`: production Postgres migrations and RLS policies

Local demo persistence uses SQLite (`apps/api/data/sentricore.db`) so workflows function without cloud credentials. Production target is Supabase Auth + Postgres + Storage + Realtime.

### Auth model

1. Browser authenticates via `/api/auth/login`
2. API issues opaque session token stored hashed in `sessions`
3. Protected routes load user + role and enforce RBAC
4. Organization/client isolation enforced in query filters
5. Supabase RLS provides a second isolation layer when using Postgres

### Portals

- Public website + deployment request wizard
- Client portal
- Employee portal (mobile-first, EN/HI)
- Supervisor portal
- Admin command center (CRM, HR, payroll, finance, CMS, compliance, inventory, recruitment)

### Key workflows

- **A**: deployment request → quotation → contract → workforce assignment
- **B**: attendance check-in with geofence/QR/server validation
- **C**: leave → approval → uncovered shift → replacement
- **D**: missed shift → replacement assignment
- **E**: incident/emergency → notify ops → resolve → client update
- **F**: attendance finalize → payroll draft → finance approve → invoice/payment

- API health: `GET http://localhost:8787/api/health`
- The SQLite database is auto-created and seeded on first API boot.
- All public statistics, testimonials, and certifications are **demonstration data**.

---

## 📋 Feature checklist (from docs/FEATURE_CHECKLIST.md)

### Working in local demo mode

- [x] Premium public website pages and service landings
- [x] CMS-driven homepage stats/testimonials/FAQs
- [x] Auth + role-gated portals
- [x] Deployment request wizard + request IDs + status workflow
- [x] CRM quotations, surveys, contracts, workforce assignment
- [x] Client portal workforce/attendance/billing/tickets/incidents
- [x] Employee attendance (geofence/QR/offline queue)
- [x] Leave approval → uncovered shifts → replacements
- [x] Supervisor inspections/patrols/incidents
- [x] Payroll draft with EPF/ESI fields + finance approval
- [x] Invoices/GST/payments
- [x] Recruitment, inventory, compliance tracking
- [x] Analytics KPIs (Recharts)
- [x] Rate limiting, audit logs, signed upload URLs (demo)
- [x] PWA manifest/service worker baseline
- [x] Automated API workflow tests

### Requires external credentials / production wiring

- [ ] Live Supabase Auth/Realtime/Storage instead of SQLite sessions
- [ ] Real email/SMS/WhatsApp provider delivery
- [ ] Production map tiles / advanced geospatial hosting
- [ ] Production private object storage persistence
- [ ] Push notifications via browser push service keys

---

## 👤 Demo Accounts

Password for all: `Demo@12345`

| Email | Role |
|---|---|
| admin@demo.sentricore.local | Super Admin |
| sales@demo.sentricore.local | Sales Manager |
| ops@demo.sentricore.local | Operations Manager |
| finance@demo.sentricore.local | Finance Manager |
| hr@demo.sentricore.local | HR Manager |
| client@demo.sentricore.local | Client Org Admin |
| supervisor@demo.sentricore.local | Field Supervisor |
| guard@demo.sentricore.local | Security Guard |

---

## 🧭 Flows & Functionality

### Website & CMS
- Premium public website pages and service landings.
- CMS-driven homepage stats, testimonials, FAQs, and content blocks.
- Admins can edit CMS blocks, inventory, recruitment, and compliance trackers via the admin portal.

### Authentication & RBAC
- Auth + role-gated portals for all user types.
- Demo accounts pre-seeded with appropriate roles.

### Client Portal
- Login at `/login/client`.
- Review assigned workforce (non-sensitive fields only).
- Check attendance exports.
- Track deployment request status.
- Raise complaints/tickets and view invoices.

### Employee / Security Guard
- Login at `/login/employee`.
- Check today’s site and shift.
- Check in/out with GPS and optional site QR (`SITE-DEMO-QR-001`).
- Submit leave requests.

### Supervisor
- Login as `supervisor@demo.sentricore.local`.
- Monitor sites and uncovered shifts.
- Approve leave, create replacements, log patrols/inspections.
- Investigate and resolve incidents.

### Admin (Super Admin)
- Process CRM workflow A end-to-end.
- Run payroll drafts and finance approvals.
- Edit CMS blocks, inventory, recruitment and compliance trackers.
- Process deployment requests from start to finish.

### Deployment Request Workflow
- Wizard-driven request creation with request IDs.
- Status workflow tracking (draft → submitted → approved → completed).
- Admins and supervisors can manage replacements and status updates.

### CRM (Quotations, Surveys, Contracts)
- Quotations creation and assignment.
- Customer surveys.
- Contract generation and workforce assignment.
- Full lifecycle tracking within the platform.

### Payroll & Finance
- Payroll draft with EPF/ESI fields.
- Finance approval workflow.
- Invoices with GST tracking.
- Payments recording and status.

### Attendance & Geofencing
- Employee attendance with geofence support.
- Optional site QR code check-in/out (`SITE-DEMO-QR-001`).
- Offline queue sync when connectivity is restored.

### Leave & Shift Management
- Leave requests submitted by employees.
- Automatic uncovered shift detection.
- Supervisor creates replacements.
- Workforce re-assignment and notifications.

### Notifications & Messaging (Demo Mode)
- Email, SMS, and WhatsApp adapters run in **demo mode** without keys.
- Real provider delivery requires configuring credentials in `.env`.

### Analytics & KPIs
- Recharts-driven dashboards.
- Key performance indicators for workforce, deployment, finance, and compliance.

### PWA & Baseline
- PWA manifest and service worker registered.
- Offline-capable baseline for the web app.

### Security & Compliance
- Rate limiting on API routes.
- Audit logs for admin actions.
- Signed upload URLs for file attachments (demo mode).

---

## 📡 API Reference (from docs/API_REFERENCE.md)

All protected routes require `Authorization: Bearer <token>` and enforce RBAC + branch/organization isolation.

- **Auth**: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/session`, `PUT /api/auth/profile`, `POST /api/auth/change-password`, `POST /api/auth/password-reset-request`, `POST /api/auth/password-reset-confirm`, `POST /api/auth/accept-invitation`
- **Command Center**: `GET /api/command/overview`, `GET /api/command/live`, `GET/POST /api/command/tasks`, `POST /api/command/tasks/:id/complete`, `GET /api/command/approvals`, `GET /api/command/activity`
- **Organization**: `GET/PUT /api/organization`, `GET/POST /api/branches`, `GET/POST /api/branches/:id`, `POST /api/branches/:id/archive`, `GET/POST /api/departments`, `GET/POST /api/designations`
- **Sales & CRM**: `GET/POST /api/leads`, `POST /api/leads/admin`, `POST /api/leads/:id/status`, `POST /api/leads/:id/convert`, `GET/POST /api/leads/followups`, `GET/POST /api/deployment-requests`, `GET/POST /api/crm/site-surveys`, `POST /api/crm/site-surveys/:id/complete`, `GET/POST /api/crm/quotations`, `POST /api/crm/quotations/:id/revise`, `POST /api/crm/quotations/:id/approve`, `POST /api/crm/contracts/approve`, `GET /api/crm/pipeline`
- **Clients**: `GET/POST /api/clients/admin`, `GET /api/clients/admin/detail/:id`, `GET/POST /api/clients/admin/contacts`, `GET /api/clients/admin/all-sites`, `POST /api/clients/admin/sites`, `GET /api/clients/admin/accounts`, `GET/POST /api/clients/admin/service-requests`, `GET /api/clients/admin/contracts`, `GET /api/clients/admin/renewals`
- **Recruitment & Employees**: `GET/POST /api/recruitment/jobs`, `GET/POST /api/recruitment/applications`, `POST /api/recruitment/applications/:id/convert-to-employee`, `GET/POST /api/recruitment/interviews`, `GET/POST /api/employees/admin`, `GET /api/employees/admin/detail/:id`, `GET/POST /api/employees/admin/verifications`, `GET/POST /api/employees/admin/training`, `GET/POST /api/employees/admin/id-cards`, `GET/POST /api/employees/admin/exits`
- **Deployments & Rosters**: `GET/POST /api/deployments/plans`, `GET/POST /api/deployments/assignments`, `GET /api/deployments/availability`, `GET/POST /api/rosters/templates`, `GET/POST /api/rosters/shifts`, `GET /api/rosters/uncovered`
- **Attendance, HR & Replacements**: `GET /api/attendance/admin/live`, `GET /api/attendance/admin/daily`, `POST /api/attendance/admin/manual`, `GET /api/attendance/admin/monthly`, `GET/POST /api/attendance/admin/corrections`, `GET/POST /api/attendance/admin/overtime`, `POST /api/attendance/admin/periods/finalize`, `GET/POST /api/hr/admin/leave-requests`, `GET /api/hr/admin/leave-balances`, `GET/POST /api/hr/admin/holidays`, `GET/POST /api/hr/admin/grievances`, `GET /api/replacements`, `POST /api/replacements/:id/assign`
- **Field Ops & Incidents**: `GET /api/operations/admin/supervisors`, `GET/POST /api/operations/admin/checkpoints`, `GET /api/operations/admin/patrols`, `GET/POST /api/operations/admin/inspections`, `GET/POST /api/operations/admin/corrective-actions`, `GET /api/operations/admin/incidents`, `GET /api/operations/admin/emergencies`, `GET /api/operations/admin/complaints`, `GET /api/operations/admin/tickets`
- **Payroll & Finance**: `GET/POST /api/payroll/admin/structures`, `POST /api/payroll/run`, `POST /api/payroll/admin/runs/:id/finalize`, `GET /api/payroll/admin/payslips`, `GET/POST /api/payroll/admin/payments`, `GET /api/finance/admin/overview`, `GET /api/finance/admin/invoices`, `POST /api/finance/invoices`, `POST /api/finance/admin/payments/allocate`, `GET/POST /api/finance/admin/credit-notes`, `GET/POST /api/finance/admin/expenses`
- **Inventory & Compliance**: `GET/POST /api/inventory/admin/items`, `GET /api/inventory/admin/movements`, `GET/POST /api/inventory/admin/issuances`, `POST /api/inventory/admin/issuances/:id/return`, `GET /api/inventory/admin/alerts`, `GET/POST /api/compliance/admin/records`, `GET/POST /api/compliance/admin/insurance`, `GET/POST /api/compliance/admin/expiring`
- **CMS, Communications, Reports & Administration**: `GET/POST /api/cms/admin/items`, `POST /api/cms/admin/items/:id/publish`, `GET/POST /api/communications/admin/announcements`, `GET /api/communications/admin/delivery-logs`, `GET /api/reports/admin/data`, `GET /api/admin/users`, `GET/POST /api/admin/roles`, `GET/PUT /api/admin/settings`, `GET /api/admin/integrations`, `GET /api/admin/audit-logs`, `GET/PUT /api/admin/security`, `GET /api/admin/backups`

---

## 📂 Project Structure

```
security/
├── apps/
│   ├── api/        # Hono Node.js API (Zod validation, RBAC, SQLite)
│   └── web/        # Vite + React + TypeScript frontend (Tailwind, Framer Motion, Recharts)
├── packages/
│   └── shared/     # Shared types, utils, Zod schemas, RBAC configs
├── docs/           # Detailed documentation (SETUP.md, DEPLOYMENT.md, USER_GUIDE.md, etc.)
│   - [Architecture](docs/ARCHITECTURE.md)
│   - [Local setup](docs/SETUP.md)
│   - [Deployment](docs/DEPLOYMENT.md)
│   - [User guide](docs/USER_GUIDE.md)
│   - [Feature checklist](docs/FEATURE_CHECKLIST.md)
│   - [API reference](docs/API_REFERENCE.md)
│   - [Test report](docs/TEST_REPORT.md)
│   - [Implementation tracker](docs/IMPLEMENTATION_TRACKER.md)
├── .env.example    # Environment variables (copy to .env)
├── package.json    # Root workspace scripts & configs
└── scripts/        # Utility scripts (smoke.sh)
```

---

## 📦 Deployment (from docs/DEPLOYMENT.md)

### Web

Build static assets:

```bash
pnpm --filter @sentricore/web build
```

Deploy `apps/web/dist` to any static host (Nginx, S3+CDN, etc.). Proxy `/api` to the API service.

### API

```bash
pnpm --filter @sentricore/api build
node apps/api/dist/index.js
```

Set environment variables from `.env.example`. Never expose `SUPABASE_SERVICE_ROLE_KEY` or messaging secrets to the browser.

### Database

- Demo/local: SQLite file — include in backup routine
- Production: apply `supabase/migrations/*.sql`, enable backups in Supabase

### Backup & recovery

1. Snapshot SQLite (`apps/api/data/sentricore.db`) or Supabase PITR
2. Export audit logs periodically
3. Store private documents in private buckets with signed URLs only
4. Rotate session secrets and upload signing secrets after incidents

### Hardening checklist

- TLS everywhere
- Rate limiting enabled (API middleware)
- Strong passwords / MFA for privileged accounts
- Restrict CORS `WEB_ORIGIN`
- Private storage buckets + expiring signed URLs

---

## 📝 Implementation tracker (from docs/IMPLEMENTATION_TRACKER.md)

Last Updated: 2026-12-04  
Allowed Statuses: `NOT STARTED`, `IN PROGRESS`, `IMPLEMENTED — UNVERIFIED`, `TESTED — PASS`, `BLOCKED`, `CREDENTIAL REQUIRED`, `COMPLETE`.

### Stage Summary

| Stage | Scope | Status |
|---|---|---|
| Stage 1 | Admin Foundation (Auth, Layout, Org, Branches, Depts, Designations, Users, Roles, Permissions, Settings, Audit, Security, Backup) | TESTED — PASS |
| Stage 2 | Sales & Client Management | TESTED — PASS |
| Stage 3 | Recruitment & Employees | TESTED — PASS |
| Stage 4 | Deployments & Rosters | TESTED — PASS |
| Stage 5 | Attendance, HR & Replacements | TESTED — PASS |
| Stage 6 | Field Operations & Incidents | TESTED — PASS |
| Stage 7 | Payroll & Finance | TESTED — PASS |
| Stage 8 | Inventory & Compliance | TESTED — PASS |
| Stage 9 | CMS & Communications | TESTED — PASS |
| Stage 10 | Complete Admin Integration, Reports, E2E & Docs | TESTED — PASS |

All 21 admin portal module groups (123 pages) are TESTED — PASS with Local SQLite. Production features (Supabase, Email/SMS/WhatsApp, Maps) are marked CREDENTIAL REQUIRED awaiting external provider keys.

---

## 📊 Test report (from docs/TEST_REPORT.md)

Date: 2026-12-04  
Environment: Local SQLite (`better-sqlite3` + Hono API + React 19 Vite SPA)

### Summary

- **Monorepo Build (`pnpm build`)**: PASS (`@sentricore/shared`, `@sentricore/api`, `@sentricore/web` — 3,330 modules transformed, 0 TypeScript errors).
- **API & Workflow Integration Tests (`pnpm test`)**: PASS — **13 test files passed (13/13), 35 tests passed (35/35), 0 failures**.

### Test Suites Executed

| Suite | Tests | Status | Coverage |
|---|---|---|---|
| `src/auth-guard.test.ts` | 8 | PASS | Deny-by-default auth gate across all protected API routes |
| `src/workflows.test.ts` | 6 | PASS | Password hashing, geofence/QR validation, core invariants |
| `src/workflows-extended.test.ts` | 4 | PASS | Extended attendance, leave, replacement & incident flows |
| `src/stage1-foundation.test.ts` | 8 | PASS | Login/logout, invitations, suspension, last super_admin protection, cross-branch isolation, audit logs |
| `src/stage2-crm-clients.test.ts` | 1 | PASS | Lead -> conversion -> survey -> quotation revision & tax calc -> contract -> client detail |
| `src/stage3-recruitment-employees.test.ts` | 1 | PASS | Job -> application -> interview -> employee conversion -> verification -> ID card -> confidential isolation -> exit |
| `src/stage4-deployments-rosters.test.ts` | 1 | PASS | Deployment plan, assignment, overnight shift overlap rejection, uncovered shift detection |
| `src/stage5-attendance-hr.test.ts` | 1 | PASS | Manual attendance (`admin_manual`), period finalization lock, confidential grievance restriction |
| `src/stage6-operations-incidents.test.ts` | 1 | PASS | Failed inspection -> auto corrective action -> closure, incident resolution, honest emergency delivery notice |
| `src/stage7-payroll-finance.test.ts` | 1 | PASS | Payroll run, maker-checker finalization, immutability, partial payment allocation, over-allocation block, credit notes |
| `src/stage8-inventory-compliance.test.ts` | 1 | PASS | Stock ledger, negative inventory prevention, return flow, 90-day expiring compliance |
| `src/stage9-cms-communications.test.ts` | 1 | PASS | XSS sanitization, draft vs published isolation, truthful dev adapter logs |
| `src/stage10-e2e-lifecycle.test.ts` | 1 | PASS | Complete interconnected lifecycle through Command Center KPIs, Reports & Audit Logs |

### Feature Delivery Matrix

- **Implemented and Tested**: All 21 Admin Portal module groups (123 pages), RBAC & branch isolation, audit logging, and core workflows.
- **Implemented with Development Adapters (Awaiting External Credentials)**:
  - Supabase Postgres/Auth/Storage/Realtime (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` — SQL migrations provided in `supabase/migrations/`).
  - Email, SMS, WhatsApp gateways (`EMAIL_API_KEY`, `SMS_API_KEY`, `WHATSAPP_API_KEY` — development adapters log attempts honestly).
  - Maps geocoding (`MAPS_API_KEY` — manual latitude/longitude entry supported).

---

## ⚙️ Local setup (from docs/SETUP.md)

### Prerequisites

- Node.js 20+
- pnpm 9+

### Install

```bash
cd security
pnpm install
pnpm --filter @sentricore/shared build
cp .env.example .env
pnpm dev
```

On first API boot the SQLite database is created and seeded automatically.

### Admin setup

1. Open http://localhost:5173/login/admin
2. Sign in as `admin@demo.sentricore.local` / `Demo@12345`
3. Use CMS to edit homepage blocks
4. Use CRM to process deployment requests

### Notes

- `/app/*` routes are disallowed in `robots.txt`
- WhatsApp inquiry button uses a placeholder number until configured
- Maps/notifications/storage providers are adapter-based; without keys they run in demo mode

---

## 🛠️ Available Scripts

| Script | Description |
|---|---|
| `pnpm dev` | Start both frontend and API in development mode |
| `pnpm build` | Build shared package, then API and web |
| `pnpm test` | Run API tests (`@sentricore/api`) |
| `pnpm lint` | Run lint across all packages |
| `pnpm smoke` | Run smoke test script (`scripts/smoke.sh`) |
| `pnpm --filter @sentricore/shared build` | Build shared package only |
| `pnpm --filter @sentricore/api test` | Run API tests only |

---

## 📚 Related Documentation

- **[Architecture](docs/ARCHITECTURE.md)** – Detailed tech stack, directory layout, RBAC, and database schema.
- **[Local Setup](docs/SETUP.md)** – Step-by-step local development environment configuration.
- **[User Guide](docs/USER_GUIDE.md)** – End-user workflows for clients, employees, supervisors, and admins.
- **[Feature Checklist](docs/FEATURE_CHECKLIST.md)** – Working vs. production-required features.
- **[Deployment](docs/DEPLOYMENT.md)** – Production deployment steps and considerations.
- **[API Reference](docs/API_REFERENCE.md)** – Endpoints, request/response schemas, and auth flow.
- **[Implementation Tracker](docs/IMPLEMENTATION_TRACKER.md)** – Feature status and progress.
- **[Test Report](docs/TEST_REPORT.md)** – Test execution results and coverage.

---

## 🚀 Production Wiring (Optional)

To move from local demo to production:

1. **Supabase** – Set `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` in `.env`.
   - Initialize a Supabase project and apply migrations (`migrations/20260326000000_init.sql`).
   - Optionally run `seed.sql` for demo data.
   - RLS policies enforce organization/client isolation as a second layer beneath API RBAC.
2. **Email provider** – Configure `EMAIL_PROVIDER`, `EMAIL_API_KEY` (e.g., SendGrid, Mailgun).
3. **SMS provider** – Configure `SMS_PROVIDER`, `SMS_API_KEY` (e.g., Twilio).
4. **WhatsApp provider** – Configure `WHATSAPP_PROVIDER`, `WHATSAPP_API_KEY`.
5. **Map/storage** – Replace demo adapters with production services.
6. **Maps geocoding** – Set `MAPS_API_KEY` for production map tiles (manual lat/long entry supported in demo mode).
2. **Email provider** – Configure `EMAIL_PROVIDER`, `EMAIL_API_KEY` (e.g., SendGrid, Mailgun).
3. **SMS provider** – Configure `SMS_PROVIDER`, `SMS_API_KEY` (e.g., Twilio).
4. **WhatsApp provider** – Configure `WHATSAPP_PROVIDER`, `WHATSAPP_API_KEY`.
5. **Map/storage** – Replace demo adapters with production services.
6. Run `pnpm build` and deploy the `dist` folders or use your preferred host/container.

---

## 📞 Need Help?

- Review the [Local Setup](docs/SETUP.md) doc for detailed environment configuration.
- Check the [User Guide](docs/USER_GUIDE.md) for workflow specifics per role.
- Open an issue or contact the team for production wiring questions.
