// Made-up sessions, one per state the row can be in.
import type { LastSession } from '../../plugins/shelltime-last-session/types'

export const NOW = new Date(2026, 11, 29, 14, 0).getTime()

const full: LastSession = {
  agent: 'Claude Code',
  endedAt: NOW - 2 * 3_600_000,
  place: 'studio',
  costUsd: 4.2,
  title: 'Rate limit the upload endpoint',
  text: 'Added a per-account limit to uploads, with a retry hint in the 429 answer. The load test still fails above 200 requests a second.',
  pullRequests: [{ number: 418, url: 'https://github.com/acme/app/pull/418' }],
  url: 'https://shelltime.xyz/users/ada/coding-agent/session/1',
}

export const VIEWS = {
  full,
  cloud: { ...full, agent: 'Codex', place: 'the cloud', endedAt: NOW - 27 * 3_600_000, pullRequests: [] },
  // The session ended moments ago; its summary comes half a minute later.
  noSummary: { ...full, endedAt: NOW - 30_000, title: undefined, text: undefined },
  manyPullRequests: {
    ...full,
    pullRequests: [421, 420, 419, 418].map(number => ({ number, url: `https://github.com/acme/app/pull/${number}` })),
  },
} satisfies Record<string, LastSession>

export type ViewName = keyof typeof VIEWS
