import { rangeDays } from '../../plugins/shelltime-usage/hooks/api'
import type { AgentLimits, RangeKey, RangeUsage, UsageView } from '../../plugins/shelltime-usage/types'

export const NOW = new Date(2026, 11, 29, 14, 3).getTime()
const HOUR = 3_600_000

const WEEK = [12.4, 31.2, 8.1, 0, 27.6, 44.9, 18.3]

function usage(range: RangeKey): RangeUsage {
  const days = rangeDays(range, NOW).map((day, i, all) => ({ day, costUsd: WEEK[(i + 7 * 9 - all.length) % 7] ?? 0 }))
  const cost = days.reduce((sum, day) => sum + day.costUsd, 0)
  return {
    range,
    total: { costUsd: cost, tokens: cost * 2.1e6, sessions: Math.round(cost / 4), seconds: cost * 620 },
    days,
    models: [
      { model: 'claude-opus-5-5', costUsd: cost * 0.7 },
      { model: 'gpt-5.5-codex', costUsd: cost * 0.17 },
      { model: 'grok-build-1', costUsd: cost * 0.08 },
      { model: 'claude-haiku-4-5', costUsd: cost * 0.05 },
    ],
  }
}

const FIVE_HOURS = 300
const WEEK_MINUTES = 10_080

const CLAUDE: AgentLimits = {
  agent: 'claude-code',
  windows: [
    { key: 'five_hour', name: '5-hour', percent: 34, resetsAt: NOW + 2.2 * HOUR, minutes: FIVE_HOURS },
    { key: 'seven_day', name: '7-day', percent: 38, resetsAt: NOW + 80 * HOUR, minutes: WEEK_MINUTES },
  ],
}

const LIMITS: AgentLimits[] = [
  CLAUDE,
  {
    agent: 'codex',
    windows: [{ key: 'week', name: '7-day', percent: 24, resetsAt: NOW + 100 * HOUR, minutes: WEEK_MINUTES }],
  },
  {
    agent: 'grok-build',
    windows: [{ key: 'all', name: '7-day', group: 'Overall', percent: 12, resetsAt: NOW + 60 * HOUR, minutes: WEEK_MINUTES }],
  },
  {
    agent: 'antigravity',
    windows: [
      { key: 'g5', name: '5-hour', group: 'Gemini Models', percent: 0, minutes: FIVE_HOURS },
      { key: 'gw', name: '7-day', group: 'Gemini Models', percent: 41, resetsAt: NOW + 90 * HOUR, minutes: WEEK_MINUTES },
      { key: 'cw', name: '7-day', group: 'Claude and GPT models', percent: 8, resetsAt: NOW + 90 * HOUR, minutes: WEEK_MINUTES },
    ],
  },
]

const base: UsageView = {
  isOpen: true,
  range: '7d',
  isLoading: false,
  usage: usage('7d'),
  project: {
    range: '7d',
    name: 'acme/app',
    url: 'https://shelltime.xyz/users/ada/coding-agent/projects/YWNtZQ%3D%3D',
    usage: { costUsd: 31.2, tokens: 9e6, sessions: 12, seconds: 7200 },
  },
  limits: LIMITS,
  sessionCostUsd: 1.23,
  login: 'ada',
  webEndpoint: 'https://shelltime.xyz',
  loadedAt: NOW,
}

export const VIEWS = {
  week: base,
  today: { ...base, range: 'today', usage: usage('today'), project: { ...base.project!, range: 'today' } },
  month: { ...base, range: '30d', usage: usage('30d'), project: { ...base.project!, range: '30d' } },
  // Claude's 5-hour window is used up well before it resets, its week nearly.
  runningOut: {
    ...base,
    limits: [
      {
        agent: 'claude-code',
        windows: [
          { key: 'five_hour', name: '5-hour', percent: 62, resetsAt: NOW + 2.9 * HOUR, minutes: FIVE_HOURS },
          { key: 'seven_day', name: '7-day', percent: 93, resetsAt: NOW + 30 * HOUR, minutes: WEEK_MINUTES },
        ],
      },
      ...LIMITS.slice(1),
    ],
  },
  // 30 days asked for: the week's numbers stay, dimmed, until they are there.
  loading: { ...base, range: '30d', isLoading: true },
  first: { ...base, usage: undefined, project: undefined, limits: [CLAUDE], loadedAt: undefined, isLoading: true },
  newProject: { ...base, project: null },
  signedOut: {
    ...base,
    problem: 'signedOut',
    usage: undefined,
    project: undefined,
    limits: [CLAUDE],
    login: '',
    webEndpoint: '',
    loadedAt: undefined,
  },
  unreachable: {
    ...base,
    problem: 'unreachable',
    detail: 'HTTP 502',
    usage: undefined,
    project: undefined,
    limits: [CLAUDE],
  },
} satisfies Record<string, UsageView>

export type ViewName = keyof typeof VIEWS
