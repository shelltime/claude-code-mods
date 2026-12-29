export type PullRequest = { number: number; url: string }

// The session before this one in the same repository. Times are Unix
// milliseconds.
export type LastSession = {
  agent: string
  endedAt: number
  // Where it ran: a computer's name, or the cloud. Absent when ShellTime
  // doesn't know.
  place?: string
  costUsd: number
  // ShellTime's summary; absent until it is written.
  title?: string
  text?: string
  // Newest first.
  pullRequests: PullRequest[]
  url: string
}

declare module 'claude-code' {
  interface PluginState {
    'shelltime-last-session': { last: Shaped<LastSession | null> }
  }
}
