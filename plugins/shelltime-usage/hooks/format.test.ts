import { expect, test } from 'claude-code/testing'

import { clock, compact, dayLabel, modelName, money, span, when } from './format'

test('writes money, counts and spans short', () => {
  expect([0, 1.234, 999.5, 12_345.6].map(money)).toEqual(['$0.00', '$1.23', '$999.50', '$12,346'])
  expect([0, 999, 1200, 84_000, 999_950, 312_400_000, 2.5e9].map(compact)).toEqual([
    '0',
    '999',
    '1.2K',
    '84K',
    '1M',
    '312M',
    '2.5B',
  ])
  expect([0, 9, 60, 130, 1440, 8700].map(minutes => span(minutes * 60_000))).toEqual([
    '1m',
    '9m',
    '1h',
    '2h 10m',
    '1d',
    '6d 1h',
  ])
})

test('names a moment by how far off it is', () => {
  const now = new Date(2026, 9, 4, 9, 5).getTime()
  expect(clock(now)).toBe('09:05')
  expect(when(new Date(2026, 9, 4, 14, 20).getTime(), now)).toBe('14:20')
  expect(when(new Date(2026, 9, 6, 14, 20).getTime(), now)).toBe('Tue 14:20')
  expect(when(new Date(2026, 9, 24, 14, 20).getTime(), now)).toBe('Oct 24')
  expect(dayLabel('2026-12-09')).toBe('Dec 9')
})

test('shortens Claude model ids and leaves the others alone', () => {
  expect(['claude-opus-5-5', 'claude-sonnet-5', 'claude-haiku-4-5-20251001', 'gpt-5.5-codex'].map(modelName)).toEqual([
    'Opus 5.5',
    'Sonnet 5',
    'Haiku 4.5',
    'gpt-5.5-codex',
  ])
})
