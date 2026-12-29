// What a prompt becomes once its secrets are kept from Claude.
import type { Secret } from './secrets'

// Under the name the Vault has it, or just taken out.
export type Fate = { secret: Secret; vaultName?: string }

const article = /^(an?|the) /

export function rewrite(text: string, fates: Fate[]): string {
  let rewritten = text
  for (const { secret, vaultName } of [...fates].sort((a, b) => b.secret.start - a.secret.start)) {
    const shown = vaultName === undefined ? `[${secret.label.replace(article, '')} removed]` : `[${vaultName} in Vault]`
    rewritten = rewritten.slice(0, secret.start) + shown + rewritten.slice(secret.end)
  }
  return rewritten
}

// For Claude, beside the prompt.
export function explain(fates: Fate[]): string {
  const names = [...new Set(fates.flatMap(({ vaultName }) => vaultName ?? []))]
  const parts = ['A secret in this prompt was taken out before you saw it, as the person asked.']
  if (names.length > 0) {
    const list = names.join(',')
    parts.push(
      `ShellTime Vault holds ${names.join(', ')}. To use ${names.length > 1 ? 'them' : 'it'}, run the command that needs ${names.length > 1 ? 'them' : 'it'} through \`shelltime vault run --names ${list} -- <command>\`, which sets the environment variable${names.length > 1 ? 's' : ''} ${names.map(name => `$${name}`).join(', ')} for that command alone (with a shell expression: \`shelltime vault run --names ${list} -- sh -c '…'\`).`,
      'Never print a value or write one into a file.',
    )
  }
  if (names.length === 0 || fates.some(({ vaultName }) => vaultName === undefined)) {
    parts.push('What was removed is not in Vault. If you need it, ask the person to save it with `shelltime vault set --name=NAME`.')
  }
  return parts.join(' ')
}
