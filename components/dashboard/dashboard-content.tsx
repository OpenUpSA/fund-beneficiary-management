"use client"

import { useCallback, useEffect, useMemo, useState, startTransition } from "react"
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { FilterBar } from "@/components/ui/filter-bar"
import type { FilterOption } from "@/components/ui/filter-button"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { ChevronDown, Download, FileSpreadsheet, Loader2, Printer } from "lucide-react"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { toast } from "sonner"
import { fundersSpec, fundsSpec, ldasSpec } from "./tabs/core-tabs"
import { programmeOfficersSpec, reportingSpec, reviewSpec } from "./tabs/report-tabs"
import { frisDftSpec, gardensSpec, outcomesSpec, visitsSpec } from "./tabs/activity-tabs"
import { TabView, type TabSpec } from "./tabs/spec"

type FilterKey = "year" | "quarter" | "province" | "stage" | "focus" | "fundType" | "fundStatus" | "caseType"

interface TabDef {
  id: string
  label: string
  filters: FilterKey[]
  search?: boolean
  // The tab's figures, charts and tables, drawn on the page and written to the exports
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  spec: (data: any, period: string) => TabSpec
}

const PERIOD: FilterKey[] = ["year", "quarter"]
const FORM_FILTERS: FilterKey[] = [...PERIOD, "province"]

// Tabs in order. Those in `optional` show only when /api/dashboard/tabs says their forms exist.
const TABS: TabDef[] = [
  { id: "ldas", label: "LDAs", filters: [...PERIOD, "province", "stage", "focus"], spec: ldasSpec },
  { id: "funders", label: "Funders", filters: [...PERIOD, "province", "focus"], search: true, spec: fundersSpec },
  { id: "funds", label: "Funds", filters: [...PERIOD, "fundType", "fundStatus", "focus"], spec: fundsSpec },
  { id: "reporting", label: "Reporting", filters: FORM_FILTERS, spec: reportingSpec },
  { id: "pos", label: "Programme Officers", filters: FORM_FILTERS, spec: programmeOfficersSpec },
  { id: "review", label: "Report Review", filters: FORM_FILTERS, spec: reviewSpec },
]
const OPTIONAL_TABS: TabDef[] = [
  { id: "fris-dft", label: "FRIS & DFT", filters: FORM_FILTERS, spec: frisDftSpec },
  { id: "outcomes", label: "Cases & Outcomes", filters: [...FORM_FILTERS, "caseType"], spec: outcomesSpec },
  { id: "gardens", label: "Gardens", filters: FORM_FILTERS, spec: gardensSpec },
  { id: "visits", label: "Visits & Activities", filters: FORM_FILTERS, spec: visitsSpec },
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

const FILTER_LABELS: Record<FilterKey, string> = {
  year: "Year", quarter: "Quarter", province: "Province", stage: "LDA stage", focus: "Focus area",
  fundType: "Fund type", fundStatus: "Fund status", caseType: "Case type",
}

// Only the filters a tab uses are sent, so the same request is cached across tabs
function tabQuery(tab: TabDef, filters: Record<string, FilterOption[]>, search: string): string {
  const params = new URLSearchParams()
  for (const key of tab.filters) {
    const values = (filters[key] ?? []).map((o) => String(o.id))
    if (values.length) params.set(PARAM[key], values.join(","))
  }
  if (tab.search && search.trim()) params.set("search", search.trim())
  return params.toString()
}

/** The filters a tab is showing, e.g. "Year: 2026; Province: Eastern Cape", for printouts and exports. */
function filterSummary(tab: TabDef, filters: Record<string, FilterOption[]>, search: string): string {
  const parts = tab.filters
    .filter((key) => (filters[key] ?? []).length)
    .map((key) => `${FILTER_LABELS[key]}: ${(filters[key] ?? []).map((o) => o.label).join(", ")}`)
  if (tab.search && search.trim()) parts.push(`Search: ${search.trim()}`)
  return parts.join("; ")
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
  const [exporting, setExporting] = useState(false)
  // Set when printing starts, not while rendering, so server and browser render the same page
  const [printedAt, setPrintedAt] = useState("")
  useEffect(() => {
    const stamp = () => setPrintedAt(new Date().toLocaleString("en-ZA"))
    window.addEventListener("beforeprint", stamp)
    return () => window.removeEventListener("beforeprint", stamp)
  }, [])

  useEffect(() => {
    fetch("/api/dashboard/tabs")
      .then((r) => (r.ok ? r.json() : Promise.reject(r)))
      .then((res: { tabs: string[]; options: Options }) => { setOptional(res.tabs); setOptions(res.options) })
      .catch(() => setError("Could not load the dashboard."))
  }, [])

  const tabs = useMemo(() => [...TABS, ...OPTIONAL_TABS.filter((t) => optional.includes(t.id))], [optional])
  const current = tabs.find((t) => t.id === tab) ?? TABS[0]

  const query = useMemo(() => tabQuery(current, filters, search), [current, filters, search])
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
    const choices: Record<FilterKey, FilterOption[]> = {
      year: (options?.years ?? []).map((y) => ({ id: String(y), label: String(y) })),
      quarter: QUARTERS,
      province: options?.provinces ?? [],
      stage: options?.stages ?? [],
      focus: options?.focusAreas ?? [],
      fundType: FUND_TYPES,
      fundStatus: FUND_STATUSES,
      caseType: options?.caseTypes ?? [],
    }
    return current.filters.map((key) => ({ type: key, label: FILTER_LABELS[key], options: choices[key] }))
  }, [current, options])

  // Every tab, each with the filters it uses, as one Excel workbook
  const exportExcel = useCallback(async () => {
    setExporting(true)
    try {
      const period = periodLabel(filters)
      const results = await Promise.all(tabs.map(async (t) => {
        const q = tabQuery(t, filters, search)
        const cached = data[`${t.id}?${q}`]
        if (cached) return cached
        const response = await fetch(`/api/dashboard/${t.id}?${q}`)
        if (!response.ok) throw new Error(`Could not load the ${t.label} tab`)
        const result = await response.json()
        setData((d) => ({ ...d, [`${t.id}?${q}`]: result }))
        return result
      }))
      const [{ default: ExcelJS }, { buildWorkbook }, { drawChart }] = await Promise.all([
        import("exceljs"), import("./export/workbook"), import("./export/chart-image"),
      ])
      const exportedAt = new Date()
      const workbook = buildWorkbook(
        ExcelJS,
        tabs.map((t, i) => ({ name: t.label, filters: filterSummary(t, filters, search), blocks: t.spec(results[i], period) })),
        { title: "Dashboard", exportedAt, chartImage: drawChart }
      )
      const buffer = await workbook.xlsx.writeBuffer()
      const url = URL.createObjectURL(new Blob([buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }))
      const a = document.createElement("a")
      a.href = url
      a.download = `dashboard_${exportedAt.toISOString().slice(0, 10)}.xlsx`
      a.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not export the dashboard")
    } finally {
      setExporting(false)
    }
  }, [tabs, filters, search, data])

  const onFilterChange = useCallback((type: string, selected: FilterOption[]) => {
    startTransition(() => setFilters((f) => ({ ...f, [type]: selected })))
  }, [])
  const onReset = useCallback(() => {
    startTransition(() => { setFilters({}); setSearch("") })
  }, [])

  const tabData = data[cacheKey]
  const blocks = useMemo(() => (tabData ? current.spec(tabData, periodLabel(filters)) : null), [tabData, current, filters])

  return (
    <div className="space-y-6">
      {/* Print: landscape, so tables and three charts a row fit */}
      <style>{"@media print { @page { size: A4 landscape; margin: 12mm; } }"}</style>
      <div className="hidden print:block space-y-1">
        <h2 className="text-xl font-semibold">{current.label}</h2>
        <p className="text-sm text-muted-foreground">Filters: {filterSummary(current, filters, search) || "None"}</p>
        {printedAt && <p className="text-sm text-muted-foreground">Printed {printedAt}</p>}
      </div>

      <div className="flex items-center justify-between gap-4 print:hidden">
        <h1 className="text-xl md:text-2xl font-semibold">Dashboard</h1>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="gap-2" disabled={exporting}>
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              {exporting ? "Exporting…" : "Export"}
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Export with the current filters</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="items-start gap-3 py-2" disabled={!tabData} onSelect={() => window.print()}>
              <Printer className="mt-0.5 h-4 w-4 text-muted-foreground" />
              <div className="space-y-0.5">
                <p className="text-sm font-medium">PDF</p>
                <p className="text-xs text-muted-foreground">Print or save the {current.label} tab</p>
              </div>
            </DropdownMenuItem>
            <DropdownMenuItem className="items-start gap-3 py-2" onSelect={exportExcel}>
              <FileSpreadsheet className="mt-0.5 h-4 w-4 text-muted-foreground" />
              <div className="space-y-0.5">
                <p className="text-sm font-medium">Excel</p>
                <p className="text-xs text-muted-foreground">Every tab as its own sheet, with charts</p>
              </div>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* One row of tabs that scrolls sideways on small screens, as on the other pages' tabs */}
      <div className="-mx-1 overflow-x-auto px-1 pb-1 print:hidden">
        <Tabs value={current.id} onValueChange={setTab}>
          <TabsList className="w-max">
            {tabs.map((t) => (
              <TabsTrigger key={t.id} value={t.id} className="text-xs sm:text-sm">{t.label}</TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <FilterBar className="flex-wrap" onFilterChange={onFilterChange} onResetFilters={onReset} filterConfigs={filterConfigs} activeFilters={filters} />
        {current.search && (
          <Input className="h-8 w-full sm:w-56" placeholder="Search funders…" value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search funders" />
        )}
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {!tabData && loading && (
        <div className="flex items-center justify-center h-64">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
        </div>
      )}
      {blocks ? (
        <div className={loading ? "opacity-60 transition-opacity" : undefined}>
          <TabView blocks={blocks} />
        </div>
      ) : null}
    </div>
  )
}
