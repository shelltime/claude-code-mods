import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, ToolCallResult } from 'claude-code'

import { createdPullRequestUrls, extractPullRequestUrls, mcpPullRequestUrls } from './pullRequests'

const CLI = '/home/me/.shelltime/bin/shelltime'
const PR_1 = 'https://github.com/shelltime/cli/pull/318'
const PR_2 = 'https://github.com/shelltime/web/pull/77'

function ran(exitCode = 0, stderr = '') {
  return { value: { exitCode, stdout: '', stderr, isStdoutTruncated: false, isStderrTruncated: false } }
}

// What the next Bash call answers, and the session it runs in.
type Shell = { sessionId: string; answer: ToolCallResult }

// Beneath the plugin: HOME, a clock, the session, and a Bash that answers
// whatever the test last set.
function base(on: On) {
  mock.env(on, { HOME: '/home/me' })
  const shell: Shell = { sessionId: 'sess-1', answer: { result: {} } }
  on('session.id', () => ({ value: shell.sessionId }))
  on('tool.call', () => shell.answer)
  return { clock: mock.clock(on, { now: Date.UTC(2026, 9, 8, 12) }), shell }
}

// The world beneath the plugin, with every `shelltime` command it runs
// recorded (the statusline's own `git` refresh is answered and left out);
// `missing` names executables that cannot start.
function world(on: On, missing: string[] = []) {
  const { clock, shell } = base(on)
  const runs: string[][] = []
  on('process.run', ($, e) => {
    if (e.argv[0] === 'git') return ran(128)
    runs.push([...e.argv])
    if (missing.includes(e.argv[0] ?? '')) throw new Error(`spawn ${e.argv[0]} ENOENT`)
    return ran()
  })
  return { clock, shell, runs }
}

function bash($: Engine, shell: Shell, command: string, stdout: string, sessionId = 'sess-1') {
  shell.sessionId = sessionId
  shell.answer = { result: { stdout, stderr: '', interrupted: false } }
  return $.tool.call({ tool: 'Bash', command, description: 'Open a PR' })
}

test('spots gh pr create and the PR URLs it printed', () => {
  expect(
    extractPullRequestUrls(`Creating pull request for x into main\n\n${PR_1}\n${PR_2}\n${PR_1}\n`),
  ).toEqual([PR_1, PR_2])
  expect(extractPullRequestUrls('https://ghe.example.com/team/app/pull/42')).toEqual([
    'https://ghe.example.com/team/app/pull/42',
  ])
  expect(extractPullRequestUrls('https://github.com/o/r/issues/1')).toEqual([])

  expect(createdPullRequestUrls('gh pr create', `${PR_1}\n`)).toEqual([PR_1])
  expect(createdPullRequestUrls('gh pr view 1', `${PR_1}\n`)).toEqual([])
  expect(createdPullRequestUrls('gh pr create', '')).toEqual([])
  expect(createdPullRequestUrls('for r in a b; do (cd $r && gh pr create --fill); done', `${PR_1}\n${PR_2}\n`)).toEqual([PR_1, PR_2])
})

test('reads a command the way the shell does', () => {
  for (const command of [
    `cd ../web && gh  pr   create --fill 2>&1 | tail -1`,
    `gh api -f title="talk about gh api here" repos/x/y/pulls -f head=feat`,
    `env GH_TOKEN=x timeout 60 /opt/homebrew/bin/gh pr create --fill`,
    `gh -R shelltime/cli pr create --fill && gh pr --repo=shelltime/cli view 1`,
    `gh pr --repo shelltime/cli create --fill`,
    `bash -lc 'gh pr create --fill'`,
    `bash -l -o pipefail -c 'gh pr create --fill'`,
    `if ! GH_TOKEN=x gh pr create --fill; then exit 1; fi`,
    `url="$(gh pr create --title "it's \\"new\\"" --fill)"; echo "$url"`,
    `echo \`gh pr create --fill\``,
    `git commit -m "$(cat <<'EOF'\nfix: don't "guess\nEOF\n)" # it's done\ngh pr create --fill`,
    `cat > b.md <<EOF && gh api repos/x/y/pulls -f head=x -F body=@b.md\nWe can't\nEOF`,
    `cat <<< "it's"; gh pr create --fill`,
    `cat <<-EOF\n\tnotes\n\tEOF\ngh pr create --fill`,
  ]) {
    expect({ command, urls: createdPullRequestUrls(command, `${PR_1}\n`) }).toEqual({ command, urls: [PR_1] })
  }

  for (const command of [
    `gh pr view 1`,
    `gh pr list`,
    `gh pr comment 1 --body "opened with gh pr create"`,
    `gh pr view 1 # not gh pr create`,
    `cat <<'EOF'\ngh pr create --fill\nEOF\ngh pr view 1`,
    `cat <<\\EOF\ngh pr create --fill\nEOF\ngh pr view 1`,
    `cat <<EOF\n  EOF\ngh pr create --fill\nEOF\ngh pr view 1`,
    `git log --grep 'gh pr create'`,
    `printf '%s\\n' gh pr create --fill`,
  ]) {
    expect({ command, urls: createdPullRequestUrls(command, `${PR_1}\n`) }).toEqual({ command, urls: [] })
  }
})

test('spots a pull request opened with gh api', () => {
  for (const command of [
    `gh api repos/shelltime/cli/pulls -f title="a; b | c" -f head=x -f base=main --jq .html_url`,
    `R=repos/shelltime/cli; git push && U=$(gh api $R/pulls -f head=x -F body=@pr.md -q .html_url); echo "$U"`,
    `gh api --method POST /repos/shelltime/cli/pulls \\\n  --input body.json`,
    `gh api -XPOST "repos/{owner}/{repo}/pulls" --raw-field=head=x`,
    `gh api repos/shelltime/cli/pulls -f title="Fix --method DELETE" -f head=x`,
  ]) {
    expect(createdPullRequestUrls(command, `${PR_1}\n`)).toEqual([PR_1])
  }

  for (const command of [
    `gh api repos/shelltime/cli/pulls --jq '.[0].html_url'`,
    `gh api "repos/shelltime/cli/pulls?state=all" --jq '.[0].html_url'`,
    `gh api -X GET repos/shelltime/cli/pulls -f state=all`,
    `gh api --method=GET repos/shelltime/cli/pulls -f state=all`,
    `gh api -X PATCH repos/shelltime/cli/pulls/318 -f title=x`,
    `gh api repos/shelltime/cli/pulls/318/comments -f body=x`,
    `gh api repos/shelltime/cli/pulls; echo -f`,
    `gh api repos/shelltime/cli/issues -f title=x > out/pulls`,
    `gh api repos/shelltime/cli/issues --input out/pulls`,
  ]) {
    expect(createdPullRequestUrls(command, `${PR_1}\n`)).toEqual([])
  }
})

test('takes only the pull request a gh api call opened from what it printed', () => {
  const create = 'gh api repos/shelltime/cli/pulls -f head=x -f base=main'
  const answer = JSON.stringify({ url: 'https://api.github.com/repos/shelltime/cli/pulls/318', html_url: PR_1, body: `Follows ${PR_2}` })
  expect(createdPullRequestUrls(create, answer)).toEqual([PR_1])
  expect(createdPullRequestUrls(create, '318\n')).toEqual([])

  // Which of the two it opened can't be told.
  expect(createdPullRequestUrls(create, `${PR_1}\n${PR_2}\n`)).toEqual([])
  expect(createdPullRequestUrls(`${create}; gh pr create --fill`, `${PR_1}\n${PR_2}\n`)).toEqual([PR_1, PR_2])
  expect(createdPullRequestUrls('gh pr list --json url && gh pr create --fill', `${PR_1}\n${PR_2}\n`)).toEqual([])
  expect(createdPullRequestUrls(`${create} -f title="like gh pr create"`, `${PR_1}\n${PR_2}\n`)).toEqual([])
})

test("spots the GitHub MCP server's create_pull_request", () => {
  expect(mcpPullRequestUrls('mcp__github__create_pull_request', JSON.stringify({ id: '1', url: PR_1 }))).toEqual([PR_1])
  expect(mcpPullRequestUrls('mcp__github__get_pull_request', JSON.stringify({ html_url: PR_1 }))).toEqual([])
  expect(mcpPullRequestUrls('Bash', PR_1)).toEqual([])
})

test('links a PR the GitHub MCP server opened, and none it could not', async ($, on) => {
  const { clock, shell, runs } = world(on)
  const call = { tool: 'mcp__github__create_pull_request', owner: 'shelltime', repo: 'cli', title: 'x' } as const

  shell.answer = { isError: true, result: PR_2, text: PR_2 }
  await $.tool.call(call)
  const text = JSON.stringify({ id: '1', url: PR_1 })
  shell.answer = { result: text, text }
  await $.tool.call(call)
  await clock.settle()

  expect(runs).toEqual([[CLI, 'cc', 'pr', '--session-id', 'sess-1', PR_1]])
})

test('links every PR a gh pr create printed to the session, once', async ($, on) => {
  const { clock, shell, runs } = world(on)

  await bash($, shell, `gh pr create --fill && cd ../web && gh pr create --fill`, `${PR_1}\n${PR_2}\n`)
  await clock.settle()
  expect(runs).toEqual([[CLI, 'cc', 'pr', '--session-id', 'sess-1', PR_1, PR_2]])

  // The same PR printed again (say, by a retry) is not sent twice.
  await bash($, shell, 'gh pr create --fill', `${PR_1}\n`)
  await clock.settle()
  expect(runs).toHaveLength(1)

  // Another session that opens the same PR still gets it.
  await bash($, shell, 'gh pr create --fill', `${PR_1}\n`, 'sess-2')
  await clock.settle()
  expect(runs[1]).toEqual([CLI, 'cc', 'pr', '--session-id', 'sess-2', PR_1])
})

test('the Bash result reaches the model unchanged', async ($, on) => {
  const { clock, shell } = world(on)

  const result = await bash($, shell, 'gh pr create --fill', `${PR_1}\n`)
  await clock.settle()

  expect(result).toEqual({ result: { stdout: `${PR_1}\n`, stderr: '', interrupted: false } })
})

test('leaves other commands and tools alone', async ($, on) => {
  const { clock, shell, runs } = world(on)

  await bash($, shell, `gh pr view ${PR_1}`, `${PR_1}\n`)
  await bash($, shell, 'gh pr create --fill', 'no url here\n')
  shell.answer = { result: { stdout: `gh pr create ${PR_1}` } }
  await $.tool.call({ tool: 'Read', file_path: '/work/notes.md' })
  await clock.settle()

  expect(runs).toEqual([])
})

test('a gh pr create that failed or was refused links nothing', async ($, on) => {
  const { clock, shell, runs } = world(on)

  shell.answer = { isError: true, result: `${PR_1}\nExit code 1`, text: `${PR_1}\nExit code 1` }
  await $.tool.call({ tool: 'Bash', command: 'gh pr create --fill && false', description: 'Open a PR' })
  shell.answer = { deny: 'not here' }
  await $.tool.call({ tool: 'Bash', command: 'gh pr create --fill', description: 'Open a PR' })
  await clock.settle()

  expect(runs).toEqual([])
})

test('falls back to shelltime on PATH when ~/.shelltime/bin has none', async ($, on) => {
  const { clock, shell, runs } = world(on, [CLI])

  await bash($, shell, 'gh pr create --fill', `${PR_1}\n`)
  await clock.settle()
  expect(runs).toEqual([
    [CLI, 'cc', 'pr', '--session-id', 'sess-1', PR_1],
    ['shelltime', 'cc', 'pr', '--session-id', 'sess-1', PR_1],
  ])
})

test('a PR the CLI could not link is tried again next time', async ($, on) => {
  const { clock, shell } = base(on)
  const runs: string[][] = []
  on('process.run', ($, e) => {
    if (e.argv[0] === 'git') return ran(128)
    runs.push([...e.argv])
    return runs.length === 1 ? ran(1, 'not logged in') : ran()
  })

  await bash($, shell, 'gh pr create --fill', `${PR_1}\n`)
  await clock.settle()
  await bash($, shell, 'gh pr create --fill', `${PR_1}\n`)
  await clock.settle()

  expect(runs).toEqual([
    [CLI, 'cc', 'pr', '--session-id', 'sess-1', PR_1],
    [CLI, 'cc', 'pr', '--session-id', 'sess-1', PR_1],
  ])
})
