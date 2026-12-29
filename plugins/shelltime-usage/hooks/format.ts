// Figures and times as the pane and the warnings write them.

export function money(usd: number): string {
  const digits = usd >= 1000 ? 0 : 2
  return `$${usd.toFixed(digits).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`
}

export function compact(n: number): string {
  for (const [size, unit] of [
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ] as const) {
    // 999,950 is 1.0M, never 1000K.
    if (n >= size * 0.9995) {
      const value = n / size
      return `${value >= 100 ? Math.round(value) : value.toFixed(1).replace(/\.0$/, '')}${unit}`
    }
  }
  return String(Math.round(n))
}

// "6d 4h", "2h 10m", "9m": two units at most, never less than a minute.
export function span(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000))
  const d = Math.floor(minutes / 1440)
  const h = Math.floor((minutes % 1440) / 60)
  const m = minutes % 60
  if (d > 0) return h > 0 ? `${d}d ${h}h` : `${d}d`
  if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`
  return `${m}m`
}

const pad = (n: number) => String(n).padStart(2, '0')

export function clock(ms: number): string {
  const d = new Date(ms)
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const DAY_MS = 86_400_000

// A moment ahead: the time alone today, with its weekday inside a week.
export function when(ms: number, now: number): string {
  if (new Date(ms).toDateString() === new Date(now).toDateString()) return clock(ms)
  if (ms - now < 6 * DAY_MS) return `${WEEKDAYS[new Date(ms).getDay()]} ${clock(ms)}`
  return `${MONTHS[new Date(ms).getMonth()]} ${new Date(ms).getDate()}`
}

// "2026-12-29" → "Dec 29"
export function dayLabel(day: string): string {
  const [, month = '1', date = '1'] = day.split('-')
  return `${MONTHS[Number(month) - 1]} ${Number(date)}`
}

const MODEL_ID = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?(?:\[1m\])?$/i

// `claude-opus-5-5` → `Opus 5.5`; any other vendor's id is shown as given.
export function modelName(model: string): string {
  const match = MODEL_ID.exec(model.trim())
  if (match === null) return model.trim()
  const [, family = '', major = '', minor] = match
  const name = family.charAt(0).toUpperCase() + family.slice(1).toLowerCase()
  return `${name} ${minor === undefined ? major : `${major}.${minor}`}`
}
