// Which of Claude's commands would put a secret into the conversation. It
// follows a command's output to its end, so `gh auth token | docker login
// --password-stdin` and `cut -d= -f1 .env` pass. It guards against accidents: a
// program made to get around it will.
import { holdsSecrets, isSecretFile, isSecretName } from './secrets'
import { parseShell } from './shell'
import type { Command, Pipeline, Script, Word } from './shell'

// A secret on its way to the output: from a file, still to be read, or from
// the command itself.
export type Leak =
  | { kind: 'command'; what: string; instead: string }
  | { kind: 'file'; path: string; isFolder: boolean; stages: Command[] }

const VAULT_RUN = 'run the command that needs it through `shelltime vault run --names NAME -- <command>`, which hands it over without printing it'
const ENV_NAMES = 'list only the names with `env | cut -d= -f1`'
const PIPE = 'pipe it straight into the command that needs it, or keep it in a variable'

type Printer = { command: RegExp; unless?: RegExp; what: string; instead: string }

// Matched against the command's words joined by a space.
const PRINTERS: Printer[] = [
  { command: /^shelltime vault get\b.* --full\b/, unless: / (-o|--output)\b/, what: 'a Vault secret', instead: VAULT_RUN },
  { command: /^shelltime vault export\b/, unless: / (-o|--output)\b/, what: 'Vault secrets', instead: VAULT_RUN },
  { command: /^gh auth token\b/, what: 'a GitHub token', instead: PIPE },
  { command: /^gh auth status\b.* (-t|--show-token)\b/, what: 'a GitHub token', instead: 'leave out --show-token' },
  { command: /^gcloud auth (application-default )?print-(access|identity)-token\b/, what: 'a Google token', instead: PIPE },
  { command: /^gcloud secrets versions access\b/, what: 'a secret', instead: PIPE },
  { command: /^aws secretsmanager (batch-)?get-secret-value\b/, what: 'a secret', instead: PIPE },
  { command: /^aws ssm get-parameters?(-by-path)?\b.* --with-decryption\b/, what: 'a secret', instead: 'leave out --with-decryption' },
  { command: /^aws (configure export-credentials|ecr get-login-password)\b/, what: 'AWS credentials', instead: PIPE },
  { command: /^az (account get-access-token|keyvault secret show)\b/, what: 'a secret', instead: PIPE },
  { command: /^security find-(generic|internet)-password\b.* -[a-z]*[wg]\b/, what: 'a keychain password', instead: 'leave out -w' },
  { command: /^op (read|item get\b.* --reveal)\b/, what: 'a 1Password secret', instead: 'use `op run -- <command>`' },
  { command: /^kubectl\b.* get secrets?\b.* (-o|--output)/, unless: / (-o|--output)[ =]?(name|wide)\b/, what: 'Kubernetes secrets', instead: 'use `kubectl describe secret`, which shows only the names and sizes' },
  { command: /^vault (kv get|read)\b/, what: 'a secret', instead: PIPE },
  { command: /^doppler secrets( get| download)?( |$)/, unless: / --only-names\b/, what: 'Doppler secrets', instead: 'use `doppler run -- <command>`' },
  { command: /^heroku config(:get)?( |$)/, what: 'Heroku config values', instead: PIPE },
  { command: /^pass( show)? [^-]/, what: 'a password', instead: PIPE },
  { command: /^git credential(-\w+)? (fill|get)\b/, what: 'a git password', instead: PIPE },
]

const GREP = /^([ef]?grep|rg|ag)$/
// Show what they read, whole or in part.
const READERS = /^(cat|bat|batcat|head|tail|less|more|nl|tac|rev|strings|xxd|od|hexdump|base64|sort|uniq|column|fold|jq|yq|sed|awk|gawk|cut|tr|tee)$/
// Their first argument is what to do, not a file.
const HAS_SCRIPT = /^(jq|yq|sed|awk|gawk|tr|grep|egrep|fgrep|rg|ag)$/
// Flags whose value is the next word.
const VALUE_FLAGS: Record<string, RegExp> = {
  grep: /^(-[efABCmgt]|--(regexp|file|include|exclude|exclude-dir|glob|iglob|ignore|ignore-dir|type|max-count|context))$/,
  head: /^(-[nc]|--(lines|bytes))$/,
  cut: /^-[dfcb]$/,
  sort: /^-[kt]$/,
  sed: /^(-e|--expression)$/,
  awk: /^-[Fv]$/,
  xxd: /^-[lsc]$/,
}
const SAME_FLAGS: Record<string, string> = { tail: 'head', gawk: 'awk', egrep: 'grep', fgrep: 'grep', rg: 'grep', ag: 'grep' }

const nameOf = (word: Word | undefined) => (word?.text ?? '').replace(/^.*\//, '')
const texts = (words: Word[]) => words.map(word => word.text)
const line = (words: Word[]) => [nameOf(words[0]), ...texts(words.slice(1))].join(' ')

// The words up to a --, after which none is a flag.
function optionsOf(words: Word[]): string[] {
  const all = texts(words.slice(1))
  const end = all.indexOf('--')
  return end < 0 ? all : all.slice(0, end)
}

const flagsOf = (words: Word[]) => optionsOf(words).filter(text => text.startsWith('-'))

const hasFlag = (words: Word[], short: string, long: RegExp) =>
  flagsOf(words).some(flag => (/^-[^-]/.test(flag) && flag.includes(short)) || long.test(flag))

function argumentsOf(words: Word[]): string[] {
  const args: string[] = []
  const all = texts(words.slice(1))
  const name = nameOf(words[0])
  const takesValue = VALUE_FLAGS[SAME_FLAGS[name] ?? name]
  for (let i = 0; i < all.length; i++) {
    const arg = all[i] ?? ''
    if (arg === '--') return [...args, ...all.slice(i + 1)]
    if (takesValue?.test(arg)) i++
    else if (!/^-./.test(arg)) args.push(arg)
  }
  return args
}

// What a grep looks for; undefined when a file says so.
function patternOf(words: Word[]): string | undefined {
  const all = optionsOf(words)
  const given: string[] = []
  for (let i = 0; i < all.length; i++) {
    const [, flag, value] = /^(-[EFGHLPRTUabchilnoqrsvwxyz0-9]*[ef]|--(?:regexp|file)(?:=|$))(.*)$/s.exec(all[i] ?? '') ?? []
    if (flag === undefined) continue
    if (/^--file|^-[^-]*f$/.test(flag)) return
    given.push(value || (all[++i] ?? ''))
  }
  return given.length > 0 ? given.join('|') : (argumentsOf(words)[0] ?? '')
}

// A glob as the shell, grep and rg read it: * and ? stop at a /, ** doesn't.
// Only the shell and rg know {a,b}.
function globPattern(glob: string, hasBraces = true): RegExp {
  let open = 0
  const source = glob.replace(/\\[\s\S]|\*\*\/|\*\*|\[!?[^\]]+\]|[\s\S]/g, part => {
    if (part.startsWith('\\') && part.length > 1) return part.replace(/^\\(\w)$/, '$1')
    if (part === '**/') return '(?:.*/)?'
    if (part === '**') return '.*'
    if (part === '*') return '[^/]*'
    if (part === '?') return '[^/]'
    if (part.length > 1) return part.replace(/\\/g, '\\\\').replace(/^\[!/, '[^')
    if (part === '{' && hasBraces) return open++, '(?:'
    if (part === '}' && open > 0) return open--, ')'
    if (part === ',' && open > 0) return '|'
    return part.replace(/[.+^${}()|[\]\\]/, '\\$&')
  })
  try {
    return new RegExp(`^${source}${')'.repeat(open)}$`)
  } catch {
    // [z-a]: matches nothing
    return /$^/
  }
}

export const matchesGlob = (name: string, glob: string, hasBraces = true) => globPattern(glob, hasBraces).test(name)

const FILTER = /^(--(?:include|exclude|exclude-dir|glob|iglob|ignore|ignore-dir)|-g)(?:=(.*))?$/s

// Whether rg or ag reads hidden files, which they leave out by themselves: told
// to, or because one of rg's -g may name them. rg takes -u twice for it.
function readsHidden(words: Word[]): boolean {
  const flags = optionsOf(words)
  // -nu holds two flags, -tuu one and its value.
  const short = flags.filter(flag => /^-[abcFHhiIlLnNopPqsSuUvwxz0.]+$/.test(flag)).join('')
  const unrestricted = short.split('u').length - 1 + flags.filter(flag => flag === '--unrestricted').length
  if (flags.includes('--hidden')) return true
  if (nameOf(words[0]) === 'ag') return unrestricted > 0
  if (short.includes('.') || unrestricted > 1) return true
  return flags.some((flag, i) => {
    const [, value = flags[i + 1] ?? ''] = /^(?:-g=?|--i?glob(?:=|$))(.+)?$/s.exec(flag) ?? [flag, '!']
    return !value.startsWith('!')
  })
}

// Whether a search reads a file, by its --include, --exclude, --exclude-dir and
// rg's -g, the last that matches deciding. path is the file from the current
// folder, which rg's globs with a / start at; below, from the searched one.
export function searchesFile({ words }: Command, path: string, below = path): boolean {
  const all = texts(words)
  const folders = below.split('/')
  const name = folders.pop() ?? ''
  const parents = path.split('/').map((_, i, parts) => parts.slice(0, i).join('/'))
  const isRg = nameOf(words[0]) === 'rg'
  let isRead: boolean | undefined
  let isFirstIn: boolean | undefined
  let hasIn = false
  for (const [i, text] of all.entries()) {
    if (text === '--') break
    const [, flag = '', value = all[i + 1] ?? ''] = FILTER.exec(text) ?? (isRg ? /^(-g)(.+)$/s.exec(text) : null) ?? []
    if (flag === '') continue
    const hasBraces = isRg || words[i]?.hasBraces === true
    if (flag === '--exclude-dir') {
      const glob = value.replace(/\/+$/, '')
      if (folders.some(folder => matchesGlob(folder, glob, hasBraces))) return false
      continue
    }
    const isOut = /^--(exclude|ignore)/.test(flag) || (!flag.startsWith('--include') && value.startsWith('!'))
    const given = value.replace(/^!/, '').replace(/\/$/, '')
    const glob = flag === '--iglob' ? given.toLowerCase() : given
    const isFolderGlob = value.endsWith('/')
    const isWholePath = glob.includes('/') && !/^--(in|ex)clude$/.test(flag)
    const names = [...(isFolderGlob ? [] : [isWholePath ? path : name]), ...(isOut && !/clude$/.test(flag) ? (isWholePath ? parents : folders) : [])]
    const pattern = globPattern(isWholePath ? glob.replace(/^\//, '') : glob, hasBraces)
    const isMatch = (one: string) => pattern.test(flag === '--iglob' ? one.toLowerCase() : one)
    if (names.some(isMatch)) isRead = !isOut
    isFirstIn ??= !isOut
    hasIn ||= !isOut
  }
  // What none of them names: grep goes by its first, rg by whether any lets in.
  return isRead ?? !(/grep$/.test(nameOf(words[0])) ? isFirstIn === true : hasIn)
}

// What a filter lets through of a text; undefined when it prints none of it.
function passed(words: Word[], text: string): string | undefined {
  const name = nameOf(words[0])
  if (GREP.test(name)) {
    if (hasFlag(words, 'c', /^--count/) || hasFlag(words, 'l', /^--files-with/) || hasFlag(words, 'q', /^--(quiet|silent)/)) return
    let pattern: RegExp
    try {
      const raw = patternOf(words)
      if (raw === undefined) return text
      // A plain grep writes its operators with a backslash.
      const source = name === 'grep' && !hasFlag(words, 'E', /^--extended/) && !hasFlag(words, 'P', /^--perl/) ? raw.replace(/\\([|+?(){}])/g, '$1') : raw
      pattern = new RegExp(source, hasFlag(words, 'i', /^--ignore-case/) ? 'gi' : 'g')
    } catch {
      return text
    }
    if (hasFlag(words, 'o', /^--only-matching/)) return (text.match(pattern) ?? []).join('\n')
    const isInverted = hasFlag(words, 'v', /^--invert/)
    return text
      .split('\n')
      .filter(row => (row.search(pattern) >= 0) !== isInverted)
      .join('\n')
  }
  if (!READERS.test(name)) return
  const said = line(words)
  // `cut -d= -f1` and `sed 's/=.*/=…/'` are how to see the names alone.
  if (name === 'cut' && / -f ?1( |$)/.test(said)) return
  if (name === 'sed' && /(^|[ ;])s([/|#,]).*=(\.[*+]|\[\^)/.test(said)) return
  if (/awk$/.test(name) && /-F ?['"]?[=:]/.test(said) && !/\$([02-9]|NF)|print *[;}]/.test(said)) return
  if (/^[jy]q$/.test(name) && /\b(keys|length|type|has)\b/.test(said)) return
  return text
}

// `env` and friends: what they print is known only by what they are.
const SOME_ENV = 'PATH=/usr/bin\nHOME=/home/me\nAPI_KEY=1\nSECRET=1\nTOKEN=1\nPASSWORD=1\nGITHUB_TOKEN=1\nOPENAI_API_KEY=1\nAWS_SECRET_ACCESS_KEY=1'

const isEnvLeak = (text: string) => /(KEY|SECRET|TOKEN|PASSWORD)\b/.test(text)

function survives(stages: Command[], text: string): string | undefined {
  let left: string | undefined = text
  for (const stage of stages) {
    if (left === undefined || stage.isToFile || stage.group !== undefined) return
    left = passed(stage.words, left)
  }
  return left
}

// Programs that run the command after them, and their flags whose value is the
// next word: the -u of `sudo -u deploy cat .env`.
const WRAPPERS: Record<string, RegExp> = {
  sudo: /^(-[AbEeHiKklnPSsVvBN]*[CDghpRrTtUu]|--(user|group|host|prompt|chdir|chroot|role|type|other-user|close-from|command-timeout))$/,
  doas: /^-[Cu]$/,
  command: /^$/,
  exec: /^-a$/,
  builtin: /^$/,
  nohup: /^$/,
  nice: /^(-n|--adjustment)$/,
  stdbuf: /^(-[ioe]|--(input|output|error))$/,
  xargs: /^(-[adEILnPs]|--(arg-file|delimiter|max-args|max-procs|max-chars))$/,
  env: /^(-[i0v]*[uC]|--(unset|chdir))$/,
  timeout: /^(-[ks]|--(kill-after|signal))$/,
}

// The command under sudo, env NAME=value, timeout 5 and the like.
function unwrap(words: Word[]): Word[] {
  let rest = words
  for (;;) {
    while (/^[A-Za-z_]\w*\+?=/.test(rest[0]?.text ?? '')) rest = rest.slice(1)
    const name = nameOf(rest[0])
    const takesValue = Object.hasOwn(WRAPPERS, name) ? WRAPPERS[name] : undefined
    if (takesValue === undefined || (name === 'env' && rest.length === 1)) return rest
    let next = 1
    for (; next < rest.length; next++) {
      const { text } = rest[next] ?? { text: '' }
      // env -S 'cat .env' holds the command in one word.
      const split = name === 'env' ? /^(?:-[i0v]*S|--split-string(?:=|$))(.*)$/s.exec(text) : null
      if (split !== null) {
        const inner = split[1] || rest[++next]?.text || ''
        return unwrap([...(parseShell(inner).flat()[0]?.words ?? []), ...rest.slice(next + 1)])
      }
      if (takesValue.test(text)) next++
      else if (!text.startsWith('-') && !/^\w+=/.test(text)) break
    }
    // The first word after timeout's flags is how long.
    if (name === 'timeout') next++
    if (next >= rest.length) return name === 'env' ? rest.slice(0, 1) : []
    rest = rest.slice(next)
  }
}

// What a command prints by itself, before any filter.
function sources(command: Command, stages: Command[], known: ReadonlySet<string>): Leak[] {
  const words = unwrap(command.words)
  const name = nameOf(words[0])
  const said = line(words)
  const direct = (what: string, instead: string): Leak[] =>
    survives(stages, 'VALUE') === undefined ? [] : [{ kind: 'command', what, instead }]

  const isRun = /^shelltime vault run\b/.test(said)
  const dashes = words.findIndex(word => word.text === '--')
  if (isRun && dashes > 0) {
    const names = /(?: --names| -n)[ =]([\w,]+)/.exec(said)?.[1]?.toUpperCase().split(',') ?? []
    const inner = { ...command, words: words.slice(dashes + 1) }
    return sources(inner, stages, new Set([...known, ...names]))
  }
  if (/^(ba|z|da|k)?sh$/.test(name)) {
    const flag = words.findIndex(word => /^-[a-z]*c$/.test(word.text))
    const inner = flag < 0 ? undefined : words[flag + 1]
    return inner === undefined ? [] : follow(parseShell(inner.text), stages, known)
  }

  const isBare = words.length === 1
  if ((/^(env|printenv|export|set)$/.test(name) && isBare) || /^(export -p|declare -\w*[xp]\w*|typeset -x)$/.test(said)) {
    const left = survives(stages, SOME_ENV)
    return left !== undefined && isEnvLeak(left) ? [{ kind: 'command', what: 'every variable, secrets included', instead: ENV_NAMES }] : []
  }
  if (/^(echo|printf|printenv)$/.test(name)) {
    const variables = name === 'printenv' ? texts(words.slice(1)) : words.flatMap(word => word.variables)
    // PASS is what test scripts count with.
    const secret = variables.find(variable => known.has(variable.toUpperCase()) || (variable !== 'PASS' && isSecretName(variable)))
    if (secret !== undefined) return direct(`the value of ${secret}`, `check that it is set with \`[ -n "$${secret}" ] && echo set\``)
    return []
  }
  const printer = PRINTERS.find(({ command: pattern, unless }) => pattern.test(said) && unless?.test(said) !== true)
  if (printer !== undefined) return direct(printer.what, printer.instead)

  if (!READERS.test(name) && !GREP.test(name)) return []
  // These write the files they name.
  if (name === 'tee' || (name === 'sed' && hasFlag(words, 'i', /^--in-place/))) return []
  const isRecursive = GREP.test(name) && (name === 'rg' || name === 'ag' || hasFlag(words, 'r', /^--(dereference-)?recursive/) || hasFlag(words, 'R', /^--dereference/))
  const hasOwnPattern = name !== 'jq' && flagsOf(words).some(flag => /^(-[ef]|--(regexp|expression|file)(=|$))/.test(flag))
  const files = argumentsOf(words).slice(HAS_SCRIPT.test(name) && !hasOwnPattern ? 1 : 0)
  const isFolderRead = isRecursive && (name.length > 2 || readsHidden(words))
  if (isFolderRead && files.length === 0) files.push('.')
  return [...files, ...command.inputs].map(path => ({
    kind: 'file',
    path,
    isFolder: isFolderRead,
    stages: [{ ...command, words, isToFile: false }, ...stages],
  }))
}

function follow(script: Script, after: Command[], known: ReadonlySet<string>): Leak[] {
  return script.flatMap(pipeline => followPipeline(pipeline, after, known))
}

function followPipeline(pipeline: Pipeline, after: Command[], known: ReadonlySet<string>): Leak[] {
  return pipeline.flatMap((command, i) => {
    const stages = [...pipeline.slice(i + 1), ...after]
    const isPrinted = !command.isToFile
    const leaks = isPrinted ? sources(command, stages, known) : []
    if (command.group !== undefined && isPrinted) leaks.push(...follow(command.group, stages, known))
    // $(…) is the command's own input: only what repeats it shows it.
    if (isPrinted && /^(echo|printf|cat)$/.test(nameOf(unwrap(command.words)[0]))) {
      for (const word of command.words) for (const inner of word.scripts) leaks.push(...follow(inner, stages, known))
    }
    return leaks
  })
}

// Whether a command may show lines of files it finds itself, git grep's too.
export const isSearch = (source: string) => /\b([ef]?grep|rg|ag)\b/.test(source)

export function findLeaks(source: string): Leak[] {
  return follow(parseShell(source), [], new Set())
}

// Whether a file's contents show a secret once the command's filters are done.
export function leaksFile(path: string, contents: string, stages: Command[]): boolean {
  if (!holdsSecrets(path, contents)) return false
  const left = survives(stages, contents)
  return left !== undefined && holdsSecrets(path, left)
}

// The file whose secrets a search's result shows, as the result names it. Its
// lines are `path:12:text`, with - in place of : around a match and, after
// grep -Z, a NUL behind the path (which Claude Code makes a space); or the text
// under its path (rg --heading).
export function secretInResult(content: string): string | undefined {
  const shown = new Map<string, string[]>()
  let heading: string | undefined
  // Without the colors of --color=always.
  for (const row of content.replace(/\x1b\[[\d;]*[mK]/g, '').split('\n')) {
    if (isSecretFile(row) && !/[:=]/.test(row)) {
      heading = row
      continue
    }
    // A blank row or a `path:12:` ends what is under one.
    if (/^$|^[^\s:=]*[a-z/][^\s:=]*:\d+[:-]/i.test(row)) heading = undefined
    const end = row.search(/[:\0]/)
    const start = end < 0 ? row : row.slice(0, end + 1)
    const path = heading ?? [...start.matchAll(/[:\0-]| (?=\d)/g)].map(({ index }) => row.slice(0, index)).find(isSecretFile)
    if (path === undefined) continue
    const text = heading === undefined ? row.slice(path.length + 1) : row
    shown.set(path, [...(shown.get(path) ?? []), text.replace(/^\d+[:-]/, '')])
  }
  return [...shown].find(([path, rows]) => holdsSecrets(path, rows.join('\n')))?.[0]
}
