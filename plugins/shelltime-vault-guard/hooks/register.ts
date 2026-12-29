import type { EngineInterface, PromptSubmitInput, Register } from 'claude-code'

import { VAULT_NAME, assertOk, findSaved, freeName, listRequest, parseItems, saveRequest } from './api'
import type { ApiRequest, ApiResponse, VaultItem } from './api'
import { findLeaks, isSearch, leaksFile, matchesGlob, searchesFile, secretInResult } from './commands'
import type { Leak } from './commands'
import { BASE_FILES, LOCAL_FILES, formatOf, mergeConfig, parseShellTimeConfig, resolveConfig } from './config'
import type { ShellTimeConfig } from './config'
import { explain, rewrite } from './prompt'
import type { Fate } from './prompt'
import { findSecrets, holdsSecrets, isSecretFile, preview } from './secrets'
import type { Secret } from './secrets'

const COMMAND = 'vault-guard'
const HIDE = 'Send without it'
const SEND = 'Send as typed'
const KEEP = 'Don’t send'
const OFF_HINT = 'Only the person can allow it, by typing /vault-guard off.'

// Larger files are not worth holding a tool call up for.
const MAX_FILE_BYTES = 1024 * 1024
// Nor are more folders than this, or those that hold other people's code. What a
// search shows is read once more after it ran, so these are checked there.
const MAX_FOLDERS = 1000
const FOLDERS_AT_ONCE = 50
const UNSEARCHED = /\/(\.git|node_modules)$|^\/(proc|sys|dev)$/

type FileLeak = Extract<Leak, { kind: 'file' }>

// This session's, gone with a reload, which only makes the guard ask again.
let isOn = true
let isInteractive = true
const sentAsTyped = new Set<string>()

// Never logs what a prompt or a file holds.
function debug($: EngineInterface, what: string, err: unknown) {
  $.ui.log(`shelltime-vault-guard: ${what}: ${reasonOf(err)}`, { to: 'debug' })
}

const reasonOf = (err: unknown) => (err instanceof Error ? err.message : String(err))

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

async function loadConfig($: EngineInterface): Promise<ShellTimeConfig> {
  const home = await $.env.get('HOME')
  if (home === undefined || home === '') return resolveConfig({})
  const dir = `${home}/.shelltime`
  const base = await readConfigFile($, dir, BASE_FILES)
  const local = await readConfigFile($, dir, LOCAL_FILES)
  return resolveConfig(mergeConfig(base, local))
}

type Vault = { config: ShellTimeConfig; items: VaultItem[] } | { reason: string }

// Without the list there is no telling which names are taken, so no saving.
async function openVault($: EngineInterface): Promise<Vault> {
  try {
    const config = await loadConfig($)
    if (config.token === '') return { reason: 'you are signed out of ShellTime, run `shelltime init`' }
    return { config, items: parseItems(await send($, listRequest(config))) }
  } catch (err) {
    return { reason: reasonOf(err) }
  }
}

function describe(secret: Secret): string {
  const shown = preview(secret)
  return shown === '' ? secret.label : `${secret.label} (${shown})`
}

const listed = (parts: string[]) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`)

// The person's own words: typed, sent from the app, or by the program that
// drives this session for them.
const isTyped = (e: PromptSubmitInput) => e.isMeta !== true && ['composer', 'bridge', 'sdk'].includes(e.origin.kind)

type Decision = { drop: string } | { fates: Fate[] } | 'as typed'

async function decide($: EngineInterface, e: PromptSubmitInput, secrets: Secret[]): Promise<Decision> {
  const values = [...new Map(secrets.map(secret => [secret.value, secret])).values()]
  const isOne = values.length === 1
  const what = `Your prompt holds ${listed(values.map(describe))}.`
  const ask = async (question: string, options: string[]) => {
    const answer = await $.ui.ask(question, { header: 'Vault guard', options })
    if (answer === SEND) for (const { value } of values) sentAsTyped.add(value)
    return answer
  }

  if (e.command !== undefined) {
    // A command's words can't be changed on their way.
    const answer = await ask(`${what} Send it to Claude?`, [KEEP, SEND])
    return answer === SEND ? 'as typed' : { drop: 'Not sent: take the secret out first.' }
  }

  const vault = await openVault($)
  const taken = new Set('items' in vault ? vault.items.map(({ name }) => name) : [])
  const plans = values.map(secret => {
    const saved = 'items' in vault ? findSaved(vault.items, secret.value) : undefined
    const name = saved ?? freeName(secret.name, taken)
    taken.add(name)
    return { secret, name, isSaved: saved !== undefined }
  })
  const [first] = plans
  if (first === undefined) return 'as typed'
  const keep =
    plans.length > 1 ? `Save all ${plans.length} to Vault` : first.isSaved ? `Use ${first.name} from Vault` : `Save as ${first.name}`

  const answer =
    'reason' in vault
      ? await ask(`${what} ${isOne ? 'It' : 'They'} can’t be saved to Vault now: ${vault.reason}. Send ${isOne ? 'it' : 'them'} to Claude?`, [HIDE, SEND])
      : await ask(`${what} Save ${isOne ? 'it' : 'them'} to ShellTime Vault, so Claude sees only the ${isOne ? 'name' : 'names'}?`, [keep, HIDE, SEND])
  if (answer === SEND) return 'as typed'

  const fatesOf = (nameOf: (value: string) => string | undefined): Decision => ({
    fates: secrets.map(secret => ({ secret, vaultName: nameOf(secret.value) })),
  })
  if (answer === HIDE) return fatesOf(() => undefined)

  if ('reason' in vault) return { drop: `Not sent: pick “${HIDE}” or “${SEND}”.` }
  if (answer !== keep) {
    // Something typed under Other: the name to save it under.
    const typed = answer.trim().toUpperCase()
    if (plans.length > 1 || !VAULT_NAME.test(typed)) return { drop: 'Not sent: a Vault name is letters, digits and _, like OPENAI_API_KEY.' }
    if (vault.items.some(({ name }) => name === typed)) return { drop: `Not sent: Vault already has another ${typed}.` }
    Object.assign(first, { name: typed, isSaved: false })
  }
  for (const { secret, name, isSaved } of plans) {
    if (isSaved) continue
    try {
      assertOk(await send($, saveRequest(vault.config, name, secret.value)))
    } catch (err) {
      return { drop: `Not sent: saving ${name} to Vault failed, ${reasonOf(err)}.` }
    }
  }
  const saved = plans.filter(({ isSaved }) => !isSaved).map(({ name }) => name)
  if (saved.length > 0) $.ui.toast(`Saved ${listed(saved)} to ShellTime Vault. Claude sees only the ${saved.length > 1 ? 'names' : 'name'}.`)
  return fatesOf(value => plans.find(({ secret }) => secret.value === value)?.name)
}

async function readSmall($: EngineInterface, path: string): Promise<string> {
  const { size } = await $.fs.stat(path)
  return size > MAX_FILE_BYTES ? '' : $.fs.read(path)
}

const absolute = (path: string, cwd: string, home: string) => {
  const given = home === '' ? path : path.replace(/^(~|\$HOME|\$\{HOME\})(?=\/|$)/, home)
  return given.startsWith('/') ? given : `${cwd}/${given.replace(/^(\.\/)+/, '')}`
}

// A path as a command run in cwd would name it.
const relative = (path: string, cwd: string) => {
  const folder = cwd.endsWith('/') ? cwd : `${cwd}/`
  return path.startsWith(folder) ? path.slice(folder.length) : path
}

// How a denial names a file. It must not fail once a secret was found.
async function nameOf($: EngineInterface, path: string): Promise<string> {
  try {
    return relative(path, await $.session.cwd())
  } catch {
    return path
  }
}

const list = async ($: EngineInterface, dir: string) => {
  try {
    return (await $.fs.list(dir)).map(({ name, kind }) => ({ path: `${dir === '/' ? '' : dir}/${name}`, name, kind }))
  } catch {
    // no such folder: nothing to show
    return []
  }
}

// The files of a folder and the folders in it, nearest first.
async function filesUnder($: EngineInterface, folder: string): Promise<string[]> {
  const files: string[] = []
  const folders = [folder]
  for (let next = 0; next < folders.length && next < MAX_FOLDERS; ) {
    const batch = folders.slice(next, Math.min(next + FOLDERS_AT_ONCE, MAX_FOLDERS))
    next += batch.length
    const entries = (await Promise.all(batch.map(dir => list($, dir)))).flat()
    files.push(...entries.filter(({ kind }) => kind === 'file').map(({ path }) => path))
    folders.push(...entries.filter(({ kind, path }) => kind === 'dir' && !UNSEARCHED.test(path)).map(({ path }) => path))
  }
  return files
}

// The files that hold secrets among those a path names: itself, those a * takes
// in and, for a search through folders, all that is in them (isFound).
async function filesOf($: EngineInterface, { path: given, isFolder, stages }: FileLeak, cwd: string, home: string): Promise<{ file: string; isFound: boolean }[]> {
  const path = absolute(given, cwd, home).replace(/(\/\.?)+$/, '') || '/'
  const slash = path.lastIndexOf('/')
  const glob = path.slice(slash + 1)
  // A shell's * leaves out hidden files.
  const named = /[*?]/.test(glob)
    ? (await list($, path.slice(0, slash) || '/'))
        .filter(({ name }) => matchesGlob(name, glob) && (glob.startsWith('.') || !name.startsWith('.')))
        .map(entry => entry.path)
    : [path]
  const [search] = stages
  const foundIn = async (folder: string) =>
    (await filesUnder($, folder)).filter(file => search === undefined || searchesFile(search, relative(file, cwd), relative(file, folder)))
  const found = isFolder ? (await Promise.all(named.map(foundIn))).flat() : []
  return [...named.map(file => ({ file, isFound: false })), ...found.map(file => ({ file, isFound: true }))].filter(({ file }) => isSecretFile(file))
}

async function shows($: EngineInterface, leak: FileLeak): Promise<{ name: string; isFound: boolean } | undefined> {
  const [cwd, home] = await Promise.all([$.session.cwd(), $.env.get('HOME')])
  for (const { file, isFound } of await filesOf($, leak, cwd, home ?? '')) {
    try {
      if (leaksFile(file, await readSmall($, file), leak.stages)) return { name: relative(file, cwd), isFound }
    } catch {
      // not there, so the command shows nothing of it either
    }
  }
  return undefined
}

const quoted = (word: string) => (/^[\w@%+=:,./~-]+$/.test(word) ? word : `'${word.replace(/'/g, `'\\''`)}'`)

const fileDenial = (name: string, howToSkip = '') =>
  `This would put the secrets in ${name} into the conversation. ${howToSkip}See the names alone with \`cut -d= -f1 ${quoted(name)}\`, and change one with sed -i or by appending. ${OFF_HINT}`

// How to search the rest: by the file's own name, which every glob takes.
function searchDenial(name: string, tool: 'Bash' | 'Grep'): string {
  const file = name.slice(name.lastIndexOf('/') + 1)
  return fileDenial(name, `Leave it out of the search with ${tool === 'Grep' ? `the glob \`!${file}\`` : `\`--exclude=${quoted(file)}\`, \`-g ${quoted(`!${file}`)}\` for rg, \`--ignore ${quoted(file)}\` for ag`}. `)
}

// What a search shows is known for certain once it has run.
async function checkResult($: EngineInterface, content: string, tool: 'Bash' | 'Grep'): Promise<string | undefined> {
  const name = secretInResult(content)
  return name === undefined ? undefined : searchDenial(await nameOf($, name.replace(/^\.\//, '')), tool)
}

async function checkCommand($: EngineInterface, command: string): Promise<string | undefined> {
  for (const leak of findLeaks(command)) {
    if (leak.kind === 'command') return `This would print ${leak.what} into the conversation. Instead, ${leak.instead}. ${OFF_HINT}`
    const shown = await shows($, leak)
    if (shown !== undefined) return shown.isFound ? searchDenial(shown.name, 'Bash') : fileDenial(shown.name)
  }
  return undefined
}

async function checkFile($: EngineInterface, path: string): Promise<string | undefined> {
  if (!isSecretFile(path)) return
  try {
    return holdsSecrets(path, await readSmall($, path)) ? fileDenial(await nameOf($, path)) : undefined
  } catch {
    // The tool says itself that it isn't there.
    return
  }
}

export const register: Register = (on, options) => {
  const isPromptGuarded = options.guardPrompts !== false
  const isCommandGuarded = options.guardCommands !== false

  on('session.start', async ($, e, next) => {
    isInteractive = e.isInteractive
    const started = await next(e)
    try {
      await $.command.register({
        name: COMMAND,
        description: 'Turn ShellTime’s Vault guard off or on for this session',
        argumentHint: 'on | off',
        immediate: true,
      })
    } catch (err) {
      // Another plugin holds the name; the guard still works.
      debug($, 'command', err)
    }
    return started
  })

  on('command.run', { command: COMMAND }, ($, e) => {
    const wish = e.args.trim().toLowerCase()
    if (wish === 'on' || wish === 'off') isOn = wish === 'on'
    return {
      text: isOn
        ? 'Vault guard is on. `/vault-guard off` turns it off for this session.'
        : 'Vault guard is off for this session: keys in your prompts reach Claude, and so does what its commands print. `/vault-guard on` turns it back on.',
    }
  })

  if (isPromptGuarded) {
    on('prompt.submit', async ($, e, next) => {
      if (!isOn || !isTyped(e)) return next(e)
      const secrets = findSecrets(e.text).filter(({ value }) => !sentAsTyped.has(value))
      if (secrets.length === 0) return next(e)
      let decision: Decision
      try {
        decision = await decide($, e, secrets)
      } catch (err) {
        // A script (`claude -p`) has nobody to ask, and must not stop for it.
        if (!isInteractive && /no tool named/.test(reasonOf(err))) {
          debug($, 'a secret in the prompt, and nobody to ask', err)
          return next(e)
        }
        return { drop: 'Not sent. Take the secret out, or type /vault-guard off to send it.' }
      }
      if (decision === 'as typed') return next(e)
      if ('drop' in decision) return decision
      return next({ ...e, text: rewrite(e.text, decision.fates), context: [...(e.context ?? []), explain(decision.fates)] })
    }).catch(($, e, next) => (next.called ? next(e) : { drop: 'Not sent: the Vault guard failed. `/vault-guard off` sends it as typed.' }))
  }

  if (isCommandGuarded) {
    // A check that fails lets the call through: this guards against accidents,
    // and a session that can't run a command is worse.
    on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
      if (!isOn) return next(e)
      const deny = await checkCommand($, e.command)
      if (deny !== undefined) return { deny }
      const answer = await next(e)
      if (!isSearch(e.command) || answer.deny !== undefined) return answer
      // A search that ends in an error has shown what it found before.
      const shown = await checkResult($, answer.text ?? (answer.isError ? '' : answer.result.stdout ?? ''), 'Bash')
      return shown === undefined ? answer : { deny: shown }
    })
    on('tool.call', { tool: 'Read' }, async ($, e, next) => {
      const deny = isOn ? await checkFile($, e.file_path) : undefined
      return deny === undefined ? next(e) : { deny }
    })
    on('tool.call', { tool: 'Grep' }, async ($, e, next) => {
      if (!isOn || e.output_mode !== 'content') return next(e)
      const deny = e.path === undefined ? undefined : await checkFile($, e.path)
      if (deny !== undefined) return { deny }
      // Which files a search through a folder shows is known once it has run.
      const answer = await next(e)
      if (answer.deny !== undefined) return answer
      const shown = await checkResult($, answer.text ?? (answer.isError ? '' : answer.result.content ?? ''), 'Grep')
      return shown === undefined ? answer : { deny: shown }
    })
  }
}
