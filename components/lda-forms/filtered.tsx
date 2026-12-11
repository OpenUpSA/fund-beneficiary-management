"use client"

import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useState, useCallback, useMemo } from "react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table"
import { LocalDevelopmentAgencyFormListItem, LocalDevelopmentAgencyFull, FormTemplateWithRelations } from "@/types/models"
import { format } from "date-fns"
import { formPeriodDateForPicker } from "@/lib/form-period-dates"
import {
  ChevronsUpDownIcon,
  ChevronUpIcon,
  ChevronDownIcon,
  AlertCircle,
  MoreHorizontal,
  Trash2,
  Download,
  ChevronRightIcon,
  ExternalLinkIcon,
  CalendarClockIcon,
  PencilIcon,
} from "lucide-react"
import { formatCurrencyValue } from "@/lib/currency"
import { FilterBar } from "@/components/ui/filter-bar"
import { FilterOption } from "@/components/ui/filter-button"
import { FormDialog } from "./form"
import Link from "next/link"
import { FormStatus } from "@prisma/client"
import { LDA_TERMINOLOGY } from "@/constants/lda"
import { usePermissions } from "@/hooks/use-permissions"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { buildFormTree, formPeriodLabel } from "@/lib/form-tree"
import { formTemplateTypeLabel } from "@/lib/form-template-type"
import { PlannedReportsDialog } from "./planned-reports-dialog"
import { EditFormDialog } from "./edit-form-dialog"
import { canApproveForm, canFillForm } from "@/lib/permissions"

interface Props {
  ldaForms: LocalDevelopmentAgencyFormListItem[]
  lda?: LocalDevelopmentAgencyFull
  formTemplates: FormTemplateWithRelations[]
  formStatuses: FormStatus[]
  dataChanged: (ldaId?: number) => Promise<void>
  navigatedFrom?: string
}

type SortDirection = 'asc' | 'desc' | null
type SortableColumn = 'name' | 'amount' | 'status' | 'startDate' | 'endDate' | null

export function FilteredLDAForms({ ldaForms, lda, formTemplates = [], formStatuses = [], dataChanged }: Props) {
  const { isSuperUser, canCreateForm, currentUser } = usePermissions()
  // Offer "New form" only when the user can create at least one active template
  const canCreateAnyForm = formTemplates.some(t => t.active && canCreateForm(t.createRoles))
  const [searchTerm, setSearchTerm] = useState("")
  const [activeFilters, setActiveFilters] = useState<Record<string, FilterOption[]>>({})
  const [sortColumn, setSortColumn] = useState<SortableColumn>(null)
  const [sortDirection, setSortDirection] = useState<SortDirection>(null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [formToDelete, setFormToDelete] = useState<LocalDevelopmentAgencyFormListItem | null>(null)
  // Admin Tools users can see and adjust each form's planned reports from its menu
  const [reportsFor, setReportsFor] = useState<LocalDevelopmentAgencyFormListItem | null>(null)
  // Edit: the title for anyone who can fill in or approve the form; its dates for approvers,
  // when the template uses them (as on the form page)
  const [editing, setEditing] = useState<LocalDevelopmentAgencyFormListItem | null>(null)
  const canEdit = (form: LocalDevelopmentAgencyFormListItem) =>
    canFillForm(currentUser, form.formTemplate?.fillRoles) || canApproveForm(currentUser, form.formTemplate?.approveRoles)
  const editableDates = (form: LocalDevelopmentAgencyFormListItem) => {
    const sidebar = (form.formTemplate?.sidebarConfig ?? {}) as { startDate?: boolean; endDate?: boolean }
    const approver = canApproveForm(currentUser, form.formTemplate?.approveRoles)
    return { start: approver && !!sidebar.startDate, end: approver && !!sidebar.endDate }
  }
  // Rows whose grouped forms are hidden; everything starts expanded
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set())
  const toggleCollapsed = (id: number) =>
    setCollapsed(prev => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  // Only offer template types this LDA actually has forms for, ordered by name
  const typeOptions: FilterOption[] = useMemo(() => {
    const present = new Map<number, string>()
    for (const ldaForm of ldaForms) {
      if (ldaForm.formTemplate) present.set(ldaForm.formTemplateId, ldaForm.formTemplate.name)
    }
    return [...present]
      .sort((a, b) => a[1].localeCompare(b[1]))
      .map(([id, label]) => ({ id, label }))
  }, [ldaForms]);

  const statusOptions: FilterOption[] = formStatuses.map(status => ({
    id: status.id,
    label: status.label
  }));

  // Current year down to the LDA's oldest form
  const yearOptions: FilterOption[] = useMemo(() => {
    const currentYear = new Date().getFullYear()
    let oldest = currentYear
    for (const ldaForm of ldaForms) {
      const date = ldaForm.submitted ?? ldaForm.createdAt
      if (date) oldest = Math.min(oldest, new Date(date).getFullYear())
    }
    return Array.from({ length: currentYear - oldest + 1 }, (_, i) => {
      const year = String(currentYear - i)
      return { id: year, label: year }
    })
  }, [ldaForms]);

  const submittedOptions: FilterOption[] = [
    { id: 'yes', label: 'Submitted' },
    { id: 'no', label: 'Not submitted' }
  ];

  const approvedOptions: FilterOption[] = [
    { id: 'yes', label: 'Approved' },
    { id: 'no', label: 'Not approved' }
  ];

  const filterConfigs = [
    { type: 'type', label: 'Type', options: typeOptions },
    { type: 'status', label: 'Status', options: statusOptions },
    { type: 'year', label: 'Year', options: yearOptions },
    { type: 'submitted', label: 'Submitted', options: submittedOptions },
    { type: 'approved', label: 'Approved', options: approvedOptions }
  ];

  const handleSearch = (term: string) => {
    setSearchTerm(term);
  };

  const handleFilterChange = useCallback(
    (filterType: string, selectedOptions: FilterOption[]) =>{
      setActiveFilters( {
        ...activeFilters,
        [filterType]: selectedOptions
      });
    }, [activeFilters, setActiveFilters]
  );

  const handleResetFilters = () => {
    setSearchTerm("")
    setActiveFilters({})
  };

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

  // Paused reports are never listed
  const listedForms = useMemo(
    () => ldaForms.filter(f => !(f.formTemplate?.templateType === 'REPORT' && f.formStatus?.label === 'Paused')),
    [ldaForms]
  )

  const filteredForms = useMemo(() => {
    const sel = (k: string) => (activeFilters[k] || []).map(o => String(o.id))
    const typeSel = sel('type')
    const statusSel = sel('status')
    const yearSel = sel('year')
    const submittedSel = sel('submitted')
    const approvedSel = sel('approved')

    let result = listedForms.filter((ldaForm) => {
      const searchMatch =
        searchTerm === "" ||
        ldaForm.title.toLowerCase().includes(searchTerm.toLowerCase())

      const typeMatch = !typeSel.length || typeSel.includes(String(ldaForm.formTemplateId))
      const statusMatch = !statusSel.length || statusSel.includes(String(ldaForm.formStatusId))
      const dateForYear = (ldaForm.submitted ?? ldaForm.createdAt) as unknown as Date
      const yr = dateForYear ? new Date(dateForYear).getFullYear() : undefined
      const yearMatch = !yearSel.length || (yr ? yearSel.includes(String(yr)) : false)
      const submittedMatch = !submittedSel.length || submittedSel.includes(ldaForm.submitted ? 'yes' : 'no')
      const approvedMatch = !approvedSel.length || approvedSel.includes(ldaForm.approved ? 'yes' : 'no')

      return searchMatch && typeMatch && statusMatch && yearMatch && submittedMatch && approvedMatch
    })

    if (sortColumn && sortDirection) {
      const dir = sortDirection === 'asc' ? 1 : -1
      result = [...result].sort((a, b) => {
        if (sortColumn === 'name') {
          return dir * a.title.localeCompare(b.title)
        }
        if (sortColumn === 'amount') {
          return dir * (Number(a.amount) - Number(b.amount))
        }
        if (sortColumn === 'status') {
          const sa = a.formStatus?.label || ''
          const sb = b.formStatus?.label || ''
          return dir * sa.localeCompare(sb)
        }
        if (sortColumn === 'startDate') {
          const ta = a.fundingStart ? new Date(a.fundingStart as unknown as Date).getTime() : Number.POSITIVE_INFINITY
          const tb = b.fundingStart ? new Date(b.fundingStart as unknown as Date).getTime() : Number.POSITIVE_INFINITY
          return dir * (ta - tb)
        }
        if (sortColumn === 'endDate') {
          const ta = a.fundingEnd ? new Date(a.fundingEnd as unknown as Date).getTime() : Number.POSITIVE_INFINITY
          const tb = b.fundingEnd ? new Date(b.fundingEnd as unknown as Date).getTime() : Number.POSITIVE_INFINITY
          return dir * (ta - tb)
        }
        return 0
      })
    }
    return result
  }, [listedForms, searchTerm, activeFilters, sortColumn, sortDirection])

  // Primary forms with their grouped forms and linked reports nested underneath
  const rows = useMemo(
    () => buildFormTree(listedForms, filteredForms, collapsed, Boolean(sortColumn && sortDirection)),
    [listedForms, filteredForms, collapsed, sortColumn, sortDirection]
  )

  const formatCurrency = (value: number) => {
    if (isNaN(value)) return "-"
    return 'R' + formatCurrencyValue(value)
  }

  const handleDeleteForm = async () => {
    if (!formToDelete) return

    setIsDeleting(true)
    const toastId = toast.loading('Deleting form...')

    try {
      const response = await fetch(`/api/lda-form/${formToDelete.id}`, {
        method: 'DELETE',
      })

      if (!response.ok) {
        throw new Error('Failed to delete form')
      }

      toast.dismiss(toastId)
      toast.success('Form deleted')

      dataChanged()
    } catch (error) {
      console.error('Error deleting form:', error)
      toast.dismiss(toastId)
      toast.error('Failed to delete form', {
        description: error instanceof Error ? error.message : 'Unknown error'
      })
    } finally {
      setIsDeleting(false)
      setFormToDelete(null)
    }
  }

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold">Funding Applications</h1>
      
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <div className="relative">
            <Input
              type="search"
              id="search"
              placeholder="Filter applications..."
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
        
        {lda && canCreateAnyForm && (
          // open form dialog 
          <FormDialog
            formTemplates={formTemplates}
            lda={lda}
            callback={dataChanged}
          />
        )}
      </div>
      
      <div className="border rounded-md">
        <Table className="w-full">
          <TableHeader>
            <TableRow>
              <TableHead className="font-medium cursor-pointer select-none" onClick={() => handleSort('name')}>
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
              <TableHead className="font-medium">Year / Quarter</TableHead>
              <TableHead className="font-medium">Type</TableHead>
              <TableHead className="font-medium text-right cursor-pointer select-none" onClick={() => handleSort('amount')}>
                <div className="flex items-center justify-end">
                  <span>Amount</span>
                  <span className="ml-1">
                    {sortColumn === 'amount' && sortDirection !== null
                      ? (sortDirection === 'asc' ? <ChevronUpIcon size={14} /> : <ChevronDownIcon size={14} />)
                      : <ChevronsUpDownIcon size={14} className="text-gray-400" />
                    }
                  </span>
                </div>
              </TableHead>
              <TableHead className="font-medium cursor-pointer select-none" onClick={() => handleSort('status')}>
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
              <TableHead className="font-medium cursor-pointer select-none" onClick={() => handleSort('startDate')}>
                <div className="flex items-center justify-start">
                  <span>Start date</span>
                  <span className="ml-1">
                    {sortColumn === 'startDate' && sortDirection !== null
                      ? (sortDirection === 'asc' ? <ChevronUpIcon size={14} /> : <ChevronDownIcon size={14} />)
                      : <ChevronsUpDownIcon size={14} className="text-gray-400" />
                    }
                  </span>
                </div>
              </TableHead>
              <TableHead className="font-medium cursor-pointer select-none" onClick={() => handleSort('endDate')}>
                <div className="flex items-center justify-start">
                  <span>End date</span>
                  <span className="ml-1">
                    {sortColumn === 'endDate' && sortDirection !== null
                      ? (sortDirection === 'asc' ? <ChevronUpIcon size={14} /> : <ChevronDownIcon size={14} />)
                      : <ChevronsUpDownIcon size={14} className="text-gray-400" />
                    }
                  </span>
                </div>
              </TableHead>
              <TableHead className="font-medium"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map(({ form: ldaForm, depth, hasChildren, isContext, rootStart }) => {
              // Generate demo data for the example
              const getStatusBadge = () => {
                // Adding keys to each status badge element to prevent React key warnings
                if (ldaForm.formStatus.label === "Draft") return <div key={`status-${ldaForm.id}-draft`} className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gray-400"></span> Draft</div>;
                if (ldaForm.formStatus.label === "In Progress") return <div key={`status-${ldaForm.id}-progress`} className="flex items-center gap-1 text-blue-600"><span className="w-2 h-2 rounded-full bg-blue-600"></span> Underway</div>;
                if (ldaForm.formStatus.label === "ChangesRequested") return <div key={`status-${ldaForm.id}-changes`} className="flex items-center gap-1 text-amber-600"><span className="w-2 h-2 rounded-full bg-amber-500"></span> Changes requested</div>;
                if (ldaForm.formStatus.label === "Approved") return <div key={`status-${ldaForm.id}-approved`} className="flex items-center gap-1 text-green-600"><span className="w-2 h-2 rounded-full bg-green-600"></span> Approved</div>;
                if (ldaForm.formStatus.label === "Completed") return <div key={`status-${ldaForm.id}-completed`} className="flex items-center gap-1 text-green-600"><span className="w-2 h-2 rounded-full bg-green-600"></span> Completed</div>;
                return <div key={`status-${ldaForm.id}-other`} className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gray-400"></span> {ldaForm.formStatus.label}</div>;
              };
              
              return (
                <TableRow
                  key={`application-${ldaForm.id}`}
                  className={cn(
                    depth === 0 && hasChildren && "bg-slate-50 font-semibold",
                    depth > 0 && "bg-slate-50/40",
                    isContext && "text-muted-foreground"
                  )}
                >
                  <TableCell>
                    <div className="flex items-center gap-2" style={{ paddingLeft: `${depth * 1.5}rem` }}>
                      {hasChildren ? (
                        <button
                          type="button"
                          onClick={() => toggleCollapsed(ldaForm.id)}
                          className="text-gray-500 hover:text-gray-800"
                          aria-label={collapsed.has(ldaForm.id) ? `Show forms under ${ldaForm.title}` : `Hide forms under ${ldaForm.title}`}
                          aria-expanded={!collapsed.has(ldaForm.id)}
                        >
                          {collapsed.has(ldaForm.id) ? <ChevronRightIcon className="h-4 w-4" /> : <ChevronDownIcon className="h-4 w-4" />}
                        </button>
                      ) : (
                        <span className="w-4 shrink-0" />
                      )}
                      <Link
                        href={`${LDA_TERMINOLOGY.dashboardPath}/${ldaForm.localDevelopmentAgencyId}/funding-reports/${ldaForm.id}`}
                        className="flex items-center gap-2 hover:underline"
                      >
                        {ldaForm.title}
                        <ExternalLinkIcon className="h-3.5 w-3.5 shrink-0 text-gray-400" />
                      </Link>
                    </div>
                  </TableCell>
                  <TableCell>{formPeriodLabel(ldaForm.fundingStart, depth, rootStart, ldaForm.plannedAs?.label)}</TableCell>
                  <TableCell>
                    <Badge variant="outline" className="font-normal">
                      {formTemplateTypeLabel(ldaForm.formTemplate?.templateType)}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {formatCurrency(Number(ldaForm.amount ?? 0))}
                  </TableCell>
                  <TableCell>
                    {getStatusBadge()}
                  </TableCell>
                  <TableCell>
                    {ldaForm.fundingStart ? format(formPeriodDateForPicker(ldaForm.fundingStart)!, 'MMM d, yyyy') : "-"}
                  </TableCell>
                  <TableCell>
                    {ldaForm.fundingEnd ? format(formPeriodDateForPicker(ldaForm.fundingEnd)!, 'MMM d, yyyy') : "-"}
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8 p-0">
                          <MoreHorizontal className="h-4 w-4" />
                          <span className="sr-only">Open menu</span>
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        {/* Preview menu item disabled
                        {ldaForm.formStatus?.label !== "Draft" && (
                          <DropdownMenuItem asChild>
                            <a
                              href={`/form-preview/${ldaForm.id}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-2 cursor-pointer"
                            >
                              <Eye className="h-4 w-4" />
                              Preview
                            </a>
                          </DropdownMenuItem>
                        )}
                        */}
                        <DropdownMenuItem asChild>
                          <a
                            href={`/form-preview/${ldaForm.id}?print=1`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center gap-2 cursor-pointer"
                          >
                            <Download className="h-4 w-4" />
                            Download PDF
                          </a>
                        </DropdownMenuItem>
                        {canEdit(ldaForm) && (
                          <DropdownMenuItem onSelect={() => setEditing(ldaForm)}>
                            <div className="flex items-center gap-2 hover:cursor-pointer">
                              <PencilIcon className="h-4 w-4" />
                              Edit
                            </div>
                          </DropdownMenuItem>
                        )}
                        {isSuperUser() && ldaForm.formTemplate?.templateType !== "REPORT" && (
                          <DropdownMenuItem onSelect={() => setReportsFor(ldaForm)}>
                            <div className="flex items-center gap-2 hover:cursor-pointer">
                              <CalendarClockIcon className="h-4 w-4" />
                              Reports
                            </div>
                          </DropdownMenuItem>
                        )}
                        {isSuperUser() && (
                          <DropdownMenuItem onSelect={() => setFormToDelete(ldaForm)}>
                            <div className="flex items-center gap-2 text-destructive hover:cursor-pointer">
                              <Trash2 className="h-4 w-4" />
                              Delete
                            </div>
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              );
            })}
            {filteredForms.length === 0 && (
              <TableRow>
                <TableCell colSpan={8} className="h-24 text-center text-gray-500 text-lg">
                  No applications found
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
        <div className="p-2 text-xs text-gray-500 border-t">
          Showing {filteredForms.length} of {ldaForms.length} applications
        </div>
      </div>
      {editing && (
        <EditFormDialog
          form={{ ...editing, templateType: editing.formTemplate?.templateType }}
          showStart={editableDates(editing).start}
          showEnd={editableDates(editing).end}
          onOpenChange={(open) => !open && setEditing(null)}
          onSaved={() => dataChanged(editing.localDevelopmentAgencyId)}
        />
      )}

      {reportsFor && (
        <PlannedReportsDialog
          formId={reportsFor.id}
          formTitle={reportsFor.title}
          open
          onOpenChange={(open) => !open && setReportsFor(null)}
          onChanged={() => dataChanged(reportsFor.localDevelopmentAgencyId)}
        />
      )}

      <AlertDialog open={!!formToDelete} onOpenChange={(open) => !open && setFormToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-destructive" />
              Confirm Deletion
            </AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete the form <strong>{formToDelete?.title}</strong>? This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteForm}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isDeleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
