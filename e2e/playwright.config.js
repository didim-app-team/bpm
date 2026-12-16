import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? 'http://localhost:8787';
/** Playwright -c e2e/… 기본 cwd는 e2e/; wrangler는 repo root .dev.vars만 로드 */
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export default defineConfig({
  testDir: '.',
  testMatch: /.*\.spec\.js/,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  outputDir: 'test-results',
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    ...devices['Desktop Chrome'],
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: process.env.PLAYWRIGHT_BASE_URL
    ? undefined
    : {
        // --config 필수: 상위 sw-factory .wrangler/deploy 리다이렉트 방지
        // cwd=repo root: shell이 쓰는 .dev.vars를 wrangler가 읽도록 (e2e/에만 생기면 DEV_SHOW_CODE 미적용)
        cwd: repoRoot,
        command:
          "test -f .dev.vars || printf 'DEV_SHOW_CODE=1\\nADMIN_EMAILS=admin@didim.com\\n' > .dev.vars; npm run db:init:local && npm run dev -- --port 8787 --ip 127.0.0.1",
        url: baseURL,
        reuseExistingServer: !process.env.CI,
        timeout: 180_000,
      },
});
