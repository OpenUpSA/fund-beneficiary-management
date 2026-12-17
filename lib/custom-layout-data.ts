import { Field } from "@/types/forms"

// Read-only views of the narrative report's custom layouts (casework, finalised
// cases, garden beneficiaries/yields, activities funded list). These layouts
// save their answers under keys they build themselves, not under the field's
// own name, so the form preview and the response exports read them through
// here. The key formats mirror components/form-templates/custom-layouts/*.

export type FormData = Record<string, string>

export interface FundedActivity {
  id: number
  title: string
  templateName: string
  status: string
  activityDate: string | null
}

/** Data a layout needs that isn't in the form's own formData. */
export interface LayoutContext {
  /** Approved FRIS/DFT forms in the report's period (activities-funded-list) */
  fundedActivities?: FundedActivity[]
  /** Focus area labels, for multiselects with dynamicOptionTable "focus_areas" */
  focusAreas?: Array<{ id: number; label: string; icon?: string }>
}

export interface LayoutTable {
  title?: string
  description?: string
  columns: string[]
  rows: Array<{ label: string; cells: string[] }>
  /** Column totals, shown as a last row */
  totals?: string[]
  /** Shown instead of the rows when there are none */
  emptyText?: string
}

export interface LayoutNote {
  label: string
  text: string
}

export interface LayoutGroup {
  /** Stable name across responses, used for export columns (e.g. "Garden #1") */
  key: string
  heading: string
  badge?: string
  notes: LayoutNote[]
  tables: LayoutTable[]
}

export interface LayoutView {
  headline?: string
  groups: LayoutGroup[]
  emptyText?: string
}

export const CUSTOM_LAYOUTS = [
  "casework-categories",
  "finalised-cases",
  "garden-beneficiaries",
  "garden-yields",
  "activities-funded-list",
] as const

export function isCustomLayout(field: Field): boolean {
  return !!field.layout && (CUSTOM_LAYOUTS as readonly string[]).includes(field.layout)
}

interface Column { name: string; label: string }
interface CaseType { name: string; label: string }
interface Category { name: string; label: string; caseTypes: CaseType[] }
interface Demographic { name: string; label: string; skipLabel?: string; columns: Column[] }

function cfg<T>(field: Field, key: string, fallback: T): T {
  return (field.config?.[key] as unknown as T | undefined) ?? fallback
}

function num(value: string | undefined): number {
  return parseInt(value || "0", 10) || 0
}

function parseJson<T>(raw: string | undefined): T | null {
  if (!raw) return null
  try { return JSON.parse(raw) as T } catch { return null }
}

/** Table of case types × columns, with column totals. */
function caseTable(
  formData: FormData,
  category: Category,
  columns: Column[],
  keyOf: (caseType: string, column: string) => string,
  title?: string,
): { table: LayoutTable; total: number } {
  const totals = columns.map((col) =>
    category.caseTypes.reduce((sum, ct) => sum + num(formData[keyOf(ct.name, col.name)]), 0))
  return {
    table: {
      title,
      columns: columns.map((c) => c.label),
      rows: category.caseTypes.map((ct) => ({
        label: ct.label,
        cells: columns.map((col) => formData[keyOf(ct.name, col.name)] ?? ""),
      })),
      totals: totals.map(String),
    },
    total: totals.reduce((a, b) => a + b, 0),
  }
}

function caseworkCategories(field: Field, formData: FormData): LayoutView {
  const categories = cfg<Category[]>(field, "categories", [])
  const columns = cfg<Column[]>(field, "columns", [
    { name: "client", label: "Opened (by client)" },
    { name: "thirdparty", label: "Opened (by third party)" },
  ])
  const headerLabel = cfg<string>(field, "headerLabel", "New cases opened")

  let grand = 0
  const groups = categories.map((category) => {
    const { table, total } = caseTable(
      formData, category, columns,
      (ct, col) => `${field.name}_${category.name}_${ct}_${col}`,
    )
    grand += total
    return { key: category.label, heading: category.label, badge: String(total), notes: [], tables: [table] }
  })

  return { headline: `${headerLabel} during this reporting period: ${grand}`, groups }
}

function finalisedCases(field: Field, formData: FormData): LayoutView {
  const categories = cfg<Category[]>(field, "categories", [])
  const casesColumns = cfg<Column[]>(field, "casesColumns", [
    { name: "referred", label: "Referred" },
    { name: "closed", label: "Closed" },
  ])
  const demographics = cfg<Demographic[]>(field, "demographics", [])
  const casesLabel = cfg<string>(field, "casesLabel", "Cases finalised")

  let grand = 0
  const groups = categories.map((category) => {
    const { table, total } = caseTable(
      formData, category, casesColumns,
      (ct, col) => `${field.name}_cases_${category.name}_${ct}_${col}`,
      casesLabel,
    )
    grand += total
    const group: LayoutGroup = { key: category.label, heading: category.label, badge: String(total), notes: [], tables: [table] }

    // Demographics are asked for categories with finalised cases
    for (const demo of demographics) {
      const prefix = `${field.name}_${demo.name}_${category.name}`
      if (formData[`${prefix}_skip`] === "true") {
        const reason = formData[`${prefix}_skip_reason`] ?? ""
        group.notes.push({
          label: demo.label,
          text: `${demo.skipLabel || `Detailed ${demo.name} information not gathered`}${reason ? `. Reason: ${reason}` : ""}`,
        })
        continue
      }
      const hasData = category.caseTypes.some((ct) =>
        demo.columns.some((col) => (formData[`${prefix}_${ct.name}_${col.name}`] ?? "") !== ""))
      if (total === 0 && !hasData) continue
      group.tables.push(caseTable(
        formData, category, demo.columns,
        (ct, col) => `${prefix}_${ct}_${col}`,
        demo.label,
      ).table)
    }
    return group
  })

  return { headline: `${casesLabel} during this reporting period: ${grand}`, groups }
}

interface Garden { id: string; name: string; position: number }

/** The gardens entered in the linked repeatable (community_gardens), in order. */
function linkedGardens(field: Field, formData: FormData): Garden[] {
  const source = cfg<string>(field, "sourceField", "community_gardens")
  const nameField = cfg<string>(field, "gardenNameField", "garden_name")
  const indices = parseJson<number[]>(formData[source])
  if (!Array.isArray(indices)) return []
  return indices.map((idx, i) => ({
    id: String(idx),
    name: (formData[`${source}_${nameField}_${idx}`] ?? "").trim() || `Garden ${idx}`,
    position: i + 1,
  }))
}

interface BeneficiaryData {
  beneficiaries?: Array<Record<string, string>>
  noBeneficiaries?: boolean
  noBeneficiariesReason?: string
}

function gardenBeneficiaries(field: Field, formData: FormData): LayoutView {
  const employeesLabel = cfg<string>(field, "employeesLabel", "Employees paid by SCAT funds")
  const employeesColumns = cfg<Column[]>(field, "employeesColumns", [{ name: "paid_employees", label: "Paid employees" }])
  const demographics = cfg<Demographic[]>(field, "demographics", [])
  const beneficiariesLabel = cfg<string>(field, "beneficiariesLabel", "Beneficiaries supported")
  const beneficiariesColumns = cfg<Column[]>(field, "beneficiariesColumns", [
    { name: "individuals", label: "Individuals" },
    { name: "food_provided", label: "Food provided (kg)" },
  ])

  const gardens = linkedGardens(field, formData)
  if (!gardens.length) return { groups: [], emptyText: "No community gardens added" }

  const oneRow = (title: string, columns: Column[], keyOf: (col: string) => string): LayoutTable => ({
    title,
    columns: columns.map((c) => c.label),
    rows: [{ label: "", cells: columns.map((c) => formData[keyOf(c.name)] ?? "") }],
  })

  const groups = gardens.map((garden): LayoutGroup => {
    const tables: LayoutTable[] = [
      oneRow(employeesLabel, employeesColumns, (col) => `${field.name}_employees_${garden.id}_${col}`),
      ...demographics.map((demo) =>
        oneRow(demo.label, demo.columns, (col) => `${field.name}_${demo.name}_${garden.id}_${col}`)),
    ]
    const notes: LayoutNote[] = []

    const raw = parseJson<BeneficiaryData | Array<Record<string, string>>>(formData[`${field.name}_${garden.id}_beneficiaries`])
    const data: BeneficiaryData = Array.isArray(raw) ? { beneficiaries: raw } : raw ?? {}
    if (data.noBeneficiaries) {
      notes.push({ label: beneficiariesLabel, text: `No beneficiaries${data.noBeneficiariesReason ? `. Reason: ${data.noBeneficiariesReason}` : ""}` })
    } else {
      tables.push({
        title: beneficiariesLabel,
        columns: beneficiariesColumns.map((c) => c.label),
        rows: (data.beneficiaries ?? []).map((b) => ({
          label: b.name ?? "",
          cells: beneficiariesColumns.map((c) => b[c.name] ?? ""),
        })),
        totals: beneficiariesColumns.map((c) =>
          String((data.beneficiaries ?? []).reduce((sum, b) => sum + num(b[c.name]), 0))),
        emptyText: "No beneficiaries added",
      })
    }

    return { key: `Garden #${garden.position}`, heading: garden.name, notes, tables }
  })

  return { groups }
}

interface FarmedItem { name?: string; reason?: string; [key: string]: string | undefined }
interface YieldsData {
  existing?: FarmedItem[]
  added?: FarmedItem[]
  removed?: FarmedItem[]
  noYield?: boolean
  noYieldReason?: string
}

function gardenYields(field: Field, formData: FormData): LayoutView {
  const columns = cfg<Column[]>(field, "columns", [
    { name: "units_planted", label: "Units planted" },
    { name: "harvested_kg", label: "Harvested (kg)" },
    { name: "sold_kg", label: "Sold (kg)" },
  ])

  const gardens = linkedGardens(field, formData)
  if (!gardens.length) return { groups: [], emptyText: "No community gardens added" }

  const groups = gardens.map((garden): LayoutGroup => {
    const raw = parseJson<YieldsData | FarmedItem[]>(formData[`${field.name}_${garden.id}`])
    const data: YieldsData = Array.isArray(raw) ? { existing: raw } : raw ?? {}
    const notes: LayoutNote[] = []
    const tables: LayoutTable[] = []

    if (data.noYield) {
      notes.push({ label: "Yield", text: `No yield this period${data.noYieldReason ? `. Reason: ${data.noYieldReason}` : ""}` })
    } else {
      const items = [...(data.existing ?? []), ...(data.added ?? [])]
      tables.push({
        title: "Farmed items",
        columns: columns.map((c) => c.label),
        rows: items.map((item) => ({ label: item.name ?? "", cells: columns.map((c) => item[c.name] ?? "") })),
        emptyText: "No farmed items added",
      })
    }
    if (data.removed?.length) {
      tables.push({
        title: "Removed items",
        columns: ["Reason"],
        rows: data.removed.map((item) => ({ label: item.name ?? "", cells: [item.reason ?? ""] })),
      })
    }
    return { key: `Garden #${garden.position}`, heading: garden.name, notes, tables }
  })

  return { groups }
}

function activitiesFundedList(ctx: LayoutContext): LayoutView {
  const activities = ctx.fundedActivities ?? []
  if (!activities.length) return { groups: [], emptyText: "No activities found for this period" }
  const kind = (name: string) => (name.includes("FRIS") ? "FRIS Event" : name.includes("DFT") ? "DFT Event" : name)
  return {
    groups: [{
      key: "",
      heading: "",
      notes: [],
      tables: [{
        columns: ["Type", "Activity date", "Status"],
        rows: activities.map((a) => ({
          label: a.title,
          cells: [kind(a.templateName), a.activityDate ? a.activityDate.slice(0, 10) : "", a.status],
        })),
      }],
    }],
  }
}

/** Read-only view of a custom layout field, or null for any other field. */
export function layoutView(field: Field, formData: FormData, ctx: LayoutContext = {}): LayoutView | null {
  switch (field.layout) {
    case "casework-categories": return caseworkCategories(field, formData)
    case "finalised-cases": return finalisedCases(field, formData)
    case "garden-beneficiaries": return gardenBeneficiaries(field, formData)
    case "garden-yields": return gardenYields(field, formData)
    case "activities-funded-list": return ctx.fundedActivities ? activitiesFundedList(ctx) : null
    default: return null
  }
}

/**
 * A layout's answers as [question, answer] pairs for the CSV/JSON exports.
 * Questions use the group's stable key ("Garden #1"), so the same column
 * means the same thing across responses; a garden's name is its own answer.
 */
export function layoutAnswers(field: Field, view: LayoutView): Array<[string, string]> {
  const base = field.label || field.name
  const pairs: Array<[string, string]> = []
  const isGardens = field.layout === "garden-beneficiaries" || field.layout === "garden-yields"

  for (const group of view.groups) {
    const prefix = group.key ? `${base} – ${group.key}` : base
    if (isGardens) pairs.push([`${prefix} – Garden name`, group.heading])
    for (const note of group.notes) pairs.push([`${prefix} – ${note.label}`, note.text])
    for (const table of group.tables) {
      const tablePrefix = table.title ? `${prefix} – ${table.title}` : prefix
      table.rows.forEach((row, ri) => {
        // Rows with a fixed label (case types) are keyed by it; user-entered
        // rows (beneficiaries, farmed items, activities) by position.
        const fixedRows = field.layout === "casework-categories" || field.layout === "finalised-cases" || !row.label
        const rowKey = fixedRows ? row.label : `#${ri + 1}`
        const rowPrefix = rowKey ? `${tablePrefix} – ${rowKey}` : tablePrefix
        if (!fixedRows) pairs.push([`${rowPrefix} – Name`, row.label])
        row.cells.forEach((cell, ci) => pairs.push([`${rowPrefix} – ${table.columns[ci]}`, cell]))
      })
    }
  }
  return pairs
}
