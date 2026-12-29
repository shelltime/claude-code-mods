import { expect, test } from 'claude-code/testing'

import { findLeaks, leaksFile, searchesFile, secretInResult } from './commands'

const ENV = 'PORT=3000\nDB_PASSWORD=q8Zt3nWv\nAPP_NAME=notes'

// Whether a command shows a secret, with every file it reads holding ENV.
const isLeak = (command: string) =>
  findLeaks(command).some(leak => leak.kind === 'command' || leaksFile('/app/.env', ENV, leak.stages))

test('stops what prints a secret', () => {
  for (const command of [
    'cat .env',
    'cat < .env',
    'cd app && cat .env.local 2>/dev/null',
    'sudo head -20 .env',
    'sudo -u deploy cat .env',
    'sudo -A cat .env',
    'sudo -u deploy -E NODE_ENV=test cat .env',
    'timeout 5 cat .env',
    'timeout -s KILL 5 cat .env',
    'nice -n 5 cat .env',
    'env -u HOME cat .env',
    "env -S 'cat .env'",
    'env -S"cat -n" .env',
    "env -iS 'cat .env'",
    'env -iu HOME cat .env',
    'sudo -nu deploy cat .env',
    'env --split-string="NODE_ENV=test cat" .env',
    'cat .env | sort | head',
    'cat .env | tee /tmp/copy',
    'cat .env | cut -d= -f2',
    'grep PASSWORD .env',
    'grep -ePASSWORD .env',
    'grep -ne PASSWORD .env',
    'grep --regexp=PASSWORD .env',
    'grep -e PORT -e PASSWORD .env',
    'grep -f words .env',
    'grep -nf words .env',
    'cat .env | grep --file=words',
    'grep -E "PORT|DB_" .env',
    "grep 'PORT\\|DB_' .env",
    'grep -v PORT .env',
    'grep -o "DB_.*" .env',
    "sed -n '1,20p' .env",
    "sed -e '1,20p' .env",
    'tail -n 5 .env',
    "awk '{print}' .env",
    "sed 's/PORT=3000/PORT=3001/' .env",
    '(cat .env)',
    'if [ -f .env ]; then cat .env; fi',
    'echo "$(cat .env)"',
    "bash -c 'cat .env'",
    'shelltime vault get OPENAI_API_KEY --full',
    'shelltime vault export --all',
    'shelltime vault run --names OPENAI_API_KEY -- env',
    "shelltime vault run --names MY_THING -- sh -c 'echo $MY_THING'",
    'env',
    'printenv | sort',
    'env | grep -i key',
    'export -p',
    'printenv OPENAI_API_KEY',
    'echo $GITHUB_TOKEN',
    'echo "token: ${GITHUB_TOKEN}"',
    'echo "$GITHUB_TOKEN" | base64',
    'gh auth token',
    'gh auth token 2>&1 | head -1',
    'aws secretsmanager get-secret-value --secret-id app | jq -r .SecretString',
    'kubectl -n app get secret db -o yaml',
    'security find-generic-password -s app -w',
    'op read op://dev/app/key',
  ]) {
    expect(isLeak(command), command).toBe(true)
  }
})

test('leaves what keeps it out of the output', () => {
  for (const command of [
    'cat .env > .env.backup',
    'cp .env .env.local',
    'cat .env | wc -l',
    'sudo -u deploy ls',
    'timeout 5',
    "env -S 'npm test'",
    'env -S',
    'cut -d= -f1 .env',
    'cat .env | cut -d= -f1',
    "sed 's/=.*/=***/' .env",
    "awk -F= '{print $1}' .env",
    'grep PORT .env',
    'grep -ePORT .env',
    'grep -e PORT -e HOST .env',
    'grep -c PASSWORD .env',
    'grep -q PASSWORD .env && echo yes',
    "grep -o '^[A-Z_]*' .env",
    "sed -i 's/PORT=3000/PORT=3001/' .env",
    'echo "PORT=3001" >> .env',
    'echo hi | tee -a .env',
    'cat > .env <<EOF\nDB_PASSWORD=$DB_PASSWORD\nEOF',
    'source .env && npm test',
    'shelltime vault get OPENAI_API_KEY',
    'shelltime vault get APNS_KEY --full -o key.p8',
    'shelltime vault export --all -o .env',
    'eval "$(shelltime vault export --tags dev --format shell)"',
    'shelltime vault run --names OPENAI_API_KEY -- npm test',
    "shelltime vault run --names OPENAI_API_KEY -- sh -c 'curl -H \"Authorization: Bearer $OPENAI_API_KEY\" https://api.openai.com/v1/models'",
    'env | cut -d= -f1',
    'env | grep -i proxy',
    'env NODE_ENV=test npm test',
    'printenv HOME',
    'export PORT=3000',
    'set -e',
    'echo "$PASS passed"',
    '[ -n "$GITHUB_TOKEN" ] && echo set',
    'echo ${GITHUB_TOKEN:+set}',
    'echo "${#GITHUB_TOKEN}"',
    "echo '$GITHUB_TOKEN'",
    'echo "$TOKEN" | docker login -u me --password-stdin',
    'gh auth token | docker login ghcr.io -u me --password-stdin',
    'TOKEN=$(gh auth token) npm publish',
    'curl -H "Authorization: Bearer $(gh auth token)" https://api.github.com/user',
    'gh auth status',
    'kubectl get secrets',
    'kubectl get secret db -o name',
    'aws secretsmanager list-secrets',
    'git commit -m "cat .env"',
  ]) {
    expect(isLeak(command), command).toBe(false)
  }
})

test('names the files a command reads', () => {
  const files = (command: string) => findLeaks(command).flatMap(leak => (leak.kind === 'file' ? [[leak.path, leak.isFolder]] : []))
  expect(files('head -n 5 a.env b.env')).toEqual([['a.env', false], ['b.env', false]])
  expect(files('grep -rn KEY .')).toEqual([['.', true]])
  expect(files('grep -r KEY')).toEqual([['.', true]])
  expect(files('rg KEY')).toEqual([])
  expect(files('rg --hidden KEY src')).toEqual([['src', true]])
  expect(files('rg some-user src')).toEqual([['src', false]])
  for (const pattern of ['-e KEY', '-eKEY', '--regexp=KEY', '-f words', '-fkeys', '--file words', '--file=words', '-nf words']) {
    expect(files(`grep ${pattern} .env`), pattern).toEqual([['.env', false]])
  }
  expect(files('grep -rn -- -gcc src')).toEqual([['src', true]])
  expect(files('rg -- -uu src')).toEqual([['src', false]])
  expect(files('grep -- -r .env')).toEqual([['.env', false]])
  expect(files('jq -e .env package.json')).toEqual([['package.json', false]])
})

test('reads any text to its end', () => {
  for (const command of ['', '"', "'", '$(', '`', '${', '<<', '<<EOF', 'a <', '(((', ')))', 'cat <<EOF\nx', '\\', '| | |', '&&', '$((1+2))', 'a 2>']) {
    expect(findLeaks(command), command).toEqual([])
  }
})

// As grep 3.11 and rg read them.
test('a search reads the files its flags leave in', () => {
  const reads = (command: string) =>
    findLeaks(command).some(leak => leak.kind === 'file' && leak.stages[0] !== undefined && searchesFile(leak.stages[0], 'config/dev/.env'))
  for (const command of [
    'grep -rn KEY .',
    'grep -rn --include=".env*" KEY .',
    'grep -rn --exclude=*.md KEY .',
    'grep -rn --exclude=config/dev/.env KEY .',
    'grep -rn --exclude-dir=config/dev KEY .',
    "grep -rn --exclude=.env --include='*' KEY .",
    'rg -uu -g "config/**" KEY',
    "rg -uu -g '!dev/.env' KEY",
    "rg -uu -g '!.env' -g .env KEY",
    'rg -g .env KEY',
    "rg -n -g'*.env' KEY .",
    "rg --glob='config/**' KEY",
    'rg --iglob .ENV KEY',
    'rg -. KEY',
    'rg -n. KEY',
    'rg -u -nu KEY',
    'ag -nu KEY',
    "grep -rn --exclude='\\*env' KEY .",
    "grep -rn --exclude='{.env,.npmrc}' KEY .",
    'grep -rn -- -gcc .',
    'grep -rn -- --include=a.ts .',
  ]) {
    expect(reads(command), command).toBe(true)
  }
  for (const command of [
    'grep -rn --include="*.ts" KEY .',
    'grep -rn --include "*.ts" KEY .',
    'grep -rn --exclude=.env KEY .',
    "grep -rn --exclude='.*' KEY .",
    "grep -rn --exclude='\\.env' KEY .",
    'grep -rn --exclude={.env,.npmrc} KEY .',
    'grep -rn --exclude-dir={dist,config} KEY .',
    'grep -rn --exclude-dir=config KEY .',
    "grep -rn --exclude-dir 'd*' KEY .",
    "rg -uu -g '!.env' KEY",
    "rg -g '!*.ts' KEY",
    'rg -g "*.ts" KEY',
    'rg -nu KEY',
    "rg -uu -g '*.ts' KEY",
    "rg -uu -g '!config/dev/.env' KEY",
    "rg -uu -g '!config' KEY",
    "rg -uu -g '!dev/' KEY",
    "rg -uu -g '!config/dev' KEY",
    "rg -uu -g '!**/dev/**' KEY",
    "rg -uu -g '!{.env,*.ts}' KEY",
    "rg -uu -g '!.[a-e]nv' KEY",
    'ag -u --ignore .env KEY',
  ]) {
    expect(reads(command), command).toBe(false)
  }
})

test('finds the secret file a search result shows', () => {
  expect(secretInResult('src/a.ts:3:const key = env.KEY\nconfig/.env:2:DB_PASSWORD=q8Zt3nWv')).toBe('config/.env')
  expect(secretInResult('config/.env-2-DB_PASSWORD=q8Zt3nWv')).toBe('config/.env')
  expect(secretInResult('.env.local:DB_PASSWORD=q8Zt3nWv')).toBe('.env.local')
  expect(secretInResult('config/.env:1:PORT=3000\nconfig/.env.example:2:DB_PASSWORD=')).toBeUndefined()
  expect(secretInResult('src/a.ts:3:reads config/.env: DB_PASSWORD=q8Zt3nWv')).toBeUndefined()
  expect(secretInResult('\x1b[35mconfig/.env\x1b[m\x1b[36m:\x1b[m2:DB_PASSWORD=q8Zt3nWv')).toBe('config/.env')
  expect(secretInResult('config/.env 2:DB_PASSWORD=q8Zt3nWv')).toBe('config/.env')
  expect(secretInResult('config/.env\0' + '2:DB_PASSWORD=q8Zt3nWv')).toBe('config/.env')
  expect(secretInResult('src/a.ts\n3:env.KEY\n\nconfig/.env\n1-PORT=3000\n2:DB_PASSWORD=q8Zt3nWv')).toBe('config/.env')
  expect(secretInResult('config/.env\n1:PORT=3000\n\nsrc/a.ts\n2:DB_PASSWORD=q8Zt3nWv')).toBeUndefined()
  expect(secretInResult('config/.env\nDB_PASSWORD=q8Zt3nWv')).toBe('config/.env')
  expect(secretInResult('config/.env\nsrc/a.ts:2:DB_PASSWORD=q8Zt3nWv')).toBeUndefined()
  expect(secretInResult('file: config/.env\nDB_PASSWORD=q8Zt3nWv')).toBeUndefined()
  expect(secretInResult('')).toBeUndefined()
})
