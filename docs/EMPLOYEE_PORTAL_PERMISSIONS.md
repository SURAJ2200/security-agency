# SentriCore Simple Employee Portal — Permissions & Privacy

- All `/api/employee/*` self-service endpoints require `requireAuth` and resolve `employee_id` strictly from the authenticated user record (`user.employee_id`), never trusting frontend-supplied employee IDs.
- Employees can access only their own duty, attendance, leave, released payslips, digital ID card, assigned tasks/patrols, messages, and grievances.
- Employees are blocked (`403`) from Admin APIs, Client billing/contracts, other employees' data, and unreleased `draft` payroll runs.
- Sensitive grievances (`harassment`, `safety`, `workplace_behaviour`) are flagged `is_sensitive = 1`.
