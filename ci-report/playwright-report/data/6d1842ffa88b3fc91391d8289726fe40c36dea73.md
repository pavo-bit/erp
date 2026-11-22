# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: ui-ux-refinement.spec.ts >> School ERP UI/UX Refinement — Seven-Portal Standardization >> Parent Portal: Multi-child active selector and fee overview
- Location: tests/ui-ux-refinement.spec.ts:279:7

# Error details

```
Error: expect(locator).toBeVisible() failed

Locator: getByText(/Active Child/i)
Expected: visible
Timeout: 15000ms
Error: element(s) not found

Call log:
  - Expect "toBeVisible" with timeout 15000ms
  - waiting for getByText(/Active Child/i)

```

```yaml
- complementary:
  - text: SS
  - heading "SSVM" [level=2]
  - paragraph: Parent Portal
  - navigation:
    - link "Overview":
      - /url: /dashboard
    - link "Attendance":
      - /url: /dashboard/attendance
    - link "Fees & Payments":
      - /url: /dashboard/fees
    - link "Results":
      - /url: /dashboard/results
  - text: P
  - paragraph: Parent One
  - paragraph: parent1@ssvm.edu
  - button "Sign Out"
- main: No child records found.
- alert
```

# Test source

```ts
  187 | 
  188 |     await expect(page.getByText('Student Added Successfully')).toBeVisible({ timeout: 15000 });
  189 | 
  190 |     // Click "Done"
  191 |     await page.getByRole('button', { name: 'Done' }).click();
  192 |     await page.waitForTimeout(1500);
  193 | 
  194 |     await expect(page.getByText('Register New Student')).not.toBeVisible();
  195 |   });
  196 | 
  197 |   // ═════════════════════════════════════════════════════════════════════
  198 |   // 3. Super Admin: Platform Oversight & Governance Navigation
  199 |   // ═════════════════════════════════════════════════════════════════════
  200 |   test('Super Admin: Multi-school network, health, and governance navigation', async ({ page, context }) => {
  201 |     await context.clearCookies();
  202 |     await createAuthenticatedSession(E2E_USERS.superAdmin.email, SUPER_ADMIN_URL, context);
  203 | 
  204 |     await page.goto(`${SUPER_ADMIN_URL}/dashboard`, { timeout: 60000 });
  205 |     await page.waitForTimeout(2000);
  206 | 
  207 |     // Verify Platform Command Center
  208 |     await expect(page.getByText('Global Operations')).toBeVisible();
  209 |     await expect(page.getByText('Active Tenants')).toBeVisible();
  210 | 
  211 |     // Navigate to School Network
  212 |     await page.goto(`${SUPER_ADMIN_URL}/dashboard/schools`, { timeout: 60000 });
  213 |     await page.waitForTimeout(2000);
  214 |     await expect(page.getByRole('heading', { name: 'School Network' })).toBeVisible();
  215 |     await expect(page.getByPlaceholder('Search tenants...')).toBeVisible();
  216 | 
  217 |     // Navigate to Data Governance
  218 |     await page.goto(`${SUPER_ADMIN_URL}/dashboard/governance`, { timeout: 60000 });
  219 |     await page.waitForTimeout(2000);
  220 |     await expect(page.getByRole('heading', { name: 'Enterprise Data Governance' })).toBeVisible();
  221 |   });
  222 | 
  223 |   // ═════════════════════════════════════════════════════════════════════
  224 |   // 4. Teacher Portal: Daily Schedule & Roll Call Matrix
  225 |   // ═════════════════════════════════════════════════════════════════════
  226 |   test('Teacher Portal: Teaching dashboard and daily attendance matrix', async ({ page, context }) => {
  227 |     await context.clearCookies();
  228 |     await createAuthenticatedSession(E2E_USERS.teacher.email, TEACHER_PORTAL_URL, context);
  229 | 
  230 |     await page.goto(`${TEACHER_PORTAL_URL}/portal`, { timeout: 60000 });
  231 |     await page.waitForTimeout(2000);
  232 | 
  233 |     // Verify Teacher Dashboard
  234 |     await expect(page.getByRole('heading', { name: /Welcome/i })).toBeVisible({ timeout: 15000 });
  235 |     await expect(page.getByText(/Mark Daily Attendance/i)).toBeVisible();
  236 | 
  237 |     // Navigate to Daily Attendance Matrix
  238 |     await page.goto(`${TEACHER_PORTAL_URL}/portal/attendance`, { timeout: 60000 });
  239 |     await page.waitForTimeout(2000);
  240 | 
  241 |     await expect(page.getByText('Daily Roll Call & Attendance')).toBeVisible();
  242 |     await expect(page.getByText('Submit Roll Call')).toBeVisible();
  243 |     await expect(page.getByRole('button', { name: 'Mark All Present' })).toBeVisible();
  244 | 
  245 |     // Mark all present and submit roll call
  246 |     await page.getByRole('button', { name: 'Mark All Present' }).click();
  247 |     await page.getByRole('button', { name: 'Submit Roll Call' }).click();
  248 |     await expect(page.getByText('Attendance Submitted Successfully')).toBeVisible({ timeout: 10000 });
  249 |   });
  250 | 
  251 |   // ═════════════════════════════════════════════════════════════════════
  252 |   // 5. Student Portal: Academic Records & Weekly Schedule
  253 |   // ═════════════════════════════════════════════════════════════════════
  254 |   test('Student Portal: Academic dashboard, timetable, and notice board', async ({ page, context }) => {
  255 |     await context.clearCookies();
  256 |     await createAuthenticatedSession(E2E_USERS.student.email, STUDENT_PORTAL_URL, context);
  257 | 
  258 |     await page.goto(`${STUDENT_PORTAL_URL}/dashboard`, { timeout: 60000 });
  259 |     await page.waitForTimeout(2000);
  260 | 
  261 |     // Verify Dashboard Cards
  262 |     await expect(page.getByRole('main').getByText('Attendance')).toBeVisible({ timeout: 15000 });
  263 |     await expect(page.getByText('Pending Assignments')).toBeVisible();
  264 | 
  265 |     // Verify Timetable Page
  266 |     await page.goto(`${STUDENT_PORTAL_URL}/timetable`, { timeout: 60000 });
  267 |     await page.waitForTimeout(2000);
  268 |     await expect(page.getByRole('heading', { name: 'My Timetable' })).toBeVisible({ timeout: 15000 });
  269 | 
  270 |     // Verify Notice Board Page
  271 |     await page.goto(`${STUDENT_PORTAL_URL}/notices`, { timeout: 60000 });
  272 |     await page.waitForTimeout(2000);
  273 |     await expect(page.getByRole('heading', { name: 'Notice Board' })).toBeVisible();
  274 |   });
  275 | 
  276 |   // ═════════════════════════════════════════════════════════════════════
  277 |   // 6. Parent Portal: Multi-Child Switcher & Fee Ledger
  278 |   // ═════════════════════════════════════════════════════════════════════
  279 |   test('Parent Portal: Multi-child active selector and fee overview', async ({ page, context }) => {
  280 |     await context.clearCookies();
  281 |     await createAuthenticatedSession(E2E_USERS.parent.email, PARENT_PORTAL_URL, context);
  282 | 
  283 |     await page.goto(`${PARENT_PORTAL_URL}/dashboard`, { timeout: 60000 });
  284 |     await page.waitForTimeout(2000);
  285 | 
  286 |     // Verify Active Child selector exists in header
> 287 |     await expect(page.getByText(/Active Child/i)).toBeVisible({ timeout: 15000 });
      |                                                   ^ Error: expect(locator).toBeVisible() failed
  288 |     const childSelect = page.locator('select');
  289 |     await expect(childSelect).toBeVisible();
  290 | 
  291 |     // Verify multi-child selector contains linked students and switch active context
  292 |     const options = childSelect.locator('option');
  293 |     await expect(options).toHaveCount(2);
  294 |     const secondChildValue = await options.nth(1).getAttribute('value');
  295 |     if (secondChildValue) {
  296 |       await childSelect.selectOption(secondChildValue);
  297 |       await expect(childSelect).toHaveValue(secondChildValue);
  298 |     }
  299 | 
  300 |     // Navigate to Fees & Invoices
  301 |     await page.goto(`${PARENT_PORTAL_URL}/fees`, { timeout: 60000 });
  302 |     await page.waitForTimeout(2000);
  303 |     await expect(page.getByText(/Fee|Invoice/i)).toBeVisible();
  304 |   });
  305 | 
  306 |   // ═════════════════════════════════════════════════════════════════════
  307 |   // 7. Payment Portal & SaaS Frontend
  308 |   // ═════════════════════════════════════════════════════════════════════
  309 |   test('Payment Portal checkout & SaaS landing registration modal', async ({ page, context }) => {
  310 |     // 7A: SaaS Frontend Landing & Onboarding Modal
  311 |     await page.goto(SAAS_FRONTEND_URL, { timeout: 60000 });
  312 |     await page.waitForTimeout(2000);
  313 | 
  314 |     await expect(page.getByText('Enterprise-Grade Education Platform')).toBeVisible();
  315 |     const requestAccessBtn = page.getByRole('button', { name: /Request Access/i });
  316 |     await expect(requestAccessBtn).toBeVisible();
  317 |     await requestAccessBtn.click();
  318 | 
  319 |     await expect(page.getByText('Join the elite network of institutions')).toBeVisible();
  320 |     await expect(page.getByText('Institution Name')).toBeVisible();
  321 |     await page.getByRole('button', { name: 'Cancel' }).click();
  322 | 
  323 |     // 7B: Payment Portal Checkout
  324 |     await page.goto(`${PAYMENT_PORTAL_URL}/checkout`, { timeout: 60000 });
  325 |     await page.waitForTimeout(2000);
  326 |     // Unauthenticated checkout redirects to login
  327 |     expect(page.url()).toContain('/login');
  328 |     await expect(page.getByRole('button', { name: /Verify & Continue/i })).toBeVisible();
  329 |   });
  330 | });
  331 | 
```