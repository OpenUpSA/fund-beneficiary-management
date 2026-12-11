import { NextRequest, NextResponse } from "next/server"
import { dashboardAccessError } from "@/lib/dashboard/access"
import { parseFilters, type DashboardFilters } from "@/lib/dashboard/filters"
import { loadCaseTypes, loadFocusAreas, loadForms, loadLdas, loadProvinces } from "@/lib/dashboard/load"
import { frisDftStats } from "@/lib/dashboard/fris-dft"
import { outcomesStats } from "@/lib/dashboard/outcomes"
import { gardensStats } from "@/lib/dashboard/gardens"
import { visitsStats } from "@/lib/dashboard/visits"
import { fundTab, funderTab, ldaTab } from "@/lib/dashboard/entities"
import { reportingStats } from "@/lib/dashboard/reporting"
import { reviewStats } from "@/lib/dashboard/review"
import { programmeOfficerStats } from "@/lib/dashboard/programme-officers"
import { ACTIVITY_KEYS, formQuarter, REPORT_KEYS } from "@/lib/dashboard/forms-shared"
import { inPeriods } from "@/lib/dashboard/periods"

const TABS: Record<string, (filters: DashboardFilters) => Promise<unknown>> = {
  ldas: async (f) => ldaTab(f, await loadProvinces()),
  funders: funderTab,
  funds: fundTab,
  reporting: async (f) => {
    const [forms, provinces] = await Promise.all([loadForms(REPORT_KEYS, f), loadProvinces()])
    return reportingStats(forms, provinces, f)
  },
  review: async (f) => {
    const [forms, provinces] = await Promise.all([loadForms(REPORT_KEYS, f), loadProvinces()])
    return reviewStats(forms, provinces, f)
  },
  pos: async (f) => {
    const [ldas, reports, visits, provinces] = await Promise.all([
      loadLdas(f), loadForms([...REPORT_KEYS, "dft_report"], f), loadForms(["field_visit_report"], f), loadProvinces(),
    ])
    return {
      ...programmeOfficerStats(ldas, reports, visits, f),
      assignments: ldas.map((l) => ({ ...l, provinceName: provinces.find((p) => p.code === l.province)?.name ?? "—" })),
      visits: visits.filter((v) => inPeriods(formQuarter(v), f)).map((v) => ({
        id: v.id, ldaId: v.ldaId, ldaName: v.ldaName, officer: v.createdByName ?? "—", status: v.status,
        submitted: v.submitted, date: (v.formData.date_of_visit as string) || null, venue: (v.formData.venue as string) || "",
      })),
    }
  },
  "fris-dft": async (f) => frisDftStats(await loadForms(ACTIVITY_KEYS, f), f),
  outcomes: async (f) => {
    const [forms, types, focus] = await Promise.all([loadForms(["narrative_report"], f), loadCaseTypes(), loadFocusAreas()])
    return outcomesStats(forms, types, focus, f, f.caseTypes)
  },
  gardens: async (f) => {
    const [forms, provinces] = await Promise.all([loadForms(["narrative_report"], f), loadProvinces()])
    return gardensStats(forms, provinces, f)
  },
  visits: async (f) => {
    const [visits, narratives, dft, provinces] = await Promise.all([
      loadForms(["field_visit_report"], f), loadForms(["narrative_report"], f), loadForms(["dft_report"], f), loadProvinces(),
    ])
    return visitsStats(visits, narratives, dft, provinces, f)
  },
}

export async function GET(req: NextRequest, { params }: { params: { tab: string } }) {
  const denied = await dashboardAccessError()
  if (denied) return denied
  const handler = TABS[params.tab]
  if (!handler) return NextResponse.json({ error: "Unknown dashboard tab" }, { status: 404 })
  try {
    return NextResponse.json(await handler(parseFilters(req.nextUrl.searchParams)))
  } catch (error) {
    console.error(`Dashboard ${params.tab} error:`, error)
    return NextResponse.json({ error: "Failed to load dashboard data" }, { status: 500 })
  }
}
