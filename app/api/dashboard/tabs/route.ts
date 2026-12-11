import { NextResponse } from "next/server"
import { prisma } from "@/db"
import { dashboardAccessError } from "@/lib/dashboard/access"
import { categoryCounts, loadCaseTypes, loadProvinces, narrativeTemplateFields, yearRange } from "@/lib/dashboard/load"
import { availableTabs } from "@/lib/dashboard/tabs"

// Which optional tabs to show, and the choices for each filter
export async function GET() {
  const denied = await dashboardAccessError()
  if (denied) return denied
  try {
    const [counts, narrative, provinces, stages, focusAreas, years, caseTypes] = await Promise.all([
      categoryCounts(),
      narrativeTemplateFields(),
      loadProvinces(),
      prisma.developmentStage.findMany({ orderBy: { label: "asc" }, select: { id: true, label: true } }),
      prisma.focusArea.findMany({ orderBy: { label: "asc" }, select: { id: true, label: true } }),
      yearRange(),
      loadCaseTypes(),
    ])
    return NextResponse.json({
      tabs: availableTabs(counts, narrative),
      options: {
        years,
        provinces: provinces.map((p) => ({ id: p.code, label: p.name })),
        stages: stages.map((s) => ({ id: String(s.id), label: s.label })),
        focusAreas: focusAreas.map((f) => ({ id: String(f.id), label: f.label })),
        caseTypes: caseTypes.map((c) => ({ id: c.id, label: `${c.label} (${c.categoryLabel.replace(/ cases$/i, "")})` })),
      },
    })
  } catch (error) {
    console.error("Dashboard tabs error:", error)
    return NextResponse.json({ error: "Failed to load the dashboard" }, { status: 500 })
  }
}
