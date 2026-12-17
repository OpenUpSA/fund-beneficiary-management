"use client"

import { Card, CardContent } from "@/components/ui/card"
import { LucideIcon } from "lucide-react"
import { formatRand } from "@/lib/currency"

interface StatCardProps {
  title: string
  value: string | number
  icon?: LucideIcon
  format?: "number" | "currency"
  /** A short line under the value, e.g. "of 50 LDAs in scope". */
  detail?: string
}

export function StatCard({ title, value, icon: Icon, format = "number", detail }: StatCardProps) {
  const formattedValue = format === "currency"
    ? formatRand(Number(value))
    : typeof value === "number" ? value.toLocaleString("en-ZA") : value

  return (
    <Card className="bg-white break-inside-avoid print:shadow-none">
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <p className="text-sm text-muted-foreground">{title}</p>
          {Icon && <Icon className="h-5 w-5 text-muted-foreground" />}
        </div>
        <p className="text-3xl font-bold mt-2">{formattedValue}</p>
        {detail && <p className="text-xs text-muted-foreground mt-1">{detail}</p>}
      </CardContent>
    </Card>
  )
}
