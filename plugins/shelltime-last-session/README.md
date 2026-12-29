# shelltime-last-session

Shows where you left off when you start a session, as a Claude Code mod.

```
Last session here · 2h ago on studio · Codex · $4.20  PR #418
Rate limit the upload endpoint
Added a per-account limit to uploads, with a retry hint in the 429 answer.
```

The last session is the newest one ShellTime has for the same git repository, whichever computer, folder or agent it ran in: Claude Code, Codex, Grok Build or Antigravity, on your laptop or in the cloud. The row has when and where it ran, what it cost, the pull requests it opened, and the title and description of its AI summary. In the desktop app, Open on ShellTime leads to the whole session.

It is for you, not for Claude: nothing is added to the conversation.

## When it shows

Above the prompt, until your first prompt. It stays out of the way when

- you resume a session, or run `claude -p`
- the last session ended more than 30 days ago
- ShellTime has no session for this repository, or can't be reached

A folder without a git remote shows the last session in that folder, if only one of your computers has it.

A summary is written about half a minute after a session ends when `shelltime-statusline` is installed, later without it. Until then the row has no title or description.

## Install

```sh
claude plugin marketplace add shelltime/claude-code-mods
claude plugin install shelltime-last-session@shelltime
```

Run `shelltime init` once to sign in. The mod reads the ShellTime CLI's config file, `~/.shelltime/config.yaml` (or `.yml` / `.toml`, with `config.local.*` merged over it). Without a token it does nothing.

## What it sends

Two read-only requests to ShellTime's API when a session starts: your list of projects, then the newest sessions of the one that matches. The match is made on your computer, so neither the repository's address nor the folder is sent.
