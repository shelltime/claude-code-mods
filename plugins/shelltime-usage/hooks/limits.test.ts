import { expect, test } from 'claude-code/testing'

import type { LimitWindow } from '../types'
import { claudeWindows, liveWindows, runsOutAt, standing, warningsDue, withClaude } from './limits'

const NOW = Date.UTC(2026, 9, 4, 12)
const MINUTE = 60_000
const HOUR = 60 * MINUTE

// A 5-hour window that started `elapsed` ago and is `percent` used.
function fiveHours(percent: number, elapsed: number): LimitWindow {
  return { key: 'five_hour', name: '5-hour', percent, resetsAt: NOW - elapsed + 5 * HOUR, minutes: 300 }
}

test('a window runs out at the rate it was used so far', () => {
  // 60% in 2 hours: the other 40% takes 80 minutes, with 3 hours to go.
  expect(runsOutAt(fiveHours(60, 2 * HOUR), NOW)).toBe(NOW + 80 * MINUTE)
  // 30% in 2 hours lasts.
  expect(runsOutAt(fiveHours(30, 2 * HOUR), NOW)).toBeUndefined()
  // 81% in 4 hours is out 4 minutes early: too close to its reset to say so.
  expect(runsOutAt(fiveHours(81, 4 * HOUR), NOW)).toBeUndefined()
})

test('a window that just started has no pace yet, unless half is gone', () => {
  expect(runsOutAt(fiveHours(20, 20 * MINUTE), NOW)).toBeUndefined()
  expect(runsOutAt(fiveHours(50, 20 * MINUTE), NOW)).toBe(NOW + 20 * MINUTE)
})

test('nothing runs out when unused, already empty, not started or reset since', () => {
  expect(runsOutAt(fiveHours(0, HOUR), NOW)).toBeUndefined()
  expect(runsOutAt(fiveHours(100, HOUR), NOW)).toBeUndefined()
  expect(runsOutAt({ ...fiveHours(60, HOUR), resetsAt: undefined }, NOW)).toBeUndefined()
  expect(runsOutAt(fiveHours(60, 6 * HOUR), NOW)).toBeUndefined()
})

test('a window needs a look when it will not last, and more at 90%', () => {
  expect(standing(fiveHours(30, 2 * HOUR), NOW)).toBe('fine')
  expect(standing(fiveHours(60, 2 * HOUR), NOW)).toBe('watch')
  expect(standing(fiveHours(92, 4.9 * HOUR), NOW)).toBe('critical')
})

test('reads Claude Code’s own limits, leaving out what has no window', () => {
  const resetsAt = new Date(NOW + HOUR).toISOString()
  expect(
    claudeWindows([
      { kind: 'five_hour', percentUsed: 23, resetsAt },
      { kind: 'seven_day', percentUsed: 45 },
      { kind: 'spend_limit', percentUsed: 10, resetsAt },
    ]),
  ).toEqual([{ key: 'five_hour', name: '5-hour', percent: 23, resetsAt: NOW + HOUR, minutes: 300 }])
})

test('this session’s reading takes the place of ShellTime’s copy', () => {
  const codex = { agent: 'codex' as const, windows: [] }
  const old = { agent: 'claude-code' as const, windows: [fiveHours(10, HOUR)] }
  const fresh = [fiveHours(20, HOUR)]
  expect(withClaude([codex, old], fresh)).toEqual([{ agent: 'claude-code', windows: fresh }, codex])
  expect(withClaude([old, codex], [])).toEqual([old, codex])
})

test('a reading whose window has reset is left out, one not started is kept', () => {
  const reset = fiveHours(80, 6 * HOUR)
  const unused = { ...fiveHours(0, 0), resetsAt: undefined }
  expect(liveWindows({ agent: 'antigravity', windows: [reset, unused] }, NOW)).toEqual([unused])
})

test('warns once at half used and once at 90%, only while the window will not last', () => {
  expect(warningsDue([fiveHours(40, HOUR)], {}, NOW)).toEqual([])
  expect(warningsDue([fiveHours(55, 4 * HOUR)], {}, NOW)).toEqual([])

  const [first] = warningsDue([fiveHours(60, 2 * HOUR)], {}, NOW)
  expect(first?.warned.stage).toBe(1)
  expect(first?.text.startsWith('Claude 5-hour limit: 60% used. At this pace it runs out at ')).toBe(true)
  expect(first?.text.includes('1h 40m before it resets')).toBe(true)

  const warned = { five_hour: first!.warned }
  expect(warningsDue([fiveHours(70, 2 * HOUR)], warned, NOW)).toEqual([])
  expect(warningsDue([fiveHours(91, 2 * HOUR)], warned, NOW).map(w => w.warned.stage)).toEqual([2])
})

test('a reset that drifts is still the window warned about, the next window is not', () => {
  const window = fiveHours(60, 2 * HOUR)
  const drifted = { ...window, resetsAt: window.resetsAt! + 10 * MINUTE }
  expect(warningsDue([drifted], { five_hour: { resetsAt: window.resetsAt!, stage: 1 } }, NOW)).toEqual([])
  expect(warningsDue([window], { five_hour: { resetsAt: NOW - HOUR, stage: 2 } }, NOW)).toHaveLength(1)
})
