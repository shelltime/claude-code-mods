import { expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On, PromptOrigin } from 'claude-code'

const BODY = 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'
const OPENAI = `sk-${'proj'}-${BODY}`
const GITHUB = `gh${'p'}_${BODY.slice(0, -4)}Zz9Y`
const ENV = `PORT=3000\nOPENAI_API_KEY=${OPENAI}\n`

type Saved = { name: string; maskedValue: string }
type World = {
  token?: string
  items?: Saved[]
  // What the person picks; undefined dismisses the question.
  answer?: string
  status?: { list?: number; save?: number }
  files?: Record<string, string>
  isNobody?: boolean
  // What a search shows.
  found?: string
  home?: string
  isLost?: boolean
}

// The world beneath the plugin: a person who answers, ShellTime's Vault, the
// files of /work/app, and the engine taking prompts and running tools.
function world(on: On, { token = 'tok-123', items = [], answer, status = {}, files = {}, isNobody = false, found, home = '/home/me', isLost = false }: World = {}) {
  mock.env(on, { HOME: home })
  const seen = {
    questions: [] as { question: string; options: string[] }[],
    requests: [] as { method: string; url: string; auth?: string; body?: unknown }[],
    toasts: [] as string[],
    logs: [] as string[],
    ran: [] as string[],
  }
  const all: Record<string, string> = {
    '/home/me/.shelltime/config.yaml': `token: ${token}\n`,
    ...files,
  }
  const missing = (path: string) => new Error(`ENOENT: ${path}`)

  on('session.start', ($, e) => ({ cwd: e.cwd }))
  on('session.cwd', () => {
    if (isLost && seen.ran.length > 0) throw new Error('no folder')
    return { value: '/work/app' }
  })
  on('command.register', ($, e) => ({ value: { command: e.name } }))
  on('fs.read', ($, e) => {
    const text = all[e.path]
    if (text === undefined) throw missing(e.path)
    return { value: text }
  })
  on('fs.stat', ($, e) => {
    const text = all[e.path]
    if (text === undefined) throw missing(e.path)
    return { value: { kind: 'file', size: text.length, mtimeMs: 0, isLink: false } }
  })
  on('fs.list', ($, e) => {
    const dir = e.path === '/' ? '' : e.path
    const under = Object.entries(all).filter(([path]) => path.startsWith(`${dir}/`))
    const names = new Set(under.map(([path]) => path.slice(dir.length + 1).replace(/\/.*/, '')))
    return {
      value: [...names].map(name => {
        const text = all[`${dir}/${name}`]
        return { name, kind: text === undefined ? ('dir' as const) : ('file' as const), size: text?.length ?? 0, mtimeMs: 0, isLink: false }
      }),
    }
  })
  on('http.fetch', ($, e) => {
    const { method = 'GET', headers = {}, body } = e.init ?? {}
    seen.requests.push({ method, url: e.url, auth: headers.Authorization, ...(body === undefined ? {} : { body: JSON.parse(String(body)) as unknown }) })
    const code = (method === 'PUT' ? status.save : status.list) ?? 200
    const text = code === 200 ? JSON.stringify(method === 'PUT' ? { item: {}, created: true } : { items }) : JSON.stringify({ code, error: 'the vault is unavailable' })
    return { value: { status: code, ok: code === 200, headers: {}, text } }
  })
  on('ui.toast', ($, e) => {
    seen.toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.log', ($, e) => {
    seen.logs.push(e.text)
    return { value: undefined }
  })
  on('prompt.submit', ($, e) => ({ text: e.text, context: e.context, origin: e.origin }))
  on('tool.call', ($, e) => {
    if (e.tool !== 'AskUserQuestion') {
      seen.ran.push(e.tool)
      return { result: found === undefined ? {} : e.tool === 'Bash' ? { stdout: found, stderr: '' } : { numFiles: 1, filenames: [], content: found } }
    }
    const [asked] = e.questions
    if (isNobody) return { deny: 'no tool named "AskUserQuestion" in this session' }
    if (asked === undefined || answer === undefined) return { deny: 'The user dismissed it' }
    seen.questions.push({ question: asked.question, options: asked.options.map(({ label }) => label) })
    return { result: { questions: e.questions, answers: { [asked.question]: answer } } }
  })
  return seen
}

const start = ($: Engine, isInteractive = true) =>
  $.session.start({ cwd: '/work/app', surface: isInteractive ? 'terminal' : null, isInteractive })
const submit = ($: Engine, text: string, origin: PromptOrigin = { kind: 'composer' }) => $.prompt.submit({ text, wait: false, origin })

test('saves a pasted key to Vault and sends its name', async ($, on) => {
  const seen = world(on, { answer: 'Save as OPENAI_API_KEY' })
  await start($)
  const sent = await submit($, `call the API with ${OPENAI}, please`)
  expect(sent.text).toBe('call the API with [OPENAI_API_KEY in Vault], please')
  expect(sent.context?.join()).toContain('shelltime vault run --names OPENAI_API_KEY -- ')
  expect(seen.questions).toHaveLength(1)
  expect(seen.requests).toEqual([
    { method: 'GET', url: 'https://api.shelltime.xyz/api/v1/vault', auth: 'CLI tok-123' },
    {
      method: 'PUT',
      url: 'https://api.shelltime.xyz/api/v1/vault/OPENAI_API_KEY',
      auth: 'CLI tok-123',
      body: { value: OPENAI, description: 'Saved from a Claude Code prompt', tags: [] },
    },
  ])
  expect(seen.toasts).toEqual(['Saved OPENAI_API_KEY to ShellTime Vault. Claude sees only the name.'])
  expect(JSON.stringify([sent, seen.questions, seen.logs, seen.toasts])).not.toContain(BODY)
})

test('takes another name typed in the answer', async ($, on) => {
  const seen = world(on, { answer: 'staging_key' })
  await start($)
  expect((await submit($, `use ${OPENAI}`)).text).toBe('use [STAGING_KEY in Vault]')
  expect(seen.requests.at(-1)?.url).toBe('https://api.shelltime.xyz/api/v1/vault/STAGING_KEY')
})

test('never replaces a secret that is already in Vault', async ($, on) => {
  const seen = world(on, { answer: 'Save as OPENAI_API_KEY_2', items: [{ name: 'OPENAI_API_KEY', maskedValue: '********0000' }] })
  await start($)
  expect((await submit($, `use ${OPENAI}`)).text).toBe('use [OPENAI_API_KEY_2 in Vault]')
  expect(seen.questions[0]?.options[0]).toBe('Save as OPENAI_API_KEY_2')
})

test('refuses a typed name that is taken, or is none', async ($, on) => {
  const taken = world(on, { answer: 'openai_api_key', items: [{ name: 'OPENAI_API_KEY', maskedValue: '********0000' }] })
  await start($)
  expect((await submit($, `use ${OPENAI}`)).drop).toBe('Not sent: Vault already has another OPENAI_API_KEY.')
  expect(taken.requests.map(({ method }) => method)).toEqual(['GET'])
})

test('a key Vault already has is used, not saved again', async ($, on) => {
  const seen = world(on, { answer: 'Use MY_KEY from Vault', items: [{ name: 'MY_KEY', maskedValue: `********${BODY.slice(-4)}` }] })
  await start($)
  expect((await submit($, `use ${OPENAI}`)).text).toBe('use [MY_KEY in Vault]')
  expect(seen.requests.map(({ method }) => method)).toEqual(['GET'])
  expect(seen.toasts).toEqual([])
})

test('several keys are one question', async ($, on) => {
  const seen = world(on, { answer: 'Save all 2 to Vault' })
  await start($)
  const sent = await submit($, `OPENAI_API_KEY=${OPENAI}\n${GITHUB} and ${OPENAI} again`)
  expect(sent.text).toBe('OPENAI_API_KEY=[OPENAI_API_KEY in Vault]\n[GITHUB_TOKEN in Vault] and [OPENAI_API_KEY in Vault] again')
  expect(seen.questions).toHaveLength(1)
  expect(seen.requests.filter(({ method }) => method === 'PUT')).toHaveLength(2)
})

test('sends without the key, saving nothing', async ($, on) => {
  const seen = world(on, { answer: 'Send without it' })
  await start($)
  const sent = await submit($, `use ${OPENAI}`)
  expect(sent.text).toBe('use [OpenAI key removed]')
  expect(sent.context?.join()).toContain('not in Vault')
  expect(seen.requests.map(({ method }) => method)).toEqual(['GET'])
})

test('asks about a key sent as typed once', async ($, on) => {
  const seen = world(on, { answer: 'Send as typed' })
  await start($)
  const text = `use ${OPENAI}`
  expect((await submit($, text)).text).toBe(text)
  expect((await submit($, `${text} again`)).text).toBe(`${text} again`)
  expect(seen.questions).toHaveLength(1)
})

test('a dismissed question sends nothing', async ($, on) => {
  const seen = world(on)
  await start($)
  expect((await submit($, `use ${OPENAI}`)).drop).toContain('Not sent.')
  expect(seen.requests.map(({ method }) => method)).toEqual(['GET'])
})

test('a save that fails sends nothing', async ($, on) => {
  world(on, { answer: 'Save as OPENAI_API_KEY', status: { save: 503 } })
  await start($)
  expect((await submit($, `use ${OPENAI}`)).drop).toBe('Not sent: saving OPENAI_API_KEY to Vault failed, the vault is unavailable.')
})

for (const [why, options, said] of [
  ['signed out', { token: '' }, 'run `shelltime init`'],
  ['Vault unavailable', { status: { list: 503 } }, 'the vault is unavailable'],
] as const) {
  test(`${why}: offers to leave the key out`, async ($, on) => {
    const seen = world(on, { ...options, answer: 'Send without it' })
    await start($)
    expect((await submit($, `use ${OPENAI}`)).text).toBe('use [OpenAI key removed]')
    expect(seen.questions[0]?.options).toEqual(['Send without it', 'Send as typed'])
    expect(seen.questions[0]?.question).toContain(said)
  })
}

test('a script has nobody to ask, so its prompt goes as it is', async ($, on) => {
  const seen = world(on, { isNobody: true })
  await start($, false)
  const text = `use ${OPENAI}`
  expect((await submit($, text, { kind: 'sdk' })).text).toBe(text)
  expect(seen.logs.join()).toContain('nobody to ask')
  expect(seen.logs.join()).not.toContain(BODY)
})

test('asks only about what the person wrote', async ($, on) => {
  const seen = world(on)
  await start($)
  await submit($, `finished: ${OPENAI}`, { kind: 'task-notification' })
  await submit($, 'explain src/config.ts')
  expect(seen.questions).toEqual([])
  expect(seen.requests).toEqual([])
})

test('stops a command or a read that shows a secret', async ($, on) => {
  const seen = world(on, { files: { '/work/app/.env': ENV, '/work/app/.env.example': 'OPENAI_API_KEY=\n' } })
  await start($)
  for (const call of [
    { tool: 'Bash', command: 'cat .env' },
    { tool: 'Bash', command: 'cat .env*' },
    { tool: 'Bash', command: 'grep -rn OPENAI .' },
    { tool: 'Bash', command: 'cat ./.env' },
    { tool: 'Read', file_path: '/work/app/.env' },
    { tool: 'Grep', pattern: 'KEY', path: '/work/app/.env', output_mode: 'content' },
  ] as const) {
    const answer = await $.tool.call(call)
    expect(answer.deny, JSON.stringify(call)).toContain('.env')
    expect(answer.deny).toContain('/vault-guard off')
  }
  expect((await $.tool.call({ tool: 'Bash', command: 'gh auth token' })).deny).toContain('a GitHub token')
  expect(seen.ran).toEqual([])
})

test('runs everything else', async ($, on) => {
  const seen = world(on, { files: { '/work/app/.env': ENV, '/work/app/.env.example': 'OPENAI_API_KEY=\n' } })
  await start($)
  for (const call of [
    { tool: 'Bash', command: 'cut -d= -f1 .env' },
    { tool: 'Bash', command: 'cat .env.example missing.env' },
    { tool: 'Bash', command: 'cat *' },
    { tool: 'Bash', command: 'npm test' },
    { tool: 'Read', file_path: '/work/app/.env.example' },
    { tool: 'Read', file_path: '/work/app/missing.env' },
    { tool: 'Grep', pattern: 'KEY', path: '/work/app/.env', output_mode: 'files_with_matches' },
  ] as const) {
    expect((await $.tool.call(call)).deny, JSON.stringify(call)).toBeUndefined()
  }
  expect(seen.ran).toHaveLength(7)
})

test('stops a search that reaches a secret in a folder below', async ($, on) => {
  const seen = world(on, { files: { '/work/app/config/dev/.env': ENV, '/work/app/node_modules/x/.env': ENV } })
  await start($)
  for (const command of ['grep -rn OPENAI .', 'grep -rn OPENAI', 'grep -rn OPENAI config', 'grep -rn OPENAI conf*', 'rg -uu OPENAI']) {
    expect((await $.tool.call({ tool: 'Bash', command })).deny, command).toContain('Leave it out of the search with `--exclude=.env`, `-g \'!.env\'` for rg, `--ignore .env` for ag. See the names alone with `cut -d= -f1 config/dev/.env`')
  }
  for (const command of ['grep -rn PORT .', 'grep -rn --include=*.ts OPENAI .', 'grep -rln OPENAI .', 'grep -rn OPENAI node_modules/y', 'rg OPENAI', 'grep -rn --exclude-dir=dev OPENAI .', "rg -uu -g '!config/dev/.env' OPENAI", "rg -uu -g '!config/dev/.env' OPENAI config"]) {
    expect((await $.tool.call({ tool: 'Bash', command })).deny, command).toBeUndefined()
  }
  expect(seen.ran).toHaveLength(8)
})

test('searches from the top of the disk and the home folder too', async ($, on) => {
  world(on, { files: { '/srv/app/.env': ENV, '/home/me/notes/.env': ENV } })
  await start($)
  for (const command of ['grep -rn OPENAI /', 'grep -rn OPENAI /s*']) {
    expect((await $.tool.call({ tool: 'Bash', command })).deny, command).toContain('/srv/app/.env')
  }
  for (const command of ['grep -rn OPENAI $HOME', 'grep -rn OPENAI "${HOME}"', 'grep -rn OPENAI ~', 'cat ~/notes/.env']) {
    expect((await $.tool.call({ tool: 'Bash', command })).deny, command).toContain('/home/me/notes/.env')
  }
})

test('says how to leave a file with a space in its path out, and one named outright', async ($, on) => {
  world(on, { files: { '/work/app/my docs/.env': ENV, '/work/app/conf/prod.env': ENV } })
  await start($)
  expect((await $.tool.call({ tool: 'Bash', command: 'grep -rn OPENAI .' })).deny).toContain("`cut -d= -f1 'my docs/.env'`")
  expect((await $.tool.call({ tool: 'Bash', command: 'grep -rn OPENAI "my docs/.env"' })).deny).not.toContain('--exclude')
  const byGlob = await $.tool.call({ tool: 'Bash', command: 'grep -rn OPENAI conf/*.env' })
  expect(byGlob.deny).toContain('conf/prod.env')
  expect(byGlob.deny).not.toContain('--exclude')
})

test('takes ~ for a name when there is no home folder', async ($, on) => {
  world(on, { home: '', files: { '/srv/app/.env': ENV } })
  await start($)
  expect((await $.tool.call({ tool: 'Bash', command: 'grep -rn OPENAI ~' })).deny).toBeUndefined()
})

test('withholds what a search shows of a file it had not looked at', async ($, on) => {
  const vendor = Object.fromEntries(Array.from({ length: 1100 }, (_, i) => [`/work/app/a/${i}/x.ts`, '']))
  const seen = world(on, { found: `./a/b/c/d/.env:2:OPENAI_API_KEY=${OPENAI}`, files: { ...vendor, '/work/app/a/b/c/d/.env': ENV } })
  await start($)
  const answer = await $.tool.call({ tool: 'Bash', command: 'grep -rn OPENAI .' })
  expect(answer.deny).toContain('secrets in a/b/c/d/.env')
  expect(JSON.stringify(answer)).not.toContain(BODY)
  expect((await $.tool.call({ tool: 'Bash', command: 'npm test' })).deny).toBeUndefined()
  expect(seen.ran).toHaveLength(2)
})

test('withholds what Grep found in a secret file, and nothing else', async ($, on) => {
  world(on, { found: `src/a.ts:3:env.OPENAI_API_KEY\nconfig/.env:2:OPENAI_API_KEY=${OPENAI}` })
  await start($)
  for (const path of [{}, { path: '/work/app' }]) {
    const answer = await $.tool.call({ tool: 'Grep', pattern: 'KEY', output_mode: 'content', ...path })
    expect(answer.deny).toContain('config/.env')
    expect(JSON.stringify(answer)).not.toContain(BODY)
  }
})

test('withholds a secret with no folder to name it from, the search run once', async ($, on) => {
  const seen = world(on, { isLost: true, found: `config/.env:2:OPENAI_API_KEY=${OPENAI}` })
  await start($)
  const answer = await $.tool.call({ tool: 'Bash', command: 'git grep KEY' })
  expect(answer.deny).toContain('config/.env')
  expect(JSON.stringify(answer)).not.toContain(BODY)
  expect(seen.ran).toEqual(['Bash'])
})

test('leaves what Grep found elsewhere', async ($, on) => {
  world(on, { found: 'src/a.ts:3:env.OPENAI_API_KEY\nconfig/.env.example:2:OPENAI_API_KEY=' })
  await start($)
  expect((await $.tool.call({ tool: 'Grep', pattern: 'KEY', output_mode: 'content' })).deny).toBeUndefined()
})

test('/vault-guard off lets it all through, on stops it again', async ($, on) => {
  const seen = world(on, { files: { '/work/app/.env': ENV } })
  await start($)
  const run = async (args: string) => (await $.command.run({ command: 'vault-guard', args } as never)).text
  expect(await run('')).toContain('is on')
  expect(await run('off')).toContain('is off')
  expect((await submit($, `use ${OPENAI}`)).text).toBe(`use ${OPENAI}`)
  expect((await $.tool.call({ tool: 'Bash', command: 'cat .env' })).deny).toBeUndefined()
  expect(await run('on')).toContain('is on')
  expect((await $.tool.call({ tool: 'Bash', command: 'cat .env' })).deny).toBeDefined()
  expect(seen.questions).toEqual([])
})

test('each half can be switched off in the settings', { options: { guardPrompts: false, guardCommands: false } }, async ($, on) => {
  const seen = world(on)
  await start($)
  expect((await submit($, `use ${OPENAI}`)).text).toBe(`use ${OPENAI}`)
  expect((await $.tool.call({ tool: 'Bash', command: 'gh auth token' })).deny).toBeUndefined()
  expect(seen.questions).toEqual([])
})
