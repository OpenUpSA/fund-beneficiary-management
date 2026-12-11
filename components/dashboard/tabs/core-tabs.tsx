"use client"

import type { ldaTab, funderTab, fundTab } from "@/lib/dashboard/entities"
import { StatCard } from "../stat-card"
import { HorizontalBarChart } from "../horizontal-bar-chart"
import { DataTable } from "../data-table"
import { FundLink, FunderLink, Grid, LdaLink, rand, toDate } from "./shared"

type LdaData = Awaited<ReturnType<typeof ldaTab>>
type FunderData = Awaited<ReturnType<typeof funderTab>>
type FundData = Awaited<ReturnType<typeof fundTab>>

export function LdasTab({ data, period }: { data: LdaData; period: string }) {
  return (
    <div className="space-y-6">
      <Grid>
        <StatCard title="Active LDAs" value={data.totalActive} detail={`${data.inScope} LDA records in scope`} />
        <StatCard title="Total amount funded" value={data.totalFunded} format="currency" detail={`Allocations in ${period}`} />
        <StatCard title="Average amount per active LDA" value={data.averagePerLDA} format="currency" detail="Includes active LDAs with no allocation" />
      </Grid>
      <Grid>
        <HorizontalBarChart title="Active LDAs per focus area" items={data.byFocusArea} />
        <HorizontalBarChart title="Active LDAs per development stage" items={data.byDevelopmentStage} />
        <HorizontalBarChart title="Active LDAs per province" items={data.byProvince} maxItems={20} />
      </Grid>
      <DataTable
        title="LDA records"
        rows={data.rows}
        rowKey={(r) => r.id}
        columns={[
          { key: "name", label: "Name", value: (r) => r.name, render: (r) => <LdaLink id={r.id} name={r.name} /> },
          { key: "province", label: "Province", value: (r) => r.province },
          { key: "stage", label: "Development stage", value: (r) => r.stage },
          { key: "status", label: "Status", value: (r) => r.status },
          { key: "funded", label: "Funded in period", value: (r) => r.funded, render: (r) => rand(r.funded), align: "right" },
        ]}
      />
    </div>
  )
}

export function FundersTab({ data, period }: { data: FunderData; period: string }) {
  return (
    <div className="space-y-6">
      <Grid>
        <StatCard title="Funders" value={data.totalFunders} detail="Active funders matching the filters" />
        <StatCard title="Contributed" value={data.totalContributions} format="currency" detail={`Contributions in ${period}`} />
        <StatCard title="Average contribution" value={data.averageContribution} format="currency" />
      </Grid>
      <Grid cols={2}>
        <HorizontalBarChart title="Funders per focus area" items={data.byFocusArea} />
        <HorizontalBarChart title="Contributions by fund type" items={data.byFundingType} />
      </Grid>
      <DataTable
        title="Funders"
        rows={data.rows}
        rowKey={(r) => r.id}
        columns={[
          { key: "name", label: "Name", value: (r) => r.name, render: (r) => <FunderLink id={r.id} name={r.name} /> },
          { key: "contributed", label: "Contributed", value: (r) => r.contributed, render: (r) => rand(r.contributed), align: "right" },
          { key: "focus", label: "Focus areas", value: (r) => r.focusAreas },
          { key: "status", label: "Status", value: (r) => r.status },
          { key: "added", label: "Date added", value: (r) => toDate(r.added) },
          { key: "end", label: "Funding end", value: (r) => toDate(r.fundingEnd) },
        ]}
      />
    </div>
  )
}

export function FundsTab({ data }: { data: FundData }) {
  return (
    <div className="space-y-6">
      <Grid cols={4}>
        <StatCard title="Funds" value={data.totalFunds} />
        <StatCard title="Contributed by funders" value={data.totalContributed} format="currency" />
        <StatCard title="Funded to LDAs" value={data.totalScatFunded} format="currency" />
        <StatCard title="Surplus / shortfall" value={data.surplus} format="currency" />
      </Grid>
      <DataTable
        title="Funds"
        rows={data.rows}
        rowKey={(r) => r.id}
        columns={[
          { key: "name", label: "Name", value: (r) => r.name, render: (r) => <FundLink id={r.id} name={r.name} /> },
          { key: "type", label: "Type", value: (r) => r.type },
          { key: "status", label: "Status", value: (r) => r.status },
          { key: "total", label: "Total funds", value: (r) => r.totalFunds, render: (r) => rand(r.totalFunds), align: "right" },
          { key: "contributed", label: "Contributed", value: (r) => r.contributed, render: (r) => rand(r.contributed), align: "right" },
          { key: "funded", label: "Funded to LDAs", value: (r) => r.funded, render: (r) => rand(r.funded), align: "right" },
          {
            key: "funders", label: "Linked funders", value: (r) => r.funders.map((f) => f.name).join(", "),
            render: (r) => r.funders.length ? r.funders.map((f, i) => <span key={f.id}>{i > 0 && ", "}<FunderLink id={f.id} name={f.name} /></span>) : "—",
          },
        ]}
      />
    </div>
  )
}
