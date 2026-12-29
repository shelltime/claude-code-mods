import { describe, expect, test } from 'vitest'

import { chartSvg, sparkline } from '../../plugins/shelltime-usage/hooks/ui/chart'
import { drawPane } from '../../stories/shelltime-usage/UsagePanePreview'
import { findByKey, ofType, textOf } from '../../tooling/engine/tree'
import type { RenderElement } from '../../tooling/engine/runtime'

const draw = (...args: Parameters<typeof drawPane>) => drawPane(...args) as RenderElement

describe('the chart', () => {
  const days = [0, 5, 10].map((costUsd, i) => ({ day: `2026-12-0${i + 1}`, costUsd }))

  test('in the terminal a day is a bar, one without spend a gap', () => {
    expect(sparkline(days, 48)).toBe('     ▅▅▅▅ ████')
    expect(sparkline(days, 5)).toBe('  ▅ █')
    expect(sparkline(days, 3)).toBe(' ▅█')
  })

  test('a month fits any pane', () => {
    const month = Array.from({ length: 30 }, (_, i) => ({ day: `d${i}`, costUsd: i }))
    for (const columns of [30, 48, 70, 200]) expect(sparkline(month, columns).length).toBeLessThanOrEqual(columns)
  })

  test('elsewhere it is a drawing with a bar per day', () => {
    expect(chartSvg(days, '#d97757').match(/<rect/g)).toHaveLength(3)
    expect(chartSvg(days, '#d97757')).not.toMatch(/NaN/)
  })
})

test('only a limit that needs a look has color in its figure', () => {
  const colored = (view: Parameters<typeof drawPane>[1]) =>
    ofType(draw('terminal', view), 'Text')
      .filter(text => /^\d+%$/.test(textOf(text)) && text.props.color !== undefined)
      .map(text => [textOf(text), text.props.color])
  expect(colored('week')).toEqual([])
  expect(colored('runningOut')).toEqual([
    ['62%', 'warning'],
    ['93%', 'error'],
  ])
  expect(textOf(draw('terminal', 'runningOut'))).toContain('Runs out at 15:20, 1h 37m before it resets')
})

test('a group is named only where an agent has more than one', () => {
  const text = textOf(draw('desktop', 'week'))
  expect(text).not.toContain('Overall')
  expect(text).toContain('Gemini Models')
  expect(text).toContain('Claude and GPT models')
})

test('a range that loads dims the numbers of the one before', () => {
  const tree = draw('desktop', 'loading')
  expect(findByKey(tree, 'range-30d')?.props.variant).toBe('primary')
  const cost = ofType(tree, 'Text').find(text => text.props.bold === true && textOf(text) === '$142.50')
  expect(cost?.props.dimColor).toBe(true)
})

test('without an account there is no link, no spend and a way to connect', () => {
  const tree = draw('terminal', 'signedOut')
  expect(ofType(tree, 'Link')).toEqual([])
  expect(textOf(tree)).toContain('shelltime init')
  expect(textOf(tree)).toContain('34%')
})
