import { expect, test } from 'claude-code/testing'

import { findSecrets, holdsSecrets, isSecretFile, isSecretName, preview } from './secrets'

// Put together here, so no scanner takes a made-up key for a real one.
const BODY = 'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'
const OPENAI = `sk-${'proj'}-${BODY}`
const GITHUB = `gh${'p'}_${BODY}`

const names = (text: string) => findSecrets(text).map(({ name }) => name)
const values = (text: string) => findSecrets(text).map(({ value }) => value)

test('finds a key by its shape, whatever stands around it', () => {
  for (const text of [`use ${OPENAI} for this`, `"${OPENAI}"`, `(${OPENAI}).`, `Bearer ${OPENAI}, please`, `key:${OPENAI}`]) {
    expect(values(text), text).toEqual([OPENAI])
  }
  expect(names(`${OPENAI} and ${GITHUB}`)).toEqual(['OPENAI_API_KEY', 'GITHUB_TOKEN'])
  expect(names(`sk-${'ant'}-api03-${BODY}`)).toEqual(['ANTHROPIC_API_KEY'])
  expect(names(`sk_${'live'}_${BODY}`)).toEqual(['STRIPE_SECRET_KEY'])
})

test('a private key is one secret, a certificate none', () => {
  const pem = (kind: string) => `-----BEGIN ${kind}-----\n${BODY}\n${BODY}\n-----END ${kind}-----`
  expect(values(`deploy with\n${pem('RSA PRIVATE KEY')}\nthanks`)).toEqual([pem('RSA PRIVATE KEY')])
  expect(names(pem('PRIVATE KEY'))).toEqual(['PRIVATE_KEY'])
  expect(values(pem('CERTIFICATE'))).toEqual([])
})

test('a database address counts with a password, away from this machine', () => {
  const address = 'postgres://app:q8Zt3nWv@db.acme.dev:5432/app?sslmode=require'
  expect(values(`connect to ${address}.`)).toEqual([address])
  expect(names(address)).toEqual(['DATABASE_URL'])
  expect(names('rediss://default:q8Zt3nWv@cache.acme.dev:6379')).toEqual(['REDIS_URL'])
  for (const text of [
    'postgres://postgres:q8Zt3nWv@localhost:5432/app',
    'postgres://postgres:postgres@db:5432/app',
    'postgres://app:password@db.acme.dev/app',
    'postgres://app:$DB_PASSWORD@db.acme.dev/app',
    'postgres://db.acme.dev/app',
  ]) {
    expect(values(text), text).toEqual([])
  }
})

test('takes the name a secret is given to', () => {
  expect(names(`STAGING_OPENAI_KEY=${OPENAI}`)).toEqual(['STAGING_OPENAI_KEY'])
  // Says less than the service does.
  expect(names(`API_KEY=${OPENAI}`)).toEqual(['OPENAI_API_KEY'])
  expect(names('DB_PASSWORD="q8Zt3nWv"')).toEqual(['DB_PASSWORD'])
  expect(names('{ "clientSecret": "q8Zt3nWvK2xP9" }')).toEqual(['CLIENT_SECRET'])
})

test('leaves what only looks like a secret', () => {
  for (const text of [
    'sk-learn-pipeline-with-a-long-name',
    'the token: abcdefghijkl is wrong',
    'const token = await getAccessToken2(config)',
    'token: process.env.GITHUB_TOKEN2',
    'API_KEY=your-api-key-1234',
    `OPENAI_API_KEY=sk-${'proj'}-xxxxxxxxxxxxxxxxxxxx1`,
    'API_KEY=$OPENAI_API_KEY',
    'MAX_TOKENS=4096',
    'total_tokens: 1234567890123',
    'PASSWORD=changeme123',
    'SECRET_KEY_FILE=/run/secrets/key1',
    'commit 9be2a2085f7aea8b063fe607b16e2cfe9690768f',
    'https://user@example.com/path1',
    'passwordHash: bcrypt.hashSync(input, 10)',
    `AKIA${'IOSFODNN7'}ABCDEFG`,
  ]) {
    expect(values(text), text).toEqual([])
  }
})

test('knows a secret by its name', () => {
  for (const name of ['DB_PASSWORD', 'apiKey', 'x-api-key', 'GITHUB_TOKEN', 'client_secret']) expect(isSecretName(name), name).toBe(true)
  for (const name of ['PATH', 'TOKENS', 'KEYBOARD', 'PASSED', 'user.signingkey']) expect(isSecretName(name), name).toBe(false)
})

test('shows no more of a secret than Vault does', () => {
  expect(findSecrets(OPENAI).map(preview)).toEqual(['sk-proj-…q7R8'.replace('q7R8', OPENAI.slice(-4))])
  expect(findSecrets('DB_PASSWORD=q8Zt3nWv').map(preview)).toEqual([''])
})

test('a file counts by its name and by what is in it', () => {
  for (const path of ['/app/.env', '.env.local', '/app/prod.env', '~/.npmrc', '/home/me/.aws/credentials', 'certs/server.key', 'id_ed25519']) {
    expect(isSecretFile(path), path).toBe(true)
  }
  for (const path of ['/app/env.ts', 'README.md', 'src/keys.ts', 'environment', 'secrets.go']) expect(isSecretFile(path), path).toBe(false)
  expect(holdsSecrets('/app/.env', 'PORT=3000\nNODE_ENV=production')).toBe(false)
  expect(holdsSecrets('/app/.env.example', 'API_KEY=\nDB_PASSWORD=your-password')).toBe(false)
  expect(holdsSecrets('/app/.env', 'PORT=3000\nDB_PASSWORD=q8Zt3nWv')).toBe(true)
  expect(holdsSecrets('/home/me/.netrc', 'machine api.acme.dev login me password hunter2')).toBe(true)
  expect(holdsSecrets('/home/me/.pgpass', 'db.acme.dev:5432:app:me:hunter2')).toBe(true)
})
