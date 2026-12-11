// The form rows the dashboard works on. No database access.
import { quarterOf, type Quarter } from "./periods"
import { normalizeToUtcDay } from "@/lib/form-period-dates"

export interface DashboardForm {
  id: number
  ldaId: number
  ldaName: string
  province: string | null
  poId: number | null
  poName: string | null
  categoryKey: string
  templateName: string
  status: string
  submitted: Date | null
  approved: Date | null
  dueDate: Date | null
  periodStart: Date
  createdById: number | null
  createdByName: string | null
  formData: Record<string, unknown>
}

export interface ProvinceRef { code: string; name: string; shortCode?: string }

/** A province chart label, with its short code (e.g. "NC") when known. */
export const provinceLabel = (p: ProvinceRef) => ({ label: p.name, ...(p.shortCode && { short: p.shortCode }) })

export const FRIS_KEYS = ["fris_claim", "fris_application"]
export const ACTIVITY_KEYS = [...FRIS_KEYS, "dft_application", "dft_report"]
export const REPORT_KEYS = ["narrative_report", "finance_report"]

const parseDate = (value: unknown): Date | null => {
  if (typeof value !== "string" || !value.trim()) return null
  const date = new Date(value.length === 10 ? `${value}T00:00:00Z` : value)
  return Number.isNaN(date.getTime()) ? null : normalizeToUtcDay(date).date
}

/** The day a form is counted on: the activity date for FRIS and DFT forms, the visit date for field visits, otherwise its period start. */
export function formDate(form: DashboardForm): Date {
  const own = ACTIVITY_KEYS.includes(form.categoryKey)
    ? parseDate(form.formData.activity_date)
    : form.categoryKey === "field_visit_report"
      ? parseDate(form.formData.date_of_visit)
      : null
  return own ?? normalizeToUtcDay(new Date(form.periodStart)).date
}

export const formQuarter = (form: DashboardForm): Quarter | null => quarterOf(formDate(form))

/** A date as a South African calendar day, e.g. 2026-10-15T22:30Z -> 2026-10-16. */
export function sastDay(date: Date): number {
  const shifted = new Date(date.getTime() + 2 * 60 * 60 * 1000)
  return Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate())
}

export const isSubmitted = (form: DashboardForm) => !!form.submitted
export const isOnTime = (form: DashboardForm) =>
  !!form.submitted && !!form.dueDate && sastDay(form.submitted) <= normalizeToUtcDay(new Date(form.dueDate)).date.getTime()

/** Count by province, every province listed in order, zero ones included. */
export function byProvince<T>(provinces: ProvinceRef[], items: T[], province: (item: T) => string | null, count: (items: T[]) => number = (i) => i.length) {
  return provinces.map((p) => ({ ...provinceLabel(p), count: count(items.filter((i) => province(i) === p.code)) }))
}
