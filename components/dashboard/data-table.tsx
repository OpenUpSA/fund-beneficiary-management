"use client"

import { useMemo, useState, type ReactNode } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react"
import { cn } from "@/lib/utils"

export interface Column<T> {
  key: string
  label: string
  /** Value to sort by; also shown when there is no `render`. */
  value: (row: T) => string | number | Date | null | undefined
  render?: (row: T) => ReactNode
  align?: "right"
}

const display = (v: unknown) =>
  v === null || v === undefined || v === "" ? "—" : v instanceof Date ? v.toLocaleDateString("en-ZA") : String(v)

function compare(a: unknown, b: unknown): number {
  const empty = (v: unknown) => v === null || v === undefined || v === ""
  if (empty(a) || empty(b)) return Number(empty(a)) - Number(empty(b))
  if (a instanceof Date && b instanceof Date) return a.getTime() - b.getTime()
  if (typeof a === "number" && typeof b === "number") return a - b
  return String(a).localeCompare(String(b), "en-ZA", { numeric: true, sensitivity: "base" })
}

/** A card with a table whose columns sort on click. Missing values always sort last. */
export function DataTable<T>({ title, columns, rows, rowKey, empty = "No records match the selected filters." }: {
  title: string
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string | number
  empty?: string
}) {
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null)
  const sorted = useMemo(() => {
    const column = sort && columns.find((c) => c.key === sort.key)
    if (!column || !sort) return rows
    return [...rows].sort((a, b) => {
      const va = column.value(a), vb = column.value(b)
      const missing = (v: unknown) => v === null || v === undefined || v === ""
      if (missing(va) || missing(vb)) return compare(va, vb)
      return compare(va, vb) * sort.dir
    })
  }, [rows, columns, sort])

  return (
    <Card className="bg-white">
      <CardHeader className="pb-2"><CardTitle className="text-sm font-medium">{title}</CardTitle></CardHeader>
      <CardContent className="pt-0 overflow-x-auto">
        {rows.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">{empty}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map((c) => {
                  const active = sort?.key === c.key
                  const Icon = active ? (sort!.dir === 1 ? ArrowUp : ArrowDown) : ArrowUpDown
                  return (
                    <TableHead key={c.key} className={cn(c.align === "right" && "text-right")} aria-sort={active ? (sort!.dir === 1 ? "ascending" : "descending") : undefined}>
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 hover:text-foreground"
                        onClick={() => setSort((s) => ({ key: c.key, dir: s?.key === c.key ? (s.dir === 1 ? -1 : 1) : 1 }))}
                      >
                        {c.label}
                        <Icon className="h-3 w-3" />
                      </button>
                    </TableHead>
                  )
                })}
              </TableRow>
            </TableHeader>
            <TableBody>
              {sorted.map((row) => (
                <TableRow key={rowKey(row)}>
                  {columns.map((c) => (
                    <TableCell key={c.key} className={cn("align-top", c.align === "right" && "text-right tabular-nums")}>
                      {c.render ? c.render(row) : display(c.value(row))}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  )
}
