// FRIS & DFT tab: claims, applications and reports by status. No database access.
import { inPeriods, type PeriodSelection } from "./periods"
import { FRIS_KEYS, formQuarter, isSubmitted, type DashboardForm } from "./forms-shared"
import { statusDisplay } from "@/lib/form-status"

const KINDS = [
  { label: "FRIS claims", keys: FRIS_KEYS },
  { label: "DFT applications", keys: ["dft_application"] },
  { label: "DFT reports", keys: ["dft_report"] },
]
const STATUSES = ["Draft", "UnderReview", "ChangesRequested", "Approved", "Rejected"]

export function frisDftStats(forms: DashboardForm[], sel: PeriodSelection) {
  const inPeriod = forms.filter((f) => inPeriods(formQuarter(f), sel))
  return {
    kinds: KINDS.map(({ label, keys }) => {
      const rows = inPeriod.filter((f) => keys.includes(f.categoryKey))
      const statuses = [...STATUSES, ...new Set(rows.map((f) => f.status).filter((s) => !STATUSES.includes(s)))]
      return {
        label,
        total: rows.length,
        submitted: rows.filter(isSubmitted).length,
        byStatus: statuses.map((s) => ({ label: statusDisplay(s), count: rows.filter((f) => f.status === s).length })),
      }
    }),
    forms: inPeriod.map((f) => ({
      id: f.id, ldaId: f.ldaId, ldaName: f.ldaName, kind: f.templateName, activity: String(f.formData.activity_name ?? "") || "—",
      date: (f.formData.activity_date as string) || null, status: f.status, submitted: f.submitted,
    })),
  }
}
