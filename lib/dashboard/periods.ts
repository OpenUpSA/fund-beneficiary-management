// Calendar quarters for the dashboard's Year and Quarter filters. No database access.
import { normalizeToUtcDay } from "@/lib/form-period-dates"

export interface Quarter { year: number; quarter: number }
/** Chosen years and quarters. An empty list means "all". */
export interface PeriodSelection { years: number[]; quarters: number[] }

/** The calendar quarter a date falls in. Old dates saved at South African midnight count on the right day. */
export function quarterOf(value: Date | string | null | undefined): Quarter | null {
  if (!value) return null
  const raw = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(raw.getTime())) return null
  const date = normalizeToUtcDay(raw).date
  return { year: date.getUTCFullYear(), quarter: Math.floor(date.getUTCMonth() / 3) + 1 }
}

export const quarterLabel = (q: Quarter) => `${q.year} Q${q.quarter}`

export function inPeriods(q: Quarter | null, sel: PeriodSelection): boolean {
  if (!sel.years.length && !sel.quarters.length) return true
  if (!q) return false
  return (!sel.years.length || sel.years.includes(q.year)) && (!sel.quarters.length || sel.quarters.includes(q.quarter))
}

/** Every chosen year × quarter, oldest first. Empty when no year is chosen. */
export function selectedQuarters(sel: PeriodSelection): Quarter[] {
  const quarters = sel.quarters.length ? [...sel.quarters].sort() : [1, 2, 3, 4]
  return [...sel.years].sort().flatMap((year) => quarters.map((quarter) => ({ year, quarter })))
}

/** Date ranges of the chosen quarters, for overlap queries. null means all time. */
export function quarterRanges(sel: PeriodSelection): { start: Date; end: Date }[] | null {
  const quarters = selectedQuarters(sel)
  if (!quarters.length) return null
  return quarters.map(({ year, quarter }) => ({
    start: new Date(Date.UTC(year, (quarter - 1) * 3, 1)),
    end: new Date(Date.UTC(year, quarter * 3, 1) - 1),
  }))
}

/** Quarters to show as chart rows: the chosen ones, or else the ones the data covers. */
export function chartQuarters(sel: PeriodSelection, found: (Quarter | null)[]): Quarter[] {
  const chosen = selectedQuarters(sel).filter((q) => inPeriods(q, sel))
  if (chosen.length) return chosen
  const seen = new Map<string, Quarter>()
  for (const q of found) if (q && inPeriods(q, sel)) seen.set(quarterLabel(q), q)
  return [...seen.values()].sort((a, b) => a.year - b.year || a.quarter - b.quarter)
}
