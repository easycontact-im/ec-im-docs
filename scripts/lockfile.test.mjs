/**
 * package-lock.json keeps every platform's native binding of vitest's bundler (EA-262, 4 Dec 2026). npm's optional
 * dependency bug (https://github.com/npm/cli/issues/4828) dropped them all on an `npm uninstall`, and the tests then
 * fail to start on every machine. Fix: remove node_modules and package-lock.json, run npm install.
 */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const lock = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'))

describe('package-lock.json', () => {
  it.each(['linux-x64-gnu', 'linux-x64-musl', 'win32-x64-msvc', 'darwin-arm64'])('has the %s binding', (platform) => {
    expect(lock.packages[`node_modules/@rolldown/binding-${platform}`], 'npm install again from scratch').toBeDefined()
  })
})
