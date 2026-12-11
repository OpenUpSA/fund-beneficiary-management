// Programme Officers tab: each officer's LDAs, reviews and field visits. No database access.
import { inPeriods, type PeriodSelection } from "./periods"
import { formQuarter, isSubmitted, type DashboardForm } from "./forms-shared"

export interface DashboardLda { id: number; name: string; province: string | null; active: boolean; poId: number | null; poName: string | null }

const REVIEWED = ["Approved", "ChangesRequested", "Rejected"]
const UNASSIGNED = "Unassigned"

/**
 * Reports count against the LDA's programme officer; field visits against whoever created the report.
 * LDAs without an officer are grouped as "Unassigned".
 */
export function programmeOfficerStats(ldas: DashboardLda[], reports: DashboardForm[], visits: DashboardForm[], sel: PeriodSelection) {
  type Row = { id: number | null; name: string; ldas: number; active: number; awaiting: number; reviewed: number; approved: number; visits: number; drafts: number }
  const rows = new Map<string, Row>()
  const row = (id: number | null, name: string | null) => {
    const key = id === null ? UNASSIGNED : String(id)
    if (!rows.has(key)) rows.set(key, { id, name: id === null ? UNASSIGNED : name ?? `User ${id}`, ldas: 0, active: 0, awaiting: 0, reviewed: 0, approved: 0, visits: 0, drafts: 0 })
    return rows.get(key)!
  }

  for (const lda of ldas) {
    const r = row(lda.poId, lda.poName)
    r.ldas++
    if (lda.active) r.active++
  }
  for (const f of reports) {
    if (!isSubmitted(f) || !inPeriods(formQuarter(f), sel)) continue
    const r = row(f.poId, f.poName)
    if (f.status === "UnderReview") r.awaiting++
    if (REVIEWED.includes(f.status)) r.reviewed++
    if (f.status === "Approved") r.approved++
  }
  for (const f of visits) {
    if (!inPeriods(formQuarter(f), sel) || f.createdById === null) continue
    const r = row(f.createdById, f.createdByName)
    if (isSubmitted(f)) r.visits++
    else r.drafts++
  }

  const officers = [...rows.values()].sort((a, b) =>
    Number(a.name === UNASSIGNED) - Number(b.name === UNASSIGNED) || a.name.localeCompare(b.name))
  return {
    officers,
    totals: {
      officers: officers.filter((o) => o.id !== null).length,
      awaiting: officers.reduce((s, o) => s + o.awaiting, 0),
      reviewed: officers.reduce((s, o) => s + o.reviewed, 0),
      approved: officers.reduce((s, o) => s + o.approved, 0),
      visits: officers.reduce((s, o) => s + o.visits, 0),
      drafts: officers.reduce((s, o) => s + o.drafts, 0),
    },
  }
}
