import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { RangeKey, UsageView } from '../types'
import { RefusedError, overviewRequest, parseOverview, parseProject, projectRequest } from './api'
import type { ApiRequest, ApiResponse, Overview } from './api'
import { BASE_FILES, LOCAL_FILES, formatOf, mergeConfig, parseShellTimeConfig, resolveConfig } from './config'
import type { ShellTimeConfig } from './config'
import { claudeWindows, warningsDue, withClaude } from './limits'
import type { Warned } from './limits'
import { findProject, pickRemote, repositoryKey } from './repository'
import { UsagePane } from './ui/pane'

const PANE = 'shelltime-usage'
const COMMAND = 'shelltime'

const EMPTY_VIEW: UsageView = {
  isOpen: false,
  range: '7d',
  isLoading: false,
  limits: [],
  sessionCostUsd: 0,
  login: '',
  webEndpoint: '',
}

const view = atom({ plugin: 'shelltime-usage', key: 'view' } as const, EMPTY_VIEW, { shape: 'view-1' })

// An open pane follows the conversation, asking ShellTime at most this often.
const REFRESH_MS = 60_000
// How long the project's last numbers stand in while it can't be loaded.
const PROJECT_KEPT_MS = 5 * 60_000
const WARNING_MS = 15_000

// The module's own bookkeeping; a reload starts it over, the view stays.
let loads = 0
let lastLoadAt = Number.NEGATIVE_INFINITY
let projectLoaded = { place: '', at: Number.NEGATIVE_INFINITY }
let refreshTimer: Timer | undefined
const loggedErrors = new Set<string>()

function logOnce($: EngineInterface, what: string, err: unknown) {
  const message = `${what} failed: ${err instanceof Error ? err.message : String(err)}`
  if (loggedErrors.has(message)) return
  loggedErrors.add(message)
  $.ui.log(`shelltime-usage: ${message}`, { to: 'debug' })
}

function patch($: EngineInterface, fields: Partial<UsageView>) {
  return update($, view, current => ({ ...current, ...fields }))
}

async function send($: EngineInterface, request: ApiRequest): Promise<ApiResponse> {
  return $.http.fetch(request.url, request.init)
}

async function readConfigFile($: EngineInterface, dir: string, names: readonly string[]) {
  for (const name of names) {
    try {
      return parseShellTimeConfig(await $.fs.read(`${dir}/${name}`), formatOf(name))
    } catch {
      // not there: try the next name
    }
  }
  return {}
}

// The CLI's config, read again on every load so `shelltime init` takes effect
// without a restart.
async function loadConfig($: EngineInterface): Promise<ShellTimeConfig> {
  const home = await $.env.get('HOME')
  if (home === undefined || home === '') return resolveConfig({})
  const dir = `${home}/.shelltime`
  const base = await readConfigFile($, dir, BASE_FILES)
  const local = await readConfigFile($, dir, LOCAL_FILES)
  return resolveConfig(mergeConfig(base, local))
}

// The folder's repository, as the key ShellTime files its sessions under.
async function currentRepository($: EngineInterface, cwd: string): Promise<string | undefined> {
  const git = async (...args: string[]) => {
    const ran = await $.process.run(['git', '-C', cwd, ...args], {
      env: { GIT_OPTIONAL_LOCKS: '0' },
      timeoutMs: 2000,
    })
    return ran.exitCode === 0 ? ran.stdout.trim() : ''
  }
  try {
    const remote = pickRemote((await git('remote')).split('\n').filter(Boolean))
    return remote === undefined ? undefined : repositoryKey(await git('remote', 'get-url', remote))
  } catch {
    return undefined
  }
}

function timezone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    // The server then counts days in the account's own zone.
    return undefined
  }
}

// What Claude Code knows by itself, there at once and without an account.
async function loadLocal($: EngineInterface) {
  const usage = await $.session.usage()
  const windows = claudeWindows(usage.rateLimits)
  await update($, view, current => ({
    ...current,
    sessionCostUsd: usage.cost?.usd ?? 0,
    limits: withClaude(current.limits, windows),
  }))
}

async function loadProject($: EngineInterface, config: ShellTimeConfig, overview: Overview, cwd: string, now: number) {
  const { range } = overview.usage
  const edge = findProject(overview.projects, await currentRepository($, cwd), cwd)
  if (edge === undefined) return null
  const res = await send($, projectRequest(config, edge.id, range, now, timezone()))
  return parseProject(res, edge, range, `${config.webEndpoint}/users/${overview.login}`)
}

// The picked range from ShellTime. The numbers on screen stay until the new
// ones are there, and an answer that comes after another range was asked for is
// dropped.
async function load($: EngineInterface, range: RangeKey) {
  const id = ++loads
  const isLatest = () => id === loads
  try {
    await patch($, { range, isLoading: true })
    await loadLocal($)
    const config = await loadConfig($)
    if (!isLatest()) return
    if (config.token === '') {
      const { limits } = await read($, view)
      await patch($, {
        isLoading: false,
        problem: 'signedOut',
        detail: undefined,
        usage: undefined,
        project: undefined,
        login: '',
        limits: limits.filter(limit => limit.agent === 'claude-code'),
      })
      return
    }

    const now = await $.clock.now()
    lastLoadAt = now
    const overview = parseOverview(await send($, overviewRequest(config, range, now, timezone())), range, now)
    const windows = claudeWindows((await $.session.usage()).rateLimits)
    if (!isLatest()) return
    await patch($, {
      problem: undefined,
      detail: undefined,
      usage: overview.usage,
      limits: withClaude(overview.limits, windows),
      login: overview.login,
      webEndpoint: config.webEndpoint,
      loadedAt: now,
    })

    let project: UsageView['project']
    const cwd = await $.session.cwd()
    const place = `${overview.login} ${cwd}`
    try {
      project = await loadProject($, config, overview, cwd, now)
      if (isLatest()) projectLoaded = { place, at: now }
    } catch (err) {
      logOnce($, 'project', err)
      // Its last numbers stay for a while, unless they are another range's,
      // folder's or account's.
      const { project: shown } = await read($, view)
      const isRecent = projectLoaded.place === place && now - projectLoaded.at < PROJECT_KEPT_MS
      const isKept = isRecent && (shown === null || shown?.range === range)
      project = isKept ? shown : undefined
    }
    if (isLatest()) await patch($, { isLoading: false, project })
  } catch (err) {
    logOnce($, 'usage', err)
    if (!isLatest()) return
    const isRefused = err instanceof RefusedError
    await patch($, {
      isLoading: false,
      problem: isRefused ? 'refused' : 'unreachable',
      detail: err instanceof Error && err.message !== '' ? err.message : undefined,
    })
  }
}

// After a turn, while the pane is open: this session's own figures at once,
// ShellTime's when a minute has gone by.
async function follow($: EngineInterface) {
  const { isOpen } = await read($, view)
  if (!isOpen) return
  await loadLocal($)
  const wait = lastLoadAt + REFRESH_MS - (await $.clock.now())
  if (wait <= 0) return load($, (await read($, view)).range)
  refreshTimer ??= $.clock.after(wait, () => {
    refreshTimer = undefined
    void follow($).catch(err => logOnce($, 'refresh', err))
  })
}

// Sessions share the account's limits and this store, so each warning is given
// once, by the session that writes it down first.
async function warn($: EngineInterface, limits: Parameters<typeof claudeWindows>[0]) {
  const now = await $.clock.now()
  const windows = claudeWindows(limits)
  if (warningsDue(windows, {}, now).length === 0) return
  // Another session may write in between, about this limit or another one: look
  // again, and warn about what is still due.
  for (let tries = 0; tries < 3; tries++) {
    const held = await $.store.get('warned', { isVersioned: true })
    const warned = (held.value ?? {}) as Warned
    const due = warningsDue(windows, warned, now)
    if (due.length === 0) return
    const next = { ...warned, ...Object.fromEntries(due.map(warning => [warning.key, warning.warned])) }
    const { isSet } = await $.store.set('warned', next, { ifVersion: held.version })
    if (!isSet) continue
    for (const { text } of due) $.ui.toast(text, { timeoutMs: WARNING_MS })
    return
  }
}

export const register: Register = (on, options) => {
  const isWarning = options.limitWarnings !== false

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    try {
      await $.command.register({
        name: COMMAND,
        description: 'Show AI coding spend, this project and every agent’s limits',
        immediate: true,
      })
    } catch (err) {
      // Another plugin holds the name; the warnings still work.
      logOnce($, 'command', err)
    }
    return started
  })

  on('command.run', { command: COMMAND }, async $ => {
    await patch($, { isOpen: true })
    await $.ui.open({ id: PANE, title: 'ShellTime', focus: true, closeOnEscape: true, rows: 26 })
    void load($, (await read($, view)).range)
    return {}
  })

  on('ui.close', { id: PANE }, async ($, e, next) => {
    const closed = await next(e)
    await patch($, { isOpen: false })
    return closed
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)
    void follow($).catch(err => logOnce($, 'refresh', err))
    return result
  })

  on('session.measure', async ($, e, next) => {
    const measured = await next(e)
    if (isWarning && e.rateLimits.length > 0) {
      void warn($, e.rateLimits).catch(err => logOnce($, 'limit warning', err))
    }
    return measured
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const [current, now] = await Promise.all([read($, view), $.clock.now()])
    return (
      <UsagePane
        ui={$.ui.resolve(e)}
        surface={e.surface}
        columns={e.props.bodyColumns}
        view={current}
        now={now}
        // Not awaited: a press ends at once, so another can follow a slow answer.
        onRange={(range: RangeKey) => void load($, range)}
        onRefresh={() => void load($, current.range)}
      />
    )
  })
}
