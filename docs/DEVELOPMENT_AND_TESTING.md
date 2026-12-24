# SSVM ERP — Development & Testing Specification

**Canonical document:** `docs/DEVELOPMENT_AND_TESTING.md`

---

## 1. Local Development Environment

### 1.1 Prerequisites
- **Node.js:** v18.18.0 or later (v20+ LTS recommended)
- **Docker & Docker Compose:** Docker Engine v24+ with Compose V2
- **Operating System:** Windows, Linux, or macOS

### 1.2 Local Infrastructure Initialization
Start PostgreSQL 16, Redis 7, and PgBouncer:
```bash
docker compose up -d ssvm-database ssvm-redis ssvm-pgbouncer
```

Verify service ports:
- **PostgreSQL 16:** `localhost:5433` (Database: `ssvm_platform`, User: `postgres`)
- **Redis 7:** `localhost:6379`
- **PgBouncer:** `localhost:6432`

### 1.3 Database Setup & Migrations
```bash
# 1. Install backend dependencies
npm --prefix ssvm-backend install

# 2. Deploy schema migrations
npx --prefix ssvm-backend prisma migrate deploy

# 3. Seed baseline database (school, admin accounts, chart of accounts)
npx --prefix ssvm-backend prisma db seed
```

---

## 2. TypeScript Compilation Verification

All TypeScript configurations must pass with zero errors:

```bash
# 1. Backend REST API
npm --prefix ssvm-backend run type-check

# 2. Root and Scripts Configs
node ./ssvm-backend/node_modules/typescript/bin/tsc -p tsconfig.json --noEmit
node ./ssvm-backend/node_modules/typescript/bin/tsc -p scripts/tsconfig.json --noEmit

# 3. Seven Next.js Frontend Portals
npx --prefix erp-admin tsc --noEmit
npx --prefix super-admin tsc --noEmit
npx --prefix teacher-portal tsc --noEmit
npx --prefix student-portal tsc --noEmit
npx --prefix parent-portal tsc --noEmit
npx --prefix payment-portal tsc --noEmit
npx --prefix saas-frontend tsc --noEmit
```

---

## 3. Test Runner & Verification Suites

The repository contains **59 test files** totaling **618 automated tests**, all executing against live PostgreSQL 16 and Redis 7 instances:

### 3.1 PostgreSQL Row-Level Security Suites (5 files, 217 tests)
Executed with thread-pool database isolation:
```bash
npm --prefix ssvm-backend run test:rls
```
- `src/tests/db/tenant-wrapper.test.ts` (9 tests): Transparent tenant filtering and soft-delete queries.
- `src/tests/db/tenant-rls.test.ts` (185 tests): Fail-closed RLS on all 185 tenant tables using unprivileged role `ssvm_app`.
- `src/tests/db/role-privileges.test.ts` (19 tests): Database role privilege audits (`rolsuper=false`, `rolbypassrls=false`).
- `src/tests/db/ledger-integrity.test.ts` (3 tests): Strict double-entry balance invariant ($\sum \text{Dr} \equiv \sum \text{Cr}$).
- `src/tests/db/receipt-uniqueness-precheck.test.ts` (1 test): Sequence counter row-locking and duplicate prevention.

### 3.2 Standard Vitest Regression Suites (54 files, 401 tests)
```bash
npm --prefix ssvm-backend test
```
- **API Suites (`src/tests/api/`):** Academic promotions, timetable collisions, fee collections, Razorpay webhooks, library copies, transport telemetry, SHFI incident persistence, and payroll acceptance suites (`payroll-assignment-security.test.ts`, `payroll-assignment-approval.test.ts`, `payroll-lifecycle.test.ts`, `payroll-ledger-integrity.test.ts`, `payroll-payslip-isolation.test.ts`, `payroll-bulk-catalogue.test.ts`, `payroll-export.test.ts`, `payroll-staff-attendance.test.ts`, `payroll-governance.test.ts`, `payroll-scheduled-activation.test.ts`).
- **Security Suites (`src/tests/security/`):** Route boundaries, CSRF token validation, cross-origin refresh protection, role scoping, and tenant isolation.
- **Unit Suites (`src/tests/unit/`):** Gradebook GPA, fine calculation, money invariants, circuit breakers, RBAC permissions, bank encryption (`bank-crypto.test.ts`), PDFKit payslips (`payslip-pdf.service.test.ts`), and payroll calculator/Decimal/classification (`payroll-calculator.test.ts`, `payroll-money.test.ts`, `payroll-wage-classification.test.ts`).
- **PostgreSQL RLS Suites (`src/tests/db/`):** Tenant isolation (`tenant-rls.test.ts`), payroll restricted-role RLS (`payroll-rls.test.ts`), role privileges, ledger integrity, and receipt uniqueness.
- **Architecture & System Suites (`src/tests/` - 6 files):** Session management, full-text search RLS, health checks, and thread messaging.

---

## 4. Test Database Safety & Isolation

1. **Dedicated Test Databases:** Tests connect to `ssvm_test` and automatically allocate parallel worker databases (`ssvm_test_worker_<N>`) using template databases.
2. **Fail-Closed Runtime Role:** Tests execute under the non-superuser application role `ssvm_app` to ensure real RLS policy enforcement.
3. **Data Teardown:** Test fixtures run in isolated transactions or execute automated cleanup in `afterEach` / `afterAll` hooks.
4. **Private Document Test Storage:** Document lifecycle tests use an isolated temporary directory via `PRIVATE_DOCUMENTS_DIR` (`os.tmpdir()`) and clean it up in `afterAll`; `ssvm-backend/var/` is gitignored so test runs never create tracked artifacts.

## Hosted CI and evidence rules

The GitHub Actions workflow provisions disposable PostgreSQL and Redis service containers for database-dependent jobs. Local Docker Desktop is not required for those hosted checks, though local database tests still require reachable services.

The CI workflow includes backend test shards and shuffled execution, restricted-role PostgreSQL migration/RLS checks, backend lint/type-check, security scanning, seven portal type-check/build jobs and a Playwright Chromium E2E job.

- A successful build is not a substitute for executed tests.
- A skipped, queued or blocked job is not a pass.
- Record the exact commit SHA and workflow run when reporting verification.
- Do not copy historical test totals into a current report.
- Keep demo seeding and ephemeral CI signing keys isolated from production.
- Generate E2E fixture IDs from the current test database; do not hardcode generated school/user/session IDs.

---

## 5. Staff Android Application (`staff-application/`)

The Flutter Staff Android application (`com.ssvm.staff`) connects directly to the SSVM ERP backend (`/api/v1`) and enforces school-level RBAC and `SchoolModule` entitlements.

### 5.1 Local Demo Account Setup (Non-Production Only)
Demo seeding refuses to run when `NODE_ENV=production` or `ENABLE_DEMO_ACCOUNTS` is not `"true"`. Production startup (`validateProductionSecrets`) also fails if `ENABLE_DEMO_ACCOUNTS=true` or `ALLOW_DEMO_SEED=true`.

```bash
# Enable demo seeding locally (never set in production)
$env:ENABLE_DEMO_ACCOUNTS = "true"
npm --prefix ssvm-backend run db:seed:demo-staff
```

Demo credentials (visible in non-production builds when `SHOW_DEMO_CREDENTIALS` is not `false`):
- **Staff ID:** `SSVM-DEMO-STAFF-001`
- **Password:** `SSVM@Demo2026!`
- **School:** `SSVM Demo School` (`ERP_ADMIN`, all 11 school modules enabled)

### 5.2 Flutter Verification & APK Build
```bash
# Resolve dependencies, analyze, and run unit/widget tests
cd staff-application
flutter pub get
flutter analyze --no-pub --no-fatal-infos
flutter test --no-pub

# Debug APK (Android Emulator -> host backend on :5000)
flutter build apk --debug --no-pub --dart-define=API_BASE_URL=http://10.0.2.2:5000/api/v1

# Release APK (hides demo credentials)
flutter build apk --release --no-pub --dart-define=API_BASE_URL=https://api.yourdomain.com/api/v1 --dart-define=SHOW_DEMO_CREDENTIALS=false
```

---

Current implementation state and commit-specific verification are maintained in [PROJECT_STATUS.md](PROJECT_STATUS.md).