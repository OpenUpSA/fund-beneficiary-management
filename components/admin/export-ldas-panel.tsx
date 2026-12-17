"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Checkbox } from "@/components/ui/checkbox"
import { Badge } from "@/components/ui/badge"
import { FilterBar } from "@/components/ui/filter-bar"
import { FilterOption } from "@/components/ui/filter-button"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ArrowLeft, Building2, DownloadIcon, Loader2, SearchIcon } from "lucide-react"
import { toast } from "sonner"
import { LocalDevelopmentAgencyListItem } from "@/types/models"
import { LDA_TERMINOLOGY, OrganisationStatus } from "@/constants/lda"
import type { LdaExportColumnMeta } from "@/lib/lda-export"

interface ExportLdasPanelProps {
  ldas: LocalDevelopmentAgencyListItem[]
  provinces: { code: string; name: string }[]
  columns: LdaExportColumnMeta[]
  onBack: () => void
}

// The last columns chosen, so a repeat export starts from them
const COLUMNS_STORAGE_KEY = "admin:lda-export:columns"

function uniqueOptions(entries: [string | number, string][]): FilterOption[] {
  const map = new Map<string, string>()
  for (const [id, label] of entries) if (label) map.set(String(id), label)
  return Array.from(map, ([id, label]) => ({ id, label })).sort((a, b) => a.label.localeCompare(b.label))
}

export function ExportLdasPanel({ ldas, provinces, columns, onBack }: ExportLdasPanelProps) {
  const [search, setSearch] = useState("")
  const [activeFilters, setActiveFilters] = useState<Record<string, FilterOption[]>>({})
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set())
  const [selectedColumns, setSelectedColumns] = useState<Set<string>>(
    () => new Set(columns.filter((c) => c.default).map((c) => c.id))
  )
  const [exporting, setExporting] = useState(false)

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(COLUMNS_STORAGE_KEY) ?? "null")
      if (Array.isArray(saved)) {
        const known = new Set(columns.map((c) => c.id))
        const kept = saved.filter((id) => known.has(id))
        if (kept.length) setSelectedColumns(new Set(kept))
      }
    } catch {
      // Ignore a broken saved value and keep the defaults
    }
  }, [columns])

  const provinceNames = useMemo(() => new Map(provinces.map((p) => [p.code, p.name])), [provinces])

  const filterConfigs = useMemo(() => [
    {
      type: "fund",
      label: "Fund",
      options: uniqueOptions(ldas.flatMap((l) => (l.fundLocalDevelopmentAgencies ?? []).map(({ fund }) => [fund.id, fund.name] as [number, string]))),
    },
    { type: "status", label: "Status", options: Object.entries(OrganisationStatus).map(([id, label]) => ({ id, label })) },
    {
      type: "stage",
      label: "Stage",
      options: uniqueOptions(ldas.filter((l) => l.developmentStage).map((l) => [l.developmentStage!.id, l.developmentStage!.label])),
    },
    {
      type: "province",
      label: "Province",
      options: uniqueOptions(
        ldas
          .map((l) => l.organisationDetail?.physicalProvince ?? "")
          .filter(Boolean)
          .map((code) => [code, provinceNames.get(code) ?? code])
      ),
    },
    {
      type: "focus",
      label: "Focus area",
      options: uniqueOptions(ldas.flatMap((l) => l.focusAreas.map((f) => [f.id, f.label] as [number, string]))),
    },
    {
      type: "po",
      label: "PO",
      options: uniqueOptions(ldas.filter((l) => l.programmeOfficer).map((l) => [l.programmeOfficer!.id, l.programmeOfficer!.name])),
    },
  ], [ldas, provinceNames])

  const filtered = useMemo(() => {
    const sel = (k: string) => (activeFilters[k] ?? []).map((o) => String(o.id))
    const [fund, status, stage, province, focus, po] = ["fund", "status", "stage", "province", "focus", "po"].map(sel)
    const term = search.trim().toLowerCase()
    return ldas
      .filter((l) => {
        if (term && !l.name.toLowerCase().includes(term)) return false
        if (fund.length && !(l.fundLocalDevelopmentAgencies ?? []).some(({ fund: f }) => fund.includes(String(f.id)))) return false
        if (status.length && !status.includes(l.organisationStatus)) return false
        if (stage.length && !stage.includes(String(l.developmentStageId))) return false
        if (province.length && !province.includes(l.organisationDetail?.physicalProvince ?? "")) return false
        if (focus.length && !l.focusAreas.some((f) => focus.includes(String(f.id)))) return false
        if (po.length && !po.includes(String(l.programmeOfficerId))) return false
        return true
      })
      .sort((a, b) => a.name.localeCompare(b.name))
  }, [ldas, activeFilters, search])

  const shownSelected = filtered.filter((l) => selectedIds.has(l.id)).length
  const allShownSelected = filtered.length > 0 && shownSelected === filtered.length

  const toggleShown = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      for (const l of filtered) {
        if (allShownSelected) next.delete(l.id)
        else next.add(l.id)
      }
      return next
    })
  }

  const toggleLda = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const handleFilterChange = useCallback((type: string, options: FilterOption[]) => {
    setActiveFilters((prev) => ({ ...prev, [type]: options }))
  }, [])

  const groups = useMemo(() => {
    const map = new Map<string, LdaExportColumnMeta[]>()
    for (const c of columns) map.set(c.group, [...(map.get(c.group) ?? []), c])
    return Array.from(map, ([name, cols]) => ({ name, cols }))
  }, [columns])

  const updateColumns = (next: Set<string>) => {
    setSelectedColumns(next)
    try {
      localStorage.setItem(COLUMNS_STORAGE_KEY, JSON.stringify(Array.from(next)))
    } catch {
      // Storage may be unavailable (private mode); the choice just isn't remembered
    }
  }

  const toggleColumn = (id: string) => {
    const next = new Set(selectedColumns)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    updateColumns(next)
  }

  const toggleGroup = (cols: LdaExportColumnMeta[]) => {
    const all = cols.every((c) => selectedColumns.has(c.id))
    const next = new Set(selectedColumns)
    for (const c of cols) {
      if (all) next.delete(c.id)
      else next.add(c.id)
    }
    updateColumns(next)
  }

  const handleDownload = async () => {
    if (selectedIds.size === 0 || selectedColumns.size === 0) return
    setExporting(true)
    try {
      const res = await fetch("/api/lda/export", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ids: Array.from(selectedIds), columns: Array.from(selectedColumns) }),
      })
      if (!res.ok) {
        const error = await res.json().catch(() => null)
        throw new Error(error?.error || "Export failed")
      }
      const blob = await res.blob()
      const disposition = res.headers.get("Content-Disposition") || ""
      const filename = /filename="([^"]+)"/.exec(disposition)?.[1] || "organisations.csv"
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      a.download = filename
      a.click()
      URL.revokeObjectURL(url)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Export failed")
    } finally {
      setExporting(false)
    }
  }

  const plural = LDA_TERMINOLOGY.shortNamePlural

  return (
    <div className="space-y-4">
      <Button variant="ghost" onClick={onBack} className="gap-2">
        <ArrowLeft className="h-4 w-4" />
        Back to Admin Tools
      </Button>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold flex items-center gap-2">
            <Building2 className="h-5 w-5" />
            Export {plural}
          </h2>
          <p className="text-sm text-muted-foreground">
            Choose {plural} and the columns you want, then download a CSV with one row per {LDA_TERMINOLOGY.shortName}.
          </p>
        </div>
        <Button onClick={handleDownload} disabled={exporting || selectedIds.size === 0 || selectedColumns.size === 0} className="gap-2">
          {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <DownloadIcon className="h-4 w-4" />}
          Download CSV ({selectedIds.size} {selectedIds.size === 1 ? LDA_TERMINOLOGY.shortName : plural}, {selectedColumns.size} columns)
        </Button>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">1. Choose {plural}</CardTitle>
          <CardDescription>
            Search and filter the list, then tick the {plural} to export. Ticks are kept when you change the filters.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-64">
              <SearchIcon className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={LDA_TERMINOLOGY.filterPlaceholder}
                className="pl-8"
              />
            </div>
            <FilterBar
              filterConfigs={filterConfigs}
              activeFilters={activeFilters}
              onFilterChange={handleFilterChange}
              onResetFilters={() => setActiveFilters({})}
              className="flex-wrap"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <span>
              {filtered.length} shown · <span className="font-medium text-foreground">{selectedIds.size} selected</span>
            </span>
            <Button variant="outline" size="sm" onClick={toggleShown} disabled={filtered.length === 0}>
              {allShownSelected ? "Unselect shown" : `Select all ${filtered.length} shown`}
            </Button>
            {selectedIds.size > 0 && (
              <Button variant="ghost" size="sm" onClick={() => setSelectedIds(new Set())}>
                Clear selection
              </Button>
            )}
          </div>

          <div className="border rounded-md max-h-[420px] overflow-auto">
            <Table>
              <TableHeader className="sticky top-0 bg-background z-10">
                <TableRow>
                  <TableHead className="w-10">
                    <Checkbox checked={allShownSelected} onCheckedChange={toggleShown} aria-label="Select all shown" />
                  </TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Stage</TableHead>
                  <TableHead>Province</TableHead>
                  <TableHead>PO</TableHead>
                  <TableHead>Funds</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center text-muted-foreground py-8">
                      No {plural} match the search and filters
                    </TableCell>
                  </TableRow>
                ) : (
                  filtered.map((l) => (
                    <TableRow key={l.id} className="cursor-pointer" onClick={() => toggleLda(l.id)}>
                      <TableCell onClick={(e) => e.stopPropagation()}>
                        <Checkbox checked={selectedIds.has(l.id)} onCheckedChange={() => toggleLda(l.id)} aria-label={`Select ${l.name}`} />
                      </TableCell>
                      <TableCell className="font-medium">{l.name}</TableCell>
                      <TableCell>{OrganisationStatus[l.organisationStatus] ?? l.organisationStatus}</TableCell>
                      <TableCell>{l.developmentStage?.label ?? "–"}</TableCell>
                      <TableCell>{provinceNames.get(l.organisationDetail?.physicalProvince ?? "") ?? (l.organisationDetail?.physicalProvince || "–")}</TableCell>
                      <TableCell>{l.programmeOfficer?.name ?? "–"}</TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {(l.fundLocalDevelopmentAgencies ?? []).map(({ fund }) => fund.name).join(", ") || "–"}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">2. Choose columns</CardTitle>
          <CardDescription>
            Each ticked column becomes a CSV column, in the order shown here. Your choice is remembered for next time.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => updateColumns(new Set(columns.map((c) => c.id)))}>
              All columns
            </Button>
            <Button variant="outline" size="sm" onClick={() => updateColumns(new Set(columns.filter((c) => c.default).map((c) => c.id)))}>
              Default columns
            </Button>
            <Button variant="ghost" size="sm" onClick={() => updateColumns(new Set())}>
              None
            </Button>
          </div>

          <div className="space-y-4">
            {groups.map(({ name, cols }) => {
              const chosen = cols.filter((c) => selectedColumns.has(c.id)).length
              return (
                <div key={name} className="border rounded-md p-3">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <Checkbox checked={chosen === cols.length} onCheckedChange={() => toggleGroup(cols)} />
                    <span className="font-medium text-sm">{name}</span>
                    <Badge variant="secondary" className="font-normal">
                      {chosen} of {cols.length}
                    </Badge>
                  </label>
                  <div className="grid gap-x-4 gap-y-2 mt-3 pl-6 sm:grid-cols-2 lg:grid-cols-3">
                    {cols.map((c) => (
                      <label key={c.id} className="flex items-center gap-2 text-sm cursor-pointer">
                        <Checkbox checked={selectedColumns.has(c.id)} onCheckedChange={() => toggleColumn(c.id)} />
                        {c.label}
                      </label>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
