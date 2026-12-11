// Run with: node -r tsx/cjs scripts/tests/dashboard.test.ts
import assert from "node:assert/strict"
import { quarterOf, inPeriods, quarterRanges, selectedQuarters } from "../../lib/dashboard/periods"
import { formDate, type DashboardForm } from "../../lib/dashboard/forms-shared"
import { reportingStats } from "../../lib/dashboard/reporting"
import { reviewStats } from "../../lib/dashboard/review"
import { programmeOfficerStats } from "../../lib/dashboard/programme-officers"
import { availableTabs, narrativeFields } from "../../lib/dashboard/tabs"

const d = (s: string) => new Date(s)

// --- Quarters -------------------------------------------------------------
assert.deepEqual(quarterOf(d("2026-03-31T00:00:00Z")), { year: 2026, quarter: 1 })
// An old date saved as South African midnight (22:00 the evening before) belongs to the next day
assert.deepEqual(quarterOf(d("2026-03-31T22:00:00Z")), { year: 2026, quarter: 2 })
assert.deepEqual(quarterOf("2026-10-01"), { year: 2026, quarter: 4 })
assert.equal(quarterOf(null), null)
assert.equal(quarterOf("not a date"), null)

const all = { years: [], quarters: [] }
assert.equal(inPeriods({ year: 2020, quarter: 1 }, all), true, "no selection means every period")
assert.equal(inPeriods({ year: 2026, quarter: 3 }, { years: [2026], quarters: [] }), true)
assert.equal(inPeriods({ year: 2026, quarter: 3 }, { years: [2026], quarters: [1, 2] }), false)
assert.equal(inPeriods({ year: 2025, quarter: 1 }, { years: [], quarters: [1] }), true, "a quarter alone matches it in any year")
assert.equal(inPeriods(null, { years: [2026], quarters: [] }), false, "a form without a date is left out once a period is chosen")

assert.equal(quarterRanges(all), null)
assert.deepEqual(quarterRanges({ years: [2026], quarters: [3] }), [{ start: d("2026-07-01T00:00:00Z"), end: d("2026-09-30T23:59:59.999Z") }])
assert.deepEqual(selectedQuarters({ years: [2026], quarters: [4, 1] }), [{ year: 2026, quarter: 1 }, { year: 2026, quarter: 4 }])

// --- Test forms ------------------------------------------------------------
let nextId = 1
const form = (o: Partial<DashboardForm>): DashboardForm => ({
  id: nextId++, ldaId: 1, ldaName: "Alpha", province: "eastern-cape", poId: 10, poName: "Naledi",
  categoryKey: "narrative_report", templateName: "Narrative Report", status: "Draft",
  submitted: null, approved: null, dueDate: null, periodStart: d("2026-07-01T00:00:00Z"),
  createdById: null, createdByName: null, formData: {}, ...o,
})

// Which date a form is counted on
assert.deepEqual(formDate(form({ categoryKey: "fris_claim", formData: { activity_date: "2026-02-14" } })), d("2026-02-14T00:00:00Z"))
assert.deepEqual(formDate(form({ categoryKey: "field_visit_report", formData: { date_of_visit: "2026-05-20T22:00:00.000Z" } })), d("2026-05-21T00:00:00Z"))
assert.deepEqual(formDate(form({ categoryKey: "dft_report", formData: {} })), d("2026-07-01T00:00:00Z"), "falls back to the period start")

const provinces = [{ code: "eastern-cape", name: "Eastern Cape" }, { code: "limpopo", name: "Limpopo" }]

// --- Reporting ---------------------------------------------------------------
const reports = [
  // Alpha sent both Q3 reports, one late
  form({ categoryKey: "narrative_report", status: "Approved", submitted: d("2026-10-10T09:00:00Z"), dueDate: d("2026-10-15T00:00:00Z") }),
  form({ categoryKey: "finance_report", templateName: "Finance Report", status: "UnderReview", submitted: d("2026-10-20T09:00:00Z"), dueDate: d("2026-10-15T00:00:00Z") }),
  // Beta sent one of two
  form({ ldaId: 2, ldaName: "Beta", province: "limpopo", poId: null, poName: null, categoryKey: "narrative_report", status: "ChangesRequested", submitted: d("2026-10-15T20:00:00Z"), dueDate: d("2026-10-15T00:00:00Z") }),
  form({ ldaId: 2, ldaName: "Beta", province: "limpopo", poId: null, poName: null, categoryKey: "finance_report", templateName: "Finance Report", status: "Draft" }),
  // Q2 report, outside the chosen quarter
  form({ categoryKey: "narrative_report", status: "Approved", submitted: d("2026-07-01T09:00:00Z"), periodStart: d("2026-04-01T00:00:00Z") }),
]
const q3 = { years: [2026], quarters: [3] }
const r = reportingStats(reports, provinces, q3)
assert.deepEqual(r.ldas, { complete: 1, expected: 2 })
assert.deepEqual(r.onTime, { onTime: 2, submitted: 3 }, "submitted on the due day counts as on time")
assert.equal(r.outstanding, 1)
assert.deepEqual(r.byProvince, [{ label: "Eastern Cape", complete: 1, outstanding: 0 }, { label: "Limpopo", complete: 0, outstanding: 1 }])
assert.deepEqual(r.byQuarter, [{ label: "2026 Q3", approved: 1, awaiting: 1, changes: 1 }])
assert.deepEqual(r.byType, [
  { type: "Narrative Report", expected: 2, submitted: 2, onTime: 2, rate: 100 },
  { type: "Finance Report", expected: 2, submitted: 1, onTime: 0, rate: 0 },
])

// --- Report review ----------------------------------------------------------
const rv = reviewStats(reports, provinces, q3)
assert.deepEqual(rv.counts, { awaiting: 1, approved: 1, changes: 1, rejected: 0 })
assert.deepEqual(rv.awaitingByProvince, [{ label: "Eastern Cape", count: 1 }, { label: "Limpopo", count: 0 }])
assert.deepEqual(rv.queue.map(q => [q.ldaName, q.status]), [["Alpha", "UnderReview"], ["Beta", "ChangesRequested"]])

// --- Programme officers -----------------------------------------------------
const ldas = [
  { id: 1, name: "Alpha", province: "eastern-cape", active: true, poId: 10, poName: "Naledi" },
  { id: 2, name: "Beta", province: "limpopo", active: true, poId: null, poName: null },
  { id: 3, name: "Gamma", province: "limpopo", active: false, poId: 10, poName: "Naledi" },
]
const visits = [
  form({ categoryKey: "field_visit_report", createdById: 10, createdByName: "Naledi", submitted: d("2026-08-02T00:00:00Z"), formData: { date_of_visit: "2026-08-01" } }),
  form({ categoryKey: "field_visit_report", createdById: 20, createdByName: "Super", formData: { date_of_visit: "2026-08-03" } }),
]
const po = programmeOfficerStats(ldas, reports, visits, q3)
assert.deepEqual(po.officers.map(o => [o.name, o.ldas, o.active, o.awaiting, o.reviewed, o.approved, o.visits, o.drafts]), [
  ["Naledi", 2, 1, 1, 1, 1, 1, 0],
  ["Super", 0, 0, 0, 0, 0, 0, 1],
  ["Unassigned", 1, 1, 0, 1, 0, 0, 0],
])

// --- Which optional tabs show ------------------------------------------------
// Fields of Narrative Report templates that have forms
const soarNarrative = narrativeFields({ sections: [
  { fields: [{ name: "casework_enabled", type: "radio" }, { name: "new_cases", type: "group" }] },
  { fields: [{ name: "community_gardens", type: "repeatable" }, { name: "household_gardens_count", type: "text" }] },
  { fields: [{ name: "challenges", type: "repeatable" }, { name: "successes", type: "repeatable" }] },
] })
// ddi-gms: its own narrative form, where "challenges" is a tick-box list, not the SOAR challenge list
const ddiNarrative = narrativeFields({ sections: [
  { fields: [{ name: "activities", type: "repeatable" }, { name: "other_activities_summary", type: "textarea" }] },
  { fields: [{ name: "challenges", type: "multiselect" }, { name: "challenge_narrative", type: "textarea" }] },
] })
assert.deepEqual(availableTabs({ narrative_report: 3, field_visit_report: 0, dft_application: 1 }, soarNarrative), ["fris-dft", "outcomes", "gardens"])
assert.deepEqual(availableTabs({ narrative_report: 47 }, ddiNarrative), [], "a narrative form without case or garden questions shows neither tab")
assert.deepEqual(availableTabs({ narrative_report: 3 }), [], "no narrative fields known means no Cases or Gardens tab")
assert.deepEqual(availableTabs({ narrative_report: 3 }, narrativeFields({ sections: [{ fields: [{ name: "successes", type: "repeatable" }] }] })), ["outcomes"])
assert.deepEqual(availableTabs({ narrative_report: 3 }, narrativeFields({ sections: [{ fields: [{ name: "garden_yields", type: "group" }] }] })), ["gardens"])
assert.deepEqual(availableTabs({ narrative_report: 0 }, soarNarrative), [], "the questions alone are not enough without forms")
assert.deepEqual(availableTabs({}), [])
assert.deepEqual(availableTabs({ fris_application: 2, field_visit_report: 1 }), ["fris-dft", "visits"])

console.log("dashboard: periods, form dates, reporting, review, programme officers and tabs passed")
