# SentriCore Client Portal — Architecture & Functional Specification

## 1. Overview
The Client Portal is the customer-facing interface of SentriCore Security, sharing the same Hono API, SQLite/PostgreSQL database, authentication system, and business workflow state machines as the Admin Command Center.

## 2. Core Principles
- **Single Source of Truth**: All client requests, quotations, contracts, deployments, attendance, incidents, invoices, and support tickets read from and write to the same tables used by the Admin Command Center.
- **Strict Tenant & Site Isolation**:
  - `client_org_admin` is scoped strictly to their authorized `client_id` (and any delegated memberships in `client_account_memberships`).
  - `client_site_manager` is scoped strictly to their authorized `client_id` AND their assigned `site_id`s in `user_site_scopes`.
- **Field-Level Privacy**: Client APIs use explicit column projections and never return employee Aadhaar, PAN, bank details, private addresses, salary/payslips, internal HR notes, internal sales margins/remarks, or internal admin ticket/investigation notes.

## 3. Navigation & Modules (20 Modules)
1. Dashboard (`/app/client/dashboard`, `/app/client/dashboard/live`)
2. My Organization (`/app/client/organization`)
3. My Sites (`/app/client/sites`, `/app/client/sites/:siteId`)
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
