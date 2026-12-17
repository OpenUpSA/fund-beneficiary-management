"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { LucideIcon } from "lucide-react"

export interface BarItem {
  label: string
  /** Kept for callers that pass it; the full label is always shown. */
  short?: string
  icon?: string
  count: number
  /** A second value stacked after the first, e.g. "submitted / outstanding". */
  second?: number
}

interface HorizontalBarChartProps {
  title: string
  icon?: LucideIcon
  items: BarItem[]
  maxItems?: number
  /** Kept for callers that pass it; labels are shown as text. */
  showIcons?: boolean
  /** Explains the two values, e.g. "Approved / awaiting review". */
  legend?: string
}

/**
 * One row per item: the label, a bar on a light track, and the value.
 * The largest total fills the whole track. A second value is stacked in a lighter shade.
 */
export function HorizontalBarChart({ title, icon: Icon, items, maxItems = 10, legend }: HorizontalBarChartProps) {
  const displayItems = items.slice(0, maxItems)
  const maxCount = Math.max(...displayItems.map((item) => item.count + (item.second ?? 0)), 1)
  const width = (n: number) => `${(n / maxCount) * 100}%`

  return (
    <Card className="bg-white break-inside-avoid print:shadow-none [print-color-adjust:exact] [-webkit-print-color-adjust:exact]">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <CardTitle className="text-base font-semibold tracking-tight">{title}</CardTitle>
          {Icon && <Icon className="h-5 w-5 text-muted-foreground" />}
        </div>
        {legend && <p className="text-xs text-muted-foreground">{legend}</p>}
      </CardHeader>
      <CardContent className="pt-0">
        {items.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">No data available</p>
        ) : (
          <ul className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_max-content] items-center gap-x-4 gap-y-2.5">
            {displayItems.map((item, index) => (
              <li key={`${item.label}-${index}`} className="contents">
                <span className="text-sm text-gray-800 break-words">{item.label}</span>
                <span className="flex h-3 overflow-hidden rounded-[3px] bg-slate-100" aria-hidden="true">
                  <span className="h-full bg-[#5a779f]" style={{ width: width(item.count) }} />
                  {item.second !== undefined && <span className="h-full bg-[#b5c2d1]" style={{ width: width(item.second) }} />}
                </span>
                <strong className="text-sm font-semibold text-gray-900 text-right tabular-nums">
                  {item.second === undefined ? item.count.toLocaleString("en-ZA") : `${item.count.toLocaleString("en-ZA")} / ${item.second.toLocaleString("en-ZA")}`}
                </strong>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
