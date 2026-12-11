// Visits & Activities tab: field visits, and workshops and training from Narrative and DFT Reports. No database access.
import { inPeriods, quarterOf, type PeriodSelection } from "./periods"
import { byProvince, formDate, formQuarter, isSubmitted, type DashboardForm, type ProvinceRef } from "./forms-shared"
import { humanise, num, readActivities } from "./narrative-data"

const NARRATIVE_SESSION_TYPES = ["workshop", "training"]
const DFT_SESSION_TYPES = ["workshop", "organisational_capacity_building"]

export function visitsStats(fieldVisits: DashboardForm[], narratives: DashboardForm[], dftReports: DashboardForm[], provinces: ProvinceRef[], sel: PeriodSelection) {
  const visits = fieldVisits.filter((f) => isSubmitted(f) && inPeriods(formQuarter(f), sel))

  const fromNarratives = narratives.filter(isSubmitted).flatMap((f) =>
    readActivities(f.formData)
      .filter((a) => a.types.some((t) => NARRATIVE_SESSION_TYPES.includes(t)))
      .filter((a) => inPeriods(quarterOf(a.date ?? formDate(f)), sel))
      .map((a, i) => ({
        key: `n${f.id}-${i}`, formId: f.id, ldaId: f.ldaId, ldaName: f.ldaName, province: f.province, name: a.name || "—",
        type: a.types.map(humanise).join(", "), date: a.date, attendees: a.attendees, source: "Narrative Report",
      })))
  const fromDft = dftReports
    .filter((f) => isSubmitted(f) && DFT_SESSION_TYPES.includes(String(f.formData.activity_type ?? "")) && inPeriods(formQuarter(f), sel))
    .map((f) => {
      const who = (k: string) => num(f.formData[`overall_attendance_${k}_attendees`])
      return {
        key: `d${f.id}`, formId: f.id, ldaId: f.ldaId, ldaName: f.ldaName, province: f.province, name: String(f.formData.activity_name ?? "") || "—",
        type: humanise(String(f.formData.activity_type ?? "")), date: (f.formData.activity_date as string) || null,
        attendees: who("non_lda") + who("lda_staff") + who("lda_board_member"), source: "DFT Report",
      }
    })
  const sessions = [...fromNarratives, ...fromDft]

  return {
    totals: { visits: visits.length, sessions: sessions.length, attendees: sessions.reduce((s, x) => s + x.attendees, 0) },
    visitsByProvince: byProvince(provinces, visits, (v) => v.province),
    sessionsByProvince: byProvince(provinces, sessions, (s) => s.province),
    visits: visits.map((v) => ({
      id: v.id, ldaId: v.ldaId, ldaName: v.ldaName, province: provinces.find((p) => p.code === v.province)?.name ?? "—",
      date: (v.formData.date_of_visit as string) || null, venue: String(v.formData.venue ?? ""), officer: v.createdByName ?? "—",
    })),
    sessions,
  }
}
