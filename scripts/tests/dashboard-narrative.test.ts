// Run with: node -r tsx/cjs scripts/tests/dashboard-narrative.test.ts
import assert from "node:assert/strict"
import type { DashboardForm } from "../../lib/dashboard/forms-shared"
import { caseTypesFromTemplate, readActivities, readCases, readChallenges, readGardens, readSuccesses } from "../../lib/dashboard/narrative-data"
import { outcomesStats } from "../../lib/dashboard/outcomes"
import { gardensStats } from "../../lib/dashboard/gardens"
import { visitsStats } from "../../lib/dashboard/visits"
import { frisDftStats } from "../../lib/dashboard/fris-dft"

const d = (s: string) => new Date(s)
let nextId = 1
const form = (o: Partial<DashboardForm>): DashboardForm => ({
  id: nextId++, ldaId: 1, ldaName: "Alpha", province: "eastern-cape", poId: null, poName: null,
  categoryKey: "narrative_report", templateName: "Narrative Report", status: "UnderReview",
  submitted: d("2026-10-05T10:00:00Z"), approved: null, dueDate: null, periodStart: d("2026-07-01T00:00:00Z"),
  createdById: null, createdByName: null, formData: {}, ...o,
})
const provinces = [{ code: "eastern-cape", name: "Eastern Cape", shortCode: "EC" }, { code: "limpopo", name: "Limpopo", shortCode: "LP" }]
const focus = new Map([[8, "Youth"], [9, "Food security"], [10, "Gender"]])
const q3 = { years: [2026], quarters: [3] }

// Case types come from the template's new_cases field
const template = { sections: [{ fields: [{ name: "new_cases", config: { categories: [
  { name: "gender", label: "Gender cases", caseTypes: [{ name: "gbv", label: "Gender based violence" }, { name: "ipv", label: "Intimate partner violence" }] },
  { name: "labour", label: "Labour cases", caseTypes: [{ name: "wages", label: "Unpaid wages" }] },
] } }] }] }
const types = caseTypesFromTemplate(template)
assert.deepEqual(types.map((t) => t.id), ["gender.gbv", "gender.ipv", "labour.wages"])
assert.equal(types[0].label, "Gender based violence")
assert.deepEqual(caseTypesFromTemplate(null), [])

// --- Reading one Narrative Report ------------------------------------------------
const narrative = {
  casework_enabled: "true",
  new_cases_gender_gbv_client: "3", new_cases_gender_gbv_thirdparty: "2", new_cases_labour_wages_client: "",
  finalised_cases_cases_gender_gbv_referred: "1", finalised_cases_cases_gender_gbv_closed: "4",
  other_activities: "[1,2]",
  other_activities_other_activity_name_1: "Youth workshop", other_activities_other_activity_type_1: "fundraiser,workshop",
  other_activities_other_activity_date_1: "2026-08-02T22:00:00.000Z", other_activities_other_activity_focus_areas_1: "8,10",
  other_activities_overall_attendance_1_non_lda_attendees: "24", other_activities_overall_attendance_1_lda_staff_attendees: "1", other_activities_overall_attendance_1_lda_board_member_attendees: "",
  other_activities_other_activity_name_2: "March", other_activities_other_activity_type_2: "march", other_activities_other_activity_focus_areas_2: "10",
  other_activities_other_activity_name_3: "Deleted row, not in the list",
  challenges: "[1,2]",
  challenges_title_1: "Water", challenges_description_1: "No water", challenges_resolved_1: "true", challenges_how_resolved_1: "Pump fixed",
  challenges_title_2: "Funding", challenges_description_2: "Short", challenges_resolved_2: "false", challenges_updates_2: "Still waiting",
  successes: "[2]", successes_title_2: "Grants approved", successes_impact_scope_2: "organisation_and_community", successes_focus_areas_2: "9",
  food_gardening_enabled: "true", household_gardens_count: "007",
  community_gardens: "[1,2]",
  community_gardens_garden_name_1: "Hope Garden ", community_gardens_garden_size_1: "1 ha", community_gardens_external_support_1: "yes", community_gardens_external_support_description_1: "Seeds",
  community_gardens_garden_name_2: "School Garden",
  garden_beneficiaries_1_beneficiaries: JSON.stringify({ beneficiaries: [{ name: "Pre-school", individuals: "25", food_provided: "9" }, { name: "Kitchen", individuals: "50", food_provided: "18" }] }),
  garden_beneficiaries_employees_1_paid_employees: "2",
  garden_yields_1: JSON.stringify({ existing: [{ name: "Spinach", units_planted: "10", harvested_kg: "5", sold_kg: "1" }], added: [{ name: "Beetroot", units_planted: "500", harvested_kg: "300", sold_kg: "100" }], removed: [] }),
  garden_yields_2: JSON.stringify({ existing: [], added: [], removed: [], noYield: true }),
}
assert.deepEqual(readCases(narrative, types).get("gender.gbv"), { new: 5, referred: 1, closed: 4 })
assert.deepEqual(readCases(narrative, types).get("labour.wages"), { new: 0, referred: 0, closed: 0 })
assert.deepEqual(readCases({ ...narrative, casework_enabled: "false" }, types).get("gender.gbv"), { new: 0, referred: 0, closed: 0 }, "no casework means no cases")

const activities = readActivities(narrative)
assert.equal(activities.length, 2, "only rows in the list count")
assert.deepEqual(activities[0], { name: "Youth workshop", types: ["fundraiser", "workshop"], date: "2026-08-02T22:00:00.000Z", focusAreaIds: [8, 10], attendees: 25 })

assert.deepEqual(readChallenges(narrative), [
  { title: "Water", description: "No water", resolved: true, progress: "Pump fixed" },
  { title: "Funding", description: "Short", resolved: false, progress: "Still waiting" },
])
assert.deepEqual(readSuccesses(narrative), [{ title: "Grants approved", impactScope: "organisation_and_community", focusAreaIds: [9] }])

const gardens = readGardens(narrative)
assert.equal(gardens.householdGardens, 7)
assert.deepEqual(gardens.gardens[0], {
  name: "Hope Garden", size: "1 ha", externalSupport: "Seeds", individuals: 75, foodProvided: 27, paidEmployees: 2,
  crops: [{ name: "Spinach", units: 10, harvested: 5, sold: 1 }, { name: "Beetroot", units: 500, harvested: 300, sold: 100 }],
})
assert.deepEqual(gardens.gardens[1].crops, [])
assert.equal(readGardens({ ...narrative, food_gardening_enabled: "false" }).gardens.length, 0)
// A sentence in the household gardens box is not counted as a number
assert.deepEqual(
  [readGardens({ ...narrative, household_gardens_count: "15 new household gardens, seedlings" }).householdGardens, readGardens({ ...narrative, household_gardens_count: "15 new household gardens, seedlings" }).householdText],
  [0, true],
)
assert.equal(readGardens(narrative).householdText, false)

// --- Cases & Outcomes tab ---------------------------------------------------------
const later = form({ ldaId: 2, ldaName: "Beta", province: "limpopo", periodStart: d("2026-07-01T00:00:00Z"), formData: { casework_enabled: "true", new_cases_labour_wages_thirdparty: "4" } })
const draft = form({ submitted: null, formData: narrative })
const q2 = form({ periodStart: d("2026-04-01T00:00:00Z"), formData: narrative })
const main = form({ formData: narrative })
const o = outcomesStats([main, later, draft, q2], types, focus, q3, [])
assert.deepEqual(o.totals, { newCases: 9, finalised: 5, challenges: 2, successes: 1 })
assert.deepEqual(o.newCasesByQuarter, [{ label: "2026 Q3", short: "Q3", count: 9 }])
assert.deepEqual(o.activitiesByFocus, [{ label: "Gender", count: 2 }, { label: "Youth", count: 1 }])
assert.deepEqual(o.cases, [
  { id: "gender.gbv", label: "Gender based violence", category: "Gender cases", new: 5, referred: 1, closed: 4 },
  { id: "labour.wages", label: "Unpaid wages", category: "Labour cases", new: 4, referred: 0, closed: 0 },
])
assert.equal(o.challenges[0].status, "Resolved: Pump fixed")
assert.equal(o.challenges[1].status, "Ongoing: Still waiting")
assert.deepEqual(o.successes[0], { formId: main.id, ldaId: 1, ldaName: "Alpha", title: "Grants approved", impact: "Organisation and community", focusAreas: "Food security" })
// The case type filter narrows the counts
assert.equal(outcomesStats([main, later], types, focus, q3, ["labour.wages"]).totals.newCases, 4)

// --- Gardens tab -----------------------------------------------------------------
const older = form({ periodStart: d("2026-04-01T00:00:00Z"), formData: { ...narrative, garden_beneficiaries_employees_1_paid_employees: "9" } })
const g = gardensStats([older, main], provinces, { years: [2026], quarters: [] })
assert.equal(g.totals.gardens, 2, "the same garden in two reports counts once")
assert.equal(g.totals.householdGardens, 14)
assert.equal(g.totals.householdText, 0)
assert.equal(gardensStats([form({ formData: { ...narrative, household_gardens_count: "ten" } })], provinces, q3).totals.householdText, 1)
assert.equal(g.totals.harvested, 610)
assert.equal(g.totals.sold, 202)
assert.equal(g.totals.foodProvided, 54)
assert.equal(g.totals.individuals, 75, "people use each garden's latest report")
assert.equal(g.totals.paidEmployees, 2, "employees use each garden's latest report")
assert.deepEqual(g.byProvince, [{ label: "Eastern Cape", short: "EC", count: 2 }, { label: "Limpopo", short: "LP", count: 0 }])
assert.deepEqual(g.crops[0], { name: "Beetroot", units: 1000, harvested: 600, sold: 200 })
assert.deepEqual(g.harvestByQuarter.map((q) => [q.label, q.count]), [["2026 Q1", 0], ["2026 Q2", 305], ["2026 Q3", 305], ["2026 Q4", 0]])
assert.equal(g.gardens.find((x) => x.name === "Hope Garden")?.latest, "2026 Q3")

// --- Visits & Activities tab -------------------------------------------------------
const visit = form({ categoryKey: "field_visit_report", createdByName: "Naledi", formData: { date_of_visit: "2026-08-10", venue: "Hall" } })
const unsent = form({ categoryKey: "field_visit_report", submitted: null, formData: { date_of_visit: "2026-08-11" } })
const dft = form({ categoryKey: "dft_report", ldaId: 2, ldaName: "Beta", province: "limpopo", templateName: "DFT Report", formData: {
  activity_name: "Board training", activity_type: "organisational_capacity_building", activity_date: "2026-09-14T22:00:00.000Z",
  overall_attendance_non_lda_attendees: "45", overall_attendance_lda_staff_attendees: "1", overall_attendance_lda_board_member_attendees: "4",
} })
const v = visitsStats([visit, unsent], [main], [dft], provinces, q3)
assert.deepEqual(v.totals, { visits: 1, sessions: 2, attendees: 75 })
assert.deepEqual(v.visitsByProvince.map((p) => p.count), [1, 0])
assert.deepEqual(v.sessionsByProvince.map((p) => p.count), [1, 1])
assert.deepEqual(v.sessions.map((s) => [s.name, s.type, s.attendees, s.source]), [
  ["Youth workshop", "Fundraiser, Workshop", 25, "Narrative Report"],
  ["Board training", "Organisational capacity building", 50, "DFT Report"],
])

// --- FRIS & DFT tab ------------------------------------------------------------------
const fris = [
  form({ categoryKey: "fris_application", templateName: "FRIS Claim Form", status: "Approved", formData: { activity_date: "2026-08-01" } }),
  form({ categoryKey: "fris_application", templateName: "FRIS Claim Form", status: "Draft", submitted: null, formData: { activity_date: "2026-08-01" } }),
  form({ categoryKey: "dft_application", templateName: "DFT Application", status: "ChangesRequested", formData: { activity_date: "2026-02-01" } }),
]
const f = frisDftStats(fris, q3)
assert.deepEqual(f.kinds.map((k) => [k.label, k.submitted, k.total]), [["FRIS claims", 1, 2], ["DFT applications", 0, 0], ["DFT reports", 0, 0]])
assert.deepEqual(f.kinds[0].byStatus.filter((s) => s.count).map((s) => [s.label, s.count]), [["Draft", 1], ["Approved", 1]])

console.log("dashboard-narrative: case types, narrative answers, outcomes, gardens, visits and FRIS/DFT passed")
