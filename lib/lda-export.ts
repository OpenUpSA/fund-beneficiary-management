import type { Prisma } from "@prisma/client"
import { toCSV } from "@/lib/form-response-export"

// One CSV row per LDA, with columns the person picks from the catalogue below.
// Several values for one LDA (funds, contacts, staff, users) are joined in one
// cell; counts get their own columns so they can be sorted and summed.

export const LDA_EXPORT_INCLUDE = {
  developmentStage: { select: { label: true } },
  fundingStatus: { select: { label: true } },
  programmeOfficer: { select: { name: true, email: true } },
  focusAreas: { select: { label: true } },
  organisationDetail: true,
  operations: true,
  fundLocalDevelopmentAgencies: {
    include: { fund: { select: { name: true, defaultAmount: true } } },
    orderBy: { fundingStart: "asc" },
  },
  contacts: { orderBy: { id: "asc" } },
  staffMembers: { orderBy: { id: "asc" } },
  members: {
    include: { user: { select: { name: true, email: true, role: true, approved: true } } },
    orderBy: { id: "asc" },
  },
  LocalDevelopmentAgencyForm: {
    select: {
      title: true,
      formStatusId: true,
      submitted: true,
      approved: true,
      dueDate: true,
      createdAt: true,
      formStatus: { select: { label: true } },
      formTemplate: { select: { category: { select: { role: true } } } },
    },
  },
  _count: { select: { documents: true, media: true } },
} satisfies Prisma.LocalDevelopmentAgencyInclude

export type LdaExportRecord = Prisma.LocalDevelopmentAgencyGetPayload<{ include: typeof LDA_EXPORT_INCLUDE }>

type ExportForm = LdaExportRecord["LocalDevelopmentAgencyForm"][number]

export interface LdaExportContext {
  // Province codes and names, with their districts, to show names instead of codes
  provinces: { code: string; name: string; districts: unknown }[]
  // Every form status, for the per-status count columns
  formStatuses: { id: number; label: string }[]
  now?: Date
}

export interface LdaExportColumnMeta {
  id: string
  label: string
  group: string
  default?: boolean
}

export interface LdaExportColumn extends LdaExportColumnMeta {
  value: (lda: LdaExportRecord, ctx: LdaExportContext) => string | number | null | undefined
}

const ORGANISATION_STATUS: Record<string, string> = { active: "Active", inactive: "Inactive", archived: "Archived" }
const REGISTRATION_STATUS: Record<string, string> = {
  not_registered: "Not registered",
  registered_npo: "Registered NPO",
  registered_bpo: "Registered BPO",
}

function day(d: Date | string | null | undefined): string {
  if (!d) return ""
  const date = new Date(d)
  return isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10)
}

function money(v: { toString(): string } | null | undefined): string {
  if (v === null || v === undefined) return ""
  const n = Number(v.toString())
  return isNaN(n) ? "" : n.toFixed(2)
}

function join(values: (string | null | undefined)[]): string {
  return values.filter((v) => v && v.trim()).join("; ")
}

function detailsOf(parts: (string | null | undefined)[]): string {
  const shown = parts.filter((p) => p && p.trim())
  return shown.length ? ` (${shown.join(", ")})` : ""
}

function provinceName(code: string, ctx: LdaExportContext): string {
  if (!code) return ""
  return ctx.provinces.find((p) => p.code === code)?.name ?? code
}

function districtName(provinceCode: string, code: string, ctx: LdaExportContext): string {
  if (!code) return ""
  const districts = ctx.provinces.find((p) => p.code === provinceCode)?.districts
  if (Array.isArray(districts)) {
    const match = districts.find((d) => d && typeof d === "object" && (d as { code?: string }).code === code)
    if (match) return String((match as { name?: string }).name ?? code)
  }
  return code
}

function fundAmount(link: LdaExportRecord["fundLocalDevelopmentAgencies"][number]): string {
  return money(link.amountType === "AD_HOC" ? link.amount : link.fund.defaultAmount)
}

const formsOf = (lda: LdaExportRecord, role?: string): ExportForm[] =>
  role
    ? lda.LocalDevelopmentAgencyForm.filter((f) => f.formTemplate.category?.role === role)
    : lda.LocalDevelopmentAgencyForm

// Reports still to be submitted that have a due date; paused reports aren't expected
const openReports = (lda: LdaExportRecord): ExportForm[] =>
  formsOf(lda, "REPORT").filter((f) => !f.submitted && f.dueDate && f.formStatus.label !== "Paused")

function latest(forms: ExportForm[], date: (f: ExportForm) => Date | null): ExportForm | undefined {
  let best: ExportForm | undefined
  for (const f of forms) {
    const d = date(f)
    if (d && (!best || new Date(d) > new Date(date(best)!))) best = f
  }
  return best
}

function staffCount(lda: LdaExportRecord, committee: boolean, gender?: string): number {
  return lda.staffMembers.filter((s) => s.isCommittee === committee && (!gender || s.gender === gender)).length
}

function people(lda: LdaExportRecord, committee: boolean): string {
  return join(
    lda.staffMembers
      .filter((s) => s.isCommittee === committee)
      .map((s) => `${s.firstName} ${s.lastName}`.trim() + detailsOf([s.position, s.gender]))
  )
}

const BASICS = "Basics"
const CONTACT = "Contact details"
const PHYSICAL = "Physical address"
const POSTAL = "Postal address"
const OPERATIONS = "Operations"
const FUNDS = "Funds"
const CONTACTS = "Contact people"
const STAFF = "Staff & committee"
const USERS = "Users"
const FORMS = "Forms summary"

const op = (key: keyof NonNullable<LdaExportRecord["operations"]>) => (lda: LdaExportRecord) =>
  (lda.operations?.[key] as string | undefined) ?? ""

const STATIC_COLUMNS: LdaExportColumn[] = [
  { id: "id", label: "ID", group: BASICS, default: true, value: (l) => l.id },
  { id: "name", label: "Name", group: BASICS, default: true, value: (l) => l.name },
  { id: "status", label: "Status", group: BASICS, default: true, value: (l) => ORGANISATION_STATUS[l.organisationStatus] ?? l.organisationStatus },
  { id: "stage", label: "Development stage", group: BASICS, default: true, value: (l) => l.developmentStage?.label },
  { id: "fundingStatus", label: "Funding status", group: BASICS, value: (l) => l.fundingStatus?.label },
  { id: "po", label: "Programme officer", group: BASICS, default: true, value: (l) => l.programmeOfficer?.name },
  { id: "poEmail", label: "Programme officer email", group: BASICS, value: (l) => l.programmeOfficer?.email },
  { id: "focusAreas", label: "Focus areas", group: BASICS, default: true, value: (l) => join(l.focusAreas.map((f) => f.label)) },
  { id: "registrationStatus", label: "Registration status", group: BASICS, value: (l) => REGISTRATION_STATUS[l.registrationStatus] ?? l.registrationStatus },
  { id: "registrationCode", label: "Registration number", group: BASICS, value: (l) => l.registrationCode },
  { id: "registrationDate", label: "Registration date", group: BASICS, value: (l) => day(l.registrationDate) },
  { id: "about", label: "About", group: BASICS, value: (l) => l.about },
  { id: "createdAt", label: "Created", group: BASICS, value: (l) => day(l.createdAt) },
  { id: "updatedAt", label: "Last updated", group: BASICS, value: (l) => day(l.updatedAt) },

  { id: "phone", label: "Phone", group: CONTACT, default: true, value: (l) => l.organisationDetail.contactNumber },
  { id: "email", label: "Email", group: CONTACT, default: true, value: (l) => l.organisationDetail.email },
  { id: "website", label: "Website", group: CONTACT, value: (l) => l.organisationDetail.website },

  { id: "physicalStreet", label: "Street", group: PHYSICAL, value: (l) => l.organisationDetail.physicalStreet },
  { id: "physicalComplexName", label: "Complex / building name", group: PHYSICAL, value: (l) => l.organisationDetail.physicalComplexName },
  { id: "physicalComplexNumber", label: "Complex / unit number", group: PHYSICAL, value: (l) => l.organisationDetail.physicalComplexNumber },
  { id: "physicalCity", label: "City / town", group: PHYSICAL, default: true, value: (l) => l.organisationDetail.physicalCity },
  { id: "physicalPostalCode", label: "Postal code", group: PHYSICAL, value: (l) => l.organisationDetail.physicalPostalCode },
  { id: "physicalDistrict", label: "District", group: PHYSICAL, default: true, value: (l, c) => districtName(l.organisationDetail.physicalProvince, l.organisationDetail.physicalDistrict, c) },
  { id: "physicalProvince", label: "Province", group: PHYSICAL, default: true, value: (l, c) => provinceName(l.organisationDetail.physicalProvince, c) },
  { id: "latitude", label: "Latitude", group: PHYSICAL, value: (l) => l.organisationDetail.latitude },
  { id: "longitude", label: "Longitude", group: PHYSICAL, value: (l) => l.organisationDetail.longitude },
  { id: "mapAddress", label: "Map address", group: PHYSICAL, value: (l) => l.organisationDetail.mapAddress },

  { id: "postalDifferent", label: "Different postal address", group: POSTAL, value: (l) => (l.organisationDetail.useDifferentPostalAddress ? "Yes" : "No") },
  { id: "postalStreet", label: "Street", group: POSTAL, value: (l) => l.organisationDetail.postalStreet },
  { id: "postalComplexName", label: "Complex / building name", group: POSTAL, value: (l) => l.organisationDetail.postalComplexName },
  { id: "postalComplexNumber", label: "Complex / unit number", group: POSTAL, value: (l) => l.organisationDetail.postalComplexNumber },
  { id: "postalCity", label: "City / town", group: POSTAL, value: (l) => l.organisationDetail.postalCity },
  { id: "postalCode", label: "Postal code", group: POSTAL, value: (l) => l.organisationDetail.postalCode },
  { id: "postalDistrict", label: "District", group: POSTAL, value: (l, c) => districtName(l.organisationDetail.postalProvince, l.organisationDetail.postalDistrict, c) },
  { id: "postalProvince", label: "Province", group: POSTAL, value: (l, c) => provinceName(l.organisationDetail.postalProvince, c) },

  { id: "vision", label: "Vision", group: OPERATIONS, value: op("vision") },
  { id: "mission", label: "Mission", group: OPERATIONS, value: op("mission") },
  { id: "objectives", label: "Main objectives", group: OPERATIONS, value: op("objectives") },
  { id: "programmaticAreas", label: "Main programmatic areas", group: OPERATIONS, value: op("programmaticAreas") },
  { id: "climateFocus", label: "Contribution to climate", group: OPERATIONS, value: op("climateFocus") },
  { id: "youthFocus", label: "Contribution to youth", group: OPERATIONS, value: op("youthFocus") },
  { id: "genderFocus", label: "Contribution to gender", group: OPERATIONS, value: op("genderFocus") },
  { id: "fundraisingStrategies", label: "Fundraising strategies", group: OPERATIONS, value: op("fundraisingStrategies") },
  { id: "notReliant", label: "Not relying on one funder", group: OPERATIONS, value: op("ensureOrgNotReliantOnScatOnly") },
  { id: "partnerships", label: "Partnerships", group: OPERATIONS, value: op("partnershipsWithinOutside") },
  { id: "advocacy", label: "National advocacy", group: OPERATIONS, value: op("nationalAdvocacyStrategies") },
  { id: "monitoring", label: "Monitoring & learning", group: OPERATIONS, value: op("monitoringAndLearning") },

  { id: "fundNames", label: "Funds", group: FUNDS, default: true, value: (l) => join(l.fundLocalDevelopmentAgencies.map((f) => f.fund.name)) },
  { id: "fundCount", label: "Number of funds", group: FUNDS, value: (l) => l.fundLocalDevelopmentAgencies.length },
  { id: "activeFundCount", label: "Number of active funds", group: FUNDS, value: (l) => l.fundLocalDevelopmentAgencies.filter((f) => f.fundingStatus === "Active").length },
  {
    id: "fundAmountTotal", label: "Total funding amount", group: FUNDS,
    value: (l) => {
      const amounts = l.fundLocalDevelopmentAgencies.map(fundAmount).filter(Boolean)
      return amounts.length ? amounts.reduce((sum, a) => sum + Number(a), 0).toFixed(2) : ""
    },
  },
  {
    id: "fundDetails", label: "Fund details", group: FUNDS,
    value: (l) => join(l.fundLocalDevelopmentAgencies.map((f) =>
      f.fund.name + detailsOf([f.fundingStatus, fundAmount(f), `${day(f.fundingStart)} to ${day(f.fundingEnd)}`]))),
  },

  { id: "contactCount", label: "Number of contact people", group: CONTACTS, value: (l) => l.contacts.length },
  {
    id: "contacts", label: "Contact people", group: CONTACTS,
    value: (l) => join(l.contacts.map((c) => c.name + detailsOf([c.position, c.contactNumber, c.email]))),
  },

  { id: "staffCount", label: "Staff", group: STAFF, value: (l) => staffCount(l, false) },
  { id: "staffFemale", label: "Staff – female", group: STAFF, value: (l) => staffCount(l, false, "Female") },
  { id: "staffMale", label: "Staff – male", group: STAFF, value: (l) => staffCount(l, false, "Male") },
  { id: "staffOther", label: "Staff – other gender", group: STAFF, value: (l) => staffCount(l, false, "Other") },
  { id: "staffList", label: "Staff members", group: STAFF, value: (l) => people(l, false) },
  { id: "committeeCount", label: "Committee", group: STAFF, value: (l) => staffCount(l, true) },
  { id: "committeeFemale", label: "Committee – female", group: STAFF, value: (l) => staffCount(l, true, "Female") },
  { id: "committeeMale", label: "Committee – male", group: STAFF, value: (l) => staffCount(l, true, "Male") },
  { id: "committeeOther", label: "Committee – other gender", group: STAFF, value: (l) => staffCount(l, true, "Other") },
  { id: "committeeList", label: "Committee members", group: STAFF, value: (l) => people(l, true) },

  { id: "userCount", label: "Number of users", group: USERS, value: (l) => l.members.length },
  {
    id: "users", label: "Users", group: USERS,
    value: (l) => join(l.members.map((m) => m.user.name + detailsOf([m.user.email, m.user.approved ? "" : "not approved"]))),
  },

  { id: "formsTotal", label: "Forms – total", group: FORMS, default: true, value: (l) => formsOf(l).length },
  { id: "applicationsTotal", label: "Applications – total", group: FORMS, value: (l) => formsOf(l, "PRIMARY").length },
  { id: "otherFormsTotal", label: "Other forms – total", group: FORMS, value: (l) => formsOf(l, "SECONDARY").length },
  { id: "reportsTotal", label: "Reports – total", group: FORMS, default: true, value: (l) => formsOf(l, "REPORT").length },
  {
    id: "latestApplication", label: "Latest application", group: FORMS, default: true,
    value: (l) => {
      const f = latest(formsOf(l, "PRIMARY"), (x) => x.createdAt)
      return f ? f.title + detailsOf([f.formStatus.label]) : ""
    },
  },
  { id: "latestApplicationSubmitted", label: "Latest application submitted", group: FORMS, value: (l) => day(latest(formsOf(l, "PRIMARY"), (x) => x.submitted)?.submitted) },
  { id: "lastReportSubmitted", label: "Last report submitted", group: FORMS, default: true, value: (l) => day(latest(formsOf(l, "REPORT"), (x) => x.submitted)?.submitted) },
  {
    id: "reportsOverdue", label: "Reports overdue", group: FORMS, default: true,
    value: (l, c) => {
      const now = c.now ?? new Date()
      return openReports(l).filter((f) => new Date(f.dueDate!) < now).length
    },
  },
  {
    id: "nextReportDue", label: "Next report due", group: FORMS,
    value: (l, c) => {
      const now = c.now ?? new Date()
      const due = openReports(l)
        .filter((f) => new Date(f.dueDate!) >= now)
        .map((f) => new Date(f.dueDate!))
        .sort((a, b) => a.getTime() - b.getTime())
      return day(due[0])
    },
  },
  { id: "documentCount", label: "Documents", group: FORMS, value: (l) => l._count.documents },
  { id: "mediaCount", label: "Media", group: FORMS, value: (l) => l._count.media },
]

// The full catalogue: fixed columns plus a count per form status, for all
// forms and for reports
export function ldaExportColumns(ctx: Pick<LdaExportContext, "formStatuses">): LdaExportColumn[] {
  const byStatus = (role: string | undefined, prefix: string, idPrefix: string): LdaExportColumn[] =>
    ctx.formStatuses.map((s) => ({
      id: `${idPrefix}${s.id}`,
      label: `${prefix} – ${s.label}`,
      group: FORMS,
      value: (l) => formsOf(l, role).filter((f) => f.formStatusId === s.id).length,
    }))
  const forms = STATIC_COLUMNS.filter((c) => c.group === FORMS)
  const totalsEnd = forms.findIndex((c) => c.id === "latestApplication")
  return [
    ...STATIC_COLUMNS.filter((c) => c.group !== FORMS),
    ...forms.slice(0, totalsEnd),
    ...byStatus(undefined, "Forms", "formsStatus:"),
    ...byStatus("REPORT", "Reports", "reportsStatus:"),
    ...forms.slice(totalsEnd),
  ]
}

// The catalogue without its value functions, to send to the browser
export function ldaExportColumnMeta(ctx: Pick<LdaExportContext, "formStatuses">): LdaExportColumnMeta[] {
  return ldaExportColumns(ctx).map(({ id, label, group, default: d }) => (d ? { id, label, group, default: true } : { id, label, group }))
}

// Header and one row per LDA, in catalogue order. Unknown column ids are ignored.
export function buildLdaRows(ldas: LdaExportRecord[], columnIds: string[], ctx: LdaExportContext): string[][] {
  const wanted = new Set(columnIds)
  const columns = ldaExportColumns(ctx).filter((c) => wanted.has(c.id))
  // Two groups use the same short label (e.g. "Street"), so header names carry the group when needed
  const labelCount = new Map<string, number>()
  for (const c of columns) labelCount.set(c.label, (labelCount.get(c.label) ?? 0) + 1)
  const header = columns.map((c) => (labelCount.get(c.label)! > 1 ? `${c.group} – ${c.label}` : c.label))
  const rows = ldas.map((lda) =>
    columns.map((c) => {
      const v = c.value(lda, ctx)
      return v === null || v === undefined ? "" : String(v)
    })
  )
  return [header, ...rows]
}

export function buildLdaCsv(ldas: LdaExportRecord[], columnIds: string[], ctx: LdaExportContext): string {
  return toCSV(buildLdaRows(ldas, columnIds, ctx))
}
