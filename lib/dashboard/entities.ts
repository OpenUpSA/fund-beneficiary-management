// LDAs, Funders and Funds tabs. Same sums as the old /api/dashboard/stats, over the chosen quarters.
import { prisma } from "@/db"
import { ldaWhere, type DashboardFilters } from "./filters"
import { quarterRanges } from "./periods"
import { provinceLabel, type ProvinceRef } from "./forms-shared"

/** Funding records overlapping any chosen quarter. {} for all time. */
function periodWhere(filters: DashboardFilters): Record<string, unknown> {
  const ranges = quarterRanges(filters)
  if (!ranges) return {}
  return { OR: ranges.map(({ start, end }) => ({ fundingStart: { lte: end }, fundingEnd: { gte: start } })) }
}

// An AD_HOC link uses its own amount, otherwise the fund's default amount
const allocation = (link: { amountType: string; amount: unknown }, fund: { defaultAmount: unknown }) =>
  link.amountType === "AD_HOC" && link.amount ? Number(link.amount) : fund.defaultAmount ? Number(fund.defaultAmount) : 0

const provinceName = (provinces: ProvinceRef[], code: string | null | undefined) => provinces.find((p) => p.code === code)?.name ?? "—"

function countBy<T>(items: T[], keys: (item: T) => string[]) {
  const counts = new Map<string, number>()
  for (const item of items) for (const key of keys(item)) counts.set(key, (counts.get(key) ?? 0) + 1)
  return [...counts.entries()].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count)
}

export async function ldaTab(filters: DashboardFilters, provinces: ProvinceRef[]) {
  const ldas = await prisma.localDevelopmentAgency.findMany({
    where: ldaWhere(filters),
    include: {
      organisationDetail: { select: { physicalProvince: true } },
      developmentStage: true,
      focusAreas: true,
      fundLocalDevelopmentAgencies: { where: { fundingStatus: "Active", ...periodWhere(filters) }, include: { fund: true } },
    },
    orderBy: { name: "asc" },
  })
  const active = ldas.filter((l) => l.organisationStatus === "active")
  const totalFunded = active.reduce((sum, l) => sum + l.fundLocalDevelopmentAgencies.reduce((s, f) => s + allocation(f, f.fund), 0), 0)
  return {
    totalActive: active.length,
    inScope: ldas.length,
    totalFunded,
    averagePerLDA: active.length ? totalFunded / active.length : 0,
    byFocusArea: countBy(active, (l) => l.focusAreas.map((f) => f.label)),
    byDevelopmentStage: countBy(active, (l) => (l.developmentStage ? [l.developmentStage.label] : [])),
    byProvince: provinces.map((p) => ({ ...provinceLabel(p), count: active.filter((l) => l.organisationDetail?.physicalProvince === p.code).length })),
    rows: ldas.map((l) => ({
      id: l.id,
      name: l.name.trim(),
      province: provinceName(provinces, l.organisationDetail?.physicalProvince),
      stage: l.developmentStage?.label ?? "—",
      status: l.organisationStatus === "active" ? "Active" : l.organisationStatus === "inactive" ? "Inactive" : "Archived",
      funded: l.fundLocalDevelopmentAgencies.reduce((s, f) => s + allocation(f, f.fund), 0),
    })),
  }
}

export async function funderTab(filters: DashboardFilters) {
  const funders = await prisma.funder.findMany({
    where: {
      fundingStatus: "Active",
      ...(filters.focusAreas.length && { focusAreas: { some: { id: { in: filters.focusAreas } } } }),
      ...(filters.provinces.length && { organisationDetail: { physicalProvince: { in: filters.provinces } } }),
      ...(filters.search && { name: { contains: filters.search, mode: "insensitive" as const } }),
    },
    include: { focusAreas: true, fundFunders: { where: periodWhere(filters), include: { fund: true } } },
    orderBy: { name: "asc" },
  })
  const contributed = (f: (typeof funders)[number]) => f.fundFunders.reduce((s, ff) => s + Number(ff.amount), 0)
  const total = funders.reduce((s, f) => s + contributed(f), 0)
  return {
    totalFunders: funders.length,
    totalContributions: total,
    averageContribution: funders.length ? total / funders.length : 0,
    byFocusArea: countBy(funders, (f) => f.focusAreas.map((a) => a.label)),
    byFundingType: [
      { label: "Core", count: funders.reduce((s, f) => s + f.fundFunders.filter((ff) => ff.fund.fundType === "CORE_FUND").length, 0) },
      { label: "Project", count: funders.reduce((s, f) => s + f.fundFunders.filter((ff) => ff.fund.fundType === "PROJECT_FUND").length, 0) },
    ],
    rows: funders.map((f) => ({
      id: f.id,
      name: f.name.trim(),
      contributed: contributed(f),
      focusAreas: f.focusAreas.map((a) => a.label).join(", ") || "—",
      status: f.fundingStatus,
      added: f.createdAt,
      fundingEnd: f.fundingEnd,
    })),
  }
}

export async function fundTab(filters: DashboardFilters) {
  const funds = await prisma.fund.findMany({
    where: {
      ...(filters.fundStatuses.length ? { fundingStatus: { in: filters.fundStatuses as ("Paused" | "Active" | "Cancelled")[] } } : { fundingStatus: "Active" }),
      ...(filters.fundTypes.length && { fundType: { in: filters.fundTypes as ("CORE_FUND" | "PROJECT_FUND")[] } }),
      ...(filters.focusAreas.length && { focusAreas: { some: { id: { in: filters.focusAreas } } } }),
    },
    include: {
      fundFunders: { where: periodWhere(filters), include: { funder: { select: { id: true, name: true } } } },
      fundLocalDevelopmentAgencies: { where: { fundingStatus: "Active", ...periodWhere(filters) } },
    },
    orderBy: { name: "asc" },
  })
  const rows = funds.map((f) => ({
    id: f.id,
    name: f.name.trim(),
    type: f.fundType === "CORE_FUND" ? "Core" : "Project",
    status: f.fundingStatus,
    totalFunds: Number(f.amount),
    contributed: f.fundFunders.reduce((s, ff) => s + Number(ff.amount), 0),
    funded: f.fundLocalDevelopmentAgencies.reduce((s, l) => s + allocation(l, f), 0),
    funders: [...new Map(f.fundFunders.map((ff) => [ff.funder.id, { id: ff.funder.id, name: ff.funder.name.trim() }])).values()],
  }))
  const totalContributed = rows.reduce((s, r) => s + r.contributed, 0)
  const totalScatFunded = rows.reduce((s, r) => s + r.funded, 0)
  return { totalFunds: rows.length, totalContributed, totalScatFunded, surplus: totalContributed - totalScatFunded, rows }
}
