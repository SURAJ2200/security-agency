# SentriCore Client Portal — Roles & Permissions Matrix

## 1. Client Roles
- **`client_org_admin` (Client Organization Admin)**: Full visibility and authorized actions across their own client organization and all its sites. Cannot access other clients, employee confidential data, or SentriCore internal admin settings.
- **`client_site_manager` (Client Site Manager)**: Scoped strictly to assigned `site_id`s in `user_site_scopes`. Can monitor site workforce, rosters, attendance, patrols/inspections, submit site service/replacement requests, report incidents/complaints, and download site reports. Cannot change org-level commercial terms or access billing unless explicitly delegated.

## 2. Granular Client Permissions
- `client.organization.read` / `client.organization.update` (Org Admin)
- `client.users.manage` (Org Admin)
- `client.sites.read` / `client.sites.request_update` (Org Admin, Site Manager for assigned sites)
- `client.requests.create` / `client.requests.read` (Org Admin, Site Manager)
- `client.quotations.read` / `client.quotations.respond` (Org Admin)
- `client.contracts.read` / `client.contracts.respond` (Org Admin)
- `client.deployments.read` (Org Admin, Site Manager)
- `client.workforce.read` (Org Admin, Site Manager)
- `client.rosters.read` (Org Admin, Site Manager)
- `client.attendance.read` / `client.attendance.dispute` (Org Admin, Site Manager)
- `client.services.request` (Org Admin, Site Manager)
- `client.replacements.request` (Org Admin, Site Manager)
- `client.operations.read` (Org Admin, Site Manager)
- `client.incidents.read` / `client.incidents.create` (Org Admin, Site Manager)
- `client.billing.read` / `client.payments.submit` (Org Admin)
- `client.documents.download` (Org Admin, Site Manager for site docs)
- `client.reports.export` (Org Admin, Site Manager for site reports)
- `client.support.manage` (Org Admin, Site Manager)
- `client.notifications.manage` (Org Admin, Site Manager)
