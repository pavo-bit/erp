# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: block-bm-security-and-governance.spec.ts >> Block BM — Security, Module Governance & Audited Support Sessions >> F7: Super Admin enables then disables Hostel for School A, ERP Admin sidebar reflects it, School B unchanged
- Location: tests/block-bm-security-and-governance.spec.ts:284:7

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByRole('button', { name: /^Hostel/i })
Expected: visible
Timeout: 15000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" with timeout 15000ms
  - waiting for getByRole('button', { name: /^Hostel/i })

```

```yaml
- complementary:
  - link "🪷 SSVM ERP ERP Admin":
    - /url: /admin
  - button "Collapse Sidebar"
  - navigation "Main Navigation":
    - link "📊 Dashboard":
      - /url: /admin
    - button "👥 Admissions & Students"
    - button "🎓 Academics"
    - button "📝 Examinations"
    - button "💰 Finance"
    - button "👔 HR & Payroll"
    - button "🛏️ Hostel"
    - button "📢 Communications"
    - button "📈 Reports"
    - button "⚙️ Administration"
  - text: ⚙️ ERP Admin A erpadmin@ssvm.edu
  - button "Sign Out"
- main:
  - text: Operational Quick Access Frequently used school workflows
  - link "Bulk Admission":
    - /url: /admin/admissions/bulk
  - link "Student Directory":
    - /url: /admin/students
  - link "Mark Attendance":
    - /url: /admin/attendance
  - link "Collect Fee":
    - /url: /admin/fees
  - link "Exams & Marks":
    - /url: /admin/exams
  - link "School Notices":
    - /url: /admin/notices
  - link "Timetable":
    - /url: /admin/timetable
  - link "Transport Routes":
    - /url: /admin/transport
  - heading "School Administrative Dashboard" [level=1]
  - paragraph: Welcome back, ERP Admin A. Real-time institutional health and operational metrics.
  - text: "Active Academic Session: 2026-2027 Enrolled Students 0 +0 new admissions this term Teaching Faculty 0 Active faculty members on roll Today's Attendance 0% School-wide daily attendance rate Fee Collections ₹0 Term fee reconciliation ledger"
  - heading "Primary Administrative Actions" [level=2]
  - paragraph: Single-click shortcuts to canonical data creation and bulk import workflows.
  - link "Add Student Open student admission drawer":
    - /url: /admin/students?action=create
  - link "Import Students Roster CSV upload & validation":
    - /url: /admin/students/import
  - link "Add Teacher Appoint faculty member & access":
    - /url: /admin/teachers?action=create
  - link "Import Staff Staff spreadsheet bulk import":
    - /url: /admin/teachers/import
  - heading "Recent Institutional Activity" [level=3]
  - paragraph: Audited timeline of administrative changes, roll calls, and notifications
  - link "View All Alerts →":
    - /url: /admin/notifications
  - text: No recent activities
  - heading "Important Notices" [level=3]
  - link "All":
    - /url: /admin/notifications
  - text: No active announcements posted
  - heading "Upcoming Events" [level=3]
  - link "Calendar":
    - /url: /admin/events
  - text: No upcoming calendar events
- button "Open Global Search (Ctrl + K)": Search ERP Ctrl K
- alert
```

# Test source

```ts
  220 |     };
  221 |     const schoolOnly = await playwrightRequest.newContext({ storageState: schoolOnlyState });
  222 |     const platformApiAsSchool = await schoolOnly.get(
  223 |       `${BACKEND_URL}/api/v1/platform/schools/health-usage`
  224 |     );
  225 |     expect(platformApiAsSchool.status()).toBe(403);
  226 |     expect((await platformApiAsSchool.json()).error).toBe('WRONG_PORTAL');
  227 |   });
  228 | 
  229 |   // ═════════════════════════════════════════════════════════════════════
  230 |   // F6: School ERP Admin cannot open Grafana or platform URLs
  231 |   // ═════════════════════════════════════════════════════════════════════
  232 |   test('F6: School ERP Admin cannot open Grafana or platform URLs', async ({ page, context }) => {
  233 |     // 1. Authenticate ERP Admin with isolated API context + browser cookies
  234 |     const erpApi = await createAuthenticatedSession(E2E_USERS.erpAdmin.email, ERP_ADMIN_URL, context);
  235 | 
  236 |     // 2. Strict API Gateway Guard: Platform Grafana Reverse Proxy -> 403 Forbidden
  237 |     const grafanaRes = await erpApi.get(`${BACKEND_URL}/api/v1/platform/grafana/dashboard`);
  238 |     expect(grafanaRes.status()).toBe(403);
  239 |     const grafanaBody = await grafanaRes.json();
  240 |     expect(grafanaBody.success).toBe(false);
  241 |     expect(grafanaBody.error).toMatch(/Forbidden|WRONG_PORTAL/);
  242 | 
  243 |     // 3. Strict API Gateway Guard: Platform Health/Usage -> 403 Forbidden
  244 |     const healthRes = await erpApi.get(`${BACKEND_URL}/api/v1/platform/schools/health-usage`);
  245 |     expect(healthRes.status()).toBe(403);
  246 | 
  247 |     // 4. Strict API Gateway Guard: Support Sessions Request -> 403 Forbidden
  248 |     const supportReqRes = await erpApi.post(`${BACKEND_URL}/api/v1/platform/support-sessions/request`, {
  249 |       data: {
  250 |         schoolId: SCHOOL_A_ID,
  251 |         reason: 'Unauthorized attempt',
  252 |         durationMinutes: 15,
  253 |         mfaToken: '000000',
  254 |       },
  255 |     });
  256 |     expect(supportReqRes.status()).toBe(403);
  257 | 
  258 |     // 5. Browser UI Test on ERP Admin Portal: Analytics Page
  259 |     await page.goto(`${ERP_ADMIN_URL}/admin/analytics`, { timeout: 60000 });
  260 |     await page.waitForTimeout(2000);
  261 | 
  262 |     // ERP Admin analytics are limited to school business data, not platform observability.
  263 |     await expect(page.getByText('Student Enrolments by Academic Session')).toBeVisible();
  264 |     await expect(page.getByText('Payments Received & Refunds')).toBeVisible();
  265 | 
  266 |     // Grafana and platform telemetry must never be embedded in the school portal.
  267 |     const grafanaIframes = await page.locator('iframe[src*="grafana"], iframe[src*="3004"]').count();
  268 |     expect(grafanaIframes).toBe(0);
  269 |     await expect(page.getByText(/Grafana/i)).toHaveCount(0);
  270 | 
  271 |     // 6. Direct Browser Navigation to Super Admin Platform Dashboard is Denied
  272 |     await page.goto(`${SUPER_ADMIN_URL}/dashboard`, { timeout: 60000 });
  273 |     await page.waitForTimeout(2000);
  274 |     const isLoginOrDenied =
  275 |       page.url().includes('/login') ||
  276 |       (await page.getByText(/unauthorized|forbidden|sign in/i).count()) > 0;
  277 |     expect(isLoginOrDenied).toBeTruthy();
  278 |   });
  279 | 
  280 |   // ═════════════════════════════════════════════════════════════════════
  281 |   // F7: Super Admin enables then disables Hostel for School A,
  282 |   // ERP Admin sidebar reflects it, School B unchanged
  283 |   // ═════════════════════════════════════════════════════════════════════
  284 |   test('F7: Super Admin enables then disables Hostel for School A, ERP Admin sidebar reflects it, School B unchanged', async ({ page, context }) => {
  285 |     // 1. Authenticate Super Admin with dedicated isolated API context
  286 |     const superApi = await createAuthenticatedSession(E2E_USERS.superAdmin.email, SUPER_ADMIN_URL);
  287 | 
  288 |     // 2. Initial Setup: Ensure Hostel is disabled for both School A and School B
  289 |     await superApi.patch(`${BACKEND_URL}/api/v1/schools/${SCHOOL_A_ID}/modules/HOSTEL`, {
  290 |       data: { enabled: false },
  291 |     });
  292 |     await superApi.patch(`${BACKEND_URL}/api/v1/schools/${SCHOOL_B_ID}/modules/HOSTEL`, {
  293 |       data: { enabled: false },
  294 |     });
  295 | 
  296 |     // 3. Authenticate School A ERP Admin in browser context
  297 |     await context.clearCookies();
  298 |     await createAuthenticatedSession(E2E_USERS.erpAdmin.email, ERP_ADMIN_URL, context);
  299 | 
  300 |     await page.goto(`${ERP_ADMIN_URL}/admin`, { timeout: 60000 });
  301 |     await page.waitForTimeout(2000);
  302 | 
  303 |     // Verify Hostel Management link is NOT present initially
  304 |     const initialHostelCount = await page.locator('a[href="/admin/hostel"]').count();
  305 |     expect(initialHostelCount).toBe(0);
  306 | 
  307 |     // 4. Super Admin ENABLES Hostel for School A
  308 |     const enableRes = await superApi.patch(`${BACKEND_URL}/api/v1/schools/${SCHOOL_A_ID}/modules/HOSTEL`, {
  309 |       data: { enabled: true },
  310 |     });
  311 |     expect(enableRes.status()).toBe(200);
  312 | 
  313 |     // 5. School A ERP Admin page reloads: Hostel Management is now rendered
  314 |     await page.reload();
  315 |     await page.waitForTimeout(2500);
  316 | 
  317 |     // The Hostel group only renders when at least one of its
  318 |     // module-gated children is entitled; expand it to reach Hostel Management.
  319 |     const hostelGroup = page.getByRole('button', { name: /^Hostel/i });
> 320 |     await expect(hostelGroup).toBeVisible({ timeout: 15000 });
      |                               ^ Error: expect(locator).toBeVisible() failed
  321 |     await hostelGroup.click();
  322 |     await expect(page.locator('a[href="/admin/hostel"]')).toBeVisible({ timeout: 10000 });
  323 | 
  324 |     // 6. Verify School B is UNCHANGED: Hostel remains disabled
  325 |     const schoolBModulesRes = await superApi.get(`${BACKEND_URL}/api/v1/schools/${SCHOOL_B_ID}/modules`);
  326 |     expect(schoolBModulesRes.status()).toBe(200);
  327 |     const schoolBModules = await schoolBModulesRes.json();
  328 |     const hostelOnB = (schoolBModules.data?.modules || []).find(
  329 |       (m: ModuleStatusItem) => (m.module?.code || m.code) === 'HOSTEL'
  330 |     );
  331 |     expect(hostelOnB?.isEnabled).toBe(false);
  332 | 
  333 |     // 7. Super Admin DISABLES Hostel for School A
  334 |     const disableRes = await superApi.patch(`${BACKEND_URL}/api/v1/schools/${SCHOOL_A_ID}/modules/HOSTEL`, {
  335 |       data: { enabled: false },
  336 |     });
  337 |     expect(disableRes.status()).toBe(200);
  338 | 
  339 |     // 8. School A ERP Admin page reloads: Hostel Management is GONE
  340 |     await page.reload();
  341 |     await page.waitForTimeout(2500);
  342 |     if (await hostelGroup.isVisible()) {
  343 |       await hostelGroup.click().catch(() => { });
  344 |       await page.waitForTimeout(500);
  345 |     }
  346 |     await expect(page.locator('a[href="/admin/hostel"]')).toHaveCount(0);
  347 |   });
  348 | 
  349 |   // ═════════════════════════════════════════════════════════════════════
  350 |   // F8: Support session start, banner visible in ERP Admin,
  351 |   // revoke, banner gone, audit entry exists
  352 |   // ═════════════════════════════════════════════════════════════════════
  353 |   test('F8: Support session start, banner visible in ERP Admin, revoke, banner gone, audit entry exists', async ({ page, context }) => {
  354 |     // 1. Authenticate Super Admin with dedicated isolated API context
  355 |     const superApi = await createAuthenticatedSession(E2E_USERS.superAdmin.email, SUPER_ADMIN_URL);
  356 | 
  357 |     // 2. Authenticate School A ERP Admin in browser context
  358 |     await context.clearCookies();
  359 |     await createAuthenticatedSession(E2E_USERS.erpAdmin.email, ERP_ADMIN_URL, context);
  360 | 
  361 |     await page.goto(`${ERP_ADMIN_URL}/admin`, { timeout: 60000 });
  362 |     await page.waitForTimeout(1500);
  363 | 
  364 |     // Initially NO support banner visible
  365 |     await expect(page.getByText('READ-ONLY PLATFORM ACCESS')).not.toBeVisible();
  366 | 
  367 |     // 3. Super Admin starts a support session for School A with a genuine TOTP code
  368 |     const totpSecret = process.env.E2E_TOTP_SECRET || 'JBSWY3DPEHPK3PXP';
  369 |     const realTotpCode = generateTOTP(totpSecret);
  370 | 
  371 |     // Assert that the seeded superadmin has valid MFA credentials
  372 |     const meRes = await superApi.get(`${BACKEND_URL}/api/v1/auth/me`);
  373 |     expect(meRes.status()).toBe(200);
  374 | 
  375 |     const sessionReason = `E2E Diagnostic Audit ${Date.now()}`;
  376 |     const startSessionRes = await superApi.post(`${BACKEND_URL}/api/v1/platform/support-sessions/request`, {
  377 |       data: {
  378 |         schoolId: SCHOOL_A_ID,
  379 |         reason: sessionReason,
  380 |         durationMinutes: 15,
  381 |         mfaCode: realTotpCode,
  382 |         mfaToken: realTotpCode,
  383 |       },
  384 |     });
  385 |     expect(startSessionRes.status()).toBe(201);
  386 |     const sessionData = await startSessionRes.json();
  387 |     expect(sessionData.success).toBe(true);
  388 |     const sessionId = sessionData.data.sessionId;
  389 |     expect(sessionId).toBeTruthy();
  390 | 
  391 |     // 4. ERP Admin sees the Support Session Banner
  392 |     await page.reload();
  393 |     await page.waitForTimeout(2000);
  394 | 
  395 |     await expect(page.getByText('READ-ONLY PLATFORM ACCESS')).toBeVisible({ timeout: 10000 });
  396 |     await expect(page.getByText(sessionReason)).toBeVisible();
  397 |     await expect(page.getByText(E2E_USERS.superAdmin.email)).toBeVisible();
  398 | 
  399 |     // 5. Super Admin revokes the support session
  400 |     const revokeRes = await superApi.post(`${BACKEND_URL}/api/v1/platform/support-sessions/${sessionId}/revoke`);
  401 |     expect(revokeRes.status()).toBe(200);
  402 |     const revokeData = await revokeRes.json();
  403 |     expect(revokeData.success).toBe(true);
  404 |     expect(revokeData.data.session.status).toBe('REVOKED');
  405 | 
  406 |     // 6. ERP Admin page refreshes: Banner is GONE
  407 |     await page.reload();
  408 |     await page.waitForTimeout(2000);
  409 |     await expect(page.getByText('READ-ONLY PLATFORM ACCESS')).not.toBeVisible();
  410 | 
  411 |     // 7. Audit log verification: Super Admin queries security audit logs
  412 |     let auditRes = await superApi.get(`${BACKEND_URL}/api/v1/admin/audit`);
  413 |     if (auditRes.status() !== 200) {
  414 |       auditRes = await superApi.get(`${BACKEND_URL}/api/v1/saas/security/audit-logs`);
  415 |     }
  416 |     expect(auditRes.status()).toBe(200);
  417 |     const auditData = await auditRes.json();
  418 |     expect(auditData.success).toBe(true);
  419 |     const logs = (auditData.data || []) as AuditLogRecord[];
  420 | 
```