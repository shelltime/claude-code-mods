// Finds the keys, tokens and passwords in a text: by their own shape (a
// service's prefix, a private key block, a database address with a password) and
// by the name they are given to (OPENAI_API_KEY=…). The shapes and the names are
// those shelltime/cli masks (model/secret_mask.go, secret_mask_words.go). It is
// best effort: `the password is hunter2` can't be told from any other sentence.
export type Secret = {
  start: number
  end: number
  value: string
  // What it is, in words: "an OpenAI key".
  label: string
  // The Vault name to offer.
  name: string
}

type Shape = { prefixes: string[]; min: number; extra: string; label: string; name: string }

const shape = (prefixes: string, min: number, extra: string, label: string, name: string): Shape => ({
  prefixes: prefixes.split(' '),
  min,
  extra,
  label,
  name,
})

// A longer prefix goes before the one it starts with. Stripe's pk_live_ and
// AWS's AKIA… are not secrets.
const SHAPES: Shape[] = [
  shape('sk-ant-', 16, '_-', 'an Anthropic key', 'ANTHROPIC_API_KEY'),
  shape('sk-or-', 16, '_-', 'an OpenRouter key', 'OPENROUTER_API_KEY'),
  shape('sk-proj- sk-svcacct- sk-', 16, '_-', 'an OpenAI key', 'OPENAI_API_KEY'),
  shape('xai-', 20, '_-', 'an xAI key', 'XAI_API_KEY'),
  shape('gsk_', 20, '', 'a Groq key', 'GROQ_API_KEY'),
  shape('hf_', 20, '', 'a Hugging Face token', 'HF_TOKEN'),
  shape('r8_', 20, '', 'a Replicate token', 'REPLICATE_API_TOKEN'),
  shape('pplx-', 20, '', 'a Perplexity key', 'PERPLEXITY_API_KEY'),
  shape('github_pat_ ghp_ gho_ ghu_ ghs_ ghr_', 20, '_', 'a GitHub token', 'GITHUB_TOKEN'),
  shape('glpat- gldt- glrt- glcbt-', 16, '_-.', 'a GitLab token', 'GITLAB_TOKEN'),
  shape('ATBB', 28, '', 'a Bitbucket token', 'BITBUCKET_TOKEN'),
  shape('ATATT3', 30, '_-=', 'an Atlassian token', 'ATLASSIAN_API_TOKEN'),
  shape('npm_', 30, '', 'an npm token', 'NPM_TOKEN'),
  shape('pypi-', 30, '_-', 'a PyPI token', 'PYPI_TOKEN'),
  shape('rubygems_', 30, '', 'a RubyGems key', 'RUBYGEMS_API_KEY'),
  shape('dckr_pat_ dckr_oat_', 20, '_-', 'a Docker token', 'DOCKER_TOKEN'),
  shape('AIza', 30, '_-', 'a Google key', 'GOOGLE_API_KEY'),
  shape('ya29.', 20, '_-.', 'a Google token', 'GOOGLE_ACCESS_TOKEN'),
  shape('GOCSPX-', 20, '_-', 'a Google client secret', 'GOOGLE_CLIENT_SECRET'),
  shape('dop_v1_ doo_v1_ dor_v1_', 32, '', 'a DigitalOcean token', 'DIGITALOCEAN_TOKEN'),
  shape('tskey-', 16, '-', 'a Tailscale key', 'TAILSCALE_KEY'),
  shape('hvs. hvb.', 20, '_-', 'a HashiCorp Vault token', 'VAULT_TOKEN'),
  shape('dp.pt. dp.st.', 20, '_-.', 'a Doppler token', 'DOPPLER_TOKEN'),
  shape('pul-', 32, '', 'a Pulumi token', 'PULUMI_ACCESS_TOKEN'),
  shape('sbp_', 32, '', 'a Supabase token', 'SUPABASE_ACCESS_TOKEN'),
  shape('sb_secret_', 16, '_-', 'a Supabase key', 'SUPABASE_SECRET_KEY'),
  shape('AGE-SECRET-KEY-1', 40, '', 'an age key', 'AGE_SECRET_KEY'),
  shape('sk_live_ sk_test_ rk_live_ rk_test_', 16, '', 'a Stripe key', 'STRIPE_SECRET_KEY'),
  shape('whsec_', 16, '+/=', 'a webhook secret', 'WEBHOOK_SECRET'),
  shape('xoxa- xoxb- xoxe- xoxe. xoxp- xoxr- xoxs- xoxc- xoxd- xapp-', 10, '-.%', 'a Slack token', 'SLACK_TOKEN'),
  shape('SG.', 20, '_-.', 'a SendGrid key', 'SENDGRID_API_KEY'),
  shape('shpat_ shpss_ shpca_ shppa_', 20, '', 'a Shopify token', 'SHOPIFY_ACCESS_TOKEN'),
  shape('lin_api_', 20, '', 'a Linear key', 'LINEAR_API_KEY'),
  shape('ntn_', 20, '', 'a Notion token', 'NOTION_TOKEN'),
  shape('figd_', 20, '_-', 'a Figma token', 'FIGMA_TOKEN'),
  shape('glsa_ glc_', 20, '_+/=', 'a Grafana token', 'GRAFANA_TOKEN'),
  shape('sntrys_ sntryu_', 20, '_-+/=', 'a Sentry token', 'SENTRY_AUTH_TOKEN'),
  shape('PMAK-', 20, '-', 'a Postman key', 'POSTMAN_API_KEY'),
  shape('xaat- xapt-', 20, '-', 'an Axiom token', 'AXIOM_TOKEN'),
  shape('st_v1_', 16, '_-', 'a ShellTime token', 'SHELLTIME_TOKEN'),
  shape('https://hooks.slack.com/services/ https://hooks.slack.com/workflows/', 16, '/', 'a Slack webhook', 'SLACK_WEBHOOK_URL'),
  shape('https://discord.com/api/webhooks/ https://discordapp.com/api/webhooks/', 16, '/_-', 'a Discord webhook', 'DISCORD_WEBHOOK_URL'),
]

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')

const SHAPE_PATTERNS = SHAPES.map(({ prefixes, min, extra, ...rest }) => ({
  ...rest,
  pattern: new RegExp(`(?<![A-Za-z0-9])(?:${prefixes.map(escape).join('|')})[A-Za-z0-9${escape(extra)}]{${min},}`, 'g'),
}))

const JWT = /(?<![A-Za-z0-9])ey[A-Z][\w-]{14,}\.[\w-]{4,}\.[\w-]{10,}/g
const PRIVATE_KEY = /-----BEGIN ([A-Z0-9 ]*)PRIVATE KEY( BLOCK)?-----[\s\S]{40,}?-----END \1PRIVATE KEY( BLOCK)?-----/g
const ADDRESS =
  /\b(postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|rediss?|amqps?|mssql|sqlserver):\/\/[^\s:@/'"`<>]*:([^\s@'"`<>]+)@([^\s/:'"`<>]+)[^\s'"`<>]*/g
// name = value, name: value, "name": "value"
const ASSIGNMENT =
  /(?<![\w$.-])([A-Za-z_][\w.-]{0,80})["']?[ \t]*(=|:)[ \t]*(?:"([^"\n]{1,4096})"|'([^'\n]{1,4096})'|([^\s"'`,;(){}<>[\]]{1,4096}))/g

const ADDRESS_NAMES: Record<string, string> = { mongodb: 'MONGODB_URL', redis: 'REDIS_URL', amqp: 'AMQP_URL' }
const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[?::1\]?|host\.docker\.internal|[a-z][\w-]*)$/i

const NAME_ENDINGS =
  /(password|passwd|passphrase|passcode|secret|token|credentials?|apikey|accesskey|secretkey|privatekey|accountkey|encryptionkey|signingkey|masterkey|authkey|sharedkey|servicekey|servicerolekey|licensekey)$/
const WHOLE_NAMES = /^(pass|sshpass|dbpass|userpass|mysqlpass|pgpass|rediscliauth|basicauth|proxyauth|httpauth)$/

// Whether a variable, a field or a flag of that name holds a secret.
export function isSecretName(name: string): boolean {
  const flat = name.replace(/[_.-]/g, '').toLowerCase()
  if (flat === 'usersigningkey') return false
  return NAME_ENDINGS.test(flat) || WHOLE_NAMES.test(flat) || /^_auth$/i.test(name)
}

const PLACEHOLDER =
  /example|placeholder|changeme|change[_-]me|replace[_-]?(me|with|this)|your[_-]|redacted|dummy|x{4,}|\*{3,}|\.{3}|…|^(test|fake|sample|secret|password|postgres|root|admin|null|none|true|false|undefined)$/i

// A reference is not the secret: $NAME, {{ name }}, process.env.NAME.
const REFERENCE = /^[$%{<@]|\$\{|\{\{|^(process\.env|os\.environ|env|import\.meta|secrets|vars|config|op:)\b[.[:/]/

const isPlaceholder = (value: string) => PLACEHOLDER.test(value) || REFERENCE.test(value) || new Set(value).size < 5

// Whether what a secret-sounding name holds is a secret rather than a word, a
// number or a piece of code. An environment line says so itself, so it needs
// less than `token: something` in prose or code.
function isSecretValue(value: string, isEnvironment: boolean): boolean {
  if (isPlaceholder(value) || /\s/.test(value) || /^[\d.,:]+$/.test(value)) return false
  if (/^(\.{0,2}|~)\/|^[A-Za-z]:\\/.test(value)) return false
  const digits = value.replace(/\D/g, '').length
  const hasLetter = /[a-z]/i.test(value)
  if (isEnvironment) return value.length >= 8 && hasLetter && (digits > 0 || /[^\w.-]/.test(value))
  if (/^[a-z_$][\w$]*(\.[a-z_$][\w$]*)+$/i.test(value) && digits < 3) return false
  return value.length >= 12 && hasLetter && (digits >= 3 || (digits > 0 && /[a-z]/.test(value) && /[A-Z]/.test(value)))
}

const upperName = (name: string) =>
  name
    .replace(/([a-z\d])([A-Z])/g, '$1_$2')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^[_\d]+|_+$/g, '')
    .toUpperCase()

// Names that say nothing about whose secret it is.
const PLAIN_NAME = /^(API_?KEY|SECRET(_KEY)?|TOKEN|(ACCESS|AUTH|API)_TOKEN|KEY|PASSWORD|PASS|AUTH)$/

export function findSecrets(text: string): Secret[] {
  const found: Secret[] = []
  const add = (start: number, value: string, label: string, name: string) =>
    found.push({ start, end: start + value.length, value, label, name })

  for (const match of text.matchAll(PRIVATE_KEY)) add(match.index, match[0], 'a private key', 'PRIVATE_KEY')
  for (const match of text.matchAll(ADDRESS)) {
    const [address, scheme = '', password = '', host = ''] = match
    if (LOCAL_HOST.test(host) || isPlaceholder(password)) continue
    const name = Object.entries(ADDRESS_NAMES).find(([prefix]) => scheme.startsWith(prefix))?.[1]
    add(match.index, address.replace(/[.,;)]+$/, ''), 'a database address with its password', name ?? 'DATABASE_URL')
  }
  for (const { pattern, label, name } of SHAPE_PATTERNS) {
    for (const match of text.matchAll(pattern)) {
      const value = match[0].replace(/[.=]+$/, trail => (trail.startsWith('=') ? trail : ''))
      // Every real key has a digit; sk-learn-something-long is a name.
      if (/\d/.test(value.slice(6)) && !isPlaceholder(value)) add(match.index, value, label, name)
    }
  }
  for (const match of text.matchAll(JWT)) add(match.index, match[0], 'a JSON Web Token', 'ACCESS_TOKEN')

  const byShape = [...found]
  for (const match of text.matchAll(ASSIGNMENT)) {
    const name = match[1] ?? ''
    const value = match[3] ?? match[4] ?? match[5] ?? ''
    const start = match.index + match[0].lastIndexOf(value)
    const known = byShape.find(secret => secret.start === start && secret.value === value)
    if (known !== undefined) {
      // The name it was given says more than the service's usual one.
      const given = upperName(name)
      if (/^[A-Z][A-Z0-9_]{2,}$/.test(name) && !PLAIN_NAME.test(given)) known.name = given
      continue
    }
    if (!isSecretName(name)) continue
    if (isSecretValue(value, match[2] === '=' && /^[A-Z][A-Z0-9_]*$/.test(name))) {
      add(start, value, `the value of ${name}`, upperName(name).slice(0, 128) || 'SECRET')
    }
  }

  // Where two overlap, the one that starts first, then the longer.
  found.sort((a, b) => a.start - b.start || b.end - a.end)
  return found.filter((secret, i) => !found.slice(0, i).some(other => other.end > secret.start))
}

// Enough to recognise a secret by, and no more than Vault itself shows: the
// last 4 characters of a long one.
export function preview({ value }: Secret): string {
  if (/\n|:\/\//.test(value) || value.length < 20) return ''
  const prefix = /^(sk-ant-|sk-proj-|sk-or-|github_pat_|(?:sk|rk)_(?:live|test)_|[a-z]{2,5}[-_])/.exec(value)?.[0] ?? ''
  return `${prefix}…${value.slice(-4)}`
}

// Files that hold secrets by what they are. Whether one really does is read
// from its contents, so a .env of plain settings stays readable.
const SECRET_FILES =
  /(^|\/)(\.env(\.[\w-]+)*|[\w.-]+\.env|\.npmrc|\.yarnrc\.yml|\.netrc|_netrc|\.pgpass|\.pypirc|\.git-credentials|\.aws\/(credentials|config)|\.docker\/config\.json|\.shelltime\/config(\.local)?\.(ya?ml|toml)|gh\/hosts\.yml|id_(rsa|dsa|ecdsa|ed25519)|[\w.-]+\.(pem|key|p8|tfvars)|(credentials|secrets?|service-account)[\w.-]*\.(json|ya?ml|toml))$/i

export const isSecretFile = (path: string) => SECRET_FILES.test(path.replace(/\\/g, '/'))

export function holdsSecrets(path: string, text: string): boolean {
  if (/(^|\/)[._]netrc$/.test(path)) return /\bpassword\s+\S+/.test(text)
  if (/(^|\/)\.pgpass$/.test(path)) return /^[^#\n]+(:[^:\n]+){4}$/m.test(text)
  if (/(^|\/)\.git-credentials$/.test(path)) return /:\/\/[^\s:]+:[^\s@]+@/.test(text)
  if (/(^|\/)\.docker\/config\.json$/.test(path)) return /"auth"\s*:\s*"[^"]{8,}"/.test(text)
  return findSecrets(text).length > 0
}
