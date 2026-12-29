# shelltime-statusline

The [ShellTime](https://shelltime.xyz) statusline as a Claude Code mod. It draws the ShellTime statusline in a band above the prompt. It runs in the terminal and in the Code tab of the Claude desktop app, where the `statusLine` command from `settings.json` is not drawn.

In the terminal it is the same line as `shelltime cc statusline`, in Claude Code's theme colors, so it follows `/theme`:

```
🌿 main* | 🤖 Opus 5.5 | 💰 $1.23 | 📊 $12.50 | 🚦 5h:23% 7d:45% | ⏱️ 1h5m | 📈 42%
```

In the desktop app it is one flat row, with no borders or padding, in tones that read on the light and the dark theme. Quota and context get a thin bar beside each percentage. The model is left out there, since the composer's footer already shows it.

```
🌿 main*   💰 $1.23   📊 $12.50   🚦 5h ━━── 23%  7d ━━━─ 45%   ⏱️ 1h5m   📈 ━━── 42%
```

| Segment | Shows | Color | Link |
| --- | --- | --- | --- |
| 🌿 | Git branch, with `*` when the tree is dirty | green, gray `-` outside a repo | |
| 🤖 | Model (terminal only) | | |
| 💰 | This session's cost | cyan | the session on shelltime.xyz |
| 📊 | Today's Claude Code cost | yellow (amber on desktop), gray `-` with none | your coding agent page |
| 🚦 | 5-hour and 7-day quota used; a plan without a 5-hour limit shows `7d` alone | green, yellow from 50%, red from 80%; on desktop each bucket has its own bar and color | claude.ai usage |
| ⏱️ | Today's AI agent time | magenta, gray `-` with none | your profile |
| 📈 | Context window used, with a bar on desktop | green, yellow from 50%, red from 80% | |

## Install

```sh
claude plugin marketplace add shelltime/claude-code-mods
claude plugin install shelltime-statusline@shelltime
```

Desktop sessions on the same machine load the same installed plugins.

## Configuration

There is nothing to configure in the mod. It reads the ShellTime CLI's own config file, `~/.shelltime/config.yaml` (or `.yml` / `.toml`, with `config.local.*` merged over it), in the same order the CLI does. Run `shelltime init` once and the mod picks up your token. Changes to the file are picked up on the next refresh.

The statusline doesn't need the `shelltime` binary or its daemon. Without a token it still shows git, model, session cost, quota and context. Daily cost and agent time show `-`, and nothing is sent to ShellTime. Linking pull requests (below) is the one feature that uses the CLI.

## Where the numbers come from

| | `shelltime cc statusline` | this mod |
| --- | --- | --- |
| git | the daemon runs `git` | runs the same `git` commands (`GIT_OPTIONAL_LOCKS=0`) |
| model, session cost, context | Claude Code's statusline JSON | the same figures, from Claude Code directly |
| quota | the daemon calls Anthropic's usage API with the OAuth token from the Keychain | the rate limits Claude Code already read from its last API response. No Keychain access, works on any OS |
| daily cost, agent time | the daemon queries ShellTime's API | the same GraphQL query, at most once every 15 s |
| session → project mapping | sent to ShellTime's API | the same request, once per session and directory |
| session → pull requests | | `shelltime cc pr`, after a tool call that opened one answers with its URL |
| session end | | one request to ShellTime's API when the session ends |

Like the native statusline, it refreshes as the conversation changes: when you send a prompt, after each tool call, and when a turn ends. It doesn't poll while the session is idle.

## Pull request links

The mod looks for the URL of a pull request that a tool call just opened:

- `gh pr create` in Bash: the URLs `gh` printed on stdout. Commands that chain several calls are covered too. When another `gh` call in the same command printed more pull request URLs than were opened, none is linked, since the new one can't be told apart.
- `gh api repos/<owner>/<repo>/pulls` as a POST in Bash: the URL in what it printed, the whole answer or `--jq .html_url`.
- `create_pull_request` of the GitHub MCP server, whatever name the server has: the URL in its answer.

If an API call's output names more pull requests than the command opened, the mod links none of them, since it can't tell which is new. When a command prints no URL (`--jq .number`), ShellTime's server can still find the pull request from telemetry if the repository has the ShellTime GitHub App.

For a URL it found, it runs:

```sh
shelltime cc pr --session-id <session id> <pr url>...
```

The CLI hands the URLs to the ShellTime daemon, which sends them to ShellTime, and they show up on the session. Without a daemon the CLI sends them itself.

- The mod looks for `~/.shelltime/bin/shelltime` first, then `shelltime` on `PATH`.
- Each URL is sent once per session. If the CLI can't be started, the next call that answers with the URL tries again, and the failure goes to Claude Code's debug log.
- If the CLI can't be found, or is too old to have `cc pr`, nothing is linked. Errors from the CLI itself (not logged in, server unreachable) go to `~/.shelltime/log.log`.
- This runs from a `tool.call` hook, in the background, after the tool returns. It never delays or changes the result Claude sees. Only a call that succeeded counts.
- It is not a `PostToolUse` hook because on Team and Enterprise plans Claude Code's built-in `cc-plugin-sec-default` runs before every installed plugin and sends `PostToolUse` (every `classic.*` event) on past them, so such a hook never runs there.

### Session cost comment

If the ShellTime GitHub App is installed on the repository, ShellTime comments on each linked github.com PR, as the app. The comment shows:

- the session's cost in USD
- tokens: total, input, output, cache read and cache write
- duration and active time
- the model
- prompts and lines changed
- a link to the session on shelltime.xyz, which only you can open
- once ShellTime has summarized the session: its AI title, a one-line description and the summary

The comment is posted a couple of minutes after the PR is linked. When the session ends, ShellTime edits it again right after summarizing the session (see below), then 30 minutes and 24 hours after the link, so it ends with the whole session's numbers.

- If you turned off showing your AI cost publicly on shelltime.xyz, the comment leaves out the USD amounts.
- Delete the comment and it is not posted again.
- Only PRs opened by a GitHub account linked to your ShellTime account get a comment. If you signed in to ShellTime without GitHub, link your GitHub account first.
- Without the app on the repository, nothing is posted.
- Nothing is posted for GitHub Enterprise hosts.

The mod and the CLI do nothing extra for this: ShellTime's server posts the comment once the PR is linked.

## Session end

When the session ends (you exit, `/clear`, `/resume` another session, log out, or a `-p` run finishes), the mod tells ShellTime:

```
POST <apiEndpoint>/api/v1/cc/session-end
{"sessionId": "<session id>", "reason": "<why it ended>"}
```

About 30 seconds later, once the telemetry Claude Code sends on exit has arrived, ShellTime writes the session's AI title, description and summary. Right after that it updates the cost comment on the session's PRs. Without this, the summary waits for ShellTime's timed runs, 20 minutes or 24 hours after the session's activity.

- It's one request, with no retry. Claude Code gives everything that runs at the end of a session 1.5 seconds, and this runs alongside its own end step. If the request doesn't make it, the timed runs still summarize the session.
- ShellTime's 24-hour run stays as a last check. It only summarizes the session again if it changed, for example after a `claude --resume`.
- Without a token, nothing is sent. Failures go to Claude Code's debug log. The exit is never held up or fails because of it.

## Terminal

If `~/.claude/settings.json` also has a `statusLine` running `shelltime cc statusline`, the terminal shows both lines. Keep both, or remove one.

### Links show the full URL

The links are drawn as OSC 8 hyperlinks, but only in terminals Claude Code knows support them: iTerm2, WezTerm, VS Code, Ghostty, Hyper, kitty, Alacritty, Warp, Windows Terminal, JetBrains and tmux 3.4+. In any other terminal, Claude Code prints each segment followed by its URL in dim, and the line wraps:

```
💰 $1.23 https://shelltime.xyz/users/<you>/coding-agent/session/<session id> | 📊 $12.50 https://shelltime.xyz/users/<you>/coding-agent/claude-code | …
```

The mod can't change this. Check that your terminal draws OSC 8 links: this should print a clickable `ShellTime` and nothing else.

```sh
printf '\e]8;;https://shelltime.xyz\e\\ShellTime\e]8;;\e\\\n'
```

If it does, set `FORCE_HYPERLINK=1` for that terminal and restart `claude`. In fish, with the terminal's `TERM_PROGRAM` (here Rex's):

```fish
if test "$TERM_PROGRAM" = rex
    set -gx FORCE_HYPERLINK 1
end
```

Or add `"FORCE_HYPERLINK": "1"` to the `env` block of `~/.claude/settings.json`, which applies in every terminal.
