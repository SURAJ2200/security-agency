# RajCommando Security Services

**Protecting people. Securing businesses.** · *Smarter Security. Stronger Protection.*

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

On first API boot (when `SENTRICORE_ALLOW_DEMO_SEED=1`), the API applies its PostgreSQL schema and seeds demo organizations, sites, contracts, shifts, and accounts. The schema is maintained as functional SQL modules in `apps/api/src/db/schema/`; run `pnpm --filter @sentricore/api db:schema:build` to rebuild the standalone `apps/api/src/db/schema.sql` entrypoint. That generated file remains directly executable in DBeaver or Supabase SQL Editor.

### Database migrations (local and production)

Versioned database migrations live in **`supabase/migrations/`** and are applied in timestamp order by the Supabase CLI. Add new production schema changes as a new, timestamped SQL file in that folder; do not edit an already-applied migration. The old API-local migration folder is not a separate migration history.

Install the Supabase CLI and run these commands from the repository root:

**Local Supabase database** (start the local stack first; `db push` applies pending migrations without resetting data):

```bash
npx supabase start
npx supabase migration list --local
npx supabase db push --local
```

**Production Supabase database** (link the project once; inspect pending changes before applying):

```bash
npx supabase login
npx supabase link --project-ref YOUR_PROJECT_REF
npx supabase migration list --linked
npx supabase db push --linked --dry-run
npx supabase db push --linked
```

Review the dry-run output and confirm the target project before the final production push. If migrations were previously applied manually, reconcile Supabase's migration history only after verifying the actual database schema; do not blindly re-run or mark migrations as applied. Never use `supabase db reset` against production.

For a **direct local PostgreSQL** database used by the API (not Supabase's local stack), the API schema preparation command is:

```bash
SENTRICORE_CONFIRM_MIGRATION=1 pnpm --filter @sentricore/api db:migrate
```

It uses the `DB_HOST`/`DB_PORT`/`DB_NAME` settings or `DATABASE_URL` from `.env`, applies the consolidated application schema, and prepares foundation/RBAC data. This is separate from the versioned Supabase migration history above; use the Supabase CLI commands for production Supabase migrations.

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
│   └── migrations/          # Ordered, versioned PostgreSQL schema & Row Level Security migrations
├── scripts/                 # smoke.sh utility script
├── vercel.json              # Vercel monorepo build & SPA/API routing config
├── .env.example             # Environment variable template
└── package.json             # Workspace scripts
```

## 📂 Detailed Folder Structure — Frontend, Backend & Shared

> **How data flows:** Browser → `apps/web` (React UI) → `/api/*` → root `api/_bridge.ts` (Vercel only) → `apps/api` (Hono backend) → PostgreSQL. Both apps use `packages/shared` for the same roles, permissions, and Zod schemas, so frontend and backend never drift apart.

### 1. Frontend — `apps/web/`

React 19 + Vite + TypeScript + Tailwind CSS. This is the public website **and** all 4 portals (Admin, Client, Employee, Supervisor) — one SPA, role-based routing.

<details>
<summary><strong>Frontend folder tree (click to expand)</strong></summary>

```
apps/web/
├── index.html                  # HTML shell: SEO meta, OG tags, favicons, #root mount point
├── vite.config.ts              # Vite + Tailwind + PWA (Workbox) + SEO plugin, "@" alias, dev proxy to :8787
├── tsconfig.json               # Solution file → tsconfig.app.json (src) + tsconfig.node.json (vite.config)
├── package.json                # Frontend deps/scripts (dev, build, lint — no real tests yet)
├── public/                     # Static files copied as-is to output root (never bundled)
│   ├── favicon.svg, favicon-32x32.png, apple-touch-icon.png, icons.svg
│   ├── icon-192.png, icon-512.png, icon-maskable-512.png   # PWA install icons
│   ├── branding/               # RajCommando logos (full, horizontal, dark, light, symbol, monochrome)
│   └── images/rajcommando/     # 12 photos + responsive/ subfolder (320–1600px WebP variants)
└── src/
    ├── main.tsx                # Entry point: providers + router + SW registration
    ├── App.tsx                 # ALL routes (public + 4 portals), lazy-loaded pages
    ├── index.css / App.css     # Tailwind v4 styles + design tokens
    ├── vite-env.d.ts           # Vite/env type declarations
    ├── assets/                 # Bundled images (hero.png, react.svg, vite.svg)
    ├── lib/                    # Non-UI logic (see table below)
    ├── components/             # Reusable UI (see table below)
    ├── pages/                  # Route screens, grouped by portal (see table below)
    └── data/                   # Static SEO catalog content for public pages
```

</details>

#### Frontend — what each folder/file does

| Path | What it does |
|---|---|
| `index.html` | The single HTML shell loaded for every route. Holds base meta/OG tags; Vite's SEO plugin injects canonical URL, OG image, GSC verification, and hero preload hints at build time. |
| `vite.config.ts` | Build config: `@` → `src/` alias, Tailwind, PWA manifest (name, icons, shortcuts) + Workbox caching (offline fallback, photo runtime cache), vendor code-splitting (react/query/charts/motion), and a dev proxy sending `/api`, `/sitemap.xml`, `/robots.txt` to the API on `:8787`. |
| `public/branding/` | Company logo SVGs in all variants (full, symbol, monochrome…). Served at `/branding/…` with short cache (see `vercel.json`). |
| `public/images/rajcommando/` | 12 source photos (`01-…` to `12-…`) + `responsive/` with 320–1600px variants. Generated by `scripts/photos.cjs`. Used by hero, galleries, and SEO OG images. |
| `src/main.tsx` | Boots the app: `QueryClientProvider` (React Query) → `BrowserRouter` → `AuthProvider` → `AppModeProvider` → `ToastProvider` → `App`. Also registers the PWA service worker after page load (1.5s delay) and cleans the old `cms-cache`. |
| `src/App.tsx` | The complete route tree in one file: public routes under `PublicShell`, `/request-deployment` (login-required), then `/app/client/*`, `/app/employee/*`, `/app/supervisor/*`, `/app/admin/*` behind `ProtectedRoute` role guards. Every page is `lazy()`-loaded for code-splitting. |
| `src/lib/api.ts` | The only HTTP client. `api<T>(path, options)` adds the Bearer token (localStorage), logs requests in dev, normalises `429` (retry-after) and `401` (auto-logout + redirect to `/login`). |
| `src/lib/auth.tsx` | `AuthProvider` + `useAuth()`: holds the current user, login/logout, session refresh on tab-focus/online/storage events, `can(module, action)` permission checks, and `portalPath` (where each role lands after login). |
| `src/lib/app-mode*.tsx/.ts` | App-mode context (e.g. portal switching for users linked to multiple portals) and helpers. |
| `src/lib/analytics.ts` + `components/analytics/GoogleAnalytics.tsx` | Google Analytics 4 with privacy consent — page views and events only after consent. |
| `src/lib/seo.ts` + `lib/structured-data.ts` + `components/seo/SeoHead.tsx` | Client-side SEO: meta/OG/canonical per route, JSON-LD (Organization, LocalBusiness, Service, FAQ, Breadcrumb), and `RouteRobotsGuard` (adds `noindex` on app/login routes). |
| `src/lib/offline-duty.ts` + `components/OfflineAttendanceRecovery.tsx` | Offline attendance queue: guard check-ins made without internet are stored locally and synced on reconnect. |
| `src/lib/contractPdf.ts` / `quotationPdf.ts` / `directory-export.ts` | PDF generation (contracts, quotations) and CSV directory exports from portal data. |
| `src/lib/employee-i18n.ts` / `supervisor-i18n.ts` | Hindi/English translations for the guard and supervisor portals. |
| `src/lib/blog-utils.ts`, `public-live-query.ts`, `submission-lock.ts`, `user-notifications.ts`, `utils.ts` | Markdown helpers for blog posts, live public-content queries (fresh CMS data), double-submit prevention, notification helpers, and misc class-name utilities. |
| `src/components/ui/` | Primitive, reusable UI building blocks (shadcn-style): `button`, `card`, `input`, `textarea`, `badge`, `skeleton`, `toast`, `native-select`, plus `ResponsiveImage` (srcset/sizes for the responsive WebPs). |
| `src/components/layout/` | Portal shells that wrap every page with navigation: `PublicShell`, `AdminLayout`, `ClientLayout`, `EmployeeLayout`, `SimpleEmployeeLayout` (guard app), `SupervisorLayout`, `PortalShell`, `EmployeeWebsiteBar`, `PageLoadingBoundary` (Suspense fallback). |
| `src/components/admin/` | Admin-only reusable widgets: `DataTable`, `PageHeader`, `StatusBadge`, `ConfirmDialog`, `ContractFormModal`, `BlogEditorPanel`, `AttendanceLocation` (map). |
| `src/components/public/` | Public-site widgets: `PublicUI` (sections/buttons), `ArticleMarkdown` (blog renderer), `NotificationBell`. |
| `src/components/portal/PortalUI.tsx` | Shared portal cards/tables/badges used by client, employee, and supervisor screens. |
| `src/components/pwa/` | `MobileAppShell` / `MobilePublicHome` — mobile-first app-like home for installed-PWA users. |
| `src/components/ProtectedRoute.tsx` | Route guard: checks login + allowed roles/portal, redirects to `/login` or the user's own portal. |
| `src/pages/auth/` | `LoginPage` (also serves `/login/client|employee|supervisor|admin`), `SignupPage`, `SetupAdminPage` (first-run super-admin setup), `AuthShell` (shared auth layout). |
| `src/pages/public/` | Marketing site: `HomePage`, `RequestDeploymentPage` (quote form, login-required), `StaticPages` (About, Services index/detail, Industries, Blog list/post, Careers, Contact, FAQ, Legal, 404). |
| `src/pages/admin/` | Admin Command Center screens by module folder: `foundation/` (org, branches, departments, users, access), `crm/`, `clients/`, `employees/`, `recruitment/`, `deployments/`, `rosters/`, `workforce/` (duty & payroll), `attendance/`, `replacements/`, `hr/`, `operations/`, `incidents/`, `payroll/`, `finance/`, `inventory/`, `compliance/`, `cms/`, `communications/`, `command/`, `reports/`. |
| `src/pages/client/` | Client Portal screens: foundation (org/settings), commercial (sites, quotations, contracts, deployment requests), workforce, attendance/services, enquiries, operations/incidents, billing/documents, support/notifications, dashboard/reports. |
| `src/pages/employee/` | Employee Portal: `DynamicEmployeePortal` (RBAC-driven modules/widgets) for office roles, and `SimpleEmployee*` pages (bilingual, mobile-first) for guards. |
| `src/pages/supervisor/` | Supervisor Portal: foundation (dashboard/profile), sites/workforce/shifts, attendance/leave/replacements, operations/incidents/reports. |
| `src/data/public*.ts` | Static fallback catalogs (services, industries, insights/blog, company pages) used when CMS content is empty and for SEO consistency. Turbo-fast, zero-API rendering. |

### 2. Backend — `apps/api/`

Node.js + Hono REST API + PostgreSQL (`pg`). One Hono app, ~40 domain route modules, deny-by-default auth, RBAC + branch/client/site isolation.

<details>
<summary><strong>Backend folder tree (click to expand)</strong></summary>

```
apps/api/
├── package.json                # API deps/scripts (dev via tsx watch, build via tsc, vitest)
├── tsconfig.json               # Compiles src/ → dist/, ESM, excludes __tests__
└── src/
    ├── index.ts                # Local Node server entry (port 8787)
    ├── vercel.ts               # Vercel serverless adapter (@hono/node-server/vercel)
    ├── app.ts                  # Hono app factory: CORS, init, rate-limit, auth gate, route mounting
    ├── routes/                 # HTTP endpoints by domain (see table below)
    │   └── __tests__/          # Vitest suites (seo, rate-limit, cms, pwa, analytics, vercel/client)
    ├── middleware/             # Auth, client/supervisor scoping, rate-limit (see table below)
    ├── services/               # Business logic shared across routes (rbac, audit, …)
    ├── db/                     # PostgreSQL pool, schema, seeds, migrations (see table below)
    └── lib/                    # geo.ts (distance/geofence), seo.ts (sitemap/robots/SSR HTML)
```

</details>

#### Backend — what each folder/file does

| Path | What it does |
|---|---|
| `src/index.ts` | Local development entry: starts `@hono/node-server` on `API_PORT`/`PORT` (default `8787`). Not used on Vercel. |
| `src/vercel.ts` | Production entry: wraps the same Hono app with `@hono/node-server/vercel` so Vercel can invoke it as a serverless function. |
| `src/app.ts` | Composition root. Sets CORS (localhost, `WEB_ORIGIN`, `*.vercel.app`), lazily initialises the DB/schema/RBAC on first request (or verifies the prepared fingerprint in `external` mode), applies 3-tier rate limiting (public / authenticated / invalid-session, store = memory/Postgres/Redis), then the deny-by-default gate, then mounts every route module under `/api` (e.g. `/auth`, `/crm`, `/client`, `/supervisor`, `/public`) plus `GET /health`. |
| `src/routes/auth.ts` | Authentication lifecycle: first-run `setup-admin`, `signup`, `login` (with lockout after failed attempts), `logout`, `session`, profile/password updates, password-reset request/confirm, invitation acceptance. Sessions are opaque tokens SHA-256-hashed in the `sessions` table (12h expiry). |
| `src/routes/public.ts` | Unauthenticated public API + SEO engine: published CMS content (`/website`, `/services`, `/industries`, `/posts`, `/pages`), jobs list/apply, branding settings, public media files, and the generated `sitemap.xml`, `robots.txt`, and server-rendered `/page-html` (the HTML crawlers/browsers get before React loads). |
| `src/routes/cms.ts`, `cms-comm-admin.ts` | Public CMS reads (`/cms/blocks`, services, posts) and admin CMS/communications management (items, blocks, media, announcements, templates, delivery logs). |
| `src/routes/crm.ts`, `leads.ts`, `deployment-requests.ts` | Sales pipeline: leads, follow-ups, deployment requests, site surveys, quotations (with GST totals), contracts & approvals. |
| `src/routes/clients.ts` + `routes/client/*` | Client organisation API (mounted at both `/clients` and `/client`): foundation, commercial, workforce, attendance/services, operations/incidents, billing/documents, support/notifications, dashboard/reports — isolated by `client-scope` middleware. |
| `src/routes/employees.ts`, `employees-admin.ts`, `employee-portal.ts`, `employee-self-service.ts` | Employee records & admin operations, plus the employee portal's own self-service endpoints (duty, attendance, leave, payslips, ID card) scoped to `user.employee_id`. |
| `src/routes/recruitment.ts` | Jobs, applications, candidate pipeline, interviews, onboarding. |
| `src/routes/deployments.ts`, `attendance.ts`, `attendance-admin.ts`, `leave.ts`, `replacements.ts`, `incidents.ts` | Core operations: assignments & rosters, GPS/QR attendance check-in/out, corrections & finalisation, leave requests/reviews, replacement workflows, incident reports & escalations. |
| `src/routes/payroll.ts`, `payroll-admin.ts`, `finance.ts`, `finance-admin.ts` | Money flows: payroll runs/adjustments/approvals/payslips, invoices, payments, credit notes, outstanding balances. |
| `src/routes/supervisor.ts` + `routes/supervisor/*` | Supervisor portal API (foundation, sites/workforce/shifts, attendance/leave, operations, incidents/reports, replacements) scoped by `supervisor-scope` middleware to assigned sites only. |
| `src/routes/admin.ts`, `admin-foundation.ts`, `organization.ts`, `rbac-admin.ts` | Admin Command Center: dashboard KPIs, organisation/branch/department/designation management, user administration, audit logs, and dynamic RBAC (roles, module/action matrix, overrides). |
| `src/routes/hr-admin.ts`, `inventory-compliance.ts`, `operations-admin.ts`, `command-reports.ts`, `reports.ts`, `notifications.ts`, `uploads.ts` | HR admin (leave policies, grievances), inventory & compliance (equipment, PSARA, licences), field-operations admin (patrols, inspections, corrective actions), command-center/reports, notifications, and file uploads (incl. the signed demo-put sink). |
| `src/routes/__tests__/` | Vitest integration tests against the real Hono app: SEO sitemap/HTML, rate limits, CMS phases, PWA, analytics, and Vercel/client-request behaviour. |
| `src/middleware/auth.ts` | Identity helpers: `getBearer`, `loadUserByToken` (session + active-user check), `requireAuth`, `requireRoles`, `requirePermission` / `requireEmployeePerm` (RBAC), `requireAdmin`, branch-access assertions. |
| `src/middleware/require-auth-default.ts` | Deny-by-default gate: only an explicit allowlist (health, login/signup/session, public CMS/jobs/media, sitemap/robots/page-html) may run without a valid session; everything else returns `401`. |
| `src/middleware/client-scope.ts` | Resolves *which* client organisation a request acts for (memberships, admin preview, site-manager scopes) and enforces `client.*` permissions + site filters. |
| `src/middleware/supervisor-scope.ts` | Resolves the supervisor's assigned, active sites and restricts every supervisor query to them. |
| `src/middleware/rate-limit.ts` | Rate limiter with pluggable counters (in-memory, PostgreSQL, Redis) keyed by IP or user. |
| `src/services/rbac.ts` | Computes *effective access* per user: merges role defaults, DB role config, and per-user allow/deny overrides into admin permissions, employee modules, data scope (own/assigned/department/branch/all), portal access, and dashboard widgets. Also seeds builtin roles and builds scope SQL filters. |
| `src/services/audit.ts` | Audit trail: `audit` / `auditExtended` (who/what/when before-after) and `recordSecurityEvent` (login failures, lockouts, password changes…). |
| `src/services/attendance-integrity.ts` | Attendance validation: geofence distance, QR token, duplicate/overnight-shift checks. |
| `src/services/messaging.ts` / `notifications.ts` | Notification creation and delivery logging (in-app now; email/SMS adapters record queued logs until credentials are configured). |
| `src/db/index.ts` | Database layer: `pg` pool (env-driven, SSL for Supabase), a `db.prepare(sql).get/all/run` + `db.transaction()` wrapper, `?` → `$n` placeholder translation, SQLite-compat SQL translation (`datetime('now')`, `INSERT OR IGNORE`), password/token hashing helpers, and schema fingerprinting (`verifyDatabasePrepared`). |
| `src/db/schema/` | Ordered SQL modules grouped by domain (organization/access, clients/workforce, sales/CRM, deployment/attendance, payroll/finance, portals, schema extensions, automation, and display IDs). |
| `src/db/schema.sql` | Generated standalone PostgreSQL schema bundle (all tables, indexes, functions, and triggers). Applied by `initSchema()` and bundled into Vercel via `vercel.json` `includeFiles`; regenerate with `pnpm --filter @sentricore/api db:schema:build`. |
| `src/db/migrate.ts` | Explicit application-schema preparation for direct PostgreSQL (requires `SENTRICORE_CONFIRM_MIGRATION=1`): init schema → seed foundation → ensure RBAC roles → store fingerprint. Supabase versioned migrations are applied separately with the CLI. |
| `src/db/seed.ts` / `seed-foundation.ts` / `populate-cms.ts` | Demo/foundation seeding (organisations, demo users, sites, leaves, CMS pages) — only runs when `SENTRICORE_ALLOW_DEMO_SEED=1` / on empty DB. |
| `src/lib/geo.ts` | Haversine/geofence distance calculations for attendance validation. |
| `src/lib/seo.ts` | Server-side SEO: site-URL resolution, sitemap/robots builders, unified business JSON-LD schema, and the HTML document renderer used by `/page-html`. |

### 3. Vercel Entry Points — `api/` (repo root)

These three files exist **only** for Vercel; local dev uses `apps/api/src/index.ts`. Do not move or rename them — `vercel.json` points the functions here.

| File | What it does |
|---|---|
| `api/index.ts` | Default export: `handleVercelRequest`. Vercel's `/api/index` function. |
| `api/[...route].ts` | Catch-all function so any `/api/*` path reaches Hono. |
| `api/_bridge.ts` | URL rewriting shim: `/sitemap.xml` → `/api/public/sitemap.xml`, `/robots.txt` → `/api/public/robots.txt`, any other page path → `/api/public/page-html?path=…` (so crawlers get SSR HTML, browsers get the SPA/API). Lazily loads the built `apps/api/dist/vercel.js` handler. |

### 4. Shared Package — `packages/shared/`

Single source of truth imported by **both** web and api as `@sentricore/shared` (built to `dist/` by `tsc` before either app builds). Changing a role or schema here changes both sides together.

| File | What it does |
|---|---|
| `src/index.ts` | Barrel export — re-exports every module below (`import { ROLES } from "@sentricore/shared"`). |
| `src/roles.ts` | The 12 system roles (`super_admin` … `job_applicant`), labels, and role → portal mapping (`PORTAL_BY_ROLE`), `ADMIN_ROLES`. |
| `src/permissions.ts` | Admin module catalogue (21 modules × actions) and `DEFAULT_ROLE_PERMISSIONS` per role. |
| `src/rbac.ts` | Employee-portal modules (24), dashboard widget catalogue, `DEFAULT_EMPLOYEE_ROLE_MODULES`, `DEFAULT_ROLE_DASHBOARDS`, `scopeRank`. |
| `src/schemas.ts` | All Zod validation schemas shared by forms (web) and request validation (api): auth, signup, deployment requests, attendance, leave, incidents, quotations (incl. GST total calculator), contracts, organisation/foundation, supervisor portal. |
| `src/constants.ts` | Brand (`BRAND`), status enums (deployment, incident, leave), SEO slug lists (`SERVICE_SLUGS` ×19, `INDUSTRY_SLUGS` ×7, `INSIGHT_SLUGS` ×9), public route/sitemap config, noindex prefixes, client service-request stages. |
| `src/seo-catalog.ts` | Absolute-URL resolver for SEO assets + `PUBLIC_STATIC_PAGE_META` (title/description/heading/image per public route). |
| `src/public-content.ts` | Static public-content blocks (why-choose-us, technology, compliance, careers, FAQ categories, privacy/terms sections) used by both the website and server-rendered HTML. |
| `src/photos.ts` | Photo registry: `photoNames`, responsive widths, `photoSizes`, `photoPreload` — consumed by the Vite PWA/SEO config, the image generator script, and `ResponsiveImage`. |
| `src/analytics.ts` / `pwa.ts` / `notifications.ts` | GA4 event names/consent model, PWA constants, and notification type/payload contracts. |

### 5. Database & Scripts — `supabase/`, `scripts/`

| Path | What it does |
|---|---|
| `supabase/config.toml` | Local Supabase project config (project id, API/DB ports, auth on). |
| `supabase/migrations/*.sql` | Timestamped Supabase migrations, including schema changes and RLS policies. Apply pending migrations locally with `npx supabase db push --local`; link the production project, inspect with `--dry-run`, then apply with `npx supabase db push --linked`. Keep the API schema bundle and these migrations aligned for application features. |
| `supabase/seed.sql` | Minimal seed placeholder for the Supabase CLI (app demo seeding lives in `apps/api/src/db/seed*.ts`). |
| `scripts/photos.cjs` | Generates the responsive WebP variants in `apps/web/public/images/rajcommando/responsive/` from the 12 source photos using `sharp`. Run with Node ≥ 22 from repo root after installing `sharp` into `.tools`. |
| `scripts/smoke.sh` | End-to-end smoke test (`pnpm smoke`): health → CMS → logins (admin/guard/supervisor/client) → deployment request → quotation → contract approval → attendance → leave → incident → payroll → dashboards/reports. |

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







---

## 🛠️ Technology

This project is a **pnpm monorepo** with three packages — `@sentricore/web` (frontend), `@sentricore/api` (backend), and `@sentricore/shared` (common contracts). Below is every technology we use, **what it is / why we use it**, and **where it is implemented** in this codebase.

### Frontend — `apps/web/`

| Technology | What it is & why we use it | Where it is implemented |
|---|---|---|
| **React 19** | Component-based UI library. Screens are built from reusable components with state, so the same button/card/table works across all 5 portals. | `apps/web/src/main.tsx` (app entry), all of `apps/web/src/components/` and `apps/web/src/pages/` |
| **TypeScript** | JavaScript with static types. Catches errors at build time and keeps API responses, roles, and props safe across the monorepo. | Entire codebase; configs in `apps/web/tsconfig*.json`, `apps/api/tsconfig.json`, `packages/shared/tsconfig.json` |
| **Vite 8** | Frontend build tool/dev server. Fast hot-reload in development, optimised production bundles with code-splitting. | `apps/web/vite.config.ts` — `@` alias, vendor chunks (react/query/charts/motion), dev proxy to the API |
| **React Router DOM 7** | Client-side routing. Maps URLs (`/app/admin/...`, `/app/client/...`) to pages without page reloads, and guards routes by role. | `apps/web/src/main.tsx` (`BrowserRouter`), route tree in `apps/web/src/App.tsx`, guard in `components/ProtectedRoute.tsx` |
| **Tailwind CSS 4** | Utility-first CSS. Styling is written as classes directly in markup; theme tokens (brand colours) live in CSS. | `@tailwindcss/vite` plugin in `vite.config.ts`, `apps/web/src/index.css`, classes throughout `components/` and `pages/` |
| **TanStack React Query 5** | Server-state library. Fetches, caches, and refetches API data automatically (30s stale time), so pages don't manually manage loading/caching. | `QueryClientProvider` in `main.tsx`; `useQuery` calls inside pages/layouts via `apps/web/src/lib/api.ts` |
| **TanStack React Table 8** | Headless data-table engine for sorting/filtering/pagination on large lists. | Admin list screens (employees, clients, attendance, payroll) under `apps/web/src/pages/admin/` |
| **Radix UI primitives** | Accessible, unstyled building blocks (dialog, select, tabs, dropdown, toast…) that our `ui/` components are built on. | `apps/web/src/components/ui/` (button, card, input, toast, native-select…) |
| **React Hook Form + `@hookform/resolvers`** | Form state + validation with minimal re-renders; resolver connects Zod schemas to forms. | Login/signup and all portal forms in `apps/web/src/pages/` (e.g. `auth/SignupPage.tsx`) |
| **Zod** (also shared/backend) | Schema validation. One schema validates a form on the frontend **and** the same payload on the backend. | Schemas defined once in `packages/shared/src/schemas.ts`; used by web forms and API routes |
| **Framer Motion** | Animation library for page/component transitions. | Animated portal/public components (bundled as the `vendor-motion` chunk in `vite.config.ts`) |
| **Recharts** | Charting library for dashboards (attendance trends, coverage, revenue). | Dashboard/KPI screens in `pages/admin/command/`, `pages/client/`, `pages/supervisor/` (bundled as `vendor-charts`) |
| **Lucide React** | Icon library — consistent million-scale icon set without image files. | Icons across `components/layout/`, `components/ui/`, and every `pages/` screen |
| **Date-fns** | Date formatting/manipulation helpers (attendance dates, payroll months, expiry). | `apps/web/src/lib/` and page screens that display dates |
| **clsx + tailwind-merge + class-variance-authority** | Utilities to compose conditional Tailwind classes safely (variant-based component APIs). | `apps/web/src/lib/utils.ts`, used by `components/ui/*` |
| **React Markdown + remark-gfm** | Renders CMS blog/markdown content (incl. GitHub-style tables) safely in the browser. | `apps/web/src/components/public/ArticleMarkdown.tsx`, blog pages in `pages/public/StaticPages.tsx` |
| **Workbox via `vite-plugin-pwa`** | PWA service worker: precaches the app shell, serves `offline.html` offline, runtime-caches photos. Makes the guard app installable and usable without internet. | Workbox/manifest config in `vite.config.ts`; SW registration + update handling in `main.tsx`; offline queue in `lib/offline-duty.ts` |

### Backend — `apps/api/`

| Technology | What it is & why we use it | Where it is implemented |
|---|---|---|
| **Node.js (>= 20)** | JavaScript runtime that runs the API server. | `apps/api/src/index.ts` (local server on `:8787`); required by root `package.json` `engines` |
| **Hono 4** | Lightweight web framework. Defines routes, middleware (CORS, rate-limit, auth), and JSON responses — fast and Vercel-friendly. | App + middleware stack in `apps/api/src/app.ts`; every endpoint in `apps/api/src/routes/*.ts` (`/auth`, `/crm`, `/client`, `/supervisor`, `/public`, …) |
| **`@hono/node-server`** | Adapter that runs Hono on Node locally and as a Vercel serverless function in production. | `src/index.ts` (local), `src/vercel.ts` (Vercel `handle()` export) |
| **PostgreSQL via `pg`** | Relational database driver. Stores organisations, users, employees, attendance, payroll, CMS — with real SQL queries. | Connection pool + `db.prepare()` wrapper in `apps/api/src/db/index.ts`; schema in `src/db/schema.sql` |
| **Supabase** | Hosted PostgreSQL (+ optional Auth/Storage/Realtime SDK). Production database is Supabase Postgres reached over its pooler `DATABASE_URL`. | Timestamped migrations and RLS in `supabase/migrations/`, local config in `supabase/config.toml`; `@supabase/supabase-js` dependency in `apps/api/package.json` for SDK features |
| **Redis** (optional) | In-memory store used as a shared rate-limit counter when `SENTRICORE_RATE_LIMIT_STORE=redis`. | Counter option in `apps/api/src/middleware/rate-limit.ts`, selected in `src/app.ts` |
| **Zod** (also frontend/shared) | Validates every incoming request body on the server before any business logic or SQL runs. | Shared schemas in `packages/shared/src/schemas.ts`, enforced in route handlers (e.g. `routes/auth.ts`) |
| **Node.js Crypto (`scrypt`, SHA-256)** | Built-in hashing: passwords are `scrypt`-hashed with salt; session/reset tokens are SHA-256-hashed before storage. No plain-text secrets in DB. | `hashPassword` / `verifyPassword` / `hashToken` in `apps/api/src/db/index.ts` |
| **dotenv** | Loads the root `.env` (database URL, secrets) when running inside the monorepo. | Top of `apps/api/src/db/index.ts`; template in `.env.example` |
| **tsx** | Runs TypeScript directly in development with watch mode (no compile step while coding). | `dev` script in `apps/api/package.json` (`tsx watch src/index.ts`) |
| **Vitest** | Test runner for backend integration tests against the real Hono app + database. | `apps/api/src/routes/__tests__/*.test.ts` (SEO, rate-limit, CMS, PWA, analytics, Vercel/client requests) |

### Shared Package — `packages/shared/`

| Technology | What it is & why we use it | Where it is implemented |
|---|---|---|
| **TypeScript + Zod (shared contracts)** | `@sentricore/shared` is the single source of truth for roles, permissions, constants, SEO catalogs, and validation schemas — imported by **both** apps so frontend and backend can never disagree. | `packages/shared/src/` — `roles.ts`, `permissions.ts`, `rbac.ts`, `schemas.ts`, `constants.ts`, `seo-catalog.ts`, `public-content.ts`, `photos.ts`; barrel export in `src/index.ts`, built to `dist/` and consumed via the `workspace:` protocol |

### Tooling, Deployment & External Services

| Technology | What it is & why we use it | Where it is implemented |
|---|---|---|
| **pnpm Workspaces** | Monorepo package manager. Installs all packages in one command and links `apps/web` + `apps/api` to the local `@sentricore/shared` build. | `pnpm-workspace.yaml`, `pnpm-lock.yaml`, root `package.json` (`packageManager: pnpm@9.15.9`, `dev`/`build`/`test` scripts) |
| **Vercel** | Hosting/deployment platform. Builds the monorepo, serves `apps/web/dist`, and runs the API as serverless functions in region `hnd1`. | `vercel.json` (build/output/functions/headers/rewrites); function entry shims in root `api/index.ts`, `api/[...route].ts`, `api/_bridge.ts` |
| **Google Analytics 4** | Website analytics. Page views/events are sent only after privacy consent; preview/noindex routes are excluded. | `apps/web/src/lib/analytics.ts` + `apps/web/src/components/analytics/GoogleAnalytics.tsx` (mounted in `App.tsx`) |
| **Google Search Console verification** | Proves site ownership to Google for indexing; injected at build time only in production. | `seoHtmlPlugin` in `apps/web/vite.config.ts` (`VITE_GOOGLE_SITE_VERIFICATION`) |
| **Sharp** | Node image-processing library used offline to generate responsive WebP variants (320–1600px) from source photos. | `scripts/photos.cjs` → outputs into `apps/web/public/images/rajcommando/responsive/` |
| **Oxlint** | Fast linter for the frontend codebase. | `lint` script in `apps/web/package.json`, config `apps/web/.oxlintrc.json` |
| **SEO / Schema.org JSON-LD** | Structured data (Organization/LocalBusiness, Service, FAQ, Breadcrumb, BlogPosting) so search engines understand the business and pages. | Client: `apps/web/src/lib/seo.ts`, `lib/structured-data.ts`, `components/seo/SeoHead.tsx`. Server: `apps/api/src/lib/seo.ts` + `/page-html` in `routes/public.ts` |

### Technology at a Glance

| Layer | Technologies |
|---|---|
| **Frontend** | React 19 · TypeScript · Vite 8 · Tailwind CSS 4 · React Router 7 · TanStack Query/Table · Radix UI · React Hook Form · Framer Motion · Recharts · Lucide · Date-fns · Workbox PWA |
| **Backend** | Node.js · Hono 4 · `@hono/node-server` · Zod · Node Crypto (scrypt/SHA-256) · tsx · Vitest · optional Redis rate-limit store |
| **Database** | PostgreSQL (`pg`) · Supabase (hosted Postgres, migrations + RLS, `@supabase/supabase-js`) |
| **Shared** | `@sentricore/shared` — roles, RBAC/permissions, Zod schemas, constants, SEO catalogs (used by both apps) |
| **DevOps / Tooling** | pnpm Workspaces · Vercel (serverless + rewrites, `hnd1`) · Oxlint · Sharp (build-time image pipeline) |
| **External services** | Google Analytics 4 · Google Search Console · (optional, via env) Email/SMS/WhatsApp gateways, Maps, Cloudinary — see *Current Delivery Status & External Wiring* above |

---

## 🚧 Maintenance Mode

Super Admins can put the application into Maintenance Mode from **Admin → Settings → Maintenance Mode** (Settings page, Super Admin only). Settings are stored in the database (`system_settings` key `maintenance.config`), so toggling takes effect **without any rebuild or redeploy** and survives restarts.

### What happens when it is ON

| Audience | Behaviour |
|---|---|
| Public visitors / crawlers | Public pages return **HTTP 503** with a lightweight, self-contained maintenance page (logo, message, optional restoration time, Try Again, verified contact info) and a `Retry-After` header. `sitemap.xml` and `robots.txt` keep working; no permanent `noindex`, no redirects — SEO recovers immediately when disabled. |
| Logged-in portal users | The app shows the maintenance page instead of the portals. Backend APIs (except a small allowlist) return `503 { code: "MAINTENANCE_MODE" }`, so direct URL/API access and unsafe submissions are also blocked. |
| Super Admins | Full access as normal (portal + maintenance settings), specifically so an admin can never lock themselves out. Login/session/logout/password-reset stay available during maintenance. |

Backend enforcement lives in `apps/api/src/services/maintenance.ts` + `apps/api/src/middleware/maintenance.ts` (registered in `app.ts` after the auth gate); the 503 HTML is produced by `routes/public.ts` (`/page-html`) for indexable URLs only, while app/login paths still serve the SPA shell. The frontend gate (`MaintenanceGate` in `apps/web/src/App.tsx` + `pages/public/MaintenancePage.tsx`) mirrors this for UX and refetches on window focus, so disabling maintenance restores access without a redeploy. Maintenance responses are `no-store` and are never cached by the PWA/service worker.

### Emergency override (database down / migration failure)

If the database is unreachable, set the server environment variable **SENTRICORE_MAINTENANCE_MODE=on** (Vercel → Settings → Environment Variables) to force maintenance with default/env text (`SENTRICORE_MAINTENANCE_TITLE`, `SENTRICORE_MAINTENANCE_MESSAGE`, `SENTRICORE_MAINTENANCE_RESTORE_AT`), or `=off` to force-disable it in an emergency. Remove the variable to return to database control. See `.env.example`.

### Major deployment workflow

Routine deployments need **no** maintenance window — Vercel keeps the previous production deployment serving while the new one builds. For major changes (database migrations, incompatible backend changes):

1. Super Admin enables Maintenance Mode (Settings page) and saves.
2. Deploy / run the migration.
3. Verify `GET /api/health` (returns `"maintenance": true` while on) and smoke-test as Super Admin.
4. Only when healthy, disable Maintenance Mode — normal `200` responses and SEO content are restored immediately. If anything failed, leave it ON; never auto-disable on a timer.
