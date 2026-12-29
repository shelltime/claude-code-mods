// The two queries behind the row, built and parsed here; register.tsx sends
// them over $.http.fetch. Both only read.
import type { LastSession } from '../types'
import type { ShellTimeConfig } from './config'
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

export const PROJECTS_QUERY = `query claudeCodeLastSessionProjects($projects: OffsetPagination!) {
	fetchUser {
		login
		aiCodeOtel { projects(pagination: $projects) { edges { id repository pwd } } }
	}
}`

export const SESSIONS_QUERY = `query claudeCodeLastSession($filter: AICodeSessionFilter!, $orderBy: AICodeSessionOrderBy!, $pagination: OffsetPagination!) {
	fetchUser {
		aiCodeOtel {
			sessionSearch(filter: $filter, orderBy: $orderBy, pagination: $pagination) {
				edges {
					sessionId clientType machineName isCloud endTime totalCost
					summary { title description }
					pullRequests { url number }
				}
			}
		}
	}
}`

// The most projects a free account may list at once.
const PROJECT_LIMIT = 50
// A few, since the newest may be this session, or one that did nothing.
const SESSION_LIMIT = 5
// What was left longer ago than this is no longer where you left off.
const MAX_AGE_MS = 30 * 86_400_000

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

export function projectsRequest(config: ShellTimeConfig): ApiRequest {
  return graphql(config, PROJECTS_QUERY, { projects: { limit: PROJECT_LIMIT, offset: 0 } })
}

// No `since`: the server then starts at what a free account may read, and
// refuses one that reaches further back.
export function sessionsRequest(config: ShellTimeConfig, projectId: string): ApiRequest {
  return graphql(config, SESSIONS_QUERY, {
    filter: { projectId },
    orderBy: { field: 'START_TIME', direction: 'DESC' },
    pagination: { limit: SESSION_LIMIT, offset: 0 },
  })
}

type GraphqlError = { message?: string }

function graphqlData<T>(res: ApiResponse): T {
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const { data, errors } = JSON.parse(res.text) as { data?: T | null; errors?: GraphqlError[] }
  if (errors !== undefined && errors.length > 0) throw new Error(errors[0]?.message ?? 'GraphQL error')
  if (data === undefined || data === null) throw new Error('no data')
  return data
}

type ProjectsJson = { fetchUser: { login: string; aiCodeOtel: { projects: { edges: ProjectEdge[] } } } }

export function parseProjects(res: ApiResponse): { login: string; projects: ProjectEdge[] } {
  const { login, aiCodeOtel } = graphqlData<ProjectsJson>(res).fetchUser
  return { login, projects: aiCodeOtel.projects.edges }
}

type SessionJson = {
  sessionId: string
  clientType: string
  machineName: string | null
  isCloud: boolean
  endTime: string
  totalCost: number
  summary: { title: string | null; description: string | null } | null
  pullRequests: { url: string; number: number }[]
}

type SessionsJson = { fetchUser: { aiCodeOtel: { sessionSearch: { edges: SessionJson[] } } } }

// `cursor` is what ShellTime calls Grok Build, its name before.
const AGENTS: Record<string, string> = {
  claude_code: 'Claude Code',
  codex: 'Codex',
  cursor: 'Grok Build',
  antigravity: 'Antigravity',
}

const words = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim() || undefined

// The newest session that is not this one and left something to show.
export function parseLastSession(
  res: ApiResponse,
  { sessionId, now, profileUrl }: { sessionId: string; now: number; profileUrl: string },
): LastSession | null {
  const { edges } = graphqlData<SessionsJson>(res).fetchUser.aiCodeOtel.sessionSearch
  const session = edges.find(
    edge =>
      edge.sessionId !== sessionId &&
      (words(edge.summary?.title) !== undefined || edge.pullRequests.length > 0 || edge.totalCost >= 0.005),
  )
  if (session === undefined) return null
  const endedAt = Date.parse(session.endTime)
  if (!(now - endedAt <= MAX_AGE_MS)) return null
  return {
    agent: AGENTS[session.clientType] ?? session.clientType,
    endedAt,
    place: session.isCloud ? 'the cloud' : words(session.machineName),
    costUsd: session.totalCost,
    title: words(session.summary?.title),
    text: words(session.summary?.description),
    pullRequests: session.pullRequests
      .filter(({ url }) => url.startsWith('https://'))
      .map(({ url, number }) => ({ url, number }))
      .reverse(),
    url: `${profileUrl}/coding-agent/session/${encodeURIComponent(session.sessionId)}`,
  }
}
