// Reads Narrative Report answers. Repeating answers are stored flat: "challenges" holds the row
// numbers (e.g. "[1,2]") and each answer sits under "challenges_title_1" and so on. No database access.

type Data = Record<string, unknown>

export interface CaseType { id: string; category: string; type: string; label: string; categoryLabel: string }
export interface CaseCount { new: number; referred: number; closed: number }

export const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? "").replace(/\s/g, ""))
  return Number.isFinite(n) ? n : 0
}
/** A plain number answer, e.g. " 007 " -> 7. null when it is empty or written as a sentence. */
export const plainNumber = (v: unknown): number | null => {
  const s = typeof v === "number" ? String(v) : typeof v === "string" ? v.trim() : ""
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : null
}
const text = (v: unknown) => (typeof v === "string" ? v.trim() : "")
const list = (v: unknown) => text(v).split(",").map((s) => s.trim()).filter(Boolean)
const ids = (v: unknown) => list(v).map(Number).filter(Number.isFinite)

/** Row numbers of a repeating answer, e.g. "[1,2]" -> [1, 2]. */
export function rowNumbers(v: unknown): number[] {
  try {
    const parsed = JSON.parse(text(v) || "[]")
    return Array.isArray(parsed) ? parsed.map(Number).filter(Number.isFinite) : []
  } catch {
    return []
  }
}

function parseJson<T>(v: unknown): T | null {
  try { return text(v) ? (JSON.parse(text(v)) as T) : null } catch { return null }
}

/** Case types from the template's "new_cases" field, e.g. id "gender.gbv". */
export function caseTypesFromTemplate(template: unknown): CaseType[] {
  type Category = { name: string; label: string; caseTypes?: { name: string; label: string }[] }
  const sections = (template as { sections?: { fields?: { name: string; config?: { categories?: Category[] } }[] }[] } | null)?.sections ?? []
  const field = sections.flatMap((s) => s.fields ?? []).find((f) => f.name === "new_cases")
  return (field?.config?.categories ?? []).flatMap((c) =>
    (c.caseTypes ?? []).map((t) => ({ id: `${c.name}.${t.name}`, category: c.name, type: t.name, label: t.label, categoryLabel: c.label })))
}

/** New (by client + third party), referred and closed cases per case type. All zero when casework was off. */
export function readCases(data: Data, types: CaseType[]): Map<string, CaseCount> {
  const on = text(data.casework_enabled) === "true"
  return new Map(types.map((t) => {
    if (!on) return [t.id, { new: 0, referred: 0, closed: 0 }]
    const key = `${t.category}_${t.type}`
    return [t.id, {
      new: num(data[`new_cases_${key}_client`]) + num(data[`new_cases_${key}_thirdparty`]),
      referred: num(data[`finalised_cases_cases_${key}_referred`]),
      closed: num(data[`finalised_cases_cases_${key}_closed`]),
    }]
  }))
}

export function readActivities(data: Data) {
  return rowNumbers(data.other_activities).map((n) => {
    const at = (field: string) => data[`other_activities_${field}_${n}`]
    const attendance = (who: string) => num(data[`other_activities_overall_attendance_${n}_${who}_attendees`])
    return {
      name: text(at("other_activity_name")),
      types: list(at("other_activity_type")),
      date: text(at("other_activity_date")) || null,
      focusAreaIds: ids(at("other_activity_focus_areas")),
      attendees: attendance("non_lda") + attendance("lda_staff") + attendance("lda_board_member"),
    }
  })
}

export function readChallenges(data: Data) {
  return rowNumbers(data.challenges).map((n) => {
    const resolved = text(data[`challenges_resolved_${n}`]) === "true"
    return {
      title: text(data[`challenges_title_${n}`]),
      description: text(data[`challenges_description_${n}`]),
      resolved,
      progress: text(data[resolved ? `challenges_how_resolved_${n}` : `challenges_updates_${n}`]),
    }
  })
}

export function readSuccesses(data: Data) {
  return rowNumbers(data.successes).map((n) => ({
    title: text(data[`successes_title_${n}`]),
    impactScope: text(data[`successes_impact_scope_${n}`]),
    focusAreaIds: ids(data[`successes_focus_areas_${n}`]),
  }))
}

type Crop = { name?: string; units_planted?: unknown; harvested_kg?: unknown; sold_kg?: unknown }

export function readGardens(data: Data) {
  if (text(data.food_gardening_enabled) !== "true") return { householdGardens: 0, householdText: false, gardens: [] }
  const gardens = rowNumbers(data.community_gardens).map((n) => {
    const support = text(data[`community_gardens_external_support_${n}`])
    const people = parseJson<{ beneficiaries?: { individuals?: unknown; food_provided?: unknown }[] }>(data[`garden_beneficiaries_${n}_beneficiaries`])?.beneficiaries ?? []
    const yields = parseJson<{ existing?: Crop[]; added?: Crop[] }>(data[`garden_yields_${n}`])
    return {
      name: text(data[`community_gardens_garden_name_${n}`]),
      size: text(data[`community_gardens_garden_size_${n}`]),
      externalSupport: support === "yes" ? text(data[`community_gardens_external_support_description_${n}`]) || "Yes" : support === "no" ? "No" : "—",
      individuals: people.reduce((s, p) => s + num(p.individuals), 0),
      foodProvided: people.reduce((s, p) => s + num(p.food_provided), 0),
      paidEmployees: num(data[`garden_beneficiaries_employees_${n}_paid_employees`]),
      crops: [...(yields?.existing ?? []), ...(yields?.added ?? [])]
        .filter((c) => text(c.name))
        .map((c) => ({ name: text(c.name), units: num(c.units_planted), harvested: num(c.harvested_kg), sold: num(c.sold_kg) })),
    }
  }).filter((g) => g.name)
  const household = plainNumber(data.household_gardens_count)
  // Some LDAs wrote a sentence here instead of a number: it is left out, and counted so the page can say so
  return { householdGardens: household ?? 0, householdText: household === null && !!text(data.household_gardens_count), gardens }
}

/** "organisation_and_community" -> "Organisation and community". */
export const humanise = (value: string) => {
  const words = value.replace(/_/g, " ").trim()
  return words ? words[0].toUpperCase() + words.slice(1) : ""
}
