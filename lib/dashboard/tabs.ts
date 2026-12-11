// Which optional dashboard tabs to show. No database access.
import { ACTIVITY_KEYS } from "./forms-shared"

export const OPTIONAL_TABS = ["fris-dft", "outcomes", "gardens", "visits"] as const
export type OptionalTab = (typeof OPTIONAL_TABS)[number]

/** A tab shows once any LDA has a form of its kind, whatever the filters. `counts` is forms per category key. */
export function availableTabs(counts: Record<string, number>): OptionalTab[] {
  const has = (keys: string[]) => keys.some((k) => (counts[k] ?? 0) > 0)
  const show: Record<OptionalTab, boolean> = {
    "fris-dft": has(ACTIVITY_KEYS),
    outcomes: has(["narrative_report"]),
    gardens: has(["narrative_report"]),
    visits: has(["field_visit_report"]),
  }
  return OPTIONAL_TABS.filter((t) => show[t])
}
