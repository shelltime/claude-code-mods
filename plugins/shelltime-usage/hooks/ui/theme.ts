// The pane's few colors: one accent for spend, the rest only for a limit that
// needs a look.
import type { Standing } from '../limits'

export type Tone = 'spend' | Standing

// Theme keys, so the terminal follows `/theme`.
const TERMINAL: Record<Tone, string> = {
  spend: 'claude',
  fine: 'success',
  watch: 'warning',
  critical: 'error',
}

// Mid tones that read on a graphical surface's light and dark grounds, the
// statusline's own.
const GRAPHICAL: Record<Tone, string> = {
  spend: '#d97757',
  fine: '#3f9b57',
  watch: '#b88016',
  critical: '#d1454f',
}

export function toneColor(tone: Tone, isTerminal: boolean): string {
  return (isTerminal ? TERMINAL : GRAPHICAL)[tone]
}
