// Run with: node -r tsx/cjs scripts/tests/dashboard-export.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"
import ts from "typescript"
import ExcelJS from "exceljs"

function loadModule(path: string): Record<string, unknown> {
  const exports = {}
  const code = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
  runInNewContext(code, { exports, Math, String, Set, Date, isNaN, require: () => ({}) })
  return exports
}

const { buildWorkbook, sheetName } = loadModule("components/dashboard/export/workbook.ts") as {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  buildWorkbook: (...args: any[]) => InstanceType<typeof ExcelJS.Workbook>
  sheetName: (name: string, used: Set<string>) => string
}

const used = new Set<string>()
assert.equal(sheetName("FRIS & DFT", used), "FRIS & DFT")
assert.equal(sheetName("Cases/Outcomes: [all]", used), "Cases-Outcomes- -all-")
assert.equal(sheetName("fris & dft", used), "fris & dft 2", "names are unique, ignoring case")
assert.equal(sheetName("A very long tab name that goes past the limit", used).length, 31)

const rows = [
  { name: "Ikhwezi", amount: 1500.5, rate: 75, added: new Date("2026-03-01T00:00:00Z"), note: null },
  { name: "Siyakhula", amount: 0, rate: 100, added: null, note: "x".repeat(80) },
]

const blocks = [
  { kind: "stats", items: [
    { title: "Active LDAs", value: 40, detail: "54 in scope" },
    { title: "Total funded", value: 12345.67, format: "currency" },
    { title: "Reports on time", value: "3 of 4" },
  ] },
  { kind: "charts", items: [
    { title: "By province", items: [{ label: "Eastern Cape", count: 12 }, { label: "Gauteng", count: 3 }], valueLabels: ["LDAs"] },
    { title: "Progress", legend: "Done / outstanding", items: [{ label: "Q1", count: 2, second: 1 }], valueLabels: ["Done", "Outstanding"] },
    { title: "Empty", items: [] },
  ] },
  { kind: "table", table: {
    title: "Funds", rows, rowKey: (r: { name: string }) => r.name,
    columns: [
      { key: "name", label: "Name", value: (r: typeof rows[0]) => r.name },
      { key: "amount", label: "Amount", value: (r: typeof rows[0]) => r.amount, format: "currency" },
      { key: "rate", label: "Rate", value: (r: typeof rows[0]) => r.rate, format: "percent" },
      { key: "added", label: "Added", value: (r: typeof rows[0]) => r.added },
      { key: "note", label: "Note", value: (r: typeof rows[0]) => r.note },
    ],
  } },
  { kind: "table", table: { title: "Nothing", rows: [], rowKey: () => 1, columns: [] } },
  { kind: "note", text: "A note", plain: "A note" },
]

let images = 0
const workbook = buildWorkbook(ExcelJS, [
  { name: "LDAs", filters: "Year: 2026", blocks },
  { name: "Funds", filters: "", blocks: [] },
], {
  title: "Dashboard",
  exportedAt: new Date("2026-12-17T10:00:00Z"),
  chartImage: () => {
    images++
    // A 1x1 PNG
    return { base64: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", width: 560, height: 100 }
  },
})

async function main() {
  const buffer = await workbook.xlsx.writeBuffer()
  const back = new ExcelJS.Workbook()
  await back.xlsx.load(buffer as ArrayBuffer)

  assert.equal(back.worksheets.map((w) => w.name).join("|"), "Summary|LDAs|Funds")
  assert.equal(images, 2, "a picture for each chart with data")

  const summary = back.getWorksheet("Summary")!
  const summaryText = (summary.getSheetValues() as unknown[][]).flat().filter(Boolean).map(String)
  assert.ok(summaryText.includes("LDAs") && summaryText.includes("Year: 2026") && summaryText.includes("None"))

  const sheet = back.getWorksheet("LDAs")!
  const find = (text: string) => {
    let found: ExcelJS.Cell | undefined
    sheet.eachRow((row) => row.eachCell((cell) => { if (!found && cell.value === text) found = cell }))
    assert.ok(found, `missing "${text}"`)
    return found!
  }
  const right = (cell: ExcelJS.Cell, n = 1) => sheet.getCell(Number(cell.row), Number(cell.col) + n)
  const below = (cell: ExcelJS.Cell, n = 1) => sheet.getCell(Number(cell.row) + n, Number(cell.col))

  assert.equal(sheet.getCell("A1").value, "Dashboard – LDAs")
  assert.equal(sheet.getCell("A2").value, "Filters: Year: 2026")

  const funded = right(find("Total funded"))
  assert.equal(funded.value, 12345.67)
  assert.equal(funded.numFmt, '"R" #,##0.00')
  assert.equal(right(find("Reports on time")).value, "3 of 4")
  assert.equal(right(find("Active LDAs"), 2).value, "54 in scope")

  // Chart data with its own column names
  assert.equal(right(below(find("By province"))).value, "LDAs")
  assert.equal(right(find("Eastern Cape")).value, 12)
  assert.equal(right(below(find("Progress"), 2), 2).value, "Outstanding")
  assert.equal(right(find("Q1"), 2).value, 1)
  find("Done / outstanding")
  assert.equal(below(find("Empty"), 2).value, "No data available")

  // Tables: typed cells
  assert.equal(below(find("Funds (2)")).value, "Name")
  const ikhwezi = find("Ikhwezi")
  assert.equal(right(ikhwezi).value, 1500.5)
  assert.equal(right(ikhwezi).numFmt, '"R" #,##0.00')
  assert.equal(right(ikhwezi, 2).value, 0.75)
  assert.equal(right(ikhwezi, 2).numFmt, "0%")
  assert.ok(right(ikhwezi, 3).value instanceof Date)
  assert.equal(right(ikhwezi, 4).value, null)
  assert.equal(right(find("Siyakhula"), 3).value, null)
  assert.ok(right(find("Siyakhula"), 4).alignment?.wrapText, "long text wraps")
  assert.equal(below(find("Nothing (0)")).value, "No records match the selected filters.")
  find("A note")

  // Charts don't overlap what follows them
  const pictures = sheet.getImages()
  assert.equal(pictures.length, 2)
  const firstChartBottom = Number(pictures[0].range.tl.nativeRow) + Math.ceil(100 / 20)
  assert.ok(Number(find("Progress").row) - 1 > firstChartBottom, "next chart starts below the picture")

  console.log("dashboard-export: sheet names, figures, charts, tables and pictures passed")
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
