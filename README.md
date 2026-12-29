# ShellTime Claude Code mods

[Claude Code](https://claude.com/claude-code) mods by [ShellTime](https://shelltime.xyz).

A mod is a Claude Code plugin made of function hooks: a small TypeScript module that can draw its own UI, such as a band above the prompt, a pane or a status entry, and react to the session. Mods run in the terminal and in the Code tab of the Claude desktop app.

| Mod | What it does |
| --- | --- |
| [`shelltime-statusline`](plugins/shelltime-statusline) | The ShellTime statusline (git, model, session and daily cost, quota, agent time, context) above the prompt, in the terminal and the desktop app. Also links PRs opened with `gh pr create` to the session on shelltime.xyz, and reports when the session ends so ShellTime summarizes it right away |
| [`shelltime-usage`](plugins/shelltime-usage) | `/shelltime` opens a pane with your spend, what this project cost and every agent's rate limits. Also warns you when a Claude limit will run out before it resets |
| [`shelltime-vault-guard`](plugins/shelltime-vault-guard) | Asks before a key in your prompt is sent, and offers to save it to ShellTime Vault so Claude sees only its name. Also stops commands that would print a secret |
| [`shelltime-last-session`](plugins/shelltime-last-session) | A new session opens on where you left off: the last session in the same repository, from any computer or agent, with its summary, cost and pull requests |

## What you get

### `shelltime-statusline`

![The ShellTime statusline in the Claude desktop app and in the terminal, in light and dark](docs/shelltime-statusline.png)

`shelltime-statusline` draws one line above the prompt. In the desktop app it is a flat row with small bars beside the percentages. In the terminal it is the same line as `shelltime cc statusline`. Both follow Claude Code's light or dark theme.

From left to right:

- 🌿 the git branch, with `*` when the tree is dirty
- 🤖 the model (terminal only; the desktop composer already shows it)
- 💰 this session's cost
- 📊 today's Claude Code cost
- 🚦 the 5-hour and 7-day quota used (only 7-day on plans without a 5-hour limit)
- ⏱️ today's AI agent time
- 📈 the context window used

Quota and context turn yellow from 50% and red from 80%. The costs, quota and agent time are links to the session on shelltime.xyz, your coding agent page, claude.ai usage and your profile.

Before you run `shelltime init`, it still shows git, model, session cost, quota and context. Daily cost and agent time show `-`, and nothing is sent to ShellTime. The line refreshes as the conversation moves on, not while the session is idle.

When Claude opens a pull request with `gh pr create`, `gh api` or the GitHub MCP server, the mod links that PR to the session on shelltime.xyz. This goes through the `shelltime` CLI and its daemon. If the repository has the ShellTime GitHub App installed, ShellTime also comments on the PR with the session's tokens, cost and time, and a link to the session.

When the session ends, the mod tells ShellTime, which writes the session's AI summary about 30 seconds later and then updates the PR comment with it, instead of waiting for its timed runs.

The [mod's README](plugins/shelltime-statusline/README.md) has every segment's colors and where each number comes from.

### `shelltime-usage`

![The ShellTime usage pane in the Claude desktop app and in the terminal, in light and dark](docs/shelltime-usage.png)

`/shelltime` opens a pane for today, the last 7 days or the last 30:

- what your coding agents cost, on every computer, by day and by model
- what this project cost, and this session
- the rate limits of Claude Code, Codex, Grok Build and Antigravity, with the time until each one resets

A limit that will run out before it resets says when. For Claude Code's limits you also get one warning at 50% used and one at 90%, without opening the pane, and only if the limit won't last at the pace so far.

The [mod's README](plugins/shelltime-usage/README.md) has the keys, the setting that turns the warnings off, and what it sends.

### `shelltime-vault-guard`

![Vault guard asks about a key in a prompt, the prompt as Claude gets it, and Claude being kept from reading a .env file](docs/shelltime-vault-guard.png)

Paste a key into a prompt, and the mod asks before anything is sent. Save it to ShellTime Vault and Claude sees `[OPENAI_API_KEY in Vault]`, along with how to run a command that needs it. The key itself reaches neither Claude nor the session's transcript.

It also keeps Claude from printing secrets: `cat .env`, `gh auth token`, `shelltime vault get … --full` and the like are refused, with a way to do the job without them. `/vault-guard off` turns it off for the session.

The [mod's README](plugins/shelltime-vault-guard/README.md) has what it recognizes, what it can't catch, and what it sends.

### `shelltime-last-session`

![The last session of the repository above the prompt, in the Claude desktop app and in the terminal, in light and dark](docs/shelltime-last-session.png)

Start a session and the last one in the same repository is above the prompt: when and where it ran, with which agent, what it cost, what it did and the pull requests it opened. It can be from another computer, the cloud, or Codex, Grok Build or Antigravity. It goes away with your first prompt.

The [mod's README](plugins/shelltime-last-session/README.md) has when it stays out of the way, and what it sends.

## Install

```sh
claude plugin marketplace add shelltime/claude-code-mods
claude plugin install shelltime-statusline@shelltime
claude plugin install shelltime-usage@shelltime
claude plugin install shelltime-vault-guard@shelltime
claude plugin install shelltime-last-session@shelltime
```

Or from inside Claude Code: `/plugin marketplace add shelltime/claude-code-mods`, then `/plugin install <mod>@shelltime` with a name from above. Each mod works without the others.

The mods read the ShellTime CLI's config (`~/.shelltime/config.*`). Run `shelltime init` once to sign in.

## Update

```sh
claude plugin marketplace update shelltime
claude plugin update shelltime-statusline@shelltime
claude plugin update shelltime-usage@shelltime
claude plugin update shelltime-vault-guard@shelltime
claude plugin update shelltime-last-session@shelltime
```

The first command fetches the latest release from GitHub, the others install it. Restart Claude Code to load it. The desktop app's Code tab uses the same plugins as the terminal, so one update covers both: quit the app (⌘Q) and open it again.

## Develop

```sh
# check the manifest and what the module hooks and calls
claude plugin validate plugins/shelltime-statusline

# run the tests
claude plugin test plugins/shelltime-statusline

# try it in a session; edits hot-reload
claude --plugin-dir plugins/shelltime-statusline
```

The engine writes the API types beside a loaded mod in `.claude-plugin/types/`, along with a `tsconfig.json`, so `tsc -p plugins/shelltime-statusline` type-checks it.

### UI preview and tests

The mods' UI can be previewed in [Storybook](https://storybook.js.org) and tested with [Vitest](https://vitest.dev), outside Claude Code. The tooling lives at the repo root, so installed plugins ship none of it.

```sh
pnpm install

# every surface in light and dark, at http://localhost:6006
pnpm storybook

# the drawings' trees, and every story rendered
pnpm test
pnpm typecheck
```

`tooling/engine` stands in for the engine. It provides the JSX runtime (`h`) and the element tables, which produce the same plain-data trees the engine checks, plus an approximate paint of those trees for Storybook. The preview is close to the real thing, not identical: `claude plugin test` stays the check of what the engine accepts. Stories are in `stories/`, specs in `tests/`.

## Release

Commits follow [Conventional Commits](https://www.conventionalcommits.org). On `main`, [release-please](https://github.com/googleapis/release-please) keeps a release PR open. Merging it tags `vX.Y.Z`, updates `CHANGELOG.md` and bumps the version in each mod's `plugin.json`, which is what tells installed copies to update.

When you add a mod, add its `.claude-plugin/plugin.json` to `extra-files` in `release-please-config.json`, and an entry in `.claude-plugin/marketplace.json`. A mod can't import from outside its folder, so files that two mods share are copies; `tests/shared-files.spec.ts` keeps them the same.

## License

MIT
