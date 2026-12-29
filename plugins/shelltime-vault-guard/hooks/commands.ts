// Which of Claude's commands would put a secret into the conversation. It
// follows a command's output to its end, so `gh auth token | docker login
// --password-stdin` and `cut -d= -f1 .env` pass. It guards against accidents: a
// program made to get around it will.
import { holdsSecrets, isSecretName } from './secrets'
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
  grep: /^(-[efABCmgt]|--(regexp|file|include|exclude|exclude-dir|glob|type|max-count|context))$/,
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

function flagsOf(words: Word[]): string[] {
  return texts(words.slice(1)).filter(text => text.startsWith('-'))
}

const hasFlag = (words: Word[], short: string, long: RegExp) =>
  flagsOf(words).some(flag => (/^-[^-]/.test(flag) && flag.includes(short)) || long.test(flag))

function argumentsOf(words: Word[]): string[] {
  const args: string[] = []
  const all = texts(words.slice(1))
  const name = nameOf(words[0])
  const takesValue = VALUE_FLAGS[SAME_FLAGS[name] ?? name]
  for (let i = 0; i < all.length; i++) {
    const arg = all[i] ?? ''
    if (takesValue?.test(arg)) i++
    else if (arg !== '--' && !/^-./.test(arg)) args.push(arg)
  }
  return args
}

function patternOf(words: Word[]): string {
  const all = texts(words.slice(1))
  const flag = all.findIndex(arg => arg === '-e' || arg === '--regexp')
  return (flag < 0 ? argumentsOf(words)[0] : all[flag + 1]) ?? ''
}

// What a filter lets through of a text; undefined when it prints none of it.
function passed(words: Word[], text: string): string | undefined {
  const name = nameOf(words[0])
  if (GREP.test(name)) {
    if (hasFlag(words, 'c', /^--count/) || hasFlag(words, 'l', /^--files-with/) || hasFlag(words, 'q', /^--(quiet|silent)/)) return
    let pattern: RegExp
    try {
      const raw = patternOf(words)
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

// The command under sudo, env NAME=value, timeout 5 and the like.
function unwrap(words: Word[]): Word[] {
  let rest = words
  for (;;) {
    while (/^[A-Za-z_]\w*\+?=/.test(rest[0]?.text ?? '')) rest = rest.slice(1)
    const name = nameOf(rest[0])
    if (/^(sudo|command|exec|builtin|nohup|nice|doas|stdbuf|xargs)$/.test(name) || (name === 'env' && rest.length > 1)) {
      const next = rest.findIndex((word, i) => i > 0 && !word.text.startsWith('-') && !/^\w+=/.test(word.text))
      if (next < 0) return name === 'env' ? rest.slice(0, 1) : rest.slice(1)
      rest = rest.slice(next)
    } else if (name === 'timeout') rest = rest.slice(2)
    else return rest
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
  const hasOwnPattern = / (-e|--regexp|--expression)( |$)/.test(said)
  const files = argumentsOf(words).slice(HAS_SCRIPT.test(name) && !hasOwnPattern ? 1 : 0)
  // rg and ag leave hidden files out unless told otherwise.
  const isFolderRead = isRecursive && (name.length > 2 || /(--hidden|--no-ignore|-u)/.test(said))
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

export function findLeaks(source: string): Leak[] {
  return follow(parseShell(source), [], new Set())
}

// Whether a file's contents show a secret once the command's filters are done.
export function leaksFile(path: string, contents: string, stages: Command[]): boolean {
  if (!holdsSecrets(path, contents)) return false
  const left = survives(stages, contents)
  return left !== undefined && holdsSecrets(path, left)
}
