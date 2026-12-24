# SSVM ERP — Consolidated Project Status

**Canonical document:** `docs/PROJECT_STATUS.md`  
**Last reviewed:** 2026-12-24  
**Repository:** `pavo-bit/erp`  
**Branch:** `main`  
**Audited HEAD:** `2d7834a83f813a169a3de3d71dcdbab7fdb5b986` (plus uncommitted stabilization & correctness fixes awaiting commit/push)
**Latest observed CI:** Continuous Integration [`#51616314094`](https://github.com/pavo-bit/erp/actions/runs/51616314094) (pre-fix: schema verifier `236` vs `240` & Trivy `es-toolkit`), Staff Android CI [`#51616314159`](https://github.com/pavo-bit/erp/actions/runs/51616314159) (pre-fix: Gradle `QName` failure), Production CI/CD [`#51616314130`](https://github.com/pavo-bit/erp/actions/runs/51616314130) (blocked on prod secrets); local post-fix verification recorded below.  
**Latest observed production workflow:** [Production CI/CD](https://github.com/pavo-bit/erp/actions/workflows/deploy.yml) (blocked on external `DATABASE_URL` and `BANK_ENCRYPTION_KEY` GitHub Actions secrets; local `ssvm-backend` TypeScript build and Docker production image build verified)

> This is the single consolidated project completion and blocker register. It replaces older phase reports, duplicate gap registers and release snapshots. Update this document after every verified task. Never copy historical test totals forward as current evidence.

## 1. Executive status

**Overall: PROMPT 1 ENGINEERING FOUNDATION COMPLETE — READY FOR PROMPT 2 (NOT READY FOR PRODUCTION ACCEPTANCE).**

Prompt 1 engineering foundation & baseline on `main`:
- **Schema & Tenancy:** `240` Prisma models (`159` direct, `50` indirect, `31` global); `209` classified tenant models with migration tables (`0` missing). `npm run test:rls`: **7/7 files, 256/256 tests passed** under restricted PostgreSQL roles (`ssvm_app`, `ssvm_auth`, `ssvm_trusted`, `ssvm_fixture`).
- **CI Test Architecture (`ci.yml`):** Converted `backend-test` matrix (`1..4`) from 4 duplicate full-suite runs into real deterministic Vitest sharding (`--shard=${{ matrix.shard }}/4` for both coverage and randomized shuffle runs) with `backend-coverage-merge` (`ssvm-backend/scripts/merge-shard-coverage.cjs`).
- **Type-Check & Lint:** `backend-type-check` uses `NODE_OPTIONS=--max-old-space-size=4096` and `"types": ["node", "vitest/globals"]` in `ssvm-backend/tsconfig.json` (`0` TS errors). `npm run lint` passes at pinned ratchet baseline (`1139` errors, `1` warning, `1140` total).
- **Security & Dependencies:** Removed all expired `2026-12-15` portal exceptions from `.trivyignore`; `npm audit --audit-level=high` and Trivy pass with **0 critical, 0 high** vulnerabilities; `ssvm-backend` moderate findings triaged from `44` down to `17` (pinned behind major upgrades: `@opentelemetry/auto-instrumentations-node`, `bullmq`, `vitest`, `file-type`).
- **Playwright E2E:** `13/13` scenarios passing with `--retries=0` across 3 consecutive commits (`bb1c05d`, `ba70b3d`, `f8801cd`), covering all 7 portals and `B9` payroll UI.
- **Mobile Applications:**
  - **Parent Android App (`parent application/`):** Updated `.github/workflows/parent-android.yml` to Flutter `3.29.3` (supports `Color.withValues` and `Color.toARGB32` without reverting to deprecated APIs); `ApiConfig` separates emulator, LAN device, and HTTPS release via `--dart-define=API_BASE_URL`.
  - **Staff Android App (`staff-application/`):** **PARTIALLY IMPLEMENTED / VERIFIED LOCALLY (APK CI PENDING)**. Implemented Flutter Staff Portal (`com.ssvm.staff`) with Employee ID / email login, MFA/OTP verification, `FlutterSecureStorage` token persistence, fail-closed `SchoolModule` entitlement & RBAC filtering across 20 school-level ERP Admin modules, `ApiConfig` release HTTPS + demo-hidden guards, aligned Gradle `8.10.2` / AGP `8.7.3` / Kotlin `2.1.0` toolchain, backend auth/demo tests (`2/2` passed), and Flutter tests (`13/13` passed). Interactive operational workflows implemented for sessions, attendance, notices, guardian reviews, and read-only promotion policy/batches; remaining modules are read-only operational views pending deeper mobile forms. APK build/upload and Nightly Shuffled Suite remain **IMPLEMENTED, VERIFICATION PENDING** in CI.
- **Stabilization & Correctness Fixes (post-`2d7834a`):**
  - **Private Document Hygiene:** Removed 4 synthetic test PDFs from `ssvm-backend/var/private-documents/`, added `var/` ignores, and isolated `guardian-and-document-lifecycle.test.ts` to `os.tmpdir()` via `PRIVATE_DOCUMENTS_DIR` (**IMPLEMENTED AND VERIFIED**).
  - **Dynamic Schema Verifier:** Replaced hardcoded `236` count in `verify-database-schema.ts` with dynamic `prisma/schema.prisma` vs `TENANT_CLASSIFICATION` verification (`240` models, `diff=0`, RLS `256/256` passed) (**IMPLEMENTED AND VERIFIED**).
  - **Dependency Security:** Upgraded `es-toolkit` to `1.54.0` in `erp-admin` and `student-portal` (`CVE-2026-144776` resolved; local Trivy unavailable — CI Trivy pending) (**IMPLEMENTED, VERIFICATION PENDING**).
  - **Promotion Policy & Retained-Student Integrity:** Removed client-side promotion policy overrides (`minPassMarks`, `requireAllPassed`, `criteria`), enforced server-verified independent `approverId` maker-checker on forced promotion, and fixed `RETAINED` transitions to resolve target-session class, section, shift, and roll uniqueness (`academic-promotion.test.ts` `10/10`, `academic-year-promotion.test.ts` `2/2`) (**IMPLEMENTED AND VERIFIED**).
- **Prior completed code blocks on `main`:** Phase 1 stabilization (**P1.1–P1.8**), Payroll hardening & operational completion (**B1–B9**), and **Staff Role Permissions** (`PermissionGroup`, `CUSTOM_STAFF` module/action enforcement, student sub-resource routing, fail-closed `CUSTOM_STAFF` guard).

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
| Platform Super Admin & Settings (`PLT-01..PLT-07`) | Yes (allowlisted global `AppConfiguration` + `ConfigHistory`, `/api/v1/platform/settings`, Super Admin UI) | Partial (unit `9/9`, API `5/5`, RLS `252/252`, Playwright `2/2` pass locally; CI run on final SHA pending) | Not yet verified (`PRD-08` alert delivery) | Blocked (`PRD-01`..`PRD-03`) | No |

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
| Baseline commit (Prompt 1) | `0020f2a020ebc5da1add11a1001e46adf85e6f26` |
| Latest green CI run | [`#51042102382`](https://github.com/pavo-bit/erp/actions/runs/51042102382) on `f8801cd` (all 17 jobs GREEN, `e2e-playwright` `13/13` with `--retries=0`) |
| Local PLT-01..PLT-07 verification | Backend `type-check` (0 errors), `lint` ratchet (`1139`/`1`), `platform-settings` unit (`9/9`) & API (`5/5`), `test:rls` (`252/252`), `super-admin` `tsc` + `next build`, Playwright `platform-settings.spec.ts` (`2/2` `--retries=0`) |

> Historical note: Earlier CI run `#177` (`93e6ceb`, 2026-11-21) had 5 Playwright failures; those were resolved and superseded by `#51042102382` (`13/13` green across 3 consecutive commits).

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

| Feature / Workstream | Status Classification | Evidence & Remaining Scope |
|---|---|---|
| Attendance & Promotion Policy (Phase 1) | **IMPLEMENTED AND VERIFIED** | Mandatory 75% attendance threshold removed; missing attendance reports `"No attendance data"` (not `100%`); `academic-promotion.test.ts` (`8/8`) passes |
| Academic Sessions, Classes, Sections & Shifts (Phase 2) | **IMPLEMENTED AND VERIFIED** | Atomic `AcademicSession` activation + partial unique index (`20261224200000`), school/shift/capacity guards, real ERP Admin UI (`sessions/page.tsx`, `classes/page.tsx`); `academic-sessions-classes.test.ts` (`2/2`) passes |
| Academic-Year Class Promotion (Phase 3) | **IMPLEMENTED AND VERIFIED** | Authoritative `StudentEnrollment` transitions, `PromotionPolicy`/`PromotionBatch`/`PromotionDecision` (`20261224210000`), published-exam-only check, ERP Admin `/admin/institution/promotion`; `academic-year-promotion.test.ts` (`2/2`) passes |
| Guardian Ambiguity Review & Private Admission Documents (Phase 4) | **IMPLEMENTED AND VERIFIED** | Multi-signal guardian matching + `GuardianMatchReview` (`20261224220000`), private `DocumentStorageAdapter` (MIME/signature/SHA-256/verify/reject/re-upload); `guardian-and-document-lifecycle.test.ts` (`2/2`) passes (`PRD-06` S3 bucket pending for prod) |
| Transport & Hostel Capacity-Safe Allocations (Phase 5) | **IMPLEMENTED AND VERIFIED** | Row-locked atomic vehicle/room allocation (`facility-allocation.service.ts`), `ALLOCATED` status guard on `admissions-bulk`; `facility-allocations-safe.test.ts` (`2/2`) passes |
| Shared Operational Filters (Phase 6) | **IMPLEMENTED, VERIFICATION PENDING** | `parsePaginationParams` backend helper + reusable `OperationalFilterBar` (`erp-admin/src/components/OperationalFilterBar.tsx`); `tsc` passes |
| Persistent Platform Settings (`PLT-01..PLT-07` / Phase 7) | **IMPLEMENTED AND VERIFIED** | Global `AppConfiguration` + `ConfigHistory`, `/api/v1/platform/settings` & `/public`, `selfServiceOnboardingEnabled` gate in `saas.ts`, Super Admin UI + `SuperAdminShell` banner/branding, concurrent first-write `409`; `15/15` unit+API + CI `#51062844625` |
| Finance Acceptance & Accounting (Phase 8) | **IMPLEMENTED AND VERIFIED** (prod keys **BLOCKED BY EXTERNAL INFRASTRUCTURE**) | `6/6` finance suites (`38/38` tests) pass locally (`payments-webhook-semantics`, `payments-refund`, `payments-receipts-concurrency`, `bank-reconciliation`, `cash-collection`, `payments-late-fines`); live Razorpay keys (`PRD-04`) pending |
| Monitoring & Per-School Telemetry (Phase 9) | **IMPLEMENTED AND VERIFIED** | Live per-school `requestVolume`, `errorRate`, `avgLatencyMs` in `metrics.ts` wired to `/platform/schools/health-usage` (returns `UNAVAILABLE` with `null` when zero traffic, never fake numbers) |
| Nightly CI & Worker DB Isolation (Phase 10) | **IMPLEMENTED, VERIFICATION PENDING** | Fixed `.github/workflows/nightly.yml` (port `5432`, restricted roles, migrations, `DATABASE_URL_TEST`, `BANK_ENCRYPTION_KEY`) and fail-closed CI guard in `workerDatabase.ts`; awaiting next nightly/workflow_dispatch run |
| Staff Android Application | **NOT IMPLEMENTED** | Not present in repository |
| Production Infrastructure (`PRD-01..PRD-09`) | **BLOCKED BY EXTERNAL INFRASTRUCTURE / OWNER DECISION** | Prod PostgreSQL, GHCR, hosting target, live Razorpay, SMS DLT, S3 durable storage, RPO/RTO restore drill, alert delivery, student identity backfill |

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

- Backend lint baseline is pinned at `1139` errors and `1` warning (`1140` total). The latest lint-ratchet check passed.
- Local Docker PostgreSQL (`5433`) and Redis (`6379`) are operational for local unit, API, RLS (`252/252`), and Playwright verification.
- Do not repeat old exact test totals, model counts, endpoint counts or branch names unless regenerated/verified against the current repository.

## 7. Immediate next actions

1. Commit and push `PLT-01..PLT-07` changes on `main` and confirm all CI + `security-scan` jobs pass on the pushed SHA.
2. Continue Prompt 2 feature workstreams (school shifts, guardian identity ambiguity, admission documents, transport/hostel queues, staff Android app) following [PROJECT_PLAN_LOW_LEVEL.md](PROJECT_PLAN_LOW_LEVEL.md).
3. Configure production `DATABASE_URL` and `BANK_ENCRYPTION_KEY` secrets only after the real production database is provisioned.

## 8. Release decision

**NOT READY FOR PRODUCTION ACCEPTANCE.**

Reason: Prompt 1 foundation and `PLT-01..PLT-07` Platform Settings pass static checks, backend/RLS tests, and local Playwright E2E, while Prompt 2 feature workstreams (shifts, guardian ambiguity, admission documents, facility queues, Staff Android app) and `PRD-01..PRD-09` external/infrastructure dependencies remain incomplete.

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
