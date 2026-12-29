export type RangeKey = 'today' | '7d' | '30d'

export type AgentKey = 'claude-code' | 'codex' | 'grok-build' | 'antigravity'

export type Usage = { costUsd: number; tokens: number; sessions: number; seconds: number }

export type DayCost = { day: string; costUsd: number }

export type ModelCost = { model: string; costUsd: number }

// What a range came to, over every agent and machine of the account.
export type RangeUsage = {
  range: RangeKey
  total: Usage
  days: DayCost[]
  models: ModelCost[]
}

// This folder's project in the same range; `null` when ShellTime has no
// sessions of it yet.
export type ProjectUsage = { range: RangeKey; name: string; url: string; usage: Usage }

// One rate-limit window. Times are Unix milliseconds; no `resetsAt` is a window
// that has not started.
export type LimitWindow = {
  key: string
  name: string
  group?: string
  percent: number
  resetsAt?: number
  minutes: number
}

export type AgentLimits = { agent: AgentKey; windows: LimitWindow[] }

export type UsageView = {
  isOpen: boolean
  range: RangeKey
  isLoading: boolean
  // Why there is nothing from ShellTime, in words.
  problem?: 'signedOut' | 'refused' | 'unreachable'
  detail?: string
  usage?: RangeUsage
  project?: ProjectUsage | null
  limits: AgentLimits[]
  sessionCostUsd: number
  login: string
  webEndpoint: string
  loadedAt?: number
}

declare module 'claude-code' {
  interface PluginState {
    'shelltime-usage': { view: Shaped<UsageView> }
  }
}
