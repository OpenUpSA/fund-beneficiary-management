// Which optional dashboard tabs to show. No database access.
import { ACTIVITY_KEYS } from "./forms-shared"

export const OPTIONAL_TABS = ["fris-dft", "outcomes", "gardens", "visits"] as const
export type OptionalTab = (typeof OPTIONAL_TABS)[number]

/** A top-level question of a form template: its name and field type. */
export type TemplateField = { name: string; type: string }

/** Top-level questions of a template (`form` JSON). */
export function narrativeFields(template: unknown): TemplateField[] {
  const sections = (template as { sections?: { fields?: Partial<TemplateField>[] }[] } | null)?.sections ?? []
  return sections
    .flatMap((s) => s.fields ?? [])
    .filter((f): f is TemplateField => typeof f.name === "string" && typeof f.type === "string")
}

// The questions the Cases & Outcomes and Gardens tabs read. Other deployments use their own
// Narrative Report (ddi-gms has a "challenges" tick-box list, not the challenge list read here),
// so a tab only shows when a narrative template with forms asks these questions.
const OUTCOME_FIELDS: TemplateField[] = [
  { name: "new_cases", type: "group" },
  { name: "finalised_cases", type: "group" },
  { name: "challenges", type: "repeatable" },
  { name: "successes", type: "repeatable" },
]
const GARDEN_FIELDS = ["community_gardens", "garden_beneficiaries", "garden_yields", "household_gardens_count"]

/**
 * A tab shows once any LDA has a form of its kind, whatever the filters. `counts` is forms per
 * category key; `narrative` is the questions of the Narrative Report templates that have forms.
 */
export function availableTabs(counts: Record<string, number>, narrative: TemplateField[] = []): OptionalTab[] {
  const has = (keys: string[]) => keys.some((k) => (counts[k] ?? 0) > 0)
  const asks = (wanted: (f: TemplateField) => boolean) => has(["narrative_report"]) && narrative.some(wanted)
  const show: Record<OptionalTab, boolean> = {
    "fris-dft": has(ACTIVITY_KEYS),
    outcomes: asks((f) => OUTCOME_FIELDS.some((o) => o.name === f.name && o.type === f.type)),
    gardens: asks((f) => GARDEN_FIELDS.includes(f.name)),
    visits: has(["field_visit_report"]),
  }
  return OPTIONAL_TABS.filter((t) => show[t])
}
