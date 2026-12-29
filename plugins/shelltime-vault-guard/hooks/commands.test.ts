import { expect, test } from 'claude-code/testing'

import { findLeaks, leaksFile } from './commands'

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
    'cat .env | sort | head',
    'cat .env | tee /tmp/copy',
    'cat .env | cut -d= -f2',
    'grep PASSWORD .env',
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
    'cut -d= -f1 .env',
    'cat .env | cut -d= -f1',
    "sed 's/=.*/=***/' .env",
    "awk -F= '{print $1}' .env",
    'grep PORT .env',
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
  expect(files('grep -e KEY .env')).toEqual([['.env', false]])
})

test('reads any text to its end', () => {
  for (const command of ['', '"', "'", '$(', '`', '${', '<<', '<<EOF', 'a <', '(((', ')))', 'cat <<EOF\nx', '\\', '| | |', '&&', '$((1+2))', 'a 2>']) {
    expect(findLeaks(command), command).toEqual([])
  }
})
