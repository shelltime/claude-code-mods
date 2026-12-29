// The two queries behind the pane, built and parsed here; register.tsx sends
// them over $.http.fetch. Both only read.
import type {
  AgentLimits,
  DayCost,
  LimitWindow,
  ModelCost,
  ProjectUsage,
  RangeKey,
  RangeUsage,
  Usage,
} from '../types'
import { AGENTS } from './agents'
import type { ShellTimeConfig } from './config'
import { FIVE_HOURS, SEVEN_DAYS, windowName } from './limits'
import { projectName } from './repository'
import type { ProjectEdge } from './repository'

export const USER_AGENT = 'shelltimeClaudeCodeMod@0.1.4' // x-release-please-version

// The token `shelltime init` saves in a cloud environment whose proxy signs the
// requests itself (shelltime/cli model.ProxyInjectedToken).
export const PROXY_INJECTED_TOKEN = 'proxy-injected'

export type ApiRequest = {
  url: string
  init: { method: string; headers: Record<string, string>; body: string }
}

export type ApiResponse = { ok: boolean; status: number; text: string }

// The server turned the token down: signed out, or without the permission.
export class RefusedError extends Error {}

const USAGE_FIELDS = 'totalCostUsd totalTokens totalSessions totalSessionSeconds'

export const OVERVIEW_QUERY = `query claudeCodeUsagePane($filter: AICodeAnalyticsFilter!, $projects: OffsetPagination!) {
	fetchUser {
		login
		aiCodeOtel {
			analytics(filter: $filter) {
				${USAGE_FIELDS}
				topModels { model totalCost }
				dailyAnalytics { date costUsd }
			}
			projects(pagination: $projects) { edges { id repository pwd } }
			anthropicBlockUsage { fiveHourUtilization fiveHourResetsAt sevenDayUtilization sevenDayResetsAt }
			codexBlockUsage { windows { limitId limitName usagePercentage resetsAt windowDurationMinutes } }
			cursorBlockUsage { windows { limitId limitName usagePercentage resetsAt windowDurationMinutes } }
			antigravityBlockUsage { windows { limitId groupName usagePercentage resetsAt windowDurationMinutes } }
		}
	}
}`

export const PROJECT_QUERY = `query claudeCodeUsageProject($id: String!, $filter: AICodeAnalyticsFilter!) {
	fetchUser {
		aiCodeOtel {
			project(id: $id) { analytics(filter: $filter) { ${USAGE_FIELDS} } }
		}
	}
}`

// The most projects a free account may list at once.
const PROJECT_LIMIT = 50

export const RANGE_DAYS: Record<RangeKey, number> = { today: 1, '7d': 7, '30d': 30 }

function graphql(config: ShellTimeConfig, query: string, variables: unknown): ApiRequest {
  return {
    url: `${config.apiEndpoint}/api/v2/graphql`,
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'User-Agent': USER_AGENT,
        ...(config.token === PROXY_INJECTED_TOKEN ? {} : { Authorization: `CLI ${config.token}` }),
      },
      body: JSON.stringify({ query, variables }),
    },
  }
}

const pad = (n: number) => String(n).padStart(2, '0')

// The local days of a range, oldest first, today last.
export function rangeDays(range: RangeKey, now: number): string[] {
  const today = new Date(now)
  return Array.from({ length: RANGE_DAYS[range] }, (_, i) => {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (RANGE_DAYS[range] - 1 - i))
    return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`
  })
}

// Whole local days, ending now, with days counted in this computer's zone.
function filterOf(range: RangeKey, now: number, timezone: string | undefined) {
  const today = new Date(now)
  const since = new Date(today.getFullYear(), today.getMonth(), today.getDate() - (RANGE_DAYS[range] - 1))
  return {
    since: since.toISOString(),
    until: today.toISOString(),
    ...(timezone === undefined ? {} : { timezone }),
  }
}

export function overviewRequest(
  config: ShellTimeConfig,
  range: RangeKey,
  now: number,
  timezone?: string,
): ApiRequest {
  return graphql(config, OVERVIEW_QUERY, {
    filter: filterOf(range, now, timezone),
    projects: { limit: PROJECT_LIMIT, offset: 0 },
  })
}

export function projectRequest(
  config: ShellTimeConfig,
  id: string,
  range: RangeKey,
  now: number,
  timezone?: string,
): ApiRequest {
  return graphql(config, PROJECT_QUERY, { id, filter: filterOf(range, now, timezone) })
}

type GraphqlError = { message?: string; extensions?: { message?: string } }

// The server answers a refusal with its HTTP status and a body that says why,
// as GraphQL errors or as `{ code, error }`.
function reasonOf(text: string): string {
  try {
    const body = JSON.parse(text) as { error?: unknown; errors?: GraphqlError[] }
    if (typeof body.error === 'string') return body.error
    const [first] = body.errors ?? []
    return first?.extensions?.message ?? first?.message?.replace(/^\[\d+\]: /, '') ?? ''
  } catch {
    return ''
  }
}

function graphqlData<T>(res: ApiResponse): T {
  const reason = reasonOf(res.text)
  if (res.status === 401 || res.status === 403) throw new RefusedError(reason)
  if (!res.ok) throw new Error(reason === '' ? `HTTP ${res.status}` : reason)
  if (reason !== '') throw new Error(reason)
  const { data } = JSON.parse(res.text) as { data?: T | null }
  if (data === undefined || data === null) throw new Error('no data')
  return data
}

type AnalyticsJson = {
  totalCostUsd: number
  totalTokens: number
  totalSessions: number
  totalSessionSeconds: number
}

function usageOf(a: AnalyticsJson): Usage {
  return {
    costUsd: a.totalCostUsd,
    tokens: a.totalTokens,
    sessions: a.totalSessions,
    seconds: a.totalSessionSeconds,
  }
}

type WindowJson = {
  limitId: string
  limitName?: string
  groupName?: string
  usagePercentage: number
  resetsAt: string | null
  windowDurationMinutes: number
}

type OverviewJson = {
  fetchUser: {
    login: string
    aiCodeOtel: {
      analytics: AnalyticsJson & {
        topModels: { model: string; totalCost: number }[]
        dailyAnalytics: { date: string; costUsd: number }[]
      }
      projects: { edges: ProjectEdge[] }
      anthropicBlockUsage: {
        fiveHourUtilization: number
        fiveHourResetsAt: string | null
        sevenDayUtilization: number
        sevenDayResetsAt: string | null
      } | null
      codexBlockUsage: { windows: WindowJson[] } | null
      cursorBlockUsage: { windows: WindowJson[] } | null
      antigravityBlockUsage: { windows: WindowJson[] } | null
    }
  }
}

function windowOf(json: WindowJson): LimitWindow {
  const length = windowName(json.windowDurationMinutes)
  return {
    key: json.limitId,
    name: length,
    // What tells windows of one length apart: Grok Build's models, Antigravity's groups.
    group: json.groupName || json.limitName || undefined,
    percent: json.usagePercentage,
    resetsAt: json.resetsAt === null ? undefined : Date.parse(json.resetsAt),
    minutes: json.windowDurationMinutes,
  }
}

function limitsOf(otel: OverviewJson['fetchUser']['aiCodeOtel']): AgentLimits[] {
  const claude = otel.anthropicBlockUsage
  // A Claude window without a reset time has no reading, whatever it says.
  const claudeWindow = (key: string, minutes: number, percent: number, resetsAt: string | null): LimitWindow[] =>
    resetsAt === null ? [] : [{ key, name: windowName(minutes), percent, resetsAt: Date.parse(resetsAt), minutes }]
  const windows: Record<(typeof AGENTS)[number]['key'], LimitWindow[]> = {
    'claude-code':
      claude === null
        ? []
        : [
            ...claudeWindow('five_hour', FIVE_HOURS, claude.fiveHourUtilization, claude.fiveHourResetsAt),
            ...claudeWindow('seven_day', SEVEN_DAYS, claude.sevenDayUtilization, claude.sevenDayResetsAt),
          ],
    codex: (otel.codexBlockUsage?.windows ?? []).map(windowOf),
    'grok-build': (otel.cursorBlockUsage?.windows ?? []).map(windowOf),
    antigravity: (otel.antigravityBlockUsage?.windows ?? []).map(windowOf),
  }
  return AGENTS.map(({ key }) => ({ agent: key, windows: windows[key] })).filter(limit => limit.windows.length > 0)
}

export type Overview = { login: string; usage: RangeUsage; projects: ProjectEdge[]; limits: AgentLimits[] }

export function parseOverview(res: ApiResponse, range: RangeKey, now: number): Overview {
  const { login, aiCodeOtel } = graphqlData<OverviewJson>(res).fetchUser
  const { analytics } = aiCodeOtel
  // A bucket's date is the local day, at midnight UTC.
  const costs = new Map(analytics.dailyAnalytics.map(day => [day.date.slice(0, 10), day.costUsd]))
  const days: DayCost[] = rangeDays(range, now).map(day => ({ day, costUsd: costs.get(day) ?? 0 }))
  const models: ModelCost[] = analytics.topModels
    .map(({ model, totalCost }) => ({ model, costUsd: totalCost }))
    .filter(model => model.costUsd >= 0.005)
    .sort((a, b) => b.costUsd - a.costUsd)
  return {
    login,
    usage: { range, total: usageOf(analytics), days, models },
    projects: aiCodeOtel.projects.edges,
    limits: limitsOf(aiCodeOtel),
  }
}

type ProjectJson = { fetchUser: { aiCodeOtel: { project: { analytics: AnalyticsJson } | null } } }

export function parseProject(
  res: ApiResponse,
  edge: ProjectEdge,
  range: RangeKey,
  profileUrl: string,
): ProjectUsage | null {
  const { project } = graphqlData<ProjectJson>(res).fetchUser.aiCodeOtel
  if (project === null) return null
  return {
    range,
    name: projectName(edge),
    url: `${profileUrl}/coding-agent/projects/${encodeURIComponent(edge.id)}`,
    usage: usageOf(project.analytics),
  }
}
