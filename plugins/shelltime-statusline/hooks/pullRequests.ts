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
  const hereDocs: string[] = []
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
        const start = /^<(<|-?[ \t]*(['"]?)([\w.-]+)\2)/.exec(script.slice(i, i + 100))
        if (start?.[3] !== undefined) hereDocs.push(start[3])
        i += start?.[0].length ?? 1
      } else if (char === '\n') {
        endCall()
        for (const end of hereDocs.splice(0)) {
          let line: string | undefined
          while (i < script.length && line !== end) {
            const newline = script.indexOf('\n', i)
            line = script.slice(i, newline < 0 ? undefined : newline).trim()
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
    const shell = words.findIndex(word => /^(.*\/)?(ba|z|da)?sh$/.test(word))
    const inner = shell >= 0 && /^-\w*c$/.test(words[shell + 1] ?? '') ? words[shell + 2] : undefined
    return inner === undefined ? [words] : [words, ...shellCalls(inner)]
  })
}

// The arguments of each `gh` call in a command, also behind `env A=b` and the
// like.
function ghCalls(command: string): string[][] {
  if (!/\bgh\b/.test(command)) return []
  return shellCalls(command).flatMap(words => {
    const gh = words.findIndex(word => /^(.*\/)?gh$/.test(word))
    return gh < 0 ? [] : [words.slice(gh + 1)]
  })
}

// Whether a `gh` call opens a pull request: `gh pr create`, or a `gh api` POST
// to `…/pulls`. `gh api` posts by itself once it has a field to send.
function opensPullRequest([command, ...args]: readonly string[]): boolean {
  if (command === 'pr') return args[0] === 'create'
  if (command !== 'api') return false
  if (!args.some(arg => /^[^\s=?]*\/pulls$/.test(arg))) return false
  const method = /(?:^| )(?:-X|--method)[ =]?(\w+)/.exec(args.join(' '))?.[1]
  if (method !== undefined) return method.toUpperCase() === 'POST'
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
