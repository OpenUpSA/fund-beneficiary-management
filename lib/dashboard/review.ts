// Report Review tab: where submitted Narrative and Finance Reports stand. No database access.
import { inPeriods, type PeriodSelection } from "./periods"
import { byProvince, formQuarter, isSubmitted, REPORT_KEYS, type DashboardForm, type ProvinceRef } from "./forms-shared"

export function reviewStats(forms: DashboardForm[], provinces: ProvinceRef[], sel: PeriodSelection) {
  const submitted = forms.filter((f) => REPORT_KEYS.includes(f.categoryKey) && isSubmitted(f) && inPeriods(formQuarter(f), sel))
  const withStatus = (status: string) => submitted.filter((f) => f.status === status)
  const time = (f: DashboardForm) => f.submitted?.getTime() ?? 0

  return {
    counts: {
      awaiting: withStatus("UnderReview").length,
      approved: withStatus("Approved").length,
      changes: withStatus("ChangesRequested").length,
      rejected: withStatus("Rejected").length,
    },
    awaitingByProvince: byProvince(provinces, withStatus("UnderReview"), (f) => f.province),
    approvedByProvince: byProvince(provinces, withStatus("Approved"), (f) => f.province),
    // Not yet approved: awaiting review first, then the rest, oldest submission first
    queue: submitted
      .filter((f) => f.status !== "Approved")
      .sort((a, b) => Number(b.status === "UnderReview") - Number(a.status === "UnderReview") || time(a) - time(b))
      .map((f) => ({ id: f.id, ldaId: f.ldaId, ldaName: f.ldaName, province: f.province, report: f.templateName, submitted: f.submitted, status: f.status })),
  }
}
