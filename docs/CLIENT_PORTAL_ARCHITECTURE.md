# SentriCore Client Portal — Architecture

- **Frontend**: React 19 + Vite + Tailwind CSS + TanStack Query (`apps/web/src/pages/client/ClientStage1Pages.tsx` through `ClientStage8Pages.tsx`) wrapped in `ClientLayout` (`apps/web/src/components/layout/ClientLayout.tsx`) with 20-module sidebar, organization/site context selectors, and permission-gated UI actions.
- **Backend**: Hono REST API (`apps/api/src/routes/client/stage1-foundation.ts` through `stage8-dashboard-reports.ts`) mounted at `/api/clients` and `/api/client` via `apps/api/src/routes/clients.ts`.
- **Database**: Shared SQLite database (`apps/api/data/sentricore.db`, schema in `apps/api/src/db/schema.sql`, migrations in `apps/api/src/db/index.ts`, idempotent demo seed in `apps/api/src/db/seed-client.ts`).
- **Tenant & Site Isolation**: `apps/api/src/middleware/client-scope.ts` enforces `client_id` membership (`client_account_memberships`) and site scope (`user_site_scopes`) on every request, blocking cross-client spoofing and unassigned site access.
- **Privacy & Field Filtering**: SQL projections strictly omit employee Aadhaar, PAN, bank accounts, private addresses, salary/payslips, internal quotation margins (`internal_remarks`), patrol/site `qr_token`s, hidden incidents (`client_visible = 0`), and internal ticket notes (`is_internal = 1`).
