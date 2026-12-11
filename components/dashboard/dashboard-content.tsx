"use client"

import { useCallback, useEffect, useMemo, useState, startTransition, type ComponentType } from "react"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { FilterBar } from "@/components/ui/filter-bar"
import type { FilterOption } from "@/components/ui/filter-button"
import { Input } from "@/components/ui/input"
import { FundersTab, FundsTab, LdasTab } from "./tabs/core-tabs"
import { ProgrammeOfficersTab, ReportingTab, ReviewTab } from "./tabs/report-tabs"
import { FrisDftTab, GardensTab, OutcomesTab, VisitsTab } from "./tabs/activity-tabs"

type FilterKey = "year" | "quarter" | "province" | "stage" | "focus" | "fundType" | "fundStatus" | "caseType"

interface TabDef {
  id: string
  label: string
  filters: FilterKey[]
  search?: boolean
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  component: ComponentType<{ data: any; period: string }>
}

const PERIOD: FilterKey[] = ["year", "quarter"]
const FORM_FILTERS: FilterKey[] = [...PERIOD, "province"]

// Tabs in order. Those in `optional` show only when /api/dashboard/tabs says their forms exist.
const TABS: TabDef[] = [
  { id: "ldas", label: "LDAs", filters: [...PERIOD, "province", "stage", "focus"], component: LdasTab },
  { id: "funders", label: "Funders", filters: [...PERIOD, "province", "focus"], search: true, component: FundersTab },
  { id: "funds", label: "Funds", filters: [...PERIOD, "fundType", "fundStatus", "focus"], component: FundsTab },
  { id: "reporting", label: "Reporting", filters: FORM_FILTERS, component: ReportingTab },
  { id: "pos", label: "Programme Officers", filters: FORM_FILTERS, component: ProgrammeOfficersTab },
  { id: "review", label: "Report Review", filters: FORM_FILTERS, component: ReviewTab },
]
const OPTIONAL_TABS: TabDef[] = [
  { id: "fris-dft", label: "FRIS & DFT", filters: FORM_FILTERS, component: FrisDftTab },
  { id: "outcomes", label: "Cases & Outcomes", filters: [...FORM_FILTERS, "caseType"], component: OutcomesTab },
  { id: "gardens", label: "Gardens", filters: FORM_FILTERS, component: GardensTab },
  { id: "visits", label: "Visits & Activities", filters: FORM_FILTERS, component: VisitsTab },
]

interface Options {
  years: number[]
  provinces: FilterOption[]
  stages: FilterOption[]
  focusAreas: FilterOption[]
  caseTypes?: FilterOption[]
}

const QUARTERS: FilterOption[] = [1, 2, 3, 4].map((q) => ({ id: String(q), label: `Q${q}` }))
const FUND_TYPES: FilterOption[] = [{ id: "CORE_FUND", label: "Core" }, { id: "PROJECT_FUND", label: "Project" }]
const FUND_STATUSES: FilterOption[] = ["Active", "Paused", "Cancelled"].map((s) => ({ id: s, label: s }))
const PARAM: Record<FilterKey, string> = {
  year: "years", quarter: "quarters", province: "provinces", stage: "stages", focus: "focusAreas",
  fundType: "fundTypes", fundStatus: "fundStatuses", caseType: "caseTypes",
}

const thisYear = String(new Date().getFullYear())
const defaultFilters = (): Record<string, FilterOption[]> => ({ year: [{ id: thisYear, label: thisYear }] })

/** "2026", "2026 Q3, Q4", "Q1 in every year" or "all periods". */
function periodLabel(filters: Record<string, FilterOption[]>): string {
  const years = (filters.year ?? []).map((o) => o.label).sort().join(", ")
  const quarters = (filters.quarter ?? []).map((o) => o.label).sort().join(", ")
  if (years && quarters) return `${years} ${quarters}`
  if (years) return years
  if (quarters) return `${quarters} in every year`
  return "all periods"
}

export function DashboardContent() {
  const [tab, setTab] = useState("ldas")
  const [optional, setOptional] = useState<string[]>([])
  const [options, setOptions] = useState<Options | null>(null)
  const [filters, setFilters] = useState<Record<string, FilterOption[]>>(defaultFilters)
  const [search, setSearch] = useState("")
  const [data, setData] = useState<Record<string, unknown>>({})
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    fetch("/api/dashboard/tabs")
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((res: { tabs: string[]; options: Options }) => { setOptional(res.tabs); setOptions(res.options) })
      .catch(() => setError("Could not load the dashboard."))
  }, [])

  const tabs = useMemo(() => [...TABS, ...OPTIONAL_TABS.filter((t) => optional.includes(t.id))], [optional])
  const current = tabs.find((t) => t.id === tab) ?? TABS[0]

  // Only the filters this tab uses are sent, so the same request is cached across tabs
  const query = useMemo(() => {
    const params = new URLSearchParams()
    for (const key of current.filters) {
      const values = (filters[key] ?? []).map((o) => String(o.id))
      if (values.length) params.set(PARAM[key], values.join(","))
    }
    if (current.search && search.trim()) params.set("search", search.trim())
    return params.toString()
  }, [current, filters, search])
  const cacheKey = `${current.id}?${query}`

  const load = useCallback(async () => {
    if (data[cacheKey]) return
    setLoading(true)
    setError(null)
    try {
      const response = await fetch(`/api/dashboard/${current.id}?${query}`)
      if (!response.ok) throw new Error(String(response.status))
      const result = await response.json()
      setData((d) => ({ ...d, [cacheKey]: result }))
    } catch {
      setError("Could not load this tab. Try again, or change the filters.")
    } finally {
      setLoading(false)
    }
  }, [cacheKey, current.id, query, data])

  useEffect(() => {
    const timer = setTimeout(load, current.search ? 300 : 0)
    return () => clearTimeout(timer)
  }, [load, current.search])

  const filterConfigs = useMemo(() => {
    const choices: Record<FilterKey, { label: string; options: FilterOption[] }> = {
      year: { label: "Year", options: (options?.years ?? []).map((y) => ({ id: String(y), label: String(y) })) },
      quarter: { label: "Quarter", options: QUARTERS },
      province: { label: "Province", options: options?.provinces ?? [] },
      stage: { label: "LDA stage", options: options?.stages ?? [] },
      focus: { label: "Focus area", options: options?.focusAreas ?? [] },
      fundType: { label: "Fund type", options: FUND_TYPES },
      fundStatus: { label: "Fund status", options: FUND_STATUSES },
      caseType: { label: "Case type", options: options?.caseTypes ?? [] },
    }
    return current.filters.map((key) => ({ type: key, ...choices[key] }))
  }, [current, options])

  const onFilterChange = useCallback((type: string, selected: FilterOption[]) => {
    startTransition(() => setFilters((f) => ({ ...f, [type]: selected })))
  }, [])
  const onReset = useCallback(() => {
    startTransition(() => { setFilters({}); setSearch("") })
  }, [])

  const Current = current.component
  const tabData = data[cacheKey]

  return (
    <div className="space-y-6">
      <Tabs value={current.id} onValueChange={setTab}>
        <TabsList className="bg-gray-100 h-auto flex-wrap justify-start">
          {tabs.map((t) => (
            <TabsTrigger key={t.id} value={t.id} className="data-[state=active]:bg-white">{t.label}</TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="flex flex-wrap items-center gap-2">
        <FilterBar onFilterChange={onFilterChange} onResetFilters={onReset} filterConfigs={filterConfigs} activeFilters={filters} />
        {current.search && (
          <Input className="h-8 w-56" placeholder="Search funders…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search funders" />
        )}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {!tabData && loading && (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        </div>
      )}
      {tabData ? (
        <div className={loading ? "opacity-60 transition-opacity" : undefined}>
          <Current data={tabData} period={periodLabel(filters)} />
        </div>
      ) : null}
    </div>
  )
}
