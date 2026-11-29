import { defineConfig, devices } from '@playwright/test';

// E2E with @playwright/test (D38). The full S1 flow against the API and carteira_test is the R1 (D40).
const MOBILE = /\.mobile\.spec\.ts$/;

export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 2 : 0,
  // Retries only record a trace (on-first-retry); a test that passes on retry still fails the CI job.
  failOnFlakyTests: !!process.env['CI'],
  reporter: process.env['CI'] ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4200',
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] }, testIgnore: MOBILE },
    // Handoff U5 below 768 px: the mobile frames are 390 px wide. A screen enters with a file of its own ending in
    // .mobile.spec.ts. No @rate-limit test goes in those files, so `npm run e2e:rate-limit` spends the 5 logins once.
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } },
      testMatch: MOBILE,
    },
  ],
  webServer: {
    command: 'npm start',
    url: 'http://localhost:4200',
    reuseExistingServer: !process.env['CI'],
    timeout: 120_000,
  },
});
