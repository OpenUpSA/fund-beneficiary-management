"use client"

import type { reportingStats } from "@/lib/dashboard/reporting"
import type { reviewStats } from "@/lib/dashboard/review"
import type { programmeOfficerStats, DashboardLda } from "@/lib/dashboard/programme-officers"
import { StatCard } from "../stat-card"
import { HorizontalBarChart } from "../horizontal-bar-chart"
import { DataTable } from "../data-table"
import { FormLink, Grid, LdaLink, Note, percent, status, toDate } from "./shared"

type ReportingData = ReturnType<typeof reportingStats>
type ReviewData = ReturnType<typeof reviewStats>
type PoData = ReturnType<typeof programmeOfficerStats> & {
  assignments: (DashboardLda & { provinceName: string })[]
  visits: { id: number; ldaId: number; ldaName: string; officer: string; status: string; submitted: string | null; date: string | null; venue: string }[]
}

export function ReportingTab({ data, period }: { data: ReportingData; period: string }) {
  return (
    <div className="space-y-6">
      <Grid>
        <StatCard title="LDAs with all expected reports submitted" value={`${data.ldas.complete} of ${data.ldas.expected}`} detail={`${percent(data.ldas.complete, data.ldas.expected)} in ${period}`} />
        <StatCard title="Reports submitted on time" value={`${data.onTime.onTime} of ${data.onTime.submitted}`} detail={`${percent(data.onTime.onTime, data.onTime.submitted)} of submitted reports`} />
        <StatCard title="Outstanding reports" value={data.outstanding} detail="Narrative and Finance Reports not yet submitted" />
      </Grid>
      <Grid cols={2}>
        <HorizontalBarChart title="LDA reporting progress by province" legend="All expected reports submitted / at least one outstanding" items={data.byProvince.map((p) => ({ label: p.label, short: p.short, count: p.complete, second: p.outstanding }))} maxItems={20} />
        <HorizontalBarChart title="Approved / awaiting review by quarter" legend={`Approved / awaiting review. Sent back for changes: ${data.byQuarter.map((q) => `${q.label} ${q.changes}`).join(", ") || "none"}`} items={data.byQuarter.map((q) => ({ label: q.label, short: q.label.slice(-2), count: q.approved, second: q.awaiting }))} maxItems={20} />
      </Grid>
      <DataTable
        title="Submission and deadlines by report type"
        rows={data.byType}
        rowKey={(r) => r.type}
        columns={[
          { key: "type", label: "Report type", value: (r) => r.type },
          { key: "expected", label: "Expected", value: (r) => r.expected, align: "right" },
          { key: "submitted", label: "Submitted", value: (r) => r.submitted, align: "right" },
          { key: "onTime", label: "On time", value: (r) => r.onTime, align: "right" },
          { key: "rate", label: "On-time rate", value: (r) => r.rate, render: (r) => percent(r.onTime, r.submitted), align: "right" },
        ]}
      />
      <Note>A report is expected when its form exists for the period. On time means submitted on or before its due date.</Note>
    </div>
  )
}

export function ReviewTab({ data, period }: { data: ReviewData; period: string }) {
  return (
    <div className="space-y-6">
      <Grid cols={4}>
        <StatCard title="Awaiting review" value={data.counts.awaiting} detail={period} />
        <StatCard title="Approved" value={data.counts.approved} detail={period} />
        <StatCard title="Changes requested" value={data.counts.changes} detail={period} />
        <StatCard title="Rejected" value={data.counts.rejected} detail={period} />
      </Grid>
      <Grid cols={2}>
        <HorizontalBarChart title="Reports awaiting review by province" items={data.awaitingByProvince} maxItems={20} />
        <HorizontalBarChart title="Reports approved by province" items={data.approvedByProvince} maxItems={20} />
      </Grid>
      <DataTable
        title="Review queue (submitted, not yet approved)"
        rows={data.queue}
        rowKey={(r) => r.id}
        columns={[
          { key: "lda", label: "LDA", value: (r) => r.ldaName, render: (r) => <LdaLink id={r.ldaId} name={r.ldaName} /> },
          { key: "report", label: "Report", value: (r) => r.report, render: (r) => <FormLink ldaId={r.ldaId} id={r.id}>{r.report}</FormLink> },
          { key: "submitted", label: "Submitted on", value: (r) => toDate(r.submitted) },
          { key: "status", label: "Status", value: (r) => status(r.status) },
        ]}
      />
    </div>
  )
}

export function ProgrammeOfficersTab({ data, period }: { data: PoData; period: string }) {
  const officers = data.officers
  return (
    <div className="space-y-6">
      <Grid cols={4}>
        <StatCard title="Programme Officers" value={data.totals.officers} detail={`${data.assignments.length} LDAs in scope`} />
        <StatCard title="Reports awaiting review" value={data.totals.awaiting} detail={period} />
        <StatCard title="Reports reviewed" value={data.totals.reviewed} detail={`${data.totals.approved} approved`} />
        <StatCard title="Field visits completed" value={data.totals.visits} detail={`${data.totals.drafts} visit reports still in draft`} />
      </Grid>
      <Grid>
        <HorizontalBarChart title="Active LDAs managed by PO" items={officers.map((o) => ({ label: o.name, count: o.active }))} maxItems={30} />
        <HorizontalBarChart title="Reports awaiting review by PO" items={officers.map((o) => ({ label: o.name, count: o.awaiting }))} maxItems={30} />
        <HorizontalBarChart title="Completed field visits by officer" items={officers.map((o) => ({ label: o.name, count: o.visits }))} maxItems={30} />
      </Grid>
      <DataTable
        title="Programme Officer workload"
        rows={officers}
        rowKey={(r) => r.id ?? "unassigned"}
        columns={[
          { key: "name", label: "Programme Officer", value: (r) => r.name },
          { key: "ldas", label: "LDAs managed", value: (r) => r.ldas, align: "right" },
          { key: "active", label: "Active LDAs", value: (r) => r.active, align: "right" },
          { key: "awaiting", label: "Awaiting review", value: (r) => r.awaiting, align: "right" },
          { key: "reviewed", label: "Reviewed", value: (r) => r.reviewed, align: "right" },
          { key: "approved", label: "Approved", value: (r) => r.approved, align: "right" },
          { key: "visits", label: "Field visits", value: (r) => r.visits, align: "right" },
          { key: "drafts", label: "Draft visit reports", value: (r) => r.drafts, align: "right" },
        ]}
      />
      <DataTable
        title="LDA assignments"
        rows={data.assignments}
        rowKey={(r) => r.id}
        columns={[
          { key: "po", label: "Programme Officer", value: (r) => r.poName ?? "Unassigned" },
          { key: "lda", label: "LDA", value: (r) => r.name, render: (r) => <LdaLink id={r.id} name={r.name} /> },
          { key: "province", label: "Province", value: (r) => r.provinceName },
          { key: "status", label: "LDA status", value: (r) => (r.active ? "Active" : "Not active") },
        ]}
      />
      <DataTable
        title="Field visits and reports"
        rows={data.visits}
        rowKey={(r) => r.id}
        columns={[
          { key: "officer", label: "Visit officer", value: (r) => r.officer },
          { key: "lda", label: "LDA", value: (r) => r.ldaName, render: (r) => <LdaLink id={r.ldaId} name={r.ldaName} /> },
          { key: "date", label: "Visit date", value: (r) => toDate(r.date), render: (r) => <FormLink ldaId={r.ldaId} id={r.id}>{toDate(r.date)?.toLocaleDateString("en-ZA") ?? "—"}</FormLink> },
          { key: "venue", label: "Venue", value: (r) => r.venue, render: (r) => <span title={r.venue}>{r.venue.length > 80 ? `${r.venue.slice(0, 80)}…` : r.venue || "—"}</span> },
          { key: "status", label: "Report status", value: (r) => status(r.status) },
        ]}
      />
      <Note>Reports count against the LDA&apos;s programme officer. Field visits count against the person who created the visit report, and are completed once submitted.</Note>
    </div>
  )
}
