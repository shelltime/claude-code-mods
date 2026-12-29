// Which limits last until they reset, and when to say that one won't.
import type { AgentLimits, LimitWindow } from '../types'
import { span, when } from './format'

const MINUTE_MS = 60_000

export const FIVE_HOURS = 300
export const SEVEN_DAYS = 10_080

// A pace says little in the first tenth of a window, unless half is gone.
const MIN_ELAPSED = 0.1
// Running out just before the reset is not worth a word: 15 minutes of a
// 5-hour window, 8 hours of a 7-day one.
const MIN_LEAD = 0.05

export const WARN_PERCENT = 50
export const LOW_PERCENT = 90

// When the window is empty at the rate used so far, if that comes before its
// reset; undefined when it lasts, or when there is nothing to tell it from.
export function runsOutAt(window: LimitWindow, now: number): number | undefined {
  const { percent, resetsAt, minutes } = window
  if (resetsAt === undefined || minutes <= 0 || percent <= 0 || percent >= 100) return undefined
  const length = minutes * MINUTE_MS
  const elapsed = now - (resetsAt - length)
  if (resetsAt <= now || elapsed <= 0) return undefined
  if (elapsed < length * MIN_ELAPSED && percent < WARN_PERCENT) return undefined
  const at = now + ((100 - percent) / percent) * elapsed
  return resetsAt - at >= length * MIN_LEAD ? at : undefined
}

export type Standing = 'fine' | 'watch' | 'critical'

export function standing(window: LimitWindow, now: number): Standing {
  if (window.percent >= LOW_PERCENT) return 'critical'
  return runsOutAt(window, now) === undefined ? 'fine' : 'watch'
}

// "5-hour", "7-day", "30-day": a window by its length.
export function windowName(minutes: number): string {
  if (minutes <= 0) return 'Limit'
  if (minutes < 60) return `${minutes}-min`
  return minutes < 1440 ? `${Math.round(minutes / 60)}-hour` : `${Math.round(minutes / 1440)}-day`
}

type SessionLimit = { kind: string; percentUsed: number; resetsAt?: string }

// What Claude Code itself was last told, fresher than ShellTime's copy. A
// gateway's spend limit has no known length, so it is left out.
export function claudeWindows(limits: readonly SessionLimit[]): LimitWindow[] {
  return limits.flatMap(limit => {
    const minutes = limit.kind === 'five_hour' ? FIVE_HOURS : limit.kind === 'seven_day' ? SEVEN_DAYS : 0
    const resetsAt = limit.resetsAt === undefined ? Number.NaN : Date.parse(limit.resetsAt)
    if (minutes === 0 || Number.isNaN(resetsAt)) return []
    return [{ key: limit.kind, name: windowName(minutes), percent: limit.percentUsed, resetsAt, minutes }]
  })
}

// This session's own reading of Claude's windows over ShellTime's.
export function withClaude(limits: readonly AgentLimits[], windows: readonly LimitWindow[]): AgentLimits[] {
  if (windows.length === 0) return [...limits]
  const others = limits.filter(limit => limit.agent !== 'claude-code')
  return [{ agent: 'claude-code', windows: [...windows] }, ...others]
}

// A reading whose window has reset since says nothing about the new one.
export function liveWindows(limits: AgentLimits, now: number): LimitWindow[] {
  return limits.windows.filter(window => window.resetsAt === undefined || window.resetsAt > now)
}

// What was warned about: the window (by its reset) and how far it had got.
export type Warned = Record<string, { resetsAt: number; stage: 1 | 2 }>

export type Warning = { key: string; text: string; warned: { resetsAt: number; stage: 1 | 2 } }

// The warnings due now: once at half used and once at 90%, each only while the
// window will not last. The reset Claude reports for the 7-day window drifts,
// so a window counts as the one warned about until that one's reset has passed.
export function warningsDue(windows: readonly LimitWindow[], warned: Warned, now: number): Warning[] {
  return windows.flatMap(window => {
    const at = runsOutAt(window, now)
    if (at === undefined || window.resetsAt === undefined || window.percent < WARN_PERCENT) return []
    const stage = window.percent >= LOW_PERCENT ? 2 : 1
    const before = warned[window.key]
    const isSame = before !== undefined && now < before.resetsAt
    if (isSame && before.stage >= stage) return []
    const early = span(window.resetsAt - at)
    return [
      {
        key: window.key,
        text: `Claude ${window.name} limit: ${Math.round(window.percent)}% used. At this pace it runs out at ${when(at, now)}, ${early} before it resets. /shelltime shows every limit.`,
        warned: { resetsAt: isSame ? before.resetsAt : window.resetsAt, stage },
      },
    ]
  })
}
