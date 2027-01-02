import { defineConfig } from '@playwright/test'

// Data uji dibuat ulang di database terpisah; login lokal hanya ada di `next dev`.
const url = process.env.TEST_DATABASE_URL ?? 'mysql://pustaka:pustaka@127.0.0.1:3317/pustaka_test'
process.env.DATABASE_URL = url
export default defineConfig({
  testDir: 'tests/e2e', workers: 1, timeout: 45_000, expect: { timeout: 10_000 },
  use: { baseURL: 'http://localhost:3211', channel: process.env.PW_CHANNEL ?? 'chrome', viewport: { width: 1360, height: 900 }, trace: 'retain-on-failure' },
  webServer: { command: 'next dev -p 3211', url: 'http://localhost:3211/healthz', timeout: 60_000, env: { DATABASE_URL: url, DEV_LOGIN: '1', AUTH_URL: 'http://localhost:3211', AUTH_SECRET: 'hanya-untuk-uji-lokal-0123456789abcdef', NEXT_DIST_DIR: '.next-e2e' } },
})
