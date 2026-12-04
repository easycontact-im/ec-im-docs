// vitest 5.1 (https://vitest.dev/config/): the site generator's tests (EA-262). The live group docs-site drives the
// built pages in a browser (ec-im-ui e2e/live).
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['site/**/*.test.ts', 'scripts/**/*.test.mjs'],
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: ['site/**/*.ts'],
      exclude: ['site/**/*.test.ts'],
      reporter: ['text-summary', 'json-summary', 'text'],
      // EA-262 (4 Dec 2026): the measured values rounded down; they only go up. The untested lines are the CLI entry
      // blocks (build, serve), run by the live group docs-site
      thresholds: { lines: 97, statements: 96, functions: 96, branches: 87 },
    },
  },
})
