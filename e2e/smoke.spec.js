import { test, expect } from '@playwright/test';

/** 재요청 1분 제한을 피하려고 실행마다 새 주소 사용 (@didim.com). */
const e2eEmail = () => `e2e.${Date.now()}@didim.com`;

async function loginWithDevCode(page, email) {
  await page.goto('/');
  await expect(page.locator('#auth')).toHaveClass(/on/);
  await page.locator('#em').fill(email);
  await page.locator('#f1 button[type="submit"]').click();
  await expect(page.locator('#amsg')).toContainText(/개발 모드 코드/);
  const msg = await page.locator('#amsg').innerText();
  const m = msg.match(/(\d{6})/);
  expect(m, `devCode in: ${msg}`).toBeTruthy();
  await page.locator('#cd').fill(m[1]);
  await page.locator('#f2 button[type="submit"]').click();
  await expect(page.locator('#auth')).not.toHaveClass(/on/);
}

test.describe('local smoke (DEV_SHOW_CODE)', () => {
  test('login code flow then board smoke', async ({ page }) => {
    const email = e2eEmail();
    await loginWithDevCode(page, email);

    await expect(page.getByRole('heading', { name: /수주\s*·\s*수행 프로세스 트래커/ })).toBeVisible();
    await expect(page.locator('#me')).toContainText(email);
    await expect(page.getByRole('heading', { name: '전체 프로젝트 현황' })).toBeVisible();
    await expect(page.locator('#stats .stat')).toHaveCount(6);
    await expect(page.locator('#cols .col')).toHaveCount(6);
    await expect(page.getByRole('heading', { name: /내 할 일/ })).toBeVisible();
  });

  test('API config is reachable without auth', async ({ request }) => {
    const res = await request.get('/api/config');
    expect(res.ok()).toBeTruthy();
    const body = await res.json();
    expect(body.domain).toBe('didim.com');
    expect(Array.isArray(body.roles)).toBeTruthy();
    expect(body.process).toBeTruthy();
  });
});
