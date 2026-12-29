import type { LastSession } from '../types'

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

// "just now", "12m ago", "3h ago", "yesterday", "5 days ago", "3 weeks ago".
export function ago(then: number, now: number): string {
  const ms = now - then
  if (ms < 2 * MINUTE) return 'just now'
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)}m ago`
  const midnight = new Date(now).setHours(0, 0, 0, 0)
  if (then >= midnight || ms < 6 * HOUR) return `${Math.floor(ms / HOUR)}h ago`
  // Days as a person counts them, by midnights.
  const days = Math.max(1, Math.round((midnight - new Date(then).setHours(0, 0, 0, 0)) / DAY))
  if (days === 1) return 'yesterday'
  return days < 14 ? `${days} days ago` : `${Math.floor(days / 7)} weeks ago`
}

const money = (usd: number) => `$${usd.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`

// "Last session here · 2h ago on macbook · Codex · $4.20"
export function factsLine(last: LastSession, now: number): string {
  const { place, agent, costUsd } = last
  const when = ago(last.endedAt, now)
  return [
    'Last session here',
    place === undefined ? when : `${when} ${place === 'the cloud' ? 'in' : 'on'} ${place}`,
    agent,
    ...(costUsd >= 0.005 ? [money(costUsd)] : []),
  ].join(' · ')
}
