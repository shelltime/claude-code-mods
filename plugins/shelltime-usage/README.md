# shelltime-usage

What your coding agents cost and how much of their limits is left, as a Claude Code mod. `/shelltime` opens a pane beside the conversation. It runs in the terminal and in the Code tab of the Claude desktop app.

```
[ Today ] [ 7 days ] [ 30 days ]      r: Refresh

$142.50
299M tokens · 36 sessions · 1d agent time
▃▃▃▃ ▆▆▆▆ ▂▂▂▂      ▅▅▅▅ ████ ▄▄▄▄
Since Dec 23, most on Dec 28: $44.90

Opus 5.5                                  $99.75
gpt-5.5-codex                             $24.23

acme/app                      12 sessions $31.20
This session                               $1.23

Limits                                 resets in
Claude Code
5-hour  ━━━━━━━━━━━━━━━━━━━━━━━━━━━  62%  2h 54m
Runs out at 15:20, 1h 37m before it resets
```

## The pane

- **Range**: today, the last 7 days or the last 30, in whole days of this computer's time zone. Keys `1`, `2` and `3`; `r` refreshes and Esc closes.
- **Spend**: every agent on every computer of your account, with a bar per day and the models that cost the most.
- **This project**: the git repository of the folder you are in, wherever its sessions ran, or the folder itself outside a repository. It looks among your 50 latest projects.
- **This session**: its cost so far, from Claude Code itself.
- **Limits**: Claude Code, Codex, Grok Build and Antigravity, as far as you use them: the share used and the time until the reset. Claude Code's are read from the session. The others are the last reading the ShellTime daemon sent. A line under a limit says when it will run out if that comes before its reset.

While the pane is open it follows the conversation: after each turn, at most once a minute. It doesn't poll while the session is idle.

## Warnings

You get a short notice when a 5-hour or 7-day limit of Claude Code will run out before it resets, at the pace it was used so far: once when half of it is gone and once at 90%. A limit that will last says nothing. Your open sessions share the notices, so each comes once.

To turn them off, set `limitWarnings` to `false` in the plugin's options, under `/plugin`.

## Install

```sh
claude plugin marketplace add shelltime/claude-code-mods
claude plugin install shelltime-usage@shelltime
```

Run `shelltime init` once to sign in. The mod reads the ShellTime CLI's config file, `~/.shelltime/config.yaml` (or `.yml` / `.toml`, with `config.local.*` merged over it). Without a token the pane shows Claude Code's own limits and this session's cost, and nothing is sent to ShellTime. The warnings never need an account.

## What it sends

Opening or refreshing the pane makes two read-only requests to ShellTime's API with your CLI token: the totals, limits and project list of your account, and the totals of this project. The project is found on this computer, from `git remote get-url`: only its id goes to ShellTime, never the folder or the remote.
