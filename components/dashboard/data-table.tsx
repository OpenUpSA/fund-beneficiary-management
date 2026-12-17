"use client"

import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from "lucide-react"
import { cn } from "@/lib/utils"

export interface Column<T> {
  key: string
  label: string
  /** Value to sort by; also shown when there is no `render`. */
  value: (row: T) => string | number | Date | null | undefined
  render?: (row: T) => ReactNode
  /** Numbers: drawn in even-width digits so columns line up. */
  align?: "right"
  /** How the export formats a number from `value`: rand, or a percentage given as 0–100. */
  format?: "currency" | "percent"
}

const display = (v: unknown) =>
  v === null || v === undefined || v === "" ? "—" : v instanceof Date ? v.toLocaleDateString("en-ZA") : String(v)

const missing = (v: unknown) => v === null || v === undefined || v === ""

function compare(a: unknown, b: unknown): number {
  if (missing(a) || missing(b)) return Number(missing(a)) - Number(missing(b))
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime()
  if (typeof a === "number" && typeof b === "number") return a - b
  return String(a).localeCompare(String(b), "en-ZA", { numeric: true, sensitivity: "base" })
}

const PAGE_SIZE = 10

/** Page numbers to show: the first, the last, and two either side of the current page, with gaps as null. */
function pageList(current: number, total: number): (number | null)[] {
  const pages: (number | null)[] = []
  for (let p = 1; p <= total; p++) {
    if (p === 1 || p === total || Math.abs(p - current) <= 1) pages.push(p)
    else if (pages[pages.length - 1] !== null) pages.push(null)
  }
  return pages
}

/** A card with a table whose columns sort on click, 10 rows a page. Missing values always sort last. */
export function DataTable<T>({ title, columns, rows, rowKey, empty = "No records match the selected filters." }: {
  title: string
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string | number
  empty?: string
}) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null)
  const [page, setPage] = useState(1)

  const sorted = useMemo(() => {
    const column = sort && columns.find((c) => c.key === sort.key)
    if (!column || !sort) return rows
    return [...rows].sort((a, b) => {
      const va = column.value(a), vb = column.value(b)
      if (missing(va) || missing(vb)) return compare(va, vb)
      return compare(va, vb) * sort.dir
    })
  }, [rows, columns, sort])

  // New data or a new sort starts again on page 1
  useEffect(() => setPage(1), [rows, sort])

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const current = Math.min(page, pages)
  const first = (current - 1) * PAGE_SIZE + 1
  const shownCount = Math.min(PAGE_SIZE, rows.length - first + 1)
  const onPage = (i: number) => i >= first - 1 && i < first - 1 + PAGE_SIZE

  return (
    <Card className="bg-white print:shadow-none">
      <CardHeader className="pb-3 break-after-avoid">
        <CardTitle className="text-base font-semibold tracking-tight">{title}</CardTitle>
      </CardHeader>
      <CardContent className="pt-0">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">{empty}</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200">
                    {columns.map((c) => {
                      const active = sort?.key === c.key
                      const Icon = active ? (sort!.dir === 1 ? ArrowUp : ArrowDown) : ArrowUpDown
                      return (
                        <th key={c.key} scope="col" className="px-3 py-2.5 font-semibold text-slate-500 whitespace-nowrap"
                          aria-sort={active ? (sort!.dir === 1 ? "ascending" : "descending") : undefined}>
                          <button
                            type="button"
                            className={cn("inline-flex items-center gap-1 hover:text-slate-800", active && "text-slate-800")}
                            onClick={() => setSort((s) => ({ key: c.key, dir: s?.key === c.key ? (s.dir === 1 ? -1 : 1) : 1 }))}
                          >
                            {c.label}
                            <Icon className="h-3 w-3 print:hidden" aria-hidden="true" />
                          </button>
                        </th>
                      )
                    })}
                  </tr>
                </thead>
                <tbody>
                  {/* Every row is rendered so a printout has them all; the screen shows one page */}
                  {sorted.map((row, i) => (
                    <tr key={rowKey(row)} className={cn("border-b border-slate-100 last:border-0 hover:bg-slate-50/60 break-inside-avoid", !onPage(i) && "hidden print:table-row")}>
                      {columns.map((c) => (
                        <td key={c.key} className={cn("px-3 py-3 align-top text-slate-900", c.align === "right" && "tabular-nums")}>
                          {c.render ? c.render(row) : display(c.value(row))}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {pages > 1 && (
              <nav className="mt-3 print:hidden flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-500" aria-label={`${title} pages`}>
                <span>Showing {first}–{first + shownCount - 1} of {rows.length}</span>
                <div className="flex items-center gap-1">
                  <button type="button" className="grid h-7 w-7 place-items-center rounded-md border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
                    onClick={() => setPage(current - 1)} disabled={current === 1} aria-label="Previous page">
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </button>
                  {pageList(current, pages).map((p, i) =>
                    p === null ? <span key={`gap-${i}`} className="px-1">…</span> : (
                      <button key={p} type="button" onClick={() => setPage(p)} aria-current={p === current ? "page" : undefined}
                        className={cn("h-7 min-w-7 rounded-md border px-2 tabular-nums",
                          p === current ? "border-slate-800 bg-slate-800 text-white" : "border-slate-200 hover:bg-slate-50")}>
                        {p}
                      </button>
                    ))}
                  <button type="button" className="grid h-7 w-7 place-items-center rounded-md border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
                    onClick={() => setPage(current + 1)} disabled={current === pages} aria-label="Next page">
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </nav>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
