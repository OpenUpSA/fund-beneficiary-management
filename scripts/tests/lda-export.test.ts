// Run with: node -r tsx/cjs scripts/tests/lda-export.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"
import ts from "typescript"

function loadModule(path: string, dependencies: Record<string, unknown>): Record<string, unknown> {
  const exports = {}
  const code = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
  runInNewContext(code, {
    exports,
    require: (name: string) => {
      assert.ok(name in dependencies, `Unexpected dependency: ${name}`)
      return dependencies[name]
    },
  })
  return exports
}

const toCSV = (rows: string[][]) => rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(",")).join("\n")
const mod = loadModule("lib/lda-export.ts", { "@/lib/form-response-export": { toCSV } }) as {
  ldaExportColumns: (ctx: unknown) => { id: string; label: string; group: string; default?: boolean }[]
  ldaExportColumnMeta: (ctx: unknown) => Record<string, unknown>[]
  buildLdaRows: (ldas: unknown[], columns: string[], ctx: unknown) => string[][]
  buildLdaCsv: (ldas: unknown[], columns: string[], ctx: unknown) => string
}

const ctx = {
  provinces: [{ code: "eastern-cape", name: "Eastern Cape", districts: [{ code: "amathole", name: "Amathole" }] }],
  formStatuses: [{ id: 1, label: "Draft" }, { id: 2, label: "Approved" }, { id: 3, label: "Paused" }],
  now: new Date("2026-12-17T00:00:00Z"),
}

const form = (role: string, statusId: number, extra: Record<string, unknown> = {}) => ({
  title: `${role} form`,
  formStatusId: statusId,
  formStatus: { label: statusId === 2 ? "Approved" : "Draft" },
  submitted: null,
  approved: null,
  dueDate: null,
  createdAt: new Date("2026-01-01"),
  formTemplate: { category: { role } },
  ...extra,
})

const lda = {
  id: 7,
  name: "Ikhwezi LDA",
  about: "Community work",
  organisationStatus: "active",
  registrationStatus: "registered_npo",
  registrationCode: "123-456 NPO",
  registrationDate: new Date("2020-03-04T00:00:00Z"),
  createdAt: new Date("2024-01-01T00:00:00Z"),
  updatedAt: new Date("2026-06-01T00:00:00Z"),
  developmentStage: { label: "Emerging" },
  fundingStatus: null,
  programmeOfficer: { name: "Vuyo", email: "po@example.org" },
  focusAreas: [{ label: "Food security" }, { label: "Youth development" }],
  organisationDetail: {
    contactNumber: "082 000 0000", email: "info@example.org", website: "",
    physicalStreet: "1 Main Rd", physicalComplexName: "", physicalComplexNumber: "", physicalCity: "Adelaide",
    physicalPostalCode: "5760", physicalProvince: "eastern-cape", physicalDistrict: "amathole",
    postalStreet: "PO Box 1", postalComplexName: "", postalComplexNumber: "", postalCity: "Adelaide",
    postalProvince: "eastern-cape", postalDistrict: "unknown-district", postalCode: "5760",
    useDifferentPostalAddress: true, latitude: -32.7, longitude: 26.3, mapAddress: "",
  },
  operations: { vision: "A fair community", mission: "" },
  fundLocalDevelopmentAgencies: [
    { fundingStatus: "Active", amountType: "USE_DEFAULT", amount: null, fundingStart: new Date("2026-01-01"), fundingEnd: new Date("2026-12-31"), fund: { name: "Core Fund", defaultAmount: "120000" } },
    { fundingStatus: "Paused", amountType: "AD_HOC", amount: "5000.5", fundingStart: new Date("2026-02-01"), fundingEnd: new Date("2026-03-01"), fund: { name: "Climate Fund", defaultAmount: "1" } },
  ],
  contacts: [{ name: "Jane Doe", position: "Chair", contactNumber: "083", email: "" }],
  staffMembers: [
    { firstName: "A", lastName: "One", gender: "Female", position: "Coordinator", isCommittee: false },
    { firstName: "B", lastName: "Two", gender: "Male", position: null, isCommittee: false },
    { firstName: "C", lastName: "Three", gender: "Female", position: "Treasurer", isCommittee: true },
  ],
  members: [
    { user: { name: "Lerato", email: "l@example.org", approved: true } },
    { user: { name: "Sipho", email: "s@example.org", approved: false } },
  ],
  LocalDevelopmentAgencyForm: [
    form("PRIMARY", 2, { title: "Grant Application – 2025", createdAt: new Date("2025-01-01"), submitted: new Date("2025-01-10T00:00:00Z") }),
    form("PRIMARY", 1, { title: "Grant Application – 2026", createdAt: new Date("2026-01-01") }),
    form("SECONDARY", 2),
    form("REPORT", 2, { submitted: new Date("2026-04-20T00:00:00Z") }),
    form("REPORT", 1, { dueDate: new Date("2026-10-31T00:00:00Z") }),
    form("REPORT", 1, { dueDate: new Date("2027-01-31T00:00:00Z") }),
    // Paused: not expected, so neither overdue nor next due
    { ...form("REPORT", 3, { dueDate: new Date("2026-05-31T00:00:00Z") }), formStatus: { label: "Paused" } },
  ],
  _count: { documents: 3, media: 0 },
}

const allIds = mod.ldaExportColumns(ctx).map((c) => c.id)
assert.equal(new Set(allIds).size, allIds.length, "column ids are unique")
assert.ok(allIds.includes("formsStatus:2") && allIds.includes("reportsStatus:1"), "a count column per status")

const meta = mod.ldaExportColumnMeta(ctx)
assert.ok(meta.every((c) => typeof c.value === "undefined"), "metadata carries no functions")

const [header, row] = mod.buildLdaRows([lda], allIds, ctx)
const cell = (label: string) => {
  const i = header.indexOf(label)
  assert.ok(i >= 0, `missing column ${label}`)
  return row[i]
}

assert.equal(cell("Name"), "Ikhwezi LDA")
assert.equal(cell("Status"), "Active")
assert.equal(cell("Registration status"), "Registered NPO")
assert.equal(cell("Registration date"), "2020-03-04")
assert.equal(cell("Focus areas"), "Food security; Youth development")
assert.equal(cell("Funding status"), "")
// Same short label in two groups gets the group in the header
assert.equal(cell("Physical address – Province"), "Eastern Cape")
assert.equal(cell("Physical address – District"), "Amathole")
assert.equal(cell("Postal address – District"), "unknown-district", "unknown codes are kept")
assert.equal(cell("Different postal address"), "Yes")
assert.equal(cell("Latitude"), "-32.7")
assert.equal(cell("Vision"), "A fair community")

assert.equal(cell("Funds"), "Core Fund; Climate Fund")
assert.equal(cell("Number of active funds"), "1")
assert.equal(cell("Total funding amount"), "125000.50", "default amount, or the ad hoc one")
assert.equal(cell("Fund details"), "Core Fund (Active, 120000.00, 2026-01-01 to 2026-12-31); Climate Fund (Paused, 5000.50, 2026-02-01 to 2026-03-01)")

assert.equal(cell("Contact people"), "Jane Doe (Chair, 083)")
assert.equal(cell("Staff"), "2")
assert.equal(cell("Staff – female"), "1")
assert.equal(cell("Committee – female"), "1")
assert.equal(cell("Staff members"), "A One (Coordinator, Female); B Two (Male)")
assert.equal(cell("Users"), "Lerato (l@example.org); Sipho (s@example.org, not approved)")

assert.equal(cell("Forms – total"), "7")
assert.equal(cell("Applications – total"), "2")
assert.equal(cell("Reports – total"), "4")
assert.equal(cell("Reports – Paused"), "1")
assert.equal(cell("Forms – Approved"), "3")
assert.equal(cell("Reports – Draft"), "2")
assert.equal(cell("Latest application"), "Grant Application – 2026 (Draft)")
assert.equal(cell("Latest application submitted"), "2025-01-10")
assert.equal(cell("Last report submitted"), "2026-04-20")
assert.equal(cell("Reports overdue"), "1")
assert.equal(cell("Next report due"), "2027-01-31")
assert.equal(cell("Documents"), "3")

// Only the chosen columns, in catalogue order, whatever order they were sent in
const [shortHeader] = mod.buildLdaRows([lda], ["email", "name", "nope"], ctx)
assert.equal(shortHeader.join("|"), "Name|Email")

// An LDA with no related data still exports
const empty = {
  ...lda, developmentStage: null, programmeOfficer: null, focusAreas: [], operations: null, fundLocalDevelopmentAgencies: [],
  contacts: [], staffMembers: [], members: [], LocalDevelopmentAgencyForm: [], registrationDate: null,
}
const [, emptyRow] = mod.buildLdaRows([empty], allIds, ctx)
assert.equal(emptyRow.length, allIds.length)
assert.equal(emptyRow[allIds.indexOf("vision")], "")
assert.equal(emptyRow[allIds.indexOf("fundAmountTotal")], "")

const csv = mod.buildLdaCsv([lda], ["name", "contacts"], ctx)
assert.equal(csv, '"Name","Contact people"\n"Ikhwezi LDA","Jane Doe (Chair, 083)"')

console.log("lda-export: columns, values, counts and CSV passed")
