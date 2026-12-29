import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { parseLastSession, parseProjects, projectsRequest, sessionsRequest } from './api'
import type { ApiRequest } from './api'
import { BASE_FILES, LOCAL_FILES, formatOf, mergeConfig, parseShellTimeConfig, resolveConfig } from './config'
import type { ShellTimeConfig } from './config'
import { findProject, pickRemote, repositoryKey } from './repository'
import { LastSessionRow } from './ui/row'

const last = atom({ plugin: 'shelltime-last-session', key: 'last' } as const, null, { shape: 'last-1' })

const TIMEOUT_MS = 10_000

// The first prompt ends the row, also while the answer is still on its way.
let isOver = false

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

const send = ($: EngineInterface, { url, init }: ApiRequest) =>
  $.http.fetch(url, { ...init, timeoutMs: TIMEOUT_MS })

async function findLastSession($: EngineInterface, cwd: string) {
  const config = await loadConfig($)
  if (config.token === '') return null
  const [repository, res] = await Promise.all([currentRepository($, cwd), send($, projectsRequest(config))])
  const { login, projects } = parseProjects(res)
  const project = findProject(projects, repository, cwd)
  if (project === undefined) return null
  return parseLastSession(await send($, sessionsRequest(config, project.id)), {
    sessionId: await $.session.id(),
    now: await $.clock.now(),
    profileUrl: `${config.webEndpoint}/users/${login}`,
  })
}

async function end($: EngineInterface) {
  isOver = true
  if ((await read($, last)) !== null) await update($, last, () => null)
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const started = await next(e)
    // A resumed session already shows where it was left. A reload of the mod
    // in a session that goes on is told by its messages too.
    if (!e.isInteractive || (await $.session.messages()).length > 0) {
      await end($)
      return started
    }
    // In the background: the session never waits for it.
    void findLastSession($, e.cwd)
      .then(found => (isOver ? undefined : update($, last, () => found)))
      .catch(err => {
        $.ui.log(`shelltime-last-session: ${err instanceof Error ? err.message : String(err)}`, { to: 'debug' })
      })
    return started
  })

  on('prompt.submit', async ($, e, next) => {
    await end($)
    return next(e)
  })

  // /resume and the like bring another conversation in.
  on('session.load', async ($, e, next) => {
    const loaded = await next(e)
    await end($)
    return loaded
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const session = await read($, last)
    if (session === null || e.props.hasSurvey) return next(e)
    return (
      <LastSessionRow
        ui={$.ui.resolve(e)}
        last={session}
        now={await $.clock.now()}
        isTerminal={e.surface === 'terminal'}
      />
    )
  })
}
