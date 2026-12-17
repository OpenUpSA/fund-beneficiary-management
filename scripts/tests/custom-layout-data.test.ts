// Run with: node -r tsx/cjs scripts/tests/custom-layout-data.test.ts
// Custom layouts of the narrative report (casework, finalised cases, gardens,
// activities) read back for the form preview and the response exports.
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { layoutView, layoutAnswers } from "../../lib/custom-layout-data"
import { buildResponseRows, buildMatrix, buildJsonExport, splitMultiValue } from "../../lib/form-response-export"
import type { Field, Form } from "../../types/forms"

const template = JSON.parse(readFileSync("form-templates/narrative-report.json", "utf8"))
const form: Form = template.form ?? template
const fieldNamed = (name: string): Field => {
  for (const section of form.sections) {
    const field = section.fields.find((f) => f.name === name)
    if (field) return field
  }
  throw new Error(`No field ${name}`)
}

// Saved the way the live form saves them (key formats as found in real reports)
const formData: Record<string, string> = {
  casework_enabled: "true",
  new_cases_corruption_bribery_client: "2",
  new_cases_corruption_bribery_thirdparty: "1",
  new_cases_status: "complete",
  finalised_cases_cases_corruption_bribery_referred: "1",
  finalised_cases_cases_corruption_bribery_closed: "3",
  finalised_cases_gender_corruption_bribery_female: "4",
  finalised_cases_race_corruption_skip: "true",
  finalised_cases_race_corruption_skip_reason: "Not asked",
  food_gardening_enabled: "true",
  community_gardens: "[1,3]",
  community_gardens_garden_name_1: "Ikhwezi garden",
  community_gardens_garden_name_3: "Second garden",
  garden_beneficiaries_employees_1_paid_employees: "2",
  garden_beneficiaries_gender_1_female: "1",
  garden_beneficiaries_1_beneficiaries: JSON.stringify({
    beneficiaries: [{ name: "Creche", individuals: "31", food_provided: "76" }],
    noBeneficiaries: false,
  }),
  garden_beneficiaries_3_beneficiaries: JSON.stringify({ beneficiaries: [], noBeneficiaries: true, noBeneficiariesReason: "Floods" }),
  garden_yields_1: JSON.stringify({
    existing: [], added: [{ name: "Cabbage", units_planted: "103", harvested_kg: "85", sold_kg: "76" }],
    removed: [{ name: "Maize", reason: "Drought" }],
  }),
  garden_yields_3: JSON.stringify({ existing: [], added: [], removed: [], noYield: true, noYieldReason: "Floods" }),
  other_activities: "[2]",
  other_activities_other_activity_name_2: "Women's month",
  other_activities_other_activity_type_2: "campaign",
  other_activities_overall_attendance_2_non_lda_attendees: "40",
  other_activities_overall_attendance_2_lda_staff_attendees: "5",
  successes: "[1]",
  successes_focus_areas_1: "6,7",
  successes_categories_1: "crime_and_security,other",
}
const ctx = {
  focusAreas: [{ id: 6, label: "Gender" }, { id: 7, label: "Land" }],
  fundedActivities: [{ id: 9, title: "Dialogue", templateName: "FRIS Claim", status: "Approved", activityDate: "2026-08-12T22:00:00.000Z" }],
}

// --- New cases ---
const newCases = layoutView(fieldNamed("new_cases"), formData)!
assert.match(newCases.headline!, /: 3$/, "grand total of new cases")
const corruption = newCases.groups.find((g) => g.heading.toLowerCase().includes("corruption"))!
assert.equal(corruption.badge, "3")
const bribery = corruption.tables[0].rows.find((r) => r.label.toLowerCase().includes("brib"))!
assert.deepEqual(bribery.cells, ["2", "1"])

// --- Finalised cases: demographics for categories with cases; skips carry their reason ---
const finalised = layoutView(fieldNamed("finalised_cases"), formData)!
const fCorruption = finalised.groups.find((g) => g.heading.toLowerCase().includes("corruption"))!
assert.equal(fCorruption.badge, "4")
assert.ok(fCorruption.tables.some((t) => t.title?.startsWith("Gender")), "gender table shown")
assert.ok(!fCorruption.tables.some((t) => t.title?.startsWith("Race")), "skipped race has no table")
assert.match(fCorruption.notes.find((n) => n.label.startsWith("Race"))!.text, /Reason: Not asked/)
const fOther = finalised.groups.find((g) => g.badge === "0")!
assert.equal(fOther.tables.length, 1, "no demographics for a category without cases")

// --- Garden beneficiaries: one group per garden, named from community_gardens ---
const beneficiaries = layoutView(fieldNamed("garden_beneficiaries"), formData)!
assert.deepEqual(beneficiaries.groups.map((g) => [g.key, g.heading]), [["Garden #1", "Ikhwezi garden"], ["Garden #2", "Second garden"]])
const first = beneficiaries.groups[0]
assert.equal(first.tables[0].rows[0].cells[0], "2", "paid employees")
const benTable = first.tables.find((t) => t.title === "Beneficiaries supported")!
assert.deepEqual(benTable.rows, [{ label: "Creche", cells: ["31", "76"] }])
assert.match(beneficiaries.groups[1].notes[0].text, /No beneficiaries\. Reason: Floods/)

// --- Garden yields ---
const yields = layoutView(fieldNamed("garden_yields"), formData)!
assert.deepEqual(yields.groups[0].tables[0].rows, [{ label: "Cabbage", cells: ["103", "85", "76"] }])
assert.deepEqual(yields.groups[0].tables[1].rows, [{ label: "Maize", cells: ["Drought"] }])
assert.match(yields.groups[1].notes[0].text, /No yield this period\. Reason: Floods/)
assert.equal(layoutView(fieldNamed("garden_yields"), {})!.emptyText, "No community gardens added")

// --- Activities funded list needs context; without it there's nothing to show ---
assert.equal(layoutView(fieldNamed("scat_funded_activities"), formData), null)
const activities = layoutView(fieldNamed("scat_funded_activities"), formData, ctx)!
assert.deepEqual(activities.groups[0].tables[0].rows, [{ label: "Dialogue", cells: ["FRIS Event", "2026-08-12", "Approved"] }])

// --- Plain fields have no layout view ---
assert.equal(layoutView(fieldNamed("casework_enabled"), formData), null)

// --- layoutAnswers: stable question names ---
const gardenAnswers = Object.fromEntries(layoutAnswers(fieldNamed("garden_yields"), yields))
assert.equal(gardenAnswers["garden_yields – Garden #1 – Garden name"], "Ikhwezi garden")
assert.equal(gardenAnswers["garden_yields – Garden #1 – Farmed items – #1 – Name"], "Cabbage")

// --- splitMultiValue: comma-separated as saved, or a JSON array ---
assert.deepEqual(splitMultiValue("a,b"), ["a", "b"])
assert.deepEqual(splitMultiValue('["a","b"]'), ["a", "b"])
assert.deepEqual(splitMultiValue(""), [])

// --- CSV (tall): layouts, nested groups in repeatables, labels for multiselects ---
const rows = buildResponseRows(form, formData, ctx)
const answer = (q: RegExp) => rows.find((r) => q.test(r[1]))?.[2]
assert.equal(answer(/^New cases opened – .*Corruption.* – .*[Bb]ribery.* – Opened \(by client\)$/), "2")
assert.equal(answer(/Cases finalised – .*Corruption.* – Race of clients$/), "We did not gather detailed race information for this category. Reason: Not asked")
assert.equal(answer(/Garden #1 – Beneficiaries supported – #1 – Individuals$/), "31")
assert.equal(answer(/^Activities funded by SCAT funds – #1 – Name$/), "Dialogue")
assert.equal(answer(/^Other activities #1 – .* – Non-LDA attendees$/), "40", "group inside a repeatable")
assert.equal(answer(/^Successes #1 – .*[Ff]ocus/), "Gender, Land", "focus areas by label")
assert.equal(answer(/^Successes #1 – .*[Cc]ategor/), "Crime and security, Other", "comma-separated multiselect labels")
assert.ok(!rows.some((r) => r[1].endsWith("_status") || r[1] === ""), "hidden status markers left out")
assert.ok(!rows.some((r) => /attendance_heading|Attendance$/.test(r[1]) && r[2] === ""), "headings aren't questions")

// --- CSV (matrix): columns cover every response's gardens, blanks where missing ---
const other = { ...formData, community_gardens: "[1]" }
const matrix = buildMatrix(form, [other, formData], [ctx, ctx])
const col = matrix.header.indexOf("garden_yields – Garden #2 – Garden name")
assert.ok(col >= 0, "second garden column from the second response")
assert.deepEqual(matrix.rows.map((r) => r[col]), ["", "Second garden"])
assert.ok(matrix.rows.every((r) => r.length === matrix.header.length), "a cell per column")
// Two fields share the label "Awareness, advocacy, or policy influence": each keeps its own columns
const twin = { ...formData, awareness_advocacy_case_studies: "[1]", awareness_advocacy_case_studies_title_1: "A",
  focus_area_advocacy_case_studies: "[1]", focus_area_advocacy_case_studies_title_1: "B" }
const twinRow = buildMatrix(form, [twin]).rows[0]
assert.ok(twinRow.includes("A") && twinRow.includes("B"), "same-label fields don't overwrite each other")
assert.ok(matrix.header.some((h) => h.startsWith("LDA level change #1 – ")), "empty repeatables keep their first-entry columns")

// --- JSON ---
const json = buildJsonExport(form, { id: 1, name: "Narrative" }, [
  { ldaFormId: 1, ldaId: 1, ldaName: "LDA", status: "Draft", submitted: null, formData, context: ctx },
])
const questions = json.sections.flatMap((s) => s.questions)
const newCasesQ = questions.find((q) => q.name === "new_cases")!
assert.equal((newCasesQ.responses[0].value as Record<string, string>)[
  Object.keys(newCasesQ.responses[0].value as object).find((k) => /Corruption.*brib.*client/i.test(k))!], "2")
const otherQ = questions.find((q) => q.name === "other_activities")!
const entry = (otherQ.responses[0].value as Array<Record<string, unknown>>)[0]
assert.equal(Object.values(entry).find((v) => typeof v === "object" && v && "Non-LDA attendees" in v)
  && (Object.values(entry).find((v) => typeof v === "object" && v && "Non-LDA attendees" in v) as Record<string, string>)["Non-LDA attendees"], "40")

console.log("custom-layout-data: casework, finalised cases, gardens, activities, and their CSV/JSON export passed")
