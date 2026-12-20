import { defineConfig } from '@playwright/test';

const port = Number(process.env.E2E_PORT || 4186);
export default defineConfig({
  testDir: 'tests/walk',
  timeout: 60000,
  workers: 1,
  reporter: 'list',
  use: { baseURL: 'http://localhost:' + port, reducedMotion: 'reduce', screenshot: 'only-on-failure' },
  projects: [
    { name: 'chromium', use: { browserName: 'chromium' } },
    { name: 'firefox', use: { browserName: 'firefox' } },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
  webServer: { command: 'node scripts/serve.mjs ' + port, port, reuseExistingServer: false },
});
