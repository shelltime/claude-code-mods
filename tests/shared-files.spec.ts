/// <reference types="vite/client" />
// An installed plugin can't import from outside its folder, so the mods carry
// their own copies of what they share. This keeps the copies the same.
import { expect, test } from 'vitest'

const COPIES = {
  'config.ts': import.meta.glob<string>('../plugins/*/hooks/config.ts', { query: '?raw', import: 'default', eager: true }),
  'repository.ts': import.meta.glob<string>('../plugins/*/hooks/repository.ts', { query: '?raw', import: 'default', eager: true }),
}

for (const [file, copies] of Object.entries(COPIES)) {
  test(`${file} is one file in every mod`, () => {
    const sources = Object.values(copies)
    expect(sources.length).toBeGreaterThan(1)
    expect(new Set(sources).size).toBe(1)
  })
}
