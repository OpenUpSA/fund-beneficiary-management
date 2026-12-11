// Reporting tab: Narrative and Finance Report submission. No database access.
import { chartQuarters, inPeriods, quarterLabel, type PeriodSelection } from "./periods"
import { formQuarter, isOnTime, isSubmitted, provinceLabel, REPORT_KEYS, type DashboardForm, type ProvinceRef } from "./forms-shared"

const TYPE_LABELS: Record<string, string> = { narrative_report: "Narrative Report", finance_report: "Finance Report" }

export function reportingStats(forms: DashboardForm[], provinces: ProvinceRef[], sel: PeriodSelection) {
  const expected = forms.filter((f) => REPORT_KEYS.includes(f.categoryKey) && inPeriods(formQuarter(f), sel))
  const submitted = expected.filter(isSubmitted)

  // An LDA is complete when every report expected from it in the period is submitted
  const byLda = new Map<number, DashboardForm[]>()
  for (const f of expected) byLda.set(f.ldaId, [...(byLda.get(f.ldaId) ?? []), f])
  const ldaRows = [...byLda.values()].map((rows) => ({ province: rows[0].province, complete: rows.every(isSubmitted) }))

  return {
    ldas: { complete: ldaRows.filter((l) => l.complete).length, expected: ldaRows.length },
    onTime: { onTime: submitted.filter(isOnTime).length, submitted: submitted.length },
    outstanding: expected.length - submitted.length,
    byProvince: provinces.map((p) => {
      const rows = ldaRows.filter((l) => l.province === p.code)
      const complete = rows.filter((l) => l.complete).length
      return { ...provinceLabel(p), complete, outstanding: rows.length - complete }
    }),
    byQuarter: chartQuarters(sel, expected.map(formQuarter)).map((q) => {
      const rows = expected.filter((f) => { const fq = formQuarter(f); return fq?.year === q.year && fq.quarter === q.quarter })
      const count = (status: string) => rows.filter((f) => f.status === status).length
      return { label: quarterLabel(q), approved: count("Approved"), awaiting: count("UnderReview"), changes: count("ChangesRequested") }
    }),
    byType: REPORT_KEYS.map((key) => {
      const rows = expected.filter((f) => f.categoryKey === key)
      const sent = rows.filter(isSubmitted)
      const onTime = sent.filter(isOnTime).length
      return { type: TYPE_LABELS[key], expected: rows.length, submitted: sent.length, onTime, rate: sent.length ? Math.round((100 * onTime) / sent.length) : 0 }
    }),
  }
}
