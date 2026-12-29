import { expect, test } from 'claude-code/testing'

import { ago, factsLine } from './format'

const NOW = new Date(2026, 9, 14, 9).getTime()
const HOUR = 3_600_000

test('says how long ago the way a person would', () => {
  const said = (hours: number) => ago(NOW - hours * HOUR, NOW)
  expect(said(0.01)).toBe('just now')
  expect(said(-1)).toBe('just now')
  expect(said(0.5)).toBe('30m ago')
  expect(said(3)).toBe('3h ago')
  expect(said(12)).toBe('yesterday')
  expect(said(24 * 5)).toBe('5 days ago')
  expect(said(24 * 21)).toBe('3 weeks ago')
})

test('leaves out what is not known', () => {
  const last = { agent: 'Codex', endedAt: NOW - 3 * HOUR, costUsd: 0, pullRequests: [], url: 'https://x.test' }
  expect(factsLine(last, NOW)).toBe('Last session here · 3h ago · Codex')
  expect(factsLine({ ...last, place: 'the cloud', costUsd: 1234.5 }, NOW)).toBe(
    'Last session here · 3h ago in the cloud · Codex · $1,234.50',
  )
})
