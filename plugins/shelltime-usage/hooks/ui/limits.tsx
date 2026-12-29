// Every agent's rate limits: what is used, when it resets, and a line under a
// window that won't last until then.
import type { AgentLimits, LimitWindow } from '../../types'
import { agentName } from '../agents'
import { span, when } from '../format'
import { liveWindows, runsOutAt, standing } from '../limits'
import type { PaneElements } from './pane'
import { toneColor } from './theme'

const NAME_COLUMNS = 7
const PERCENT_COLUMNS = 4
const RESET_COLUMNS = 7
const GAPS = 3

type MeterProps = { ui: PaneElements; percent: number; color: string; columns: number; isTerminal: boolean }

function Meter({ ui, percent, color, columns, isTerminal }: MeterProps) {
  const { Box, Text } = ui
  const used = Math.min(100, Math.max(0, percent))
  if (isTerminal) {
    // Any use at all is a cell, and only a full window fills the bar.
    const filled = used === 0 ? 0 : Math.min(used < 100 ? columns - 1 : columns, Math.max(1, Math.round((used / 100) * columns)))
    return (
      <Text>
        <Text color={color}>{'━'.repeat(filled)}</Text>
        <Text color="subtle">{'━'.repeat(columns - filled)}</Text>
      </Text>
    )
  }
  return (
    <Box flexGrow={1} height={0.3} backgroundColor="promptBorder">
      <Box width={`${Math.round(used)}%`} height={0.3} backgroundColor={color} />
    </Box>
  )
}

type WindowProps = { ui: PaneElements; window: LimitWindow; columns: number; now: number; isTerminal: boolean }

function WindowRow({ ui, window, columns, now, isTerminal }: WindowProps) {
  const { Box, Text } = ui
  const state = standing(window, now)
  const color = toneColor(state, isTerminal)
  const out = runsOutAt(window, now)
  const bar = Math.max(1, columns - NAME_COLUMNS - PERCENT_COLUMNS - RESET_COLUMNS - GAPS)
  const figure = state === 'fine' ? {} : { color }
  return (
    <Box flexDirection="column">
      <Box flexDirection="row" alignItems="center" columnGap={1}>
        <Box width={NAME_COLUMNS} flexShrink={0}>
          <Text dimColor>{window.name}</Text>
        </Box>
        <Meter ui={ui} percent={window.percent} color={color} columns={bar} isTerminal={isTerminal} />
        <Box width={PERCENT_COLUMNS} flexShrink={0} justifyContent="flex-end">
          <Text {...figure}>{`${Math.round(window.percent)}%`}</Text>
        </Box>
        <Box width={RESET_COLUMNS} flexShrink={0} justifyContent="flex-end">
          <Text dimColor>{window.resetsAt === undefined ? 'unused' : span(window.resetsAt - now)}</Text>
        </Box>
      </Box>
      {out === undefined || window.resetsAt === undefined ? null : (
        <Text color={color}>
          {`Runs out at ${when(out, now)}, ${span(window.resetsAt - out)} before it resets`}
        </Text>
      )}
    </Box>
  )
}

// Windows in order, those of one group together. A group is named only when an
// agent has more than one: Grok Build's models, Antigravity's model groups.
function groupsOf(windows: readonly LimitWindow[]) {
  const groups: { name: string | undefined; windows: LimitWindow[] }[] = []
  for (const window of windows) {
    const group = groups.find(one => one.name === window.group)
    if (group === undefined) groups.push({ name: window.group, windows: [window] })
    else group.windows.push(window)
  }
  return groups
}

type LimitsProps = {
  ui: PaneElements
  limits: readonly AgentLimits[]
  columns: number
  now: number
  isTerminal: boolean
}

export function Limits({ ui, limits, columns, now, isTerminal }: LimitsProps) {
  const { Box, Text } = ui
  return (
    <Box flexDirection="column">
      <Box flexDirection="row" justifyContent="space-between">
        <Text dimColor>Limits</Text>
        <Text dimColor>resets in</Text>
      </Box>
      <Box flexDirection="column" rowGap={1}>
        {limits.map(limit => {
          const groups = groupsOf(liveWindows(limit, now))
          return (
            <Box key={limit.agent} flexDirection="column">
              <Text bold>{agentName(limit.agent)}</Text>
              {groups.length === 0 ? <Text dimColor>Reset since it was last used</Text> : null}
              {groups.map(group => (
                <Box key={group.name ?? 'windows'} flexDirection="column">
                  {groups.length > 1 && group.name !== undefined ? <Text dimColor>{group.name}</Text> : null}
                  {group.windows.map(window => (
                    <WindowRow
                      key={window.key}
                      ui={ui}
                      window={window}
                      columns={columns}
                      now={now}
                      isTerminal={isTerminal}
                    />
                  ))}
                </Box>
              ))}
            </Box>
          )
        })}
      </Box>
    </Box>
  )
}
