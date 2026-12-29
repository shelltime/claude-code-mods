import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

const PLUGIN = 'shelltime-usage'
const PANE = 'shelltime-usage'
const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const
const NOW = new Date(2026, 9, 4, 12).getTime()
const HOUR = 3_600_000
const WEB = 'https://shelltime.xyz/users/ada'

const at = (hours: number) => new Date(NOW + hours * HOUR).toISOString()

const RATE_LIMITS = [
  { kind: 'five_hour' as const, percentUsed: 23, resetsAt: at(3) },
  { kind: 'seven_day' as const, percentUsed: 45, resetsAt: at(80) },
]

type Answer = { status: number; ok: boolean; headers: Record<string, string>; text: string }

function json(data: unknown): Answer {
  return { status: 200, ok: true, headers: {}, text: JSON.stringify({ data }) }
}

const PROJECTS = [
  { id: 'cHJvamVjdC8x+/=', repository: 'github.com/acme/app', pwd: '/work/app' },
  { id: 'b3RoZXI=', repository: 'github.com/acme/site', pwd: '/work/site' },
] as const

function overview(costUsd = 128.4) {
  return json({
    fetchUser: {
      login: 'ada',
      aiCodeOtel: {
        analytics: {
          totalCostUsd: costUsd,
          totalTokens: 312_400_000,
          totalSessions: 41,
          totalSessionSeconds: 65_400,
          topModels: [
            { model: 'gpt-5.5-codex', totalCost: 20.1 },
            { model: 'claude-opus-5-5', totalCost: 100.2 },
            { model: 'grok-build-1', totalCost: 5 },
            { model: 'claude-haiku-4-5', totalCost: 3.1 },
            { model: 'free-model', totalCost: 0 },
          ],
          dailyAnalytics: [
            { date: '2026-10-02T00:00:00Z', costUsd: 40.4 },
            { date: '2026-10-03T00:00:00Z', costUsd: 88 },
          ],
        },
        projects: { edges: PROJECTS },
        anthropicBlockUsage: {
          fiveHourUtilization: 5,
          fiveHourResetsAt: at(3),
          sevenDayUtilization: 0,
          sevenDayResetsAt: null,
        },
        codexBlockUsage: {
          windows: [
            { limitId: 'codex', limitName: '', usagePercentage: 60, resetsAt: at(3), windowDurationMinutes: 300 },
            { limitId: 'codex-week', limitName: '', usagePercentage: 10, resetsAt: at(-2), windowDurationMinutes: 10_080 },
          ],
        },
        cursorBlockUsage: null,
        antigravityBlockUsage: {
          windows: [
            { limitId: 'g5', groupName: 'Gemini Models', usagePercentage: 0, resetsAt: null, windowDurationMinutes: 300 },
            { limitId: 'c5', groupName: 'Claude Models', usagePercentage: 95, resetsAt: at(1), windowDurationMinutes: 300 },
          ],
        },
      },
    },
  })
}

function project(costUsd = 31.2) {
  return json({
    fetchUser: {
      aiCodeOtel: {
        project: {
          analytics: { totalCostUsd: costUsd, totalTokens: 9_000_000, totalSessions: 12, totalSessionSeconds: 7200 },
        },
      },
    },
  })
}

type Sent = {
  url: string
  auth: string | undefined
  query: string
  variables: { id?: string; filter: { since: string; until: string; timezone?: string } }
}

type World = { token?: string; answer?: (sent: Sent) => Answer | Promise<Answer>; remote?: string; cwd?: () => string }

// The world beneath the plugin: a session in a checkout of acme/app and
// ShellTime's API answering `answer`.
function world(on: On, { token = 'tok-123', answer, remote = 'git@github.com:Acme/app.git', cwd = () => '/work/app' }: World = {}) {
  mock.env(on, { HOME: '/home/me' })
  const clock = mock.clock(on, { now: NOW })

  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('command.register', ($, e) => ({ value: { command: e.name } }))
  on('session.usage', () => ({
    value: {
      startedAt: 0,
      context: { tokens: 84_000, window: 200_000, percent: 42 },
      rateLimits: RATE_LIMITS,
      cost: { usd: 1.234 },
    },
  }))
  on('session.cwd', () => ({ value: cwd() }))
  on('process.run', ($, e) => ({
    value: {
      exitCode: remote === '' ? 128 : 0,
      stdout: e.argv.includes('get-url') ? `${remote}\n` : 'fork\norigin\n',
      stderr: '',
      isStdoutTruncated: false,
      isStderrTruncated: false,
    },
  }))
  on('fs.read', ($, e) =>
    token !== '' && e.path === '/home/me/.shelltime/config.yaml' ? { value: `token: ${token}\n` } : { deny: 'ENOENT' },
  )

  const opened: { id: string; focus?: boolean }[] = []
  on('ui.open', ($, e) => {
    opened.push({ id: e.id, focus: e.focus })
    return { value: { isPlaced: true } }
  })
  on('ui.close', () => ({ value: undefined }))
  on('ui.log', () => ({ value: undefined }))
  const toasts: string[] = []
  on('ui.toast', ($, e) => {
    toasts.push(e.text)
    return { value: undefined }
  })

  const requests: Sent[] = []
  on('http.fetch', async ($, e) => {
    const { query, variables } = JSON.parse(String(e.init?.body)) as Pick<Sent, 'query' | 'variables'>
    const sent = { url: e.url, auth: e.init?.headers?.Authorization, query, variables }
    requests.push(sent)
    if (answer !== undefined) return { value: await answer(sent) }
    return { value: variables.id === undefined ? overview() : project() }
  })

  return { clock, opened, requests, toasts }
}

async function openPane($: Engine, clock: { settle(): Promise<unknown> }) {
  await $.session.start({ cwd: '/work/app', surface: 'terminal', isInteractive: true })
  await $.command.run({ command: 'shelltime', args: '' } as never)
  await clock.settle()
}

function mountPane($: Engine, surface: (typeof SURFACES)[number], columns = 48) {
  return $.ui.mount({
    plugin: PLUGIN,
    surface,
    component: 'Pane',
    requestId: PANE,
    props: {
      title: 'ShellTime',
      isFocused: true,
      bodyColumns: columns,
      placement: 'dock',
      scroll: { offset: 0, bodyRows: 40 },
      view: {},
    },
  })
}

test('/shelltime opens the pane and draws it on every surface', async ($, on) => {
  const { clock, opened, requests } = world(on)
  await openPane($, clock)

  expect(opened).toEqual([{ id: PANE, focus: true }])
  expect(requests).toHaveLength(2)
  expect(requests.every(r => r.url === 'https://api.shelltime.xyz/api/v2/graphql' && r.auth === 'CLI tok-123')).toBe(true)
  // Whole local days: 7 of them, today included.
  expect(requests[0]?.variables.filter.since).toBe(new Date(2026, 8, 28).toISOString())
  expect(requests[0]?.variables.filter.until).toBe(new Date(NOW).toISOString())
  expect(requests[1]?.variables.id).toBe(PROJECTS[0].id)

  for (const surface of SURFACES) {
    const pane = await mountPane($, surface)
    for (const text of [
      '$128.40',
      '312M tokens · 41 sessions · 18h 10m agent time',
      'Since Sep 28, most on Oct 3: $88.00',
      'Opus 5.5',
      '$100.20',
      '1 more model',
      '$3.10',
      'acme/app',
      '12 sessions',
      '$31.20',
      'This session',
      '$1.23',
      'Claude Code',
      '23%',
      '45%',
      'Codex',
      '60%',
      'Antigravity',
      'Gemini Models',
      'unused',
    ]) {
      expect(await pane.find({ type: 'Text', text }), `${surface}: ${text}`).toBeDefined()
    }
    // Claude's own reading wins over ShellTime's, and a window that has reset is gone.
    expect(await pane.find({ type: 'Text', text: /^5%$/ }), surface).toBeUndefined()
    expect(await pane.find({ type: 'Text', text: /^10%$/ }), surface).toBeUndefined()
    // 60% of Codex's window in 2 hours: out in 80 minutes, 100 before the reset.
    expect(await pane.find({ type: 'Text', text: 'Runs out at 13:20, 1h 40m before it resets' }), surface).toBeDefined()

    const links = (await pane.findAll({ type: 'Link' })).map(link => link.props.href)
    // A terminal without hyperlinks writes addresses out, so it gets one.
    expect(links, surface).toEqual([
      ...(surface === 'terminal' ? [] : [`${WEB}/coding-agent/projects/cHJvamVjdC8x%2B%2F%3D`]),
      `${WEB}/coding-agent`,
    ])
    const hasSvg = surface === 'desktop' || surface === 'vscode'
    expect(hasSvg ? await pane.findAll({ type: 'Svg' }) : [1], surface).toHaveLength(1)
    await pane.unmount()
  }
})

test('the bars stay inside a narrow terminal pane', async ($, on) => {
  const { clock } = world(on)
  await openPane($, clock)
  const pane = await mountPane($, 'terminal', 30)
  const bars = (await pane.findAll({ type: 'Text' })).map(node => String(node.text ?? '')).filter(text => /^━+$/.test(text))
  expect(bars.length).toBeGreaterThan(0)
  expect(Math.max(...bars.map(bar => bar.length))).toBeLessThanOrEqual(30 - 7 - 4 - 7 - 3)
  await pane.unmount()
})

test('another range keeps the old numbers until its own arrive, and drops a late answer', async ($, on) => {
  const answers: Record<string, (answer: Answer) => void> = {}
  const { clock, requests } = world(on, {
    answer: sent => {
      if (sent.variables.id !== undefined) return project()
      if (requests.length === 1) return overview()
      return new Promise(resolve => {
        answers[sent.variables.filter.since] = resolve
      })
    },
  })
  await openPane($, clock)
  const pane = await mountPane($, 'terminal')

  await pane.press({ key: 'range-30d' })
  await clock.settle()
  expect(await pane.find({ type: 'Text', text: '$128.40' })).toBeDefined()
  await pane.press({ key: 'range-today' })
  await clock.settle()

  answers[new Date(2026, 9, 4).toISOString()]!(overview(7.5))
  await clock.settle()
  answers[new Date(2026, 8, 5).toISOString()]!(overview(900))
  await clock.settle()

  expect(await pane.find({ type: 'Text', text: '$7.50' })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: '$900.00' })).toBeUndefined()
  // One day has no chart.
  expect(await pane.find({ type: 'Text', text: /^Since / })).toBeUndefined()
  await pane.unmount()
})

test('a project that fails to load keeps its numbers for a while, in the same range', async ($, on) => {
  let isDown = false
  const { clock } = world(on, {
    answer: sent => {
      if (sent.variables.id === undefined) return overview()
      return isDown ? { status: 502, ok: false, headers: {}, text: '' } : project()
    },
  })
  await openPane($, clock)
  const pane = await mountPane($, 'terminal')
  isDown = true
  await pane.press({ key: 'refresh' })
  await clock.settle()
  expect(await pane.find({ type: 'Text', text: '$31.20' })).toBeDefined()

  await clock.advance(5 * 60_000)
  await pane.press({ key: 'refresh' })
  await clock.settle()
  expect(await pane.find({ type: 'Text', text: '$31.20' })).toBeUndefined()

  isDown = false
  await pane.press({ key: 'refresh' })
  await clock.settle()
  expect(await pane.find({ type: 'Text', text: '$31.20' })).toBeDefined()
  isDown = true
  await pane.press({ key: 'range-30d' })
  await clock.settle()
  expect(await pane.find({ type: 'Text', text: '$31.20' })).toBeUndefined()
  await pane.unmount()
})

test('a project that fails to load after the folder changed shows none of the last one', async ($, on) => {
  let folder = '/work/app'
  const { clock } = world(on, {
    cwd: () => folder,
    answer: sent => {
      if (sent.variables.id === undefined) return overview()
      return folder === '/work/app' ? project() : { status: 502, ok: false, headers: {}, text: '' }
    },
  })
  await openPane($, clock)
  const pane = await mountPane($, 'terminal')
  expect(await pane.find({ type: 'Text', text: '$31.20' })).toBeDefined()
  folder = '/work/other'
  await pane.press({ key: 'refresh' })
  await clock.settle()
  expect(await pane.find({ type: 'Text', text: '$31.20' })).toBeUndefined()
  await pane.unmount()
})

test('without a ShellTime token: Claude’s limits, this session and how to connect', async ($, on) => {
  const { clock, requests } = world(on, { token: '' })
  await openPane($, clock)
  expect(requests).toEqual([])
  const pane = await mountPane($, 'terminal')
  expect(await pane.find({ type: 'Text', text: /shelltime init/ })).toBeDefined()
  for (const text of ['$1.23', '23%', '45%']) expect(await pane.find({ type: 'Text', text }), text).toBeDefined()
  expect(await pane.find({ type: 'Text', text: 'Codex' })).toBeUndefined()
  await pane.unmount()
})

test('says what is wrong when ShellTime refuses or does not answer', async ($, on) => {
  let status = 403
  const { clock } = world(on, {
    answer: () => {
      if (status === 0) throw new Error('offline')
      return { status, ok: false, headers: {}, text: JSON.stringify({ code: status, error: 'This token needs agents:read' }) }
    },
  })
  await openPane($, clock)
  const pane = await mountPane($, 'desktop')
  expect(await pane.find({ type: 'Text', text: /refused this computer/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: 'This token needs agents:read' })).toBeDefined()

  status = 0
  await pane.press({ key: 'refresh' })
  await clock.settle()
  expect(await pane.find({ type: 'Text', text: /didn’t answer/ })).toBeDefined()
  expect(await pane.find({ type: 'Text', text: '23%' })).toBeDefined()
  await pane.unmount()
})

test('a folder ShellTime does not know says so, and asks for no project', async ($, on) => {
  const { clock, requests } = world(on, { remote: 'https://github.com/acme/new.git' })
  // The folder is one of another repository's project, which is not this one.
  await openPane($, clock)
  expect(requests).toHaveLength(1)
  const pane = await mountPane($, 'terminal')
  expect(await pane.find({ type: 'Text', text: 'ShellTime has no sessions of this folder yet.' })).toBeDefined()
  await pane.unmount()
})

test('a proxy that signs requests gets none of its own', async ($, on) => {
  const { clock, requests } = world(on, { token: 'proxy-injected' })
  await openPane($, clock)
  expect(requests.map(r => r.auth)).toEqual([undefined, undefined])
})

test('an open pane follows the turns, at most once a minute', async ($, on) => {
  on('turn.complete', () => ({ text: '' }))
  const { clock, requests } = world(on)
  const turn = () => $.turn.complete({ answer: 'Done.', reason: 'answer' } as never)
  await turn()
  await clock.settle()
  expect(requests).toEqual([])

  await openPane($, clock)
  await turn()
  await turn()
  await clock.settle()
  expect(requests).toHaveLength(2)
  await clock.advance(60_000)
  await clock.settle()
  expect(requests).toHaveLength(4)
  // Nothing moves on its own between turns.
  await clock.advance(600_000)
  await clock.settle()
  expect(requests).toHaveLength(4)
})

test('warns once, for every session, that a limit will not last', async ($, on) => {
  mock.store(on)
  on('session.measure', ($, e) => ({ changed: e.changed }))
  const { clock, toasts } = world(on)
  const measure = (percentUsed: number) =>
    $.session.measure({
      context: { tokens: 1, window: 2, percent: 50 },
      rateLimits: [{ kind: 'five_hour', percentUsed, resetsAt: at(3) }],
      changed: ['rateLimits'],
    } as never)

  await measure(23)
  await clock.settle()
  expect(toasts).toEqual([])
  await measure(60)
  await measure(62)
  await clock.settle()
  expect(toasts).toEqual([
    'Claude 5-hour limit: 60% used. At this pace it runs out at 13:20, 1h 40m before it resets. /shelltime shows every limit.',
  ])
  await measure(92)
  await clock.settle()
  expect(toasts).toHaveLength(2)
})

test('says nothing with the warnings turned off', { options: { limitWarnings: false } }, async ($, on) => {
  mock.store(on)
  on('session.measure', ($, e) => ({ changed: e.changed }))
  const { clock, toasts } = world(on)
  await $.session.measure({
    context: { tokens: 1, window: 2, percent: 50 },
    rateLimits: [{ kind: 'five_hour', percentUsed: 60, resetsAt: at(3) }],
    changed: ['rateLimits'],
  } as never)
  await clock.settle()
  expect(toasts).toEqual([])
})
