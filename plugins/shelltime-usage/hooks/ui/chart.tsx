// Cost per day: block characters in the terminal, a drawing where there is Svg.
import type { DayCost } from '../../types'
import { dayLabel, money } from '../format'
import { toneColor } from './theme'
import type { PaneElements } from './pane'

const BLOCKS = '▁▂▃▄▅▆▇█'

export function peakDay(days: readonly DayCost[]): DayCost | undefined {
  return days.reduce<DayCost | undefined>(
    (peak, day) => (day.costUsd > (peak?.costUsd ?? 0) ? day : peak),
    undefined,
  )
}

// One bar per day in one row, as wide as the days leave room for. A day
// without spend is a gap, not a low bar.
export function sparkline(days: readonly DayCost[], columns: number): string {
  const top = peakDay(days)?.costUsd ?? 0
  const slot = Math.min(5, Math.max(1, Math.floor((columns + 1) / days.length)))
  const width = Math.max(1, slot - 1)
  return days
    .map(({ costUsd }) => {
      const level = costUsd <= 0 || top <= 0 ? -1 : Math.round((costUsd / top) * (BLOCKS.length - 1))
      return (BLOCKS[level] ?? ' ').repeat(width)
    })
    .join(slot > 1 ? ' ' : '')
    .trimEnd()
}

const CHART_WIDTH = 280
const CHART_HEIGHT = 44

export function chartSvg(days: readonly DayCost[], color: string): string {
  const top = peakDay(days)?.costUsd ?? 0
  const slot = CHART_WIDTH / days.length
  const width = Math.min(28, slot * 0.7)
  const bars = days.map(({ costUsd }, i) => {
    const height = top > 0 && costUsd > 0 ? Math.max(3, (costUsd / top) * CHART_HEIGHT) : 1
    const x = (i * slot + (slot - width) / 2).toFixed(1)
    const y = (CHART_HEIGHT - height).toFixed(1)
    const fill = costUsd > 0 ? `fill="${color}"` : 'fill="#808080" fill-opacity="0.35"'
    return `<rect x="${x}" y="${y}" width="${width.toFixed(1)}" height="${height.toFixed(1)}" rx="${costUsd > 0 ? 2 : 0}" ${fill}/>`
  })
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CHART_WIDTH}" height="${CHART_HEIGHT}" viewBox="0 0 ${CHART_WIDTH} ${CHART_HEIGHT}">${bars.join('')}</svg>`
}

type DailyChartProps = {
  ui: PaneElements
  days: readonly DayCost[]
  columns: number
  isTerminal: boolean
  isDim: boolean
}

export function DailyChart({ ui, days, columns, isTerminal, isDim }: DailyChartProps) {
  const { Box, Svg, Text } = ui
  const peak = peakDay(days)
  const first = days[0]
  // A single day is the figure above it.
  if (days.length < 2 || peak === undefined || first === undefined) return null
  const color = toneColor('spend', isTerminal)
  const caption = `Since ${dayLabel(first.day)}, most on ${dayLabel(peak.day)}: ${money(peak.costUsd)}`
  const line = (
    <Text color={color} dimColor={isDim} wrap="truncate-end">
      {sparkline(days, columns)}
    </Text>
  )
  // The mobile apps draw neither.
  const chart = isTerminal ? line : Svg === undefined ? null : (
    <Svg source={chartSvg(days, color)} alt={`Cost per day. ${caption}`} width={CHART_WIDTH} height={CHART_HEIGHT} />
  )
  return (
    <Box flexDirection="column">
      {chart}
      <Text dimColor>{caption}</Text>
    </Box>
  )
}
