import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { alias: { '@': new URL('./src', import.meta.url).pathname } },
  test: {
    include: ['tests/{unit,integration}/**/*.test.ts'],
    fileParallelism: false, // tes integrasi berbagi satu database
    testTimeout: 20_000, hookTimeout: 60_000,
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'mysql://pustaka:pustaka@127.0.0.1:3317/pustaka_test' },
  },
})
