import type { NextConfig } from 'next'

const config: NextConfig = {
  devIndicators: false,
  agentRules: false,
  experimental: { agentUpgrade: false },
  turbopack: { root: process.cwd() },
  outputFileTracingRoot: process.cwd(),
  outputFileTracingIncludes: {
    '/api/run': ['./scripts/*.mjs', './worker/*.json', './fixtures/demo.json', './fixtures/tickets.html'],
  },
}

export default config
