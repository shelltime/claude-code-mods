import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

const PLUGIN = 'shelltime-last-session'
const SURFACES = ['terminal', 'desktop', 'vscode', 'mobile'] as const
const NOW = new Date(2026, 9, 14, 12).getTime()
const at = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString()

type Answer = { status: number; ok: boolean; headers: Record<string, string>; text: string }

const json = (aiCodeOtel: unknown): Answer => ({
  status: 200,
  ok: true,
  headers: {},
  text: JSON.stringify({ data: { fetchUser: { login: 'ada', aiCodeOtel } } }),
})

const PROJECTS = [
  { id: 'b3RoZXI=', repository: 'github.com/acme/site', pwd: '/work/site' },
  { id: 'cHJvamVjdC8x+/=', repository: 'github.com/acme/app', pwd: '/home/ada/app' },
]

const session = (fields: Record<string, unknown> = {}) => ({
  sessionId: 'before/1',
  clientType: 'codex',
  machineName: 'macbook',
  isCloud: false,
  endTime: at(-2),
  totalCost: 4.2,
  summary: { title: 'Add rate limits', description: 'Added limits to\nthe upload endpoint.' },
  pullRequests: [
    { url: 'https://github.com/acme/app/pull/17', number: 17 },
    { url: 'https://github.com/acme/app/pull/18', number: 18 },
  ],
  ...fields,
})

type World = {
  token?: string
  sessions?: unknown[]
  messages?: unknown[]
  remote?: string
  answer?: () => Promise<Answer>
}

function world(on: On, { token = 'tok-123', sessions = [session()], messages = [], remote, answer }: World = {}) {
  mock.env(on, { HOME: '/home/me' })
  const clock = mock.clock(on, { now: NOW })
  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.id', () => ({ value: 'now-1' }))
  on('session.messages', () => ({ value: messages }) as never)
  on('prompt.submit', ($, e) => ({ text: e.text }) as never)
  on('process.run', ($, e) => ({
    value: {
      exitCode: 0,
      stdout: e.argv.includes('get-url') ? `${remote ?? 'git@github.com:Acme/app.git'}\n` : 'origin\n',
      stderr: '',
      isStdoutTruncated: false,
      isStderrTruncated: false,
    },
  }))
  on('fs.read', ($, e) =>
    token !== '' && e.path === '/home/me/.shelltime/config.yaml' ? { value: `token: ${token}\n` } : { deny: 'ENOENT' },
  )
  const logs: string[] = []
  on('ui.log', ($, e) => {
    logs.push(e.text)
    return { value: undefined }
  })
  const requests: { url: string; auth?: string; body: string; variables: Record<string, unknown> }[] = []
  on('http.fetch', async ($, e) => {
    const body = String(e.init?.body)
    const { variables } = JSON.parse(body) as { variables: Record<string, unknown> }
    requests.push({ url: e.url, auth: e.init?.headers?.Authorization, body, variables })
    if (variables.filter === undefined) return { value: json({ projects: { edges: PROJECTS } }) }
    return { value: answer === undefined ? json({ sessionSearch: { edges: sessions } }) : await answer() }
  })
  return { clock, logs, requests }
}

const start = ($: Engine, isInteractive = true) =>
  $.session.start({ cwd: '/work/app', surface: isInteractive ? 'terminal' : null, isInteractive })

const submit = ($: Engine) => $.prompt.submit({ text: 'Go on', origin: { kind: 'composer' } } as never)

function mount($: Engine, surface: (typeof SURFACES)[number] = 'terminal') {
  return $.ui.mount({
    plugin: PLUGIN,
    surface,
    component: 'AbovePrompt',
    props: {
      hasSurvey: false,
      isCollapsed: false,
      isWorking: false,
      maxRows: 10,
      bodyColumns: 80,
      scroll: { offset: 0, bodyRows: 10 },
      view: {},
    },
  } as never)
}

// The row's lines; none while there is nothing to show.
async function lines($: Engine, surface: (typeof SURFACES)[number] = 'terminal') {
  const row = await mount($, surface)
  const texts = (await row.findAll({ type: 'Text' })).map(text => text.text)
  const links = (await row.findAll({ type: 'Link' })).map(link => link.props.href)
  await row.unmount()
  return { texts, links }
}

const NOTHING = { texts: [], links: [] }

test('a new session shows the last one of the repository until the first prompt', async ($, on) => {
  const { clock, requests } = world(on)
  await start($)
  await clock.settle()

  expect(requests.map(r => [r.url, r.auth])).toEqual([
    ['https://api.shelltime.xyz/api/v2/graphql', 'CLI tok-123'],
    ['https://api.shelltime.xyz/api/v2/graphql', 'CLI tok-123'],
  ])
  // The repository's project, though its last session ran in another folder;
  // and no `since`, which a free account could be refused for.
  expect(requests[1]?.variables.filter).toEqual({ projectId: PROJECTS[1]?.id })
  // Neither the remote nor the folder leaves the computer.
  expect(requests.some(r => /acme|\/work/i.test(r.body))).toBe(false)

  for (const surface of SURFACES) {
    const { texts, links } = await lines($, surface)
    expect(texts, surface).toEqual([
      'Last session here · 2h ago on macbook · Codex · $4.20',
      ...(surface === 'terminal' ? ['+1 more'] : []),
      'Add rate limits',
      'Added limits to the upload endpoint.',
    ])
    expect(links, surface).toEqual([
      'https://github.com/acme/app/pull/18',
      ...(surface === 'terminal'
        ? []
        : [
            'https://github.com/acme/app/pull/17',
            'https://shelltime.xyz/users/ada/coding-agent/session/before%2F1',
          ]),
    ])
  }

  await submit($)
  expect(await lines($)).toEqual(NOTHING)
})

test('passes over this session and those that did nothing', async ($, on) => {
  const nothing = { summary: null, pullRequests: [], totalCost: 0 }
  const { clock } = world(on, {
    sessions: [
      session({ sessionId: 'now-1', machineName: 'here' }),
      session({ sessionId: 'empty', machineName: 'empty', ...nothing }),
      session({ clientType: 'cursor', isCloud: true, summary: null }),
    ],
  })
  await start($)
  await clock.settle()
  expect((await lines($)).texts).toEqual(['Last session here · 2h ago in the cloud · Grok Build · $4.20', '+1 more'])
})

test('an answer that comes after the first prompt is not shown', async ($, on) => {
  let respond = (_: Answer) => {}
  const { clock } = world(on, { answer: () => new Promise(resolve => (respond = resolve)) })
  await start($)
  await clock.settle()
  await submit($)
  respond(json({ sessionSearch: { edges: [session()] } }))
  await clock.settle()
  expect(await lines($)).toEqual(NOTHING)
})

test('a resumed session and one without a person ask nothing', async ($, on) => {
  const { clock, requests } = world(on, { messages: [{ role: 'user', text: 'hi', toolUses: [] }] })
  await start($)
  await start($, false)
  await clock.settle()
  expect(requests).toEqual([])
})

test('signed out, nothing is sent or shown', async ($, on) => {
  const { clock, requests } = world(on, { token: '' })
  await start($)
  await clock.settle()
  expect(requests).toEqual([])
  expect(await lines($)).toEqual(NOTHING)
})

test('shows nothing for a repository ShellTime does not know', async ($, on) => {
  const { clock, requests } = world(on, { remote: 'https://github.com/acme/new.git' })
  await start($)
  await clock.settle()
  expect(requests).toHaveLength(1)
  expect(await lines($)).toEqual(NOTHING)
})

test('shows nothing of a session left more than a month ago', async ($, on) => {
  const { clock } = world(on, { sessions: [session({ endTime: at(-24 * 31) })] })
  await start($)
  await clock.settle()
  expect(await lines($)).toEqual(NOTHING)
})

test('a refusal is only logged', async ($, on) => {
  const { clock, logs } = world(on, { answer: async () => ({ status: 403, ok: false, headers: {}, text: '{}' }) })
  await start($)
  await clock.settle()
  expect(logs).toEqual(['shelltime-last-session: HTTP 403'])
  expect(await lines($)).toEqual(NOTHING)
})
