// The row above the prompt: where and when, then what it was about.
import type { ElementTable } from 'claude-code'

import type { LastSession } from '../../types'
import { factsLine } from '../format'

export type RowElements = Pick<ElementTable, 'Box' | 'Text' | 'Link'>

// Enough to find the way back; the session's page lists them all.
const PULL_REQUESTS = 2

type RowProps = { ui: RowElements; last: LastSession; now: number; isTerminal: boolean }

export function LastSessionRow({ ui, last, now, isTerminal }: RowProps) {
  const { Box, Link, Text } = ui
  const { title, text } = last
  const pulls = last.pullRequests.slice(0, isTerminal ? 1 : PULL_REQUESTS)
  const more = last.pullRequests.length - pulls.length
  return (
    <Box key="shelltime-last-session" flexDirection="column">
      <Box flexDirection="row" flexWrap="wrap" columnGap={1}>
        <Text dimColor>{factsLine(last, now)}</Text>
        {pulls.map(({ number, url }) => (
          <Link key={url} href={url}>{`PR #${number}`}</Link>
        ))}
        {more > 0 ? <Text dimColor>{`+${more} more`}</Text> : null}
        {/* A terminal without hyperlinks writes an address out after its text,
            so there the pull request, the shorter one, is the only link. */}
        {isTerminal ? null : <Link href={last.url}>Open on ShellTime</Link>}
      </Box>
      {title === undefined ? null : (
        <Text bold wrap="truncate-end">
          {title}
        </Text>
      )}
      {text === undefined ? null : <Text maxLines={2}>{text}</Text>}
    </Box>
  )
}
