// Pull requests a tool call opened (`gh pr create`, `gh api …/pulls`, or the
// GitHub MCP server's `create_pull_request`), linked to the session through
// `shelltime cc pr` (shelltime/cli commands/cc_pr.go), which hands them to the
// daemon.

const PR_URL = /https?:\/\/[^\s/]+\/[^\s/]+\/[^\s/]+\/pull\/\d+/g

// `gh pr create` prints the new PR's URL on stdout; a command chaining several
// prints one each. Distinct URLs, in the order they were printed.
export function extractPullRequestUrls(stdout: string): string[] {
  return [...new Set(stdout.match(PR_URL) ?? [])]
}

// The words of each command a shell script runs, unquoted, including those in
// `$(…)` and `sh -c '…'`. Quoted text, comments and here-documents are not
// commands, so a title that names `gh pr create` isn't one.
function shellCalls(script: string): string[][] {
  const calls: string[][] = []
  const hereDocs: { end: string; tabs: boolean }[] = []
  let i = 0

  // Reads commands up to `close`, the end of a substitution.
  const read = (close: string): void => {
    let words: string[] = []
    let word: string | undefined
    const endWord = () => {
      if (word !== undefined) words.push(word)
      word = undefined
    }
    const endCall = () => {
      endWord()
      if (words.length > 0) calls.push(words)
      words = []
    }

    while (i < script.length) {
      const char = script.charAt(i++)
      const next = script.charAt(i)
      if (char === close) break
      if (char === '\\') {
        i++
        if (next !== '\n') word = (word ?? '') + next
      } else if (char === "'") {
        const end = script.indexOf("'", i)
        word = (word ?? '') + script.slice(i, end < 0 ? undefined : end)
        i = end < 0 ? script.length : end + 1
      } else if (char === '"') {
        word = (word ?? '') + readQuoted()
      } else if (char === '`' || (char === '$' && next === '(')) {
        if (char === '$') i++
        read(char === '$' ? ')' : '`')
        word = `${word ?? ''}$()`
      } else if (char === '#' && word === undefined) {
        const end = script.indexOf('\n', i)
        i = end < 0 ? script.length : end
      } else if (char === '<' && next === '<') {
        endWord()
        const start = /^<(<|-?[ \t]*\\?(['"]?)([\w.-]+)\2)/.exec(script.slice(i, i + 100))
        if (start?.[3] !== undefined) hereDocs.push({ end: start[3], tabs: start[0].startsWith('<-') })
        i += start?.[0].length ?? 1
      } else if (char === '\n') {
        endCall()
        for (const { end, tabs } of hereDocs.splice(0)) {
          let line: string | undefined
          while (i < script.length && line !== end) {
            const newline = script.indexOf('\n', i)
            line = script.slice(i, newline < 0 ? undefined : newline)
            if (tabs) line = line.replace(/^\t+/, '') // only <<- takes an indented end
            i = newline < 0 ? script.length : newline + 1
          }
        }
      } else if (char === '(') {
        endCall()
        read(')')
      } else if (char === '&' && (next === '>' || script.charAt(i - 2) === '>')) {
        word = (word ?? '') + char // 2>&1
      } else if (/[;|&)]/.test(char)) {
        endCall()
      } else if (/\s/.test(char)) {
        endWord()
      } else {
        word = (word ?? '') + char
      }
    }
    endCall()
  }

  const readQuoted = (): string => {
    let text = ''
    while (i < script.length) {
      const char = script.charAt(i++)
      if (char === '"') break
      if (char === '\\') {
        const next = script.charAt(i++)
        if (next !== '\n') text += next
      } else if (char === '`' || (char === '$' && script.charAt(i) === '(')) {
        if (char === '$') i++
        read(char === '$' ? ')' : '`')
        text += '$()'
      } else {
        text += char
      }
    }
    return text
  }

  read('')
  return calls.flatMap(words => {
    const args = argsOf(SHELL, words)
    const flag = args?.findIndex(arg => /^-\w*c$/.test(arg)) ?? -1
    const inner = flag < 0 ? undefined : args?.[flag + 1]
    return inner === undefined ? [words] : [words, ...shellCalls(inner)]
  })
}

const GH = /^(.*\/)?gh$/
const SHELL = /^(.*\/)?(ba|z|da)?sh$/
// What can stand before a command's name: `A=b gh`, `if gh`, `{ gh`.
const PREFIX = /^(\w+=.*|if|then|elif|else|while|until|do|!|\{)$/s
// Commands that run the command in their arguments: `env A=b gh`.
const WRAPPER = /^(.*\/)?(env|command|exec|nohup|time|timeout|sudo|nice|xargs|caffeinate)$/

// The arguments of a call that runs `program`, undefined for any other call:
// `echo gh pr create` runs `echo`.
function argsOf(program: RegExp, words: readonly string[]): string[] | undefined {
  const start = words.findIndex(word => !PREFIX.test(word))
  const at = WRAPPER.test(words[start] ?? '') ? words.findIndex(word => program.test(word)) : start
  return at >= 0 && program.test(words[at] ?? '') ? words.slice(at + 1) : undefined
}

// The arguments of each `gh` call in a command, without the repository flag,
// which can stand before the command's name: `gh -R o/r pr create`.
function ghCalls(command: string): string[][] {
  if (!/\bgh\b/.test(command)) return []
  return shellCalls(command).flatMap(words => {
    const args = argsOf(GH, words)
    if (args === undefined) return []
    return [args.filter((arg, at) => !/^(-R|--repo\b)/.test(arg) && !/^(-R|--repo)$/.test(args[at - 1] ?? ''))]
  })
}

// What makes the next word of a `gh api` call its value or a file, not the
// endpoint.
const TAKES_VALUE = /^(-[fFHXqtp]|--(field|raw-field|header|method|input|jq|template|preview|hostname|cache)|.*[<>])$/

// Whether a `gh` call opens a pull request: `gh pr create`, or a `gh api` POST
// to `…/pulls`. `gh api` posts by itself once it has a field to send.
function opensPullRequest([command, ...args]: readonly string[]): boolean {
  if (command === 'pr') return args[0] === 'create'
  if (command !== 'api') return false
  if (!args.some((arg, at) => /^[^\s=?<>]*\/pulls$/.test(arg) && !TAKES_VALUE.test(args[at - 1] ?? ''))) return false
  // `-X POST`, `-XPOST`, `--method=POST`, never the text of a field.
  const flag = args.findIndex(arg => /^(-X|--method(=|$))/.test(arg))
  if (flag >= 0) {
    const method = args[flag]?.replace(/^(-X|--method)=?/, '') || args[flag + 1]
    return method?.toUpperCase() === 'POST'
  }
  return args.some(arg => /^(-[fF]|--(raw-)?field\b|--input\b)/.test(arg))
}

// The URLs of at most `count` opened pull requests in an API's answer. A full
// answer carries the description too, which can name other pull requests, so
// its own URL fields come first (`html_url` in GitHub's REST API, `url` in the
// MCP server's answer). More URLs than were opened means some of them
// are other pull requests, and linking one of those is worse than none.
function answeredPullRequestUrls(output: string, count: number): string[] {
  for (const field of ['html_url', 'url']) {
    const own = output.match(new RegExp(`"${field}"\\s*:\\s*"${PR_URL.source}"`, 'g'))
    if (own !== null) output = own.join('\n')
  }
  const urls = extractPullRequestUrls(output)
  return urls.length > count ? [] : urls
}

// The URLs a Bash call printed for the pull requests it opened; none for any
// other command. stdout only: `gh` reports an existing PR for the branch on
// stderr, and that one wasn't opened here.
export function createdPullRequestUrls(command: string, stdout: string): string[] {
  const calls = ghCalls(command)
  const opened = calls.filter(opensPullRequest)
  if (opened.length === 0) return []
  // With nothing but `gh pr create`, every URL is a new pull request, also
  // when a loop runs it more often than it is written.
  if (calls.every(([name, action]) => name === 'pr' && action === 'create')) return extractPullRequestUrls(stdout)
  return answeredPullRequestUrls(stdout, opened.length)
}

// The URL the GitHub MCP server's `create_pull_request` answered with, whatever
// name the server was given; none for any other tool.
export function mcpPullRequestUrls(tool: string, text: string): string[] {
  if (!/^mcp__.+__create_pull_request$/.test(tool)) return []
  return answeredPullRequestUrls(text, 1)
}

export function ccPrArgs(sessionId: string, urls: readonly string[]): string[] {
  return ['cc', 'pr', '--session-id', sessionId, ...urls]
}
