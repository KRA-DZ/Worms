import { defineConfig, devices } from '@playwright/test';

const defaultUrl = 'http://127.0.0.1:4173';
const externalUrl = process.env.GAME_TEST_URL;
const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.ts',
  timeout: 35_000,
  expect: { timeout: 10_000 },
  reporter: 'line',
  workers: 2,
  use: {
    baseURL: externalUrl ?? defaultUrl,
    launchOptions: { executablePath },
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 960 } } },
    { name: 'touch', use: { ...devices['Pixel 7'] } },
  ],
  webServer: externalUrl ? undefined : {
    command: 'npm run preview -- --port 4173 --strictPort',
    url: defaultUrl,
    reuseExistingServer: !process.env.CI,
  },
});
