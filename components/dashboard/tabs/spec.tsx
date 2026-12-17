"use client"

import type { ReactNode } from "react"
import { StatCard } from "../stat-card"
import { HorizontalBarChart, type BarItem } from "../horizontal-bar-chart"
import { DataTable, type Column } from "../data-table"
import { Grid, Note } from "./shared"

// A dashboard tab described once, as blocks: the page, its printout and the
// Excel export all draw from the same description.

export interface StatSpec {
  title: string
  value: string | number
  format?: "number" | "currency"
  detail?: string
}

export interface ChartSpec {
  title: string
  items: BarItem[]
  maxItems?: number
  legend?: string
  // Column names for the value(s) in the export, e.g. ["Approved", "Awaiting review"]
  valueLabels?: [string] | [string, string]
}

export interface TableSpec<T = unknown> {
  title: string
  rows: T[]
  rowKey: (row: T) => string | number
  columns: Column<T>[]
  empty?: string
}

export type Block =
  | { kind: "stats"; cols?: 2 | 3 | 4; items: StatSpec[] }
  | { kind: "charts"; cols?: 2 | 3 | 4; items: ChartSpec[] }
  | { kind: "table"; table: TableSpec }
  | { kind: "note"; text: ReactNode; plain: string }

export type TabSpec = Block[]

// Keeps the row type checked between rows, rowKey and columns
export const table = <T,>(t: TableSpec<T>): Block => ({ kind: "table", table: t as unknown as TableSpec })
export const note = (text: string): Block => ({ kind: "note", text, plain: text })

export function TabView({ blocks }: { blocks: TabSpec }) {
  return (
    <div className="space-y-6">
      {blocks.map((block, i) => {
        switch (block.kind) {
          case "stats":
            return (
              <Grid key={i} cols={block.cols}>
                {block.items.map((s) => <StatCard key={s.title} title={s.title} value={s.value} format={s.format} detail={s.detail} />)}
              </Grid>
            )
          case "charts":
            return (
              <Grid key={i} cols={block.cols}>
                {block.items.map((c) => <HorizontalBarChart key={c.title} title={c.title} items={c.items} maxItems={c.maxItems} legend={c.legend} />)}
              </Grid>
            )
          case "table":
            return <DataTable key={i} {...block.table} />
          case "note":
            return <Note key={i}>{block.text}</Note>
        }
      })}
    </div>
  )
}
