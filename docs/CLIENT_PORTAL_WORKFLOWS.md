# SentriCore Client Portal — End-to-End Workflows

1. **Site Onboarding & Updates**: Client Org Admin submits `new_site` or `update_site` request (`POST /api/client/sites/requests`) -> SentriCore Admin reviews (`PATCH /api/clients/admin/site-requests/:id/review`) -> creates or updates `client_sites` record.
2. **Deployment Requests & Quotations**: Client submits 6-step deployment request (`POST /api/client/deployment-requests`) -> Sales conducts survey and issues approved quotation -> Client reviews issued quotation (excluding drafts/internal margins) and accepts, rejects, or requests revision (`POST /api/client/quotations/:id/respond`).
3. **Contracts & Renewals**: Client views active/issued contracts (`GET /api/client/contracts`) and requests renewal (`POST /api/client/contracts/:id/renew`).
4. **Workforce, Attendance & Replacements**: Client views client-safe profiles, submits feedback (`POST /api/client/workforce/:employeeId/feedback`), reports attendance discrepancies (`POST /api/client/attendance/disputes`, preserving original attendance logs), and requests guard replacements (`POST /api/client/replacements`, preventing duplicate open requests per shift).
5. **Billing & Payments**: Client views issued invoices and submits payment proofs (`POST /api/client/billing/payments`), which remain `pending` until verified by SentriCore Finance.
6. **Support & Incidents**: Client raises incidents/SOS alerts (`POST /api/client/incidents`) and support tickets (`POST /api/client/tickets`), viewing only public messages (`is_internal = 0`).
