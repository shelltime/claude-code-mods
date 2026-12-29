# shelltime-vault-guard

Keeps your keys out of the conversation with Claude, as a Claude Code mod. It asks before a key you pasted is sent, and stops the commands that would print one.

```
Ask · Vault guard

Your prompt holds an OpenAI key (sk-proj-…U3eA). Save it to
ShellTime Vault, so Claude sees only the name?
❯ 1. Save as OPENAI_API_KEY
  2. Send without it
  3. Send as typed
  4. Type something else
```

## Keys in your prompts

When a prompt holds a key, the mod asks before anything is sent:

- **Save as NAME** saves the key to [ShellTime Vault](https://shelltime.xyz/blogs/introducing-shelltime-vault) and sends `[NAME in Vault]` in its place. Claude is told how to use it without seeing it: `shelltime vault run --names NAME -- <command>`. To pick another name, type it.
- **Use NAME from Vault** takes its place when Vault already holds a key that ends the same way.
- **Send without it** sends the prompt with the key removed.
- **Send as typed** sends it. The mod doesn't ask about that key again in this session.
- **Esc** sends nothing, and your text goes back to the prompt box.

With one of the first three, the key also stays out of the session's transcript and your prompt history, since Claude Code only ever writes down what was sent.

It recognizes keys by their shape (OpenAI, Anthropic, GitHub, AWS, Stripe, Slack, Google, private keys, addresses with a password and more) and by what they are given to, such as `DB_PASSWORD=…`.

## Commands that print secrets

Claude can't run these, and is told what to do instead:

- commands that print a stored secret: `shelltime vault get NAME --full`, `gh auth token`, `op read`, `aws secretsmanager get-secret-value` and the like
- `env`, `printenv` and `echo $SOME_TOKEN`
- reading a file such as `.env`, `.npmrc` or a private key, when it really holds a secret. That goes for `cat`, for a search through the folder it is in, and for Claude's own Read and Grep. An `.env.example` with empty values opens as usual.

Commands that only use a secret run as before: `source .env && npm start`, `gh auth token | docker login --password-stdin`, `cut -d= -f1 .env`.

## Turning it off

`/vault-guard off` turns it off for this session, `/vault-guard on` turns it back on, and `/vault-guard` says which it is. For good, set `guardPrompts` or `guardCommands` to `false` in the plugin's options, under `/plugin`.

## What it doesn't catch

It is a safety net, not a guarantee. It can't see a key whose shape it doesn't know, a key in a picture or an attached file, the contents of a file you mention with `@`, or what your own `!` commands print. A script that prints a secret gets past it too. A search through folders is checked before it runs, leaving out `.git`, `node_modules` and all past the first 1,000 folders; those are caught in what it shows, unless the file's name isn't in it (`grep -h`) or the search runs in the background. With `claude -p` there is nobody to ask, so a prompt goes through as it is; the command guard still works.

## Install

```sh
claude plugin marketplace add shelltime/claude-code-mods
claude plugin install shelltime-vault-guard@shelltime
```

Run `shelltime init` once to sign in. The mod reads the ShellTime CLI's config file, `~/.shelltime/config.yaml` (or `.yml` / `.toml`, with `config.local.*` merged over it). Without a token it can't save to Vault, and offers to send the prompt without the key instead.

## What it sends

Nothing until it finds a key in a prompt. Then it reads the names in your vault and the last 4 characters of each value from ShellTime's API, to see whether the key is there already. The key itself is sent only when you choose to save it, and only to ShellTime Vault. The command guard never sends anything.
