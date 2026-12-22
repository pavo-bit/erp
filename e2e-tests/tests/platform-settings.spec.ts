import { test, expect, request as playwrightRequest, BrowserContext } from '@playwright/test';
import process from 'node:process';
import crypto from 'node:crypto';
import { E2E_PASSWORD, E2E_USERS } from '../fixtures/seed';

const BACKEND_URL = process.env.BACKEND_URL || 'http://127.0.0.1:5000';
const SUPER_ADMIN_URL = process.env.SUPER_ADMIN_URL || 'http://localhost:3001';

function base32Decode(base32: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  const output: number[] = [];
  for (let i = 0; i < base32.length; i++) {
    const idx = alphabet.indexOf(base32[i].toUpperCase());
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

function generateTOTP(secret: string, timeStep = 30): string {
  const counter = Math.floor(Date.now() / 1000 / timeStep);
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const key = base32Decode(secret);
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0xf;
  const code = (hmac.readUInt32BE(offset) & 0x7fffffff) % 1000000;
  return code.toString().padStart(6, '0');
}

async function createAuthenticatedSession(
  email: string,
  portal: 'super-admin' | 'erp-admin',
  browserContext?: BrowserContext
) {
  const apiContext = await playwrightRequest.newContext();
  const loginRes = await apiContext.post(`${BACKEND_URL}/api/v1/auth/login`, {
    data: { email, password: E2E_PASSWORD, portal },
  });
  expect(loginRes.status(), await loginRes.text()).toBe(200);

  const loginBody = await loginRes.json().catch(() => ({}));
  let headers = (loginRes.headersArray ? loginRes.headersArray() : []) as Array<{ name: string; value: string }>;

  if (loginBody?.data?.requires2FA && loginBody?.data?.pendingToken) {
    const totpSecret = process.env.E2E_TOTP_SECRET;
    if (!totpSecret) {
      throw new Error('E2E_TOTP_SECRET environment variable is required for 2FA verification.');
    }
    const code = generateTOTP(totpSecret);
    const verifyRes = await apiContext.post(`${BACKEND_URL}/api/v1/2fa/validate`, {
      data: { pendingToken: loginBody.data.pendingToken, token: code },
    });
    expect(verifyRes.status(), await verifyRes.text()).toBe(200);
    const verifyHeaders = (verifyRes.headersArray ? verifyRes.headersArray() : []) as Array<{
      name: string;
      value: string;
    }>;
    headers = [...headers, ...verifyHeaders];
  }

  const parsedCookies: Array<{
    name: string;
    value: string;
    domain: string;
    path: string;
    httpOnly: boolean;
    secure: boolean;
    sameSite: 'Lax' | 'Strict' | 'None';
  }> = [];

  for (const h of headers) {
    if (h.name.toLowerCase() === 'set-cookie') {
      const parts = h.value.split(';');
      const [nameVal] = parts;
      const eqIdx = nameVal.indexOf('=');
      if (eqIdx > 0) {
        const name = nameVal.substring(0, eqIdx).trim();
        const value = nameVal.substring(eqIdx + 1).trim();
        if (value === '') continue;
        parsedCookies.push({
          name,
          value,
          domain: 'localhost',
          path: '/',
          httpOnly: h.value.toLowerCase().includes('httponly'),
          secure: false,
          sameSite: 'Lax',
        });
      }
    }
  }

  if (browserContext && parsedCookies.length > 0) {
    await browserContext.addCookies(parsedCookies);
  }

  return apiContext;
}

test.describe('PLT-07: Persistent Super Admin Platform Settings', () => {
  test('Super Admin loads, updates, validates, persists across reload, and resets platform settings', async ({
    browser,
  }) => {
    const context = await browser.newContext();
    const api = await createAuthenticatedSession(E2E_USERS.superAdmin.email, 'super-admin', context);
    const page = await context.newPage();

    try {
      await page.goto(`${SUPER_ADMIN_URL}/dashboard/settings`, { waitUntil: 'domcontentloaded' });

      await expect(page.getByRole('heading', { name: /Platform Configuration/i })).toBeVisible({ timeout: 15000 });
      await expect(page.getByRole('heading', { name: /Platform branding/i })).toBeVisible();
      await expect(page.getByRole('heading', { name: /Global feature controls/i })).toBeVisible();
      await expect(page.getByRole('heading', { name: /Platform security configuration/i })).toBeVisible();

      const displayNameInput = page.locator('[id="setting-platform.branding.displayName"]');
      const primaryColorInput = page.locator('[id="setting-platform.branding.primaryColor"]');
      const retentionInput = page.locator('[id="setting-platform.features.defaultAuditRetentionDays"]');
      const reasonInput = page.locator('#settings-change-reason');

      await expect(displayNameInput).toBeVisible();

      // 1. Validation failure on invalid hex color (submit with step-up MFA if prompted)
      await primaryColorInput.fill('not-a-hex');
      await page.getByRole('button', { name: /Save changes/i }).click();
      await expect(page.getByRole('alert')).toBeVisible({ timeout: 10000 });

      const mfaInput = page.locator('#settings-mfa-code');
      if (await mfaInput.isVisible()) {
        const totpSecret = process.env.E2E_TOTP_SECRET;
        if (!totpSecret) {
          throw new Error('E2E_TOTP_SECRET is required when step-up MFA is prompted.');
        }
        await mfaInput.fill(generateTOTP(totpSecret));
        await page.getByRole('button', { name: /Save changes/i }).click();
        await expect(page.getByRole('alert')).toBeVisible({ timeout: 10000 });
      }

      // 2. Valid update + persistence across reload
      const targetName = `SSVM Platform E2E ${Date.now()}`;
      await primaryColorInput.fill('#1B5E20');
      await displayNameInput.fill(targetName);
      await retentionInput.fill('540');
      await reasonInput.fill('Playwright PLT-07 verification');
      if (await mfaInput.isVisible()) {
        await mfaInput.fill(generateTOTP(process.env.E2E_TOTP_SECRET!));
      }
      await page.getByRole('button', { name: /Save changes/i }).click();

      await expect(page.getByRole('status')).toContainText(/Saved/i, { timeout: 10000 });

      await page.reload({ waitUntil: 'domcontentloaded' });
      await expect(page.locator('[id="setting-platform.branding.displayName"]')).toHaveValue(targetName, {
        timeout: 15000,
      });
      await expect(page.locator('[id="setting-platform.branding.primaryColor"]')).toHaveValue('#1B5E20');
      await expect(page.locator('[id="setting-platform.features.defaultAuditRetentionDays"]')).toHaveValue('540');

      // 3. Reset to defaults
      await page.getByRole('button', { name: /Reset to defaults/i }).click();
      await Promise.race([
        page.getByRole('status').waitFor({ state: 'visible', timeout: 10000 }),
        mfaInput.waitFor({ state: 'visible', timeout: 10000 }),
      ]);
      if (await mfaInput.isVisible()) {
        await mfaInput.fill(generateTOTP(process.env.E2E_TOTP_SECRET!));
        await page.getByRole('button', { name: /Reset to defaults/i }).click();
      }
      await expect(page.getByRole('status')).toContainText(/Reset|Saved/i, { timeout: 10000 });
      await expect(page.locator('[id="setting-platform.branding.displayName"]')).toHaveValue('SSVM ERP', {
        timeout: 10000,
      });
    } finally {
      await api.dispose();
      await context.close();
    }
  });

  test('Non-Super Admin (ERP_ADMIN) cannot read or modify platform settings', async ({ browser }) => {
    const context = await browser.newContext();
    const api = await createAuthenticatedSession(E2E_USERS.erpAdmin.email, 'erp-admin', context);

    try {
      const getRes = await api.get(`${BACKEND_URL}/api/v1/platform/settings`);
      expect(getRes.status()).toBe(403);

      const putRes = await api.put(`${BACKEND_URL}/api/v1/platform/settings`, {
        data: {
          expectedVersion: 1,
          settings: { 'platform.branding.displayName': 'Unauthorized' },
        },
      });
      expect(putRes.status()).toBe(403);
    } finally {
      await api.dispose();
      await context.close();
    }
  });
});
