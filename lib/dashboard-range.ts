export type RangeKey = 'hoy' | '7d' | 'mes' | 'mes_ant' | 'custom'

export const RANGE_LABELS: Record<RangeKey, string> = {
  hoy: 'Hoy',
  '7d': 'Últimos 7 días',
  mes: 'Este mes',
  mes_ant: 'Mes anterior',
  custom: 'Personalizado',
}

export interface DashboardRange {
  key: RangeKey
  fromDate: string // YYYY-MM-DD, inclusive
  toDate: string   // YYYY-MM-DD, inclusive
  from: Date       // inicio del día fromDate en la zona del taller
  to: Date         // inicio del día siguiente a toDate (exclusivo)
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MAX_DAYS = 366

function ymd(y: number, m: number, d: number) {
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
}

function addDays(date: string, days: number) {
  const [y, m, d] = date.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1, d + days))
  return ymd(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate())
}

function todayIn(tz: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now)
  return parts // en-CA → YYYY-MM-DD
}

function offsetMs(at: Date, tz: string) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: tz, hourCycle: 'h23',
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(at).map(x => [x.type, x.value])
  )
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second)
  return asUtc - Math.floor(at.getTime() / 1000) * 1000
}

// Medianoche local de `date` en `tz`, expresada como instante UTC.
function startOfDay(date: string, tz: string) {
  const [y, m, d] = date.split('-').map(Number)
  const guess = Date.UTC(y, m - 1, d)
  const first = guess - offsetMs(new Date(guess), tz)
  return new Date(guess - offsetMs(new Date(first), tz))
}

export function isValidTimeZone(tz: string | null | undefined): tz is string {
  if (!tz) return false
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true } catch { return false }
}

export function resolveRange(
  params: { rango?: string; desde?: string; hasta?: string },
  tz: string,
): DashboardRange {
  const today = todayIn(tz)
  const [ty, tm] = today.split('-').map(Number)
  let key: RangeKey = (['hoy', '7d', 'mes', 'mes_ant', 'custom'] as const).includes(params.rango as RangeKey)
    ? (params.rango as RangeKey)
    : 'mes'

  let fromDate = ymd(ty, tm, 1)
  let toDate = today

  if (key === 'hoy') {
    fromDate = today
  } else if (key === '7d') {
    fromDate = addDays(today, -6)
  } else if (key === 'mes_ant') {
    const py = tm === 1 ? ty - 1 : ty
    const pm = tm === 1 ? 12 : tm - 1
    fromDate = ymd(py, pm, 1)
    toDate = addDays(ymd(ty, tm, 1), -1)
  } else if (key === 'custom') {
    if (params.desde && params.hasta && DATE_RE.test(params.desde) && DATE_RE.test(params.hasta)) {
      fromDate = params.desde <= params.hasta ? params.desde : params.hasta
      toDate = params.desde <= params.hasta ? params.hasta : params.desde
      const floor = addDays(toDate, -(MAX_DAYS - 1))
      if (fromDate < floor) fromDate = floor
    } else {
      key = 'mes'
    }
  }

  return {
    key,
    fromDate,
    toDate,
    from: startOfDay(fromDate, tz),
    to: startOfDay(addDays(toDate, 1), tz),
  }
}

export function formatRangeLabel(r: DashboardRange, locale = 'es-CO') {
  const fmt = (s: string) => {
    const [y, m, d] = s.split('-').map(Number)
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(Date.UTC(y, m - 1, d)))
  }
  return r.fromDate === r.toDate ? fmt(r.fromDate) : `${fmt(r.fromDate)} – ${fmt(r.toDate)}`
}
