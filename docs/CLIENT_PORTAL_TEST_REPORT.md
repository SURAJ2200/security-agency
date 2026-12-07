# SentriCore Client Portal — Test Report

- **Build Command**: `pnpm build` (`@sentricore/shared`, `@sentricore/api`, `@sentricore/web`) — **PASSED** (exit code 0)
- **Test Command**: `pnpm test` (`vitest run --no-file-parallelism`) — **PASSED** (8/8 test files, 29/29 tests passed)

## Test Suites
- `apps/api/src/client-stage1.test.ts` (5 tests): Client auth, multi-client isolation, site-manager scoping, privilege escalation prevention on user invite, organization & settings.
- `apps/api/src/client-stage2.test.ts` (6 tests): Site scoping & `qr_token` exclusion, new site request + admin approval, deployment requests, draft/internal-remark quotation filtering + acceptance, contract renewal requests.
- `apps/api/src/client-stage3.test.ts` (3 tests): Deployments & change requests, client-safe workforce profiles omitting confidential fields, workforce feedback, published rosters & shift change requests.
- `apps/api/src/client-stage4.test.ts` (3 tests): Attendance logs & discrepancy reporting, service requests, replacement requests & duplicate-open prevention.
- `apps/api/src/client-stage5.test.ts` (3 tests): Patrol checkpoints omitting `qr_token`, inspection requests & site scoping, incidents & emergency alerts excluding `client_visible = 0`.
- `apps/api/src/client-stage6.test.ts` (3 tests): Billing access control, draft invoice exclusion, pending-only manual payment proof submission, cross-client invoice protection, document ownership.
- `apps/api/src/client-stage7.test.ts` (2 tests): Support tickets, exclusion of `is_internal = 1` staff notes, cross-client ticket isolation, notifications & mark-read.
- `apps/api/src/client-stage8.test.ts` (4 tests): Dashboard KPIs & attendance trend, live operations monitor, reports & export history logging, financial report role restriction, client-scoped search.
