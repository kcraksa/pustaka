import type { NextConfig } from 'next'

export default {
  output: 'standalone',
  distDir: process.env.NEXT_DIST_DIR || '.next', // e2e memakai folder sendiri supaya bisa jalan bersama `pnpm dev`
  outputFileTracingExcludes: { '/**': ['.data/**'] },
  poweredByHeader: false,
  allowedDevOrigins: ['127.0.0.1', '*.ngrok-free.dev'],
  headers: async () => [
    {
      source: '/:path*',
      headers: [
        { key: 'X-Frame-Options', value: 'DENY' },
        { key: 'X-Content-Type-Options', value: 'nosniff' },
        { key: 'Referrer-Policy', value: 'same-origin' },
      ],
    },
  ],
} satisfies NextConfig
