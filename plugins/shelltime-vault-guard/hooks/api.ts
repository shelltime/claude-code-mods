// The two Vault calls behind the guard, built and read here; register.ts sends
// them over $.http.fetch. Listing shows masked values only and is not recorded
// in Vault's access log.
import type { ShellTimeConfig } from './config'

export const USER_AGENT = 'shelltimeClaudeCodeMod@0.1.4' // x-release-please-version

// The token `shelltime init` saves in a cloud environment whose proxy signs the
// requests itself (shelltime/cli model.ProxyInjectedToken).
export const PROXY_INJECTED_TOKEN = 'proxy-injected'

const TIMEOUT_MS = 5_000

export type ApiRequest = {
  url: string
  init: { method: string; headers: Record<string, string>; body?: string; timeoutMs: number }
}

export type ApiResponse = { ok: boolean; status: number; text: string }

export type VaultItem = { name: string; maskedValue: string }

function request(config: ShellTimeConfig, method: string, path: string, body?: unknown): ApiRequest {
  return {
    url: `${config.apiEndpoint}/api/v1/vault${path}`,
    init: {
      method,
      headers: {
        'User-Agent': USER_AGENT,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
        ...(config.token === PROXY_INJECTED_TOKEN ? {} : { Authorization: `CLI ${config.token}` }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      timeoutMs: TIMEOUT_MS,
    },
  }
}

export const listRequest = (config: ShellTimeConfig) => request(config, 'GET', '')

export const saveRequest = (config: ShellTimeConfig, name: string, value: string) =>
  request(config, 'PUT', `/${name}`, { value, description: 'Saved from a Claude Code prompt', tags: [] })

// Why Vault said no, in the server's words where it has some.
export function assertOk(res: ApiResponse) {
  if (res.ok) return
  let said = ''
  try {
    said = String((JSON.parse(res.text) as { error?: unknown }).error ?? '')
  } catch {
    // not the API's answer
  }
  if (res.status === 401) said = 'you are signed out, run `shelltime init`'
  throw new Error(said || `ShellTime answered ${res.status}`)
}

export function parseItems(res: ApiResponse): VaultItem[] {
  assertOk(res)
  const { items } = JSON.parse(res.text) as { items?: Partial<VaultItem>[] | null }
  return (items ?? []).flatMap(({ name, maskedValue }) => (name ? [{ name, maskedValue: maskedValue ?? '' }] : []))
}

export const VAULT_NAME = /^[A-Z][A-Z0-9_]{0,127}$/

// The item that already holds this value, as far as its last 4 characters tell.
export function findSaved(items: VaultItem[], value: string): string | undefined {
  if (value.length < 20) return
  return items.find(({ maskedValue }) => /^\*+[^*]{4}$/.test(maskedValue) && value.endsWith(maskedValue.slice(-4)))?.name
}

// Saving under a name that is taken would replace what it holds.
export function freeName(name: string, taken: ReadonlySet<string>): string {
  if (!taken.has(name)) return name
  for (let i = 2; ; i++) if (!taken.has(`${name}_${i}`)) return `${name}_${i}`
}
