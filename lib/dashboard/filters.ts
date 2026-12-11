// Dashboard query parameters. No database access.
import type { PeriodSelection } from "./periods"

export interface DashboardFilters extends PeriodSelection {
  provinces: string[]
  stages: number[]
  focusAreas: number[]
  caseTypes: string[]
  fundTypes: string[]
  fundStatuses: string[]
  search: string
}

const list = (params: URLSearchParams, key: string) => (params.get(key) ?? "").split(",").map((v) => v.trim()).filter(Boolean)
const numbers = (params: URLSearchParams, key: string) => list(params, key).map(Number).filter(Number.isFinite)

export function parseFilters(params: URLSearchParams): DashboardFilters {
  return {
    years: numbers(params, "years"),
    quarters: numbers(params, "quarters").filter((q) => q >= 1 && q <= 4),
    provinces: list(params, "provinces"),
    stages: numbers(params, "stages"),
    focusAreas: numbers(params, "focusAreas"),
    caseTypes: list(params, "caseTypes"),
    fundTypes: list(params, "fundTypes"),
    fundStatuses: list(params, "fundStatuses"),
    search: (params.get("search") ?? "").trim(),
  }
}

/** Prisma conditions for the LDA filters (province, development stage, focus area). */
export function ldaWhere(filters: DashboardFilters): Record<string, unknown> {
  const where: Record<string, unknown> = {}
  if (filters.provinces.length) where.organisationDetail = { physicalProvince: { in: filters.provinces } }
  if (filters.stages.length) where.developmentStageId = { in: filters.stages }
  if (filters.focusAreas.length) where.focusAreas = { some: { id: { in: filters.focusAreas } } }
  return where
}
