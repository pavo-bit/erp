# SSVM ERP — Consolidated Project Status

**Canonical document:** `docs/PROJECT_STATUS.md`  
**Last reviewed:** 2026-12-22  
**Repository:** `pavo-bit/erp`  
**Branch:** `main`  
**Audited HEAD:** `fc0bbf3e45c2ca28baf5c7bff4d4084fd70ca440` (plus Phase 1 final fixes: `metrics-protection.test.ts` shuffle fix, `npm audit` dependency/override remediation, and this status update)  
**Latest observed CI:** Run [`#51011418530`](https://github.com/pavo-bit/erp/actions/runs/51011418530) on `fc0bbf3` (`backend-lint`, `backend-type-check`, `Migrate and RLS Tests`, `backend-test (1..3)`, `api-hooks-sync`, and all 7 `frontend-build` jobs green; `backend-test (4)` and `security-scan` failed and are fixed in the subsequent Phase 1 commits; unified CI run including `e2e-playwright` pending push)  
**Latest observed production workflow:** [Production CI/CD #133](https://github.com/pavo-bit/erp/actions/runs/44938174777) (historical; blocked on missing production `DATABASE_URL` secret)

> This is the single consolidated project completion and blocker register. It replaces older phase reports, duplicate gap registers and release snapshots. Update this document after every verified task. Never copy historical test totals forward as current evidence.

## 1. Executive status

**Overall: NOT READY FOR PRODUCTION ACCEPTANCE.**

Phase 1 stabilization on `main`:
- **P1.1 (`636dd49`):** `BANK_ENCRYPTION_KEY` (64-hex) and `BANK_ENCRYPTION_KEY_VERSION` enforced at boot in `validate-env.ts` for `production` and whenever `HR_PAYROLL` can run; wired across `.env.example`, `docker-compose*.yml`, `ci.yml`, `deploy.yml`, and `validate-env-bank-key.test.ts` (6/6 passing).
- **P1.2 (`b0670af`):** Added `ssvm-backend/scripts/db/verify-bank-encryption.js` and SQL pre-check before `prisma migrate deploy` in `database-migration.yml` and `deploy.yml`, and documented `backfill-bank-encryption.ts` as pre-drop only.
- **P1.3 (`b97b6af`):** Re-pinned `ssvm-backend/lint-baseline.json` to current verified counts (`1139` errors, `1` warning, `1140` total).
- **P1.4 (`2138d36` + Phase 1 shuffle fix):** Updated `business-modules-completion.test.ts` from removed `/hr/salaries` to `/hr/payroll/*`, randomized parent mobile numbers in `auth.test.ts`, added local-only `ctx.skip()` in `grafana-access.test.ts` when Grafana is not running outside CI, and fixed `metrics-protection.test.ts` lazy `createTestApp()` initialization under `--sequence.shuffle` (reproduced with CI seed `39362` where `Production Mode Hardening` mutated `NODE_ENV=production` before `createApp()`/`getEnv()` initialized).
- **P1.6 (`d443713`, `65be64b`):** Removed `temporaryPassword` (and `passwordHash` in `approve/:id`) from `routes/saas.ts`, added `POST /api/v1/saas/schools/:schoolId/admin/temporary-password` one-time reveal inside `runWithTenantDatabaseTransaction`, and verified with `saas-provisioning-security.test.ts`.
- **P1.7 (`140a83f`):** Cleaned `.gitignore` (removed `prisma/migrations/` after verifying 34 tracked migrations; added Playwright report/trace/test-result directories).
- **P1.8 (`9832843`, `d3dddb1`, `fc0bbf3`):** Fixed Parent Portal `"Active Child:"` label and `/api/v1/guardians/me/students` hydration, strengthened F1b/F7/F8 E2E assertions, removed hard-coded TOTP fallback and `waitForTimeout` calls, and resolved `erp-admin` HR TypeScript errors (`tsc --noEmit` + `next build` green across all 7 portals).
- **Security audit remediation:** Moved `pm2` out of runtime `dependencies`, upgraded `papaparse` to `^5.7.2`, and added `overrides` for `cross-spawn@^7.1.1`, `unzipper@^0.12.5`, and `ws@^8.22.3` (`npm audit --audit-level=high`: 0 critical, 0 high).
- **Prior completed code blocks on `main`:** Payroll hardening & operational completion (**B1–B9**) and **Staff Role Permissions** (`PermissionGroup`, `CUSTOM_STAFF` module/action enforcement, student sub-resource routing, fail-closed `CUSTOM_STAFF` guard).

### Skipped tests register

| Test file | Skipped count | Reason | Owner |
|---|---|---|---|
| `ssvm-backend/src/tests/api/webhooks.test.ts` | 1 suite (`4` tests via `describe.skip`) | Legacy `/api/v1/webhooks` suite mocks Prisma/Idempotency/LedgerEngine and is superseded by the canonical `/api/v1/payments/webhook` route and real-DB `payments-webhook-semantics.test.ts` suite. | Agent A (Backend) |
| `ssvm-backend/src/tests/api/grafana-access.test.ts` | `2` tests (`ctx.skip()` when `GRAFANA_URL` unreachable locally) | Live Grafana proxy assertions require a running Grafana container; executed in CI against the Grafana service container and skipped only on local workstations without Grafana. | Agent A / Ops |

### Five-layer module status matrix

| Module | Code-complete | Test-verified | Infrastructure-ready | External-provider-ready | Production-approved |
|---|---|---|---|---|---|
| Core Auth, Sessions & Staff RBAC (`CUSTOM_STAFF`) | Yes | Partial (backend suite + RLS pass; `e2e-playwright` CI pending) | Not yet verified (prod DB/secrets pending) | N/A (internal RSA/TOTP) | No |
| Admissions, Students & Bulk Import | Yes | Partial (backend suite + RLS pass; `e2e-playwright` CI pending) | Not yet verified (`PRD-06` S3 pending) | Not yet verified (`PRD-06` S3) | No |
| Academics, Timetable, Exams & Attendance | Partial (Phase 2 thin pages) | Partial (backend suite passes; `e2e-playwright` CI pending) | Not yet verified | N/A | No |
| Finance, Fee Ledger & Cashier | Partial (Phase 2 scenarios 11–17 pending) | Not yet verified (finance scenarios 11–17 are Phase 2) | Not yet verified | Blocked (`PRD-04` Razorpay live keys) | No |
| HR & Payroll (**B1–B9**, `BANK_ENCRYPTION_KEY`) | Yes | Partial (unit/API/RLS pass; `e2e-playwright` CI pending) | Not yet verified (prod DB & `BANK_ENCRYPTION_KEY` secret pending) | Blocked (bank/statutory compliance sign-off) | No |
| Library, Transport & Hostel | Yes | Partial (backend suite + RLS pass; `e2e-playwright` CI pending) | Not yet verified | Not yet verified (`PRD-05` GPS/SMS) | No |
| Communications & Notifications | Partial (Phase 2 outbox/templates) | Not yet verified (external delivery unverified) | Not yet verified | Blocked (`PRD-05` SMS/DLT, email) | No |
| Platform Super Admin & Monitoring | Partial (Phase 2 scope) | Not yet verified (Grafana proxy local-skipped; Phase 2 backend pending) | Not yet verified (`PRD-08` alert delivery) | Blocked (`PRD-01`..`PRD-03`) | No |

### Current Phase 1 & production blockers

| Blocker | Scope | Status | Owner / Next Action |
|---|---|---|---|
| Unified green CI run (including `e2e-playwright`) | Phase 1 Gate | **IN PROGRESS** | Push Phase 1 fixes (`metrics-protection`, `npm audit`, `PROJECT_STATUS.md`) and record single green CI run ID |
| `PRD-01..PRD-09` external dependencies | Production deployment | **BLOCKED — EXTERNAL** | Owner/ops to provision prod DB, GHCR, hosting, Razorpay live, SMS DLT, S3 |
| Statutory / finance policy sign-off (`O-3..O-5`) | Live payroll & fines/refunds | **OWNER DECISION** | Keep PF/ESI/PT/TDS & `postFinesToLedger` disabled until owner approval |

## 2. Repository baseline and latest CI evidence

### Repository snapshot

| Item | Value |
|---|---|
| Branch | `main` |
| Audited commit | `93e6ceb0e2671acc0adbad3f02d52395f5976e0a` |
| Commit subject | `fix(e2e): export ALLOW_DEMO_SEED, support student session cookies & api rewrites, fix parent apiCall GET method, and robustify locators` |
| CI evidence date | 2026-11-21 UTC |

### CI run #177

[Open Continuous Integration run #177](https://github.com/pavo-bit/erp/actions/runs/44938174767)

| Check | Result | Evidence note |
|---|---|---|
| Backend test shard 1 | **PASS** | Job completed successfully |
| Backend test shard 2 | **PASS** | Job completed successfully |
| Backend test shard 3 | **PASS** | Job completed successfully |
| Backend test shard 4 | **PASS** | Job completed successfully |
| PostgreSQL migration and restricted-role RLS | **PASS** | Hosted PostgreSQL service used |
| Backend TypeScript type-check | **PASS** | Job passed |
| Backend lint ratchet | **PASS** | Job passed; historical lint baseline is not zero |
| Security scan | **PASS** | Job passed |
| API hooks synchronization | **PASS** | Job passed |
| ERP Admin build | **PASS** | Production build |
| Super Admin build | **PASS** | Production build |
| Teacher Portal build | **PASS** | Production build |
| Student Portal build | **PASS** | Production build |
| Parent Portal build | **PASS** | Production build |
| Payment Portal build | **PASS** | Production build |
| SaaS Frontend build | **PASS** | Production build |
| Playwright E2E | **FAIL** | Five tests failed |

The E2E job completed seed, backend startup, portal installation/build/start, E2E type-check and its backend readiness preflight. Playwright test execution then failed.

### Current Playwright failures in run #177

Five tests failed. The log evidence includes these scenarios:

1. **Admissions-to-invoicing:** ERP Admin login/create-student/generate-invoice flow timed out waiting for expected UI state.
2. **Security/governance audit:** test expected an initiated audit record for the expected `schoolId`, but lookup returned no matching record.
3. **Add Student selector:** `getByRole('button', { name: 'Add Student' })` matched two controls, causing strict-mode failure.
4. **Timetable selector:** `getByText('My Timetable')` matched two elements; use the intended accessible link or a scoped locator.
5. **Fee/overview visibility:** an expected element did not appear before the assertion timeout.

Use the run's traces and error-context artifacts as the source of truth. Do not weaken assertions or use `.first()` as a blanket workaround.

### Additional E2E service-log observations

- PostgreSQL logs showed permission errors for background cleanup DELETE operations on `refresh_tokens` and `otps`. Identify the job and database role before changing grants. Apply least privilege; do not grant broad permissions to the runtime role or weaken RLS.
- Repeated `role "root" does not exist` messages appear in the service logs. Confirm whether a probe is connecting with the default OS username before classifying this as an application defect.

### Production workflow #133

[Open Production CI/CD run #133](https://github.com/pavo-bit/erp/actions/runs/44938174777)

| Job | Result |
|---|---|
| Receipt duplicate pre-check | **FAIL** — production `DATABASE_URL` secret absent |
| Build & Test Backend | **SKIPPED** |
| Build & Push Docker Image | **SKIPPED** |

The pre-check failed before connecting to a database. This does not establish that duplicate receipts exist. Configure the secret only after a real production database and approved least-privileged connection are available.

## 3. Completed and verified engineering foundation

### CI and security foundation

Verified in CI run #177:

- Four backend test shards pass, including the workflow's coverage and shuffled-suite steps.
- PostgreSQL migration and restricted-role RLS job passes.
- Backend TypeScript check passes.
- Backend lint ratchet passes.
- Security scan passes.
- API hooks synchronization passes.
- All seven portal type-check/build jobs pass.

### E2E environment improvements already present

The recent main-branch implementation includes:

- CI test seeding enabled through a test-only demo-seed guard and configured Super Admin seed identity.
- Health-check response matching corrected.
- Ephemeral RSA key generation for CI backend JWT signing.
- Portal builds run with production build mode to prevent the previously observed React null issue.
- Idempotent Prometheus metric registration.
- Seed-time direct administrative Prisma access to establish fixtures before tenant-scoped test execution.
- Backend readiness preflight before Playwright execution.
- Student session cookie handling, API rewrite support, parent API GET method correction and some locator improvements.

These mechanisms must remain isolated from production.

### Existing product capabilities present in the codebase

The following capabilities exist in the repository and implementation history. This is a source inventory, not a claim that every end-to-end flow is production accepted:

- Seven portals: ERP Admin, Super Admin, Teacher, Student, Parent, Payment and SaaS marketing/onboarding.
- Multi-school data architecture using PostgreSQL, Prisma and transaction-scoped RLS.
- Student directory/profile, class/section/session structures, attendance, examinations, gradebook, homework and academic progression capabilities.
- Finance capabilities including fee configuration, invoices, offline/cash collection, payment integration points and ledger services.
- Staff/HR, payroll, library, inventory/procurement, hostel, transport and campus operations capabilities.
- New admission, re-admission and transfer registration paths.
- Printable A4 admission forms/PDF generation and admission fee snapshot/audit behaviour.
- CSV/XLSX bulk import framework with parsing, validation, duplicate review, preview, transactional commit and job history.
- Admission records for demographics, guardian relationships, academic placement, transfer/TC data, document requirements and facility requests.
- School shift models, admin endpoints and a Super Admin configuration page.
- Manual hostel allocation with room-capacity and compatibility checks.
- Manual transport allocation and fleet/route/stop management.
- Parent child-summary API implementation.
- Prometheus metrics and Grafana monitoring components.

Historical admission-specific documentation recorded 93/93 tests in an earlier real-PostgreSQL verification session. That is historical module evidence, not a replacement for current complete CI/E2E proof.

## 4. Partially implemented and incomplete application work

| Workstream | Current state | Remaining work |
|---|---|---|
| Playwright E2E | **PARTIAL / FAILING** | Diagnose and fix five current failures; inspect traces; run the suite twice against fresh data |
| Platform Settings | **NOT IMPLEMENTED** | Persistent platform settings model/service, strict key allowlist, Super Admin API, audit, cache invalidation and functional UI; keep security invariants read-only |
| School shifts | **PARTIAL** | Verify published/session/effective-date behaviour; reject invalid/ambiguous mappings; test session transitions; migrate safely before removing legacy fallback |
| Guardian identity | **PARTIAL** | Basic phone-based same-school matching exists; add multi-signal ambiguity detection and authorized staff review to prevent unrelated-family merges |
| Admission documents | **PARTIAL** | Generic document repository upload/download exists; admission Document requirements can remain PENDING_UPLOAD. Integrate real file upload, checksum, verify/reject/re-upload history and student-profile controls |
| Transport admissions | **PARTIAL** | Existing fleet/routes/stops/manual allocation exist. Integrate pending FacilityRequest queue, capacity-safe atomic allocation and request reconciliation |
| Hostel admissions | **PARTIAL** | Existing manual room allocation safeguards exist. Integrate pending FacilityRequest queue and atomic request/allocation status transitions |
| Shared operational filters | **NOT IMPLEMENTED AS COMMON CONTRACT** | Shared server-side query/filter/pagination contract and reusable frontend filter bar |
| Maintenance cleanup permissions | **NEEDS INVESTIGATION** | Resolve CI errors for `refresh_tokens` and `otps` cleanup under least privilege |
| Per-school telemetry | **PARTIAL / VERIFY** | Implement real tenant-scoped telemetry for any currently null/unavailable measurements |
| Finance policy | **OWNER APPROVAL REQUIRED** | Approve partial-payment, refund/reversal and chart-of-accounts rules before live collection |

## 5. Production and external blockers

| ID | Dependency | State | Required action |
|---|---|---|---|
| PRD-01 | Production database | **BLOCKED — EXTERNAL** | Provision/confirm production database, approve least-privileged receipt pre-check account and configure GitHub Actions `DATABASE_URL` |
| PRD-02 | Container registry | **NOT VERIFIED** | Confirm GHCR login, package permissions and actual published versioned image |
| PRD-03 | Deployment target | **BLOCKED — OWNER DECISION** | Select/provision hosting; implement deploy, smoke test, health check and rollback |
| PRD-04 | Razorpay live processing | **BLOCKED — CREDENTIALS/POLICY** | Configure production key ID/secret/webhook secret and obtain finance-owner policy approval |
| PRD-05 | SMS delivery | **BLOCKED — CREDENTIALS/COMPLIANCE** | Configure approved provider credentials and DLT entity/template IDs |
| PRD-06 | Document object storage | **BLOCKED — INFRASTRUCTURE** | Configure durable private object storage, IAM and key management |
| PRD-07 | Backup and recovery | **NOT ACCEPTED** | Demonstrate scheduled backup, restore drill, retention and approved RPO/RTO |
| PRD-08 | Monitoring and alert delivery | **PARTIAL / NOT ACCEPTED** | Verify alert rules, Alertmanager delivery/escalation and platform/school telemetry |
| PRD-09 | Student identity backfill | **OWNER DECISION** | Approve student login identifier, credential-reset, activation and legacy-login cutover policy |

## 6. Known quality baseline

- Backend lint baseline was previously reported at approximately 1,150 existing findings and one warning. The latest CI lint-ratchet job passed. This is not proof that the entire repository has zero lint findings.
- Local Docker Desktop/daemon was previously unavailable on the developer workstation. Local database-dependent test execution remains blocked until local services are restored.
- Hosted GitHub Actions jobs successfully provision disposable PostgreSQL/Redis services and passed backend/RLS checks in CI run #177.
- Do not repeat old exact test totals, model counts, endpoint counts or branch names unless regenerated/verified against the current repository.

## 7. Immediate next actions

1. Push R0.1–R0.4 commits and run full CI; verify Playwright F1b/F7/F8 resolve and assess remaining failures.
2. Fix any remaining Playwright failures with evidence; run the suite twice against fresh seeded data.
3. Run and inspect complete CI on the resulting main commit.
4. Configure production `DATABASE_URL` only after the real production database is ready.
5. Continue with Platform Settings and admission workflows following [PROJECT_PLAN_LOW_LEVEL.md](PROJECT_PLAN_LOW_LEVEL.md).

## 8. Release decision

**NOT READY FOR PRODUCTION ACCEPTANCE.**

Reason: latest CI run passes backend, RLS, static checks, security scanning and all seven portal builds, but Playwright has five failures. The production database pre-check cannot run because its secret is absent. Live external integrations, deployment proof and backup/restore evidence remain incomplete.

Change this decision only when relevant tasks have current, commit-specific evidence.

## 9. Implementation progress (TOTP, recovery, payments, finance views, monitoring)

- Phase 1 (TOTP): Implemented AES-256-GCM encrypted TOTP secrets, hashed one-time recovery codes with atomic consumption, replay protection, strict `mfaVerified === true` Grafana gate. Type-check passed; grafana-access tests 7/7 passed.
- Phase 2 (Password recovery): Removed temporary-password reset flow; reset now issues hashed setup tokens and revokes sessions; Super Admin requires explicit target school; added forgot-password endpoint; fixed `revokedAt` filter bug; ERP Admin users page no longer references undefined `toast`.
- Phase 4 (Razorpay): Raw request body capture added; provider verification failure now fails closed; create-order returns canonical contract with `publicKeyId`; legacy webhook route unified to canonical handler; payment portal/student/parent clients updated.
- Phase 5 (Finance monitoring): Added migration fixing `school_aggregates_v` fan-out and outbox view columns.
- Phase 6 (Monitoring): Added exporters, pinned images, localhost-bound admin ports, blackbox config, Prometheus scrape jobs.
- Outstanding: real email delivery, Alertmanager destinations, live Razorpay credentials, production deployment proof remain blocked.


## 10. Parent App, live module control and demo chain

- Parent App uses the shared ERP school API, parent-portal login audience, encrypted token storage and school-token refresh. The connection hardening supports both legacy `Student.guardianId` and `StudentGuardian` links and treats a valid parent with no linked children as an empty family state, not an authentication failure.
- Super Admin module toggles now invalidate Redis after commit; the backend central route gate denies disabled modules and ERP Admin revalidates entitlements every five seconds for both navigation and active page access.
- Three isolated demo schools share a tagged `SchoolGroup`; their synthetic students, parents, teachers, fee invoices, attendance and module combinations feed the live Super Admin chain monitor.
- Demo seeding requires non-production mode, `ALLOW_DEMO_SEED=true`, `DEMO_PARENT_PASSWORD` and `DEMO_ERP_ADMIN_PASSWORD`. Android cleartext HTTP is debug-only; release builds require HTTPS.
- Acceptance remains pending full CI, Flutter analysis/tests and an actual non-production demo seeding run. This change does not alter production tenant data.

## 11. Employee-Wide Payroll Hardening & Completion (Blocks B0–B8)

- **B1 (Assignment Security):** Centralized `ELIGIBLE_EMPLOYEE_ROLES` / `assertEligibleEmployeeInTx` in `src/lib/employee-eligibility.ts` enforced across employee listing, salary assignment creation, manual absences, and payroll generation. Excludes `SUPER_ADMIN`, `WEBSITE_ADMIN`, `PARENT`, `STUDENT`, and `ALUMNI`.
- **B2 (Assignment Maker-Checker):** `SalaryAssignment` lifecycle hardened to `PENDING_APPROVAL -> APPROVED -> ACTIVE` (with `REJECTED` and `SUPERSEDED` historical preservation) via migration `20261125130000_salary_assignment_maker_checker` and `/api/v1/hr/payroll/assignments/:id/approve` & `/reject`.
- **B3 (Statutory & Decimal Precision):** Component-aware `classifyWageComponents()` with 50% Social Security Code allowance add-back, server-side ESIC contribution-period continuation (`APR_SEP` / `OCT_MAR`), `PayrollStatutorySettingHistory` (`20261125140000_payroll_statutory_history_and_classification`), `Prisma.Decimal` half-up rounding, and `statutorySnapshot` immutability on `PayrollRun`. PF/ESI remain disabled by default pending compliance review.
- **B4 (Acceptance Tests):** Added unit (`payroll-money.test.ts`, `payroll-wage-classification.test.ts`), API (`payroll-assignment-security.test.ts`, `payroll-assignment-approval.test.ts`, `payroll-lifecycle.test.ts`, `payroll-ledger-integrity.test.ts`, `payroll-payslip-isolation.test.ts`), and restricted-role RLS (`payroll-rls.test.ts`) suites.
- **B5 (Catalogue & Bulk Import):** Added versioned `SalaryComponentCatalogue` and transactional CSV/XLSX `SalaryBulkImport` (`20261125150000_payroll_component_catalogue_and_bulk_import`), committing only `PENDING_APPROVAL` assignments.
- **B6 (PDF Payslips & Bank Export):** Added `EmployeeBankAccount` (`20261125160000_payroll_bank_details`), `PayslipPdfService`, `/payslips/:id/pdf`, masked `/bank-details`, and finance-only `/runs/:id/bank-export` with CSV formula-injection sanitization and no auto-PAID transition.
- **B7 (Non-Teaching Attendance & Leave):** Added unified `EmployeeAttendance`, `EmployeeLeaveRequest`, and `EmployeeLeaveBalance` (`20261125170000_staff_attendance_and_leave`) with `staff-attendance.ts` and `/absences/sync-staff-attendance`, preserving manual overrides and locked-run immutability.

## 12. Payroll Operational Completion (Block B9)

- **B9.1 (Governance & Capabilities):** Added 13 granular `PAYROLL_*` / `STAFF_*` capabilities in `src/lib/payroll-permissions.ts` wired into `role-permissions.ts` and all payroll/attendance routes (`requirePayrollPermission`), enforcing MFA (`mfaVerified === true`) when `twoFactorEnabled` is true, denying `SUPER_ADMIN` school-level payroll bypass, and enforcing single-ERP-Admin second-approver designation (`GET /api/v1/hr/payroll/governance`, `POST /api/v1/hr/payroll/governance/designate-approver`) via migration `20261125180000_payroll_b9_governance_and_bank_encryption`.
- **B9.2 (Bank Account AES-256-GCM Encryption):** Replaced plaintext bank account storage with versioned AES-256-GCM encryption (`src/lib/bank-crypto.ts`), unique 12-byte IVs, key-rotation support, maker-checker bank detail approval (`POST /bank-details/:userId/approve` & `/reject`), idempotent backfill (`scripts/backfill-bank-encryption.ts`), and forward-only drop of plaintext `accountNumber` (`20261125190000_drop_plaintext_bank_account_number`).
- **B9.3 (PDFKit Payslip Hardening):** Replaced Puppeteer with deterministic A4 `pdfkit` payslip generation (`PayslipPdfService`), structured `PAYSLIP_PDF_GENERATION_FAILED` errors without text-only fallback, Prometheus counter `ssvm_payslip_pdf_failures_total`, and SHFI diagnostic event ingestion.
- **B9.4–B9.7 (ERP Admin Payroll UI):** Implemented all 10 screens inside `erp-admin/src/app/admin/hr/` (`Overview`, `Employees`, `Employees/[id]` 6-tab profile, `Salary Structures`, `Bulk Import`, `Staff Attendance`, `Leave Management`, `Approval Inbox`, `Payroll Runs`, `Payslips & Exports`) and updated `erp-admin/src/app/admin/layout.tsx` sidebar navigation.
- **B9.8 (Canonical Attendance Sync & Scheduled Activation):** Canonicalized `POST /api/v1/hr/staff-attendance/sync-to-payroll` (with explicit HTTP `Deprecation` headers on `/absences/sync-staff-attendance`) and added `activateDueSalaryAssignments()` (`src/services/salary-activation.service.ts`) scheduled in `maintenanceWorker.ts` / `queue.ts`.
- **B9.9 (Tests & Playwright E2E):** Fixed `role-privileges.test.ts` mobile collision, added `payroll-governance.test.ts`, `payroll-scheduled-activation.test.ts`, `bank-crypto.test.ts`, `payslip-pdf.service.test.ts`, and `e2e-tests/tests/payroll-b9-operational.spec.ts`.
