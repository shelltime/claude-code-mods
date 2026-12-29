import type { AgentKey } from '../types'

// The agents in the order shelltime.xyz lists them; a key is the agent's page there.
export const AGENTS: readonly { key: AgentKey; name: string }[] = [
  { key: 'claude-code', name: 'Claude Code' },
  { key: 'codex', name: 'Codex' },
  { key: 'grok-build', name: 'Grok Build' },
  { key: 'antigravity', name: 'Antigravity' },
]

export function agentName(key: AgentKey): string {
  return AGENTS.find(agent => agent.key === key)?.name ?? key
}
