"use client"

import { Input } from "@/components/ui/input"
import { Card, CardContent } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table"
import { ChevronsUpDownIcon, ChevronUpIcon, ChevronDownIcon } from "lucide-react"
import { StatusBadge } from "@/components/ui/status-badge"
import { Badge } from "../ui/badge"
import Link from "next/link"
import { LocalDevelopmentAgencyListItem, UserWithLDAsBasic } from "@/types/models"
import { FocusArea, Province, DevelopmentStage } from "@prisma/client"
import { DynamicIcon } from "../dynamicIcon"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { InitialsBadge } from "@/components/ui/initials-badge"
import { FilterBar } from "@/components/ui/filter-bar"
import { FilterOption } from "@/components/ui/filter-button"
import { FormDialog } from "@/components/ldas/form"
// import { usePermissions } from "@/hooks/use-permissions"
import React, { useCallback, useMemo, useState, useDeferredValue, startTransition } from "react"
import { LDA_TERMINOLOGY, OrganisationStatus } from "@/constants/lda"

const getShortName = (name: string) => name.split(" ").map(w => w[0]).join("")

type SortDirection = 'asc' | 'desc' | null
type SortableColumn = 'name' | 'status' | 'stage' | 'province' | 'po' | 'focusArea' | null

interface FilteredLDAsProps {
  ldas: LocalDevelopmentAgencyListItem[]
  navigatedFrom?: string
  focusAreas: FocusArea[]
  developmentStages: DevelopmentStage[]
  /** Users to offer in the "PO" filter — every user currently assigned to an LDA, whatever their role. */
  programmeOfficers: UserWithLDAsBasic[]
  /** Users offerable as a new programme officer (role = PROGRAMME_OFFICER only). Feeds the Manage dialog. */
  assignableProgrammeOfficers: UserWithLDAsBasic[]
  provinces: Province[]
  callback?: (ldaId?: number) => void
  mapMinimized?: boolean
}

export const FilteredLDAs: React.FC<FilteredLDAsProps> = ({
  ldas,
  navigatedFrom,
  focusAreas,
  developmentStages,
  programmeOfficers,
  assignableProgrammeOfficers,
  provinces,
  callback,
  mapMinimized = false,
}) => {
  const [sortColumn, setSortColumn] = useState<SortableColumn>(null)
  const [sortDirection, setSortDirection] = useState<SortDirection>(null)
  const [searchTerm, setSearchTerm] = useState("")
  const [activeFilters, setActiveFilters] = useState<Record<string, FilterOption[]>>({})

  // Defer filtering while user types -> smoother input
  const deferredSearch = useDeferredValue(searchTerm)

  // Build once
  const provinceMap = useMemo(() => {
    const m = new Map<string, { label: string; shortName: string }>()
    for (const { name, code } of provinces) m.set(code, { label: name, shortName: getShortName(name) })
    return m
  }, [provinces])

  // Organisation status (Active/Inactive/Archived) from the Manage LDA admin tab
  const statusOptions = useMemo<FilterOption[]>(
    () => Object.entries(OrganisationStatus).map(([value, label]) => ({ id: value, label })),
    []
  )
  // Keyed by Province.code: LDAs carry the province as a code string in
  // organisationDetail.physicalProvince (locationId is a legacy relation).
  const locationOptions = useMemo<FilterOption[]>(
    () => provinces.map(({ code, name }) => ({ id: code, label: name })),
    [provinces]
  )
  const stageOptions = useMemo<FilterOption[]>(
    () => developmentStages.map(({ id, label }) => ({ id: String(id), label })),
    [developmentStages]
  )
  const focusOptions = useMemo<FilterOption[]>(
    () => focusAreas.map(({ id, label }) => ({ id: String(id), label })),
    [focusAreas]
  )
  const poOptions = useMemo<FilterOption[]>(
    () => programmeOfficers.map(({ id, name }) => ({ id: String(id), label: name })),
    [programmeOfficers]
  )
  // Only the funds the listed LDAs are linked to
  const fundOptions = useMemo<FilterOption[]>(() => {
    const funds = new Map<number, string>()
    for (const lda of ldas) for (const { fund } of lda.fundLocalDevelopmentAgencies ?? []) funds.set(fund.id, fund.name)
    return Array.from(funds, ([id, name]) => ({ id: String(id), label: name }))
      .sort((a, b) => a.label.localeCompare(b.label))
  }, [ldas])

  const filterConfigs = useMemo(() => ([
    { type: 'fund', label: 'Fund', options: fundOptions },
    { type: 'status', label: 'Status', options: statusOptions },
    { type: 'stage', label: 'Stage', options: stageOptions },
    { type: 'location', label: 'Province', options: locationOptions },
    { type: 'focus', label: 'Focus area', options: focusOptions },
    { type: 'po', label: 'PO', options: poOptions },
  ]), [fundOptions, statusOptions, stageOptions, locationOptions, focusOptions, poOptions])

  const handleSort = useCallback((column: SortableColumn) => {
    setSortColumn(prev => {
      if (prev === column) {
        setSortDirection(dir => (dir === 'asc' ? 'desc' : dir === 'desc' ? null : 'asc'))
        return column
      }
      setSortDirection('asc')
      return column
    })
  }, [])

  const handleSearch = useCallback((term: string) => setSearchTerm(term), [])

  const handleFilterChange = useCallback((filterType: string, selected: FilterOption[]) => {
    // Avoid blocking input while we compute
    startTransition(() => {
      setActiveFilters(prev => ({ ...prev, [filterType]: selected }))
    })
  }, [])

  const handleResetFilters = useCallback(() => {
    startTransition(() => {
      setActiveFilters({})
      setSearchTerm("")
    })
  }, [])

  const getLDAlink = useCallback((ldaid: number) => {
    return navigatedFrom
      ? `${LDA_TERMINOLOGY.dashboardPath}/${ldaid}?from=${navigatedFrom}`
      : `${LDA_TERMINOLOGY.dashboardPath}/${ldaid}`
  }, [navigatedFrom])

  // Precompute lowercase names for search once per LDA array
  const ldasIndexed = useMemo(() => {
    return ldas.map(lda => ({ ...lda, _lcName: lda.name.toLowerCase() }))
  }, [ldas])

  const filteredLDAs = useMemo(() => {
    const sel = (k: string) => (activeFilters[k] || []).map(o => o.id)
    const focusSel = sel('focus')
    const locSel = sel('location')
    const stageSel = sel('stage')
    const statusSel = sel('status')
    const poSel = sel('po')
    const fundSel = sel('fund')

    let result = ldasIndexed.filter(lda => {
      if (deferredSearch && !lda._lcName.includes(deferredSearch.toLowerCase())) return false

      const focusMatch = !focusSel.length || lda.focusAreas.some(f => focusSel.includes(String(f.id)))
      const locMatch = !locSel.length || locSel.includes(lda.organisationDetail?.physicalProvince ?? '')
      const stageMatch = !stageSel.length || stageSel.includes(String(lda.developmentStageId))
      const statusMatch = !statusSel.length || statusSel.includes(lda.organisationStatus)
      const poMatch = !poSel.length || (lda.programmeOfficerId && poSel.includes(String(lda.programmeOfficerId)))

      const fundMatch = !fundSel.length ||
        (lda.fundLocalDevelopmentAgencies ?? []).some(({ fund }) => fundSel.includes(String(fund.id)))

      return focusMatch && locMatch && stageMatch && statusMatch && poMatch && fundMatch
    })

    if (sortColumn && sortDirection) {
      const dir = sortDirection === 'asc' ? 1 : -1
      result = [...result].sort((a, b) => {
        if (sortColumn === 'name') {
          return dir * a.name.localeCompare(b.name)
        }
        if (sortColumn === 'status') {
          const sa = OrganisationStatus[a.organisationStatus] || ''
          const sb = OrganisationStatus[b.organisationStatus] || ''
          return dir * sa.localeCompare(sb)
        }
        if (sortColumn === 'stage') {
          const sa = a.developmentStage?.label || ''
          const sb = b.developmentStage?.label || ''
          return dir * sa.localeCompare(sb)
        }
        if (sortColumn === 'province') {
          const sa = a.organisationDetail?.physicalProvince || ''
          const sb = b.organisationDetail?.physicalProvince || ''
          return dir * sa.localeCompare(sb)
        }
        if (sortColumn === 'po') {
          const sa = a.programmeOfficer?.name || ''
          const sb = b.programmeOfficer?.name || ''
          return dir * sa.localeCompare(sb)
        }
        if (sortColumn === 'focusArea') {
          const sa = a.focusAreas.map(fa => fa.label).sort().join(', ')
          const sb = b.focusAreas.map(fa => fa.label).sort().join(', ')
          return dir * sa.localeCompare(sb)
        }
        return 0
      })
    }
    return result
  }, [ldasIndexed, deferredSearch, activeFilters, sortColumn, sortDirection])

  // Province badge renderer (stable)
  const ProvinceBadge = useCallback(({ code }: { code?: string }) => {
    if (!code) return null
    const info = provinceMap.get(code)
    if (!info) return null
    return (
      <Tooltip>
        <TooltipTrigger asChild>
          <Badge variant="outline">{info.shortName}</Badge>
        </TooltipTrigger>
        <TooltipContent>{info.label}</TooltipContent>
      </Tooltip>
    )
  }, [provinceMap])

  const LdaRow = useMemo(() => React.memo(function LdaRow({ lda }: { lda: LocalDevelopmentAgencyListItem }) {
    return (
      <TableRow key={lda.id}>
        <TableCell className="p-2">
          <Link href={getLDAlink(lda.id)} prefetch={false}>{lda.name}</Link>
        </TableCell>
        <TableCell className="p-2">
          <StatusBadge status={OrganisationStatus[lda.organisationStatus] ?? lda.organisationStatus} />
        </TableCell>
        <TableCell className="p-2">
          {lda.developmentStage && <Badge variant="outline">{lda.developmentStage.label}</Badge>}
        </TableCell>
        <TableCell className="text-nowrap p-2">
          {lda.organisationDetail?.physicalProvince && <ProvinceBadge code={lda.organisationDetail.physicalProvince} />}
        </TableCell>
        <TableCell className="p-2">
          <div className="flex items-center space-x-2">
            {lda.focusAreas.map(fa => (
              <Tooltip key={`lda-${lda.id}-focusArea-${fa.id}`}>
                <TooltipTrigger asChild>
                  <Badge variant="outline" className="p-1">
                    <DynamicIcon name={fa.icon} size={14} className="m-0" />
                  </Badge>
                </TooltipTrigger>
                <TooltipContent>{fa.label}</TooltipContent>
              </Tooltip>
            ))}
          </div>
        </TableCell>
        <TableCell className="p-2">
          <InitialsBadge
            name={lda.programmeOfficer?.name ?? ""}
            title={lda.programmeOfficer?.name ?? "No Programme Officer assigned"}
          />
        </TableCell>
      </TableRow>
    )
  }), [ProvinceBadge, getLDAlink])
  // ^ React.memo prevents re-render of rows when unrelated state changes

  return (
    <>
      <div className="space-y-4 mt-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <div className="relative">
              <Input
                type="search"
                id="search"
                placeholder={LDA_TERMINOLOGY.filterPlaceholder}
                className="pr-8 h-9"
                value={searchTerm}
                onChange={(e) => handleSearch(e.target.value)}
              />
            </div>
            <FilterBar
              onFilterChange={handleFilterChange}
              onResetFilters={handleResetFilters}
              filterConfigs={filterConfigs}
              activeFilters={activeFilters}
              className="hidden md:flex"
            />
          </div>
          {callback && (
            <FormDialog
              focusAreas={focusAreas}
              developmentStages={developmentStages}
              programmeOfficers={assignableProgrammeOfficers}
              provinces={provinces}
              callback={callback}
            />
          )}
        </div>

        <Card className="w-full">
          <CardContent className="p-0">
            <div className={`${mapMinimized ? "h-[calc(100vh-250px)]" : "h-[calc(100vh-650px)]"} min-h-[300px] overflow-y-auto`}>
              <Table className="text-xs w-full relative">
                <TableHeader className="sticky top-0 bg-background z-10">
                  <TableRow>
                    <TableHead className="h-10 cursor-pointer select-none" onClick={() => handleSort('name')}>
                      <div className="flex items-center justify-start">
                        <span>Name</span>
                        <span className="ml-1">
                          {sortColumn === 'name' && sortDirection !== null
                            ? (sortDirection === 'asc' ? <ChevronUpIcon size={14} /> : <ChevronDownIcon size={14} />)
                            : <ChevronsUpDownIcon size={14} className="text-gray-400" />
                          }
                        </span>
                      </div>
                    </TableHead>
                    <TableHead className="h-10 cursor-pointer select-none" onClick={() => handleSort('status')}>
                      <div className="flex items-center justify-start">
                        <span>Status</span>
                        <span className="ml-1">
                          {sortColumn === 'status' && sortDirection !== null
                            ? (sortDirection === 'asc' ? <ChevronUpIcon size={14} /> : <ChevronDownIcon size={14} />)
                            : <ChevronsUpDownIcon size={14} className="text-gray-400" />
                          }
                        </span>
                      </div>
                    </TableHead>
                    <TableHead className="h-10 cursor-pointer select-none" onClick={() => handleSort('stage')}>
                      <div className="flex items-center justify-start">
                        <span>Stage</span>
                        <span className="ml-1">
                          {sortColumn === 'stage' && sortDirection !== null
                            ? (sortDirection === 'asc' ? <ChevronUpIcon size={14} /> : <ChevronDownIcon size={14} />)
                            : <ChevronsUpDownIcon size={14} className="text-gray-400" />
                          }
                        </span>
                      </div>
                    </TableHead>
                    <TableHead className="h-10 cursor-pointer select-none" onClick={() => handleSort('province')}>
                      <div className="flex items-center justify-start">
                        <span>Province</span>
                        <span className="ml-1">
                          {sortColumn === 'province' && sortDirection !== null
                            ? (sortDirection === 'asc' ? <ChevronUpIcon size={14} /> : <ChevronDownIcon size={14} />)
                            : <ChevronsUpDownIcon size={14} className="text-gray-400" />
                          }
                        </span>
                      </div>
                    </TableHead>
                    <TableHead className="h-10 text-nowrap cursor-pointer select-none" onClick={() => handleSort('focusArea')}>
                      <div className="flex items-center justify-start">
                        <span>Focus area(s)</span>
                        <span className="ml-1">
                          {sortColumn === 'focusArea' && sortDirection !== null
                            ? (sortDirection === 'asc' ? <ChevronUpIcon size={14} /> : <ChevronDownIcon size={14} />)
                            : <ChevronsUpDownIcon size={14} className="text-gray-400" />
                          }
                        </span>
                      </div>
                    </TableHead>
                    <TableHead className="h-10 cursor-pointer select-none" onClick={() => handleSort('po')}>
                      <div className="flex items-center justify-start">
                        <abbr title="Programme Officer">PO</abbr>
                        <span className="ml-1">
                          {sortColumn === 'po' && sortDirection !== null
                            ? (sortDirection === 'asc' ? <ChevronUpIcon size={14} /> : <ChevronDownIcon size={14} />)
                            : <ChevronsUpDownIcon size={14} className="text-gray-400" />
                          }
                        </span>
                      </div>
                    </TableHead>
                  </TableRow>
                </TableHeader>

                <TableBody>
                  {filteredLDAs.length > 0 ? (
                    filteredLDAs.map(lda => <LdaRow key={lda.id} lda={lda} />)
                  ) : (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center py-8 text-gray-500">
                        No LDAs found
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      </div>

      {ldas.length > 0 && (
        <p className="text-sm text-gray-500 pt-4">Showing {filteredLDAs.length} of {ldas.length} LDAs</p>
      )}
    </>
  )
}
