// Pull requests a tool call opened (`gh pr create`, `gh api …/pulls`, or the
// GitHub MCP server's `create_pull_request`), linked to the session through
// `shelltime cc pr` (shelltime/cli commands/cc_pr.go), which hands them to the
// daemon.

const PR_CREATE = /\bgh\s+pr\s+create\b/
const PR_URL = /https?:\/\/[^\s/]+\/[^\s/]+\/[^\s/]+\/pull\/\d+/g

export function isPrCreateCommand(command: string): boolean {
  return PR_CREATE.test(command)
}

// `gh pr create` prints the new PR's URL on stdout; a command chaining several
// prints one each. Distinct URLs, in the order they were printed.
export function extractPullRequestUrls(stdout: string): string[] {
  return [...new Set(stdout.match(PR_URL) ?? [])]
}

// The arguments of each `gh api` call in a command. Quotes and escapes are
// followed, so a `;` in a title doesn't end the call.
function ghApiCalls(command: string): string[][] {
  return command
    .split(/\bgh\s+api\s+/)
    .slice(1)
    .map(rest => {
      const args = ['']
      let quote = ''
      for (let i = 0; i < rest.length; i++) {
        const char = rest.charAt(i)
        if (char === '\\' && quote !== "'") {
          i++
          if (rest.charAt(i) !== '\n') args[args.length - 1] += rest.charAt(i)
        } else if (quote !== '') {
          if (char === quote) quote = ''
          else args[args.length - 1] += char
        } else if (char === '"' || char === "'") {
          quote = char
        } else if (/[\n;|&)`]/.test(char)) {
          break
        } else if (/\s/.test(char)) {
          args.push('')
        } else {
          args[args.length - 1] += char
        }
      }
      return args.filter(arg => arg !== '')
    })
}

// Whether a `gh api` call opens a pull request: a POST to `…/pulls`. `gh api`
// posts by itself once it has a field to send.
function opensPullRequest(args: readonly string[]): boolean {
  if (!args.some(arg => /^[^\s=?]*\/pulls$/.test(arg))) return false
  const method = /(?:^| )(?:-X|--method)[ =]?(\w+)/.exec(args.join(' '))?.[1]
  if (method !== undefined) return method.toUpperCase() === 'POST'
  return args.some(arg => /^(-[fF]|--(raw-)?field\b|--input\b)/.test(arg))
}

// The URLs of at most `count` opened pull requests in an API's answer. A full
// answer carries the description too, which can name other pull requests, so
// its own URL fields come first. More URLs than were opened means some of them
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
  const apiCalls = ghApiCalls(command).filter(opensPullRequest).length
  if (apiCalls === 0) return isPrCreateCommand(command) ? extractPullRequestUrls(stdout) : []
  const prCreates = command.match(new RegExp(PR_CREATE.source, 'g'))?.length ?? 0
  return answeredPullRequestUrls(stdout, apiCalls + prCreates)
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
