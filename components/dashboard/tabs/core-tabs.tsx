"use client"

import type { ldaTab, funderTab, fundTab } from "@/lib/dashboard/entities"
import { FundLink, FunderLink, rand, toDate } from "./shared"
import { table, type TabSpec } from "./spec"

type LdaData = Awaited<ReturnType<typeof ldaTab>>
type FunderData = Awaited<ReturnType<typeof funderTab>>
type FundData = Awaited<ReturnType<typeof fundTab>>

export function ldasSpec(data: LdaData, period: string): TabSpec {
  return [
    {
      kind: "stats",
      items: [
        { title: "Active LDAs", value: data.totalActive, detail: `${data.inScope} LDA records in scope` },
        { title: "Total amount funded", value: data.totalFunded, format: "currency", detail: `Allocations in ${period}` },
        { title: "Average amount per active LDA", value: data.averagePerLDA, format: "currency", detail: "Includes active LDAs with no allocation" },
      ],
    },
    {
      kind: "charts",
      items: [
        { title: "Active LDAs per focus area", items: data.byFocusArea, valueLabels: ["Active LDAs"] },
        { title: "Active LDAs per development stage", items: data.byDevelopmentStage, valueLabels: ["Active LDAs"] },
        { title: "Active LDAs per province", items: data.byProvince, maxItems: 20, valueLabels: ["Active LDAs"] },
      ],
    },
  ]
}

export function fundersSpec(data: FunderData, period: string): TabSpec {
  return [
    {
      kind: "stats",
      items: [
        { title: "Funders", value: data.totalFunders, detail: "Active funders matching the filters" },
        { title: "Contributed", value: data.totalContributions, format: "currency", detail: `Contributions in ${period}` },
        { title: "Average contribution", value: data.averageContribution, format: "currency" },
      ],
    },
    {
      kind: "charts",
      cols: 2,
      items: [
        { title: "Funders per focus area", items: data.byFocusArea, valueLabels: ["Funders"] },
        { title: "Contributions by fund type", items: data.byFundingType, valueLabels: ["Contributions"] },
      ],
    },
    table({
      title: "Funders",
      rows: data.rows,
      rowKey: (r) => r.id,
      columns: [
        { key: "name", label: "Name", value: (r) => r.name, render: (r) => <FunderLink id={r.id} name={r.name} /> },
        { key: "contributed", label: "Contributed", value: (r) => r.contributed, render: (r) => rand(r.contributed), align: "right", format: "currency" },
        { key: "focus", label: "Focus areas", value: (r) => r.focusAreas },
        { key: "status", label: "Status", value: (r) => r.status },
        { key: "added", label: "Date added", value: (r) => toDate(r.added) },
        { key: "end", label: "Funding end", value: (r) => toDate(r.fundingEnd) },
      ],
    }),
  ]
}

export function fundsSpec(data: FundData): TabSpec {
  return [
    {
      kind: "stats",
      cols: 4,
      items: [
        { title: "Funds", value: data.totalFunds },
        { title: "Contributed by funders", value: data.totalContributed, format: "currency" },
        { title: "Funded to LDAs", value: data.totalScatFunded, format: "currency" },
        { title: "Surplus / shortfall", value: data.surplus, format: "currency" },
      ],
    },
    table({
      title: "Funds",
      rows: data.rows,
      rowKey: (r) => r.id,
      columns: [
        { key: "name", label: "Name", value: (r) => r.name, render: (r) => <FundLink id={r.id} name={r.name} /> },
        { key: "type", label: "Type", value: (r) => r.type },
        { key: "status", label: "Status", value: (r) => r.status },
        { key: "total", label: "Total funds", value: (r) => r.totalFunds, render: (r) => rand(r.totalFunds), align: "right", format: "currency" },
        { key: "contributed", label: "Contributed", value: (r) => r.contributed, render: (r) => rand(r.contributed), align: "right", format: "currency" },
        { key: "funded", label: "Funded to LDAs", value: (r) => r.funded, render: (r) => rand(r.funded), align: "right", format: "currency" },
        {
          key: "funders", label: "Linked funders", value: (r) => r.funders.map((f) => f.name).join(", "),
          render: (r) => r.funders.length ? r.funders.map((f, i) => <span key={f.id}>{i > 0 && ", "}<FunderLink id={f.id} name={f.name} /></span>) : "—",
        },
      ],
    }),
  ]
}
