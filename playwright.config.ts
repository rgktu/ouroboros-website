import { defineConfig } from '@playwright/test';
import dotenv from 'dotenv';
dotenv.config({ quiet: true });
if (!process.env.TEST_DATABASE_URL || !new URL(process.env.TEST_DATABASE_URL).pathname.endsWith('_test')) throw new Error('A separate TEST_DATABASE_URL ending in _test is required.');
export default defineConfig({
  testDir: './tests/e2e', fullyParallel: false, workers: 1, timeout: 45000,
  globalSetup: './tests/e2e/setup.ts',
  use: { baseURL: 'http://localhost:3101', viewport: { width: 1440, height: 1000 }, trace: 'retain-on-failure', screenshot: 'only-on-failure', launchOptions: process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {} },
  webServer: { command: 'node server/dist/server/src/index.js', url: 'http://localhost:3101/api/health', reuseExistingServer: false, timeout: 60000, env: { ...process.env as Record<string, string>, DATABASE_URL: process.env.TEST_DATABASE_URL, NODE_ENV: 'test', PORT: '3101', CLIENT_URL: 'http://localhost:3101', UPLOAD_DIR: '.runtime/e2e-uploads' } },
});
