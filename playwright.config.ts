import { defineConfig, devices } from '@playwright/test';

const DEFAULT_PORT = 5174;
const rawPort = process.env.PW_PORT?.trim();
const PORT = rawPort ? Number(rawPort) : DEFAULT_PORT;
if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error(`Invalid PW_PORT value: "${process.env.PW_PORT}". Expected an integer between 1 and 65535.`);
}
const BASE_URL = `http://localhost:${PORT}/pomodoro/`;

export default defineConfig({
  testDir: './tests',
  testMatch: /.*\.spec\.js/,
  timeout: 30000,
  expect: {
    timeout: 5000,
  },
  fullyParallel: false,
  retries: 0,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: BASE_URL,
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    // --strictPort: fail immediately instead of silently moving to another port
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: !process.env.CI,
    timeout: 30000,
  },
});
