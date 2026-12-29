// The /shelltime pane: a range, what it cost, this project and session, then
// every agent's limits. One tree for every surface; only the chart and the
// bars differ.
import type { ElementTable } from 'claude-code'

import type { RangeKey, Usage, UsageView } from '../../types'
import { clock, compact, modelName, money, span } from '../format'
import { DailyChart } from './chart'
import { Limits } from './limits'

export type PaneElements = Pick<ElementTable<'mobile'>, 'Box' | 'Text' | 'Link' | 'Button'> &
  Partial<Pick<ElementTable<'desktop'>, 'Svg'>>

const RANGES: readonly { key: RangeKey; label: string; hotkey: string }[] = [
  { key: 'today', label: 'Today', hotkey: '1' },
  { key: '7d', label: '7 days', hotkey: '2' },
  { key: '30d', label: '30 days', hotkey: '3' },
]

const MODELS = 3

function sessionCount(n: number): string {
  return `${compact(n)} ${n === 1 ? 'session' : 'sessions'}`
}

function otherModels(n: number): string {
  return `${n} more ${n === 1 ? 'model' : 'models'}`
}

function totalLine({ tokens, sessions, seconds }: Usage): string {
  const parts = [`${compact(tokens)} tokens`, sessionCount(sessions)]
  if (seconds > 0) parts.push(`${span(seconds * 1000)} agent time`)
  return parts.join(' · ')
}

type RowProps = { ui: PaneElements; label: string; value: string; note?: string; url?: string; isDim?: boolean }

// A name and its figure at the far edge.
function Row({ ui, label, value, note, url, isDim }: RowProps) {
  const { Box, Link, Text } = ui
  const name = <Text wrap="truncate-end">{label}</Text>
  return (
    <Box flexDirection="row" justifyContent="space-between" columnGap={2}>
      <Box flexShrink={1}>{url === undefined ? name : <Link href={url}>{name}</Link>}</Box>
      <Box flexShrink={0} columnGap={1}>
        {note === undefined ? null : <Text dimColor>{note}</Text>}
        <Text dimColor={isDim === true}>{value}</Text>
      </Box>
    </Box>
  )
}

type Problem = NonNullable<UsageView['problem']>

const PROBLEMS: Record<Problem, string> = {
  signedOut: 'Run `shelltime init` to see your spend, this project and your other agents’ limits here.',
  refused: 'ShellTime refused this computer’s sign-in. Run `shelltime init` to sign in again.',
  unreachable: 'ShellTime didn’t answer. Press r to try again.',
}

export type UsagePaneProps = {
  ui: PaneElements
  surface: string
  columns: number
  view: UsageView
  now: number
  onRange: (range: RangeKey) => void
  onRefresh: () => void
}

export function UsagePane({ ui, surface, columns, view, now, onRange, onRefresh }: UsagePaneProps) {
  const { Box, Button, Link, Text } = ui
  const isTerminal = surface === 'terminal'
  const { problem, isLoading } = view
  // The numbers of the range before stay while the picked one loads, never
  // under its name once it failed.
  const usage = view.usage?.range === view.range || isLoading ? view.usage : undefined
  const project = view.project === null || view.project?.range === view.range || isLoading ? view.project : undefined
  const isStale = usage !== undefined && usage.range !== view.range
  const agentPage = `${view.webEndpoint}/users/${view.login}/coding-agent`
  const hasAccount = view.login !== '' && view.webEndpoint !== ''

  return (
    <Box flexDirection="column" rowGap={1}>
      <Box flexDirection="row" flexWrap="wrap" justifyContent="space-between" columnGap={1}>
        <Box flexDirection="row" columnGap={1}>
          {RANGES.map(range => (
            <Button
              key={`range-${range.key}`}
              label={range.label}
              hotkey={range.hotkey}
              variant={range.key === view.range ? 'primary' : 'secondary'}
              onPress={() => onRange(range.key)}
            />
          ))}
        </Box>
        <Button key="refresh" label={isLoading ? 'Loading' : 'Refresh'} hotkey="r" plain dimColor onPress={onRefresh} />
      </Box>

      {problem === undefined ? null : (
        <Box flexDirection="column">
          <Text>{PROBLEMS[problem]}</Text>
          {view.detail === undefined ? null : <Text dimColor>{view.detail}</Text>}
        </Box>
      )}

      {usage === undefined ? (
        problem === undefined ? <Text dimColor>Loading your usage…</Text> : null
      ) : (
        <Box flexDirection="column">
          <Text bold dimColor={isStale}>
            {money(usage.total.costUsd)}
          </Text>
          <Text dimColor>{totalLine(usage.total)}</Text>
          <DailyChart ui={ui} days={usage.days} columns={columns} isTerminal={isTerminal} isDim={isStale} />
        </Box>
      )}

      {usage === undefined || usage.models.length === 0 ? null : (
        <Box flexDirection="column">
          {usage.models.slice(0, MODELS).map(({ model, costUsd }) => (
            <Row key={model} ui={ui} label={modelName(model)} value={money(costUsd)} isDim={isStale} />
          ))}
          {usage.models.length > MODELS ? (
            <Row
              ui={ui}
              label={otherModels(usage.models.length - MODELS)}
              value={money(usage.models.slice(MODELS).reduce((sum, model) => sum + model.costUsd, 0))}
              isDim={isStale}
            />
          ) : null}
        </Box>
      )}

      <Box flexDirection="column">
        {project === undefined ? null : project === null ? (
          usage === undefined ? null : <Text dimColor>ShellTime has no sessions of this folder yet.</Text>
        ) : (
          <Row
            ui={ui}
            label={project.name}
            // A terminal without hyperlinks writes an address out after its
            // text, so there only the one at the bottom is a link.
            url={isTerminal ? undefined : project.url}
            note={sessionCount(project.usage.sessions)}
            value={money(project.usage.costUsd)}
            isDim={project.range !== view.range}
          />
        )}
        <Row ui={ui} label="This session" value={money(view.sessionCostUsd)} />
      </Box>

      {view.limits.length === 0 ? null : (
        <Limits ui={ui} limits={view.limits} columns={columns} now={now} isTerminal={isTerminal} />
      )}

      {hasAccount && view.loadedAt !== undefined ? (
        <Box
          flexDirection={isTerminal ? 'column' : 'row'}
          justifyContent={isTerminal ? undefined : 'space-between'}
          columnGap={2}
        >
          <Text dimColor>{`Loaded at ${clock(view.loadedAt)}`}</Text>
          <Link href={agentPage}>Open on ShellTime</Link>
        </Box>
      ) : null}
    </Box>
  )
}
