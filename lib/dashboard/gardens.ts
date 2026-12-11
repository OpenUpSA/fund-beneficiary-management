// Gardens tab, from submitted Narrative Reports with food gardening. No database access.
import { chartQuarters, inPeriods, quarterLabel, type PeriodSelection, type Quarter } from "./periods"
import { formDate, formQuarter, isSubmitted, provinceLabel, type DashboardForm, type ProvinceRef } from "./forms-shared"
import { readGardens } from "./narrative-data"

/**
 * Harvest, sales, food provided and new household gardens add up over the chosen period.
 * People and employees use each garden's latest report. A garden is its LDA plus its name.
 */
export function gardensStats(forms: DashboardForm[], provinces: ProvinceRef[], sel: PeriodSelection) {
  const reports = forms.filter((f) => f.categoryKey === "narrative_report" && isSubmitted(f) && inPeriods(formQuarter(f), sel))
  const read = reports.map((f) => ({ form: f, quarter: formQuarter(f) as Quarter, ...readGardens(f.formData) }))
  const seen = read.flatMap((r) => r.gardens.map((g) => ({ ...g, form: r.form, quarter: r.quarter })))

  const latest = new Map<string, (typeof seen)[number]>()
  for (const g of seen) {
    const key = `${g.form.ldaId}:${g.name.toLowerCase()}`
    const before = latest.get(key)
    if (!before || formDate(g.form) >= formDate(before.form)) latest.set(key, g)
  }
  const gardens = [...latest.values()]
  const crops = seen.flatMap((g) => g.crops)

  const byCrop = new Map<string, { name: string; units: number; harvested: number; sold: number }>()
  for (const c of crops) {
    const row = byCrop.get(c.name.toLowerCase()) ?? { name: c.name, units: 0, harvested: 0, sold: 0 }
    row.units += c.units; row.harvested += c.harvested; row.sold += c.sold
    byCrop.set(c.name.toLowerCase(), row)
  }
  const cropRows = [...byCrop.values()].sort((a, b) => b.harvested - a.harvested || a.name.localeCompare(b.name))
  const harvest = (rows: typeof seen) => rows.reduce((s, g) => s + g.crops.reduce((t, c) => t + c.harvested, 0), 0)

  return {
    totals: {
      gardens: gardens.length,
      householdGardens: read.reduce((s, r) => s + r.householdGardens, 0),
      householdText: read.filter((r) => r.householdText).length,
      harvested: crops.reduce((s, c) => s + c.harvested, 0),
      sold: crops.reduce((s, c) => s + c.sold, 0),
      foodProvided: seen.reduce((s, g) => s + g.foodProvided, 0),
      individuals: gardens.reduce((s, g) => s + g.individuals, 0),
      paidEmployees: gardens.reduce((s, g) => s + g.paidEmployees, 0),
    },
    byProvince: provinces.map((p) => ({ ...provinceLabel(p), count: gardens.filter((g) => g.form.province === p.code).length })),
    harvestByCrop: cropRows.map((c) => ({ label: c.name, count: c.harvested })),
    harvestByQuarter: chartQuarters(sel, read.map((r) => r.quarter)).map((q) => ({
      label: quarterLabel(q), short: `Q${q.quarter}`,
      count: harvest(seen.filter((g) => g.quarter.year === q.year && g.quarter.quarter === q.quarter)),
    })),
    crops: cropRows,
    gardens: gardens.map((g) => ({
      key: `${g.form.ldaId}:${g.name}`, name: g.name, ldaId: g.form.ldaId, ldaName: g.form.ldaName, formId: g.form.id,
      province: provinces.find((p) => p.code === g.form.province)?.name ?? "—", size: g.size, latest: quarterLabel(g.quarter),
      externalSupport: g.externalSupport, individuals: g.individuals, paidEmployees: g.paidEmployees,
    })).sort((a, b) => a.ldaName.localeCompare(b.ldaName) || a.name.localeCompare(b.name)),
  }
}
