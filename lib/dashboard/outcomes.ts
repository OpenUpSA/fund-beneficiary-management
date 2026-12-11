// Cases & Outcomes tab, from submitted Narrative Reports. No database access.
import { chartQuarters, inPeriods, quarterLabel, type PeriodSelection } from "./periods"
import { formQuarter, isSubmitted, type DashboardForm } from "./forms-shared"
import { humanise, readActivities, readCases, readChallenges, readSuccesses, type CaseType } from "./narrative-data"

export function outcomesStats(forms: DashboardForm[], types: CaseType[], focusAreas: Map<number, string>, sel: PeriodSelection, chosenTypes: string[]) {
  const reports = forms.filter((f) => f.categoryKey === "narrative_report" && isSubmitted(f) && inPeriods(formQuarter(f), sel))
  const shown = chosenTypes.length ? types.filter((t) => chosenTypes.includes(t.id)) : types
  const cases = reports.map((f) => ({ form: f, counts: readCases(f.formData, shown) }))
  const sum = (rows: typeof cases, pick: (c: { new: number; referred: number; closed: number }) => number) =>
    rows.reduce((s, r) => s + [...r.counts.values()].reduce((t, c) => t + pick(c), 0), 0)
  const focusLabel = (ids: number[]) => ids.map((id) => focusAreas.get(id)).filter(Boolean).join(", ") || "—"

  const focusCounts = new Map<string, number>()
  for (const f of reports) for (const a of readActivities(f.formData)) for (const id of a.focusAreaIds) {
    const label = focusAreas.get(id)
    if (label) focusCounts.set(label, (focusCounts.get(label) ?? 0) + 1)
  }

  const challenges = reports.flatMap((f) => readChallenges(f.formData).filter((c) => c.title || c.description).map((c) => ({
    formId: f.id, ldaId: f.ldaId, ldaName: f.ldaName, title: c.title || "—", description: c.description,
    status: `${c.resolved ? "Resolved" : "Ongoing"}${c.progress ? `: ${c.progress}` : ""}`,
  })))
  const successes = reports.flatMap((f) => readSuccesses(f.formData).filter((s) => s.title).map((s) => ({
    formId: f.id, ldaId: f.ldaId, ldaName: f.ldaName, title: s.title, impact: humanise(s.impactScope) || "—", focusAreas: focusLabel(s.focusAreaIds),
  })))

  return {
    reports: reports.length,
    totals: {
      newCases: sum(cases, (c) => c.new),
      finalised: sum(cases, (c) => c.referred + c.closed),
      challenges: challenges.length,
      successes: successes.length,
    },
    newCasesByQuarter: chartQuarters(sel, reports.map(formQuarter)).map((q) => ({
      label: quarterLabel(q), short: `Q${q.quarter}`,
      count: sum(cases.filter((c) => { const fq = formQuarter(c.form); return fq?.year === q.year && fq.quarter === q.quarter }), (c) => c.new),
    })),
    activitiesByFocus: [...focusCounts.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)),
    cases: shown.map((t) => {
      const rows = cases.map((c) => c.counts.get(t.id)!)
      return { id: t.id, label: t.label, category: t.categoryLabel, new: rows.reduce((s, c) => s + c.new, 0), referred: rows.reduce((s, c) => s + c.referred, 0), closed: rows.reduce((s, c) => s + c.closed, 0) }
    }).filter((c) => c.new + c.referred + c.closed > 0).sort((a, b) => b.new - a.new),
    challenges,
    successes,
  }
}
