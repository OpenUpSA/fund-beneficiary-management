"use client"

import type { frisDftStats } from "@/lib/dashboard/fris-dft"
import type { outcomesStats } from "@/lib/dashboard/outcomes"
import type { gardensStats } from "@/lib/dashboard/gardens"
import type { visitsStats } from "@/lib/dashboard/visits"
import { StatCard } from "../stat-card"
import { HorizontalBarChart } from "../horizontal-bar-chart"
import { DataTable } from "../data-table"
import { FormLink, Grid, LdaLink, Note, status, toDate } from "./shared"

type FrisDftData = ReturnType<typeof frisDftStats>
type OutcomesData = ReturnType<typeof outcomesStats>
type GardensData = ReturnType<typeof gardensStats>
type VisitsData = ReturnType<typeof visitsStats>

const kg = (n: number) => `${n.toLocaleString("en-ZA")} kg`
const clip = (text: string, max = 160) => <span title={text}>{text.length > max ? `${text.slice(0, max)}…` : text || "—"}</span>

export function FrisDftTab({ data, period }: { data: FrisDftData; period: string }) {
  return (
    <div className="space-y-6">
      <Grid>
        {data.kinds.map((k) => <StatCard key={k.label} title={`${k.label} submitted`} value={k.submitted} detail={`${k.total} in ${period}, drafts included`} />)}
      </Grid>
      <Grid>
        {data.kinds.map((k) => (
          <HorizontalBarChart key={k.label} title={`${k.label} by status`} items={k.byStatus.map((s) => ({ label: s.label, short: s.label.slice(0, 3).toUpperCase(), count: s.count }))} />
        ))}
      </Grid>
      <DataTable
        title="FRIS and DFT forms"
        rows={data.forms}
        rowKey={(r) => r.id}
        columns={[
          { key: "lda", label: "LDA", value: (r) => r.ldaName, render: (r) => <LdaLink id={r.ldaId} name={r.ldaName} /> },
          { key: "kind", label: "Form", value: (r) => r.kind, render: (r) => <FormLink ldaId={r.ldaId} id={r.id}>{r.kind}</FormLink> },
          { key: "activity", label: "Activity", value: (r) => r.activity },
          { key: "date", label: "Activity date", value: (r) => toDate(r.date) },
          { key: "status", label: "Status", value: (r) => status(r.status) },
        ]}
      />
      <Note>Forms are counted in the quarter of their activity date. Submitted totals leave out drafts.</Note>
    </div>
  )
}

export function OutcomesTab({ data, period }: { data: OutcomesData; period: string }) {
  return (
    <div className="space-y-6">
      <Grid cols={4}>
        <StatCard title="New cases reported" value={data.totals.newCases} detail={`By clients and third parties, ${period}`} />
        <StatCard title="Cases finalised" value={data.totals.finalised} detail="Referred or closed" />
        <StatCard title="Challenges reported" value={data.totals.challenges} detail={`From ${data.reports} submitted Narrative Reports`} />
        <StatCard title="Successes reported" value={data.totals.successes} />
      </Grid>
      <Grid cols={2}>
        <HorizontalBarChart title="New cases by quarter" items={data.newCasesByQuarter} maxItems={20} />
        <HorizontalBarChart title="Activities by focus area" legend="An activity can count under more than one focus area" items={data.activitiesByFocus} maxItems={20} />
      </Grid>
      <DataTable
        title="Cases by type"
        rows={data.cases}
        rowKey={(r) => r.id}
        columns={[
          { key: "label", label: "Case type", value: (r) => r.label },
          { key: "category", label: "Category", value: (r) => r.category },
          { key: "new", label: "New", value: (r) => r.new, align: "right" },
          { key: "referred", label: "Referred", value: (r) => r.referred, align: "right" },
          { key: "closed", label: "Closed", value: (r) => r.closed, align: "right" },
        ]}
      />
      <DataTable
        title="Challenges"
        rows={data.challenges}
        rowKey={(r) => `${r.formId}-${r.title}-${r.description.slice(0, 20)}`}
        columns={[
          { key: "lda", label: "LDA", value: (r) => r.ldaName, render: (r) => <FormLink ldaId={r.ldaId} id={r.formId}>{r.ldaName}</FormLink> },
          { key: "title", label: "Challenge", value: (r) => r.title, render: (r) => clip(r.title, 100) },
          { key: "description", label: "Description", value: (r) => r.description, render: (r) => clip(r.description) },
          { key: "status", label: "Resolved / update", value: (r) => r.status, render: (r) => clip(r.status) },
        ]}
      />
      <DataTable
        title="Successes"
        rows={data.successes}
        rowKey={(r) => `${r.formId}-${r.title.slice(0, 40)}`}
        columns={[
          { key: "lda", label: "LDA", value: (r) => r.ldaName, render: (r) => <FormLink ldaId={r.ldaId} id={r.formId}>{r.ldaName}</FormLink> },
          { key: "title", label: "Success", value: (r) => r.title, render: (r) => clip(r.title, 220) },
          { key: "impact", label: "Impact", value: (r) => r.impact },
          { key: "focus", label: "Focus areas", value: (r) => r.focusAreas },
        ]}
      />
      <Note>From submitted Narrative Reports in the chosen period.</Note>
    </div>
  )
}

export function GardensTab({ data, period }: { data: GardensData; period: string }) {
  const t = data.totals
  return (
    <div className="space-y-6">
      <Grid cols={4}>
        <StatCard title="Community gardens reported" value={t.gardens} detail={period} />
        <StatCard title="New household gardens supported" value={t.householdGardens} detail={t.householdText ? `${t.householdText} reports wrote text instead of a number and are left out` : undefined} />
        <StatCard title="Harvested" value={kg(t.harvested)} detail={`${kg(t.sold)} sold`} />
        <StatCard title="Food provided to beneficiaries" value={kg(t.foodProvided)} />
        <StatCard title="Individuals supported" value={t.individuals} detail="Latest report for each garden" />
        <StatCard title="Employees paid by SCAT" value={t.paidEmployees} detail="Latest report for each garden" />
      </Grid>
      <Grid>
        <HorizontalBarChart title="Community gardens by province" items={data.byProvince} maxItems={20} />
        <HorizontalBarChart title="Harvest by crop (kg)" items={data.harvestByCrop} maxItems={15} />
        <HorizontalBarChart title="Harvest by quarter (kg)" items={data.harvestByQuarter} maxItems={20} />
      </Grid>
      <DataTable
        title="Crop production"
        rows={data.crops}
        rowKey={(r) => r.name}
        columns={[
          { key: "name", label: "Crop", value: (r) => r.name },
          { key: "units", label: "Units planted", value: (r) => r.units, align: "right" },
          { key: "harvested", label: "Harvested (kg)", value: (r) => r.harvested, align: "right" },
          { key: "sold", label: "Sold (kg)", value: (r) => r.sold, align: "right" },
        ]}
      />
      <DataTable
        title="Community gardens"
        rows={data.gardens}
        rowKey={(r) => r.key}
        columns={[
          { key: "name", label: "Garden", value: (r) => r.name, render: (r) => <FormLink ldaId={r.ldaId} id={r.formId}>{r.name}</FormLink> },
          { key: "lda", label: "LDA", value: (r) => r.ldaName, render: (r) => <LdaLink id={r.ldaId} name={r.ldaName} /> },
          { key: "province", label: "Province", value: (r) => r.province },
          { key: "size", label: "Size", value: (r) => r.size },
          { key: "latest", label: "Latest quarter", value: (r) => r.latest },
          { key: "support", label: "Outside support", value: (r) => r.externalSupport, render: (r) => clip(r.externalSupport, 100) },
          { key: "individuals", label: "Individuals supported", value: (r) => r.individuals, align: "right" },
          { key: "employees", label: "Employees paid by SCAT", value: (r) => r.paidEmployees, align: "right" },
        ]}
      />
      <Note>A garden is matched across reports by its LDA and name. Someone supported by more than one garden may be counted more than once.</Note>
    </div>
  )
}

export function VisitsTab({ data, period }: { data: VisitsData; period: string }) {
  return (
    <div className="space-y-6">
      <Grid>
        <StatCard title="Completed field visits" value={data.totals.visits} detail={`Submitted visit reports, ${period}`} />
        <StatCard title="Workshops and training sessions" value={data.totals.sessions} detail="From Narrative and DFT Reports" />
        <StatCard title="People who attended" value={data.totals.attendees} detail="Total attendance at those sessions" />
      </Grid>
      <Grid cols={2}>
        <HorizontalBarChart title="Completed visits by province" items={data.visitsByProvince} maxItems={20} />
        <HorizontalBarChart title="Workshops and training by province" items={data.sessionsByProvince} maxItems={20} />
      </Grid>
      <DataTable
        title="Completed field visits"
        rows={data.visits}
        rowKey={(r) => r.id}
        columns={[
          { key: "lda", label: "LDA", value: (r) => r.ldaName, render: (r) => <LdaLink id={r.ldaId} name={r.ldaName} /> },
          { key: "province", label: "Province", value: (r) => r.province },
          { key: "date", label: "Visit date", value: (r) => toDate(r.date), render: (r) => <FormLink ldaId={r.ldaId} id={r.id}>{toDate(r.date)?.toLocaleDateString("en-ZA") ?? "—"}</FormLink> },
          { key: "venue", label: "Venue", value: (r) => r.venue, render: (r) => clip(r.venue, 80) },
          { key: "officer", label: "Visit officer", value: (r) => r.officer },
        ]}
      />
      <DataTable
        title="Workshops and training"
        rows={data.sessions}
        rowKey={(r) => r.key}
        columns={[
          { key: "lda", label: "Host LDA", value: (r) => r.ldaName, render: (r) => <LdaLink id={r.ldaId} name={r.ldaName} /> },
          { key: "name", label: "Session", value: (r) => r.name, render: (r) => <FormLink ldaId={r.ldaId} id={r.formId}>{r.name}</FormLink> },
          { key: "type", label: "Type", value: (r) => r.type },
          { key: "date", label: "Date", value: (r) => toDate(r.date) },
          { key: "attendees", label: "Attendees", value: (r) => r.attendees, align: "right" },
          { key: "source", label: "From", value: (r) => r.source },
        ]}
      />
    </div>
  )
}
