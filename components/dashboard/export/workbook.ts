import type ExcelJSType from "exceljs"
import type { Block, ChartSpec, TabSpec } from "../tabs/spec"

// Writes dashboard tabs to an Excel workbook: a summary sheet, then one sheet
// per tab with its key figures, each chart's data (and a picture of the chart
// when one can be drawn) and every table in full.

export interface ExportSheet {
  name: string
  // What the tab was filtered by, e.g. "Year: 2026; Province: Eastern Cape"
  filters: string
  blocks: TabSpec
}

export interface ChartImage {
  base64: string
  width: number
  height: number
}

type Workbook = InstanceType<typeof ExcelJSType.Workbook>
type Worksheet = ReturnType<Workbook["addWorksheet"]>
type CellValue = string | number | Date | null

const CURRENCY = '"R" #,##0.00'
const DATE = "yyyy-mm-dd"
const HEADER_FILL = { type: "pattern" as const, pattern: "solid" as const, fgColor: { argb: "FFF1F5F9" } }
const ROW_HEIGHT_PX = 20
// Charts sit to the right of their data
const CHART_COLUMN = 4

// Excel sheet names: at most 31 characters, none of []:*?/\ and unique
export function sheetName(name: string, used: Set<string>): string {
  const base = name.replace(/[[\]:*?/\\]/g, "-").slice(0, 31) || "Sheet"
  let candidate = base
  for (let n = 2; used.has(candidate.toLowerCase()); n++) candidate = `${base.slice(0, 31 - String(n).length - 1)} ${n}`
  used.add(candidate.toLowerCase())
  return candidate
}

class SheetWriter {
  row = 1
  widths: number[] = []

  constructor(private sheet: Worksheet) {}

  put(values: CellValue[], style: (cell: ReturnType<Worksheet["getCell"]>, col: number) => void = () => undefined) {
    values.forEach((v, i) => {
      const cell = this.sheet.getCell(this.row, i + 1)
      cell.value = v === null ? null : v
      if (v instanceof Date) cell.numFmt = DATE
      if (typeof v === "string" && v.length > 60) cell.alignment = { wrapText: true, vertical: "top" }
      style(cell, i)
      const length = v instanceof Date ? 10 : v === null ? 0 : String(v).length
      this.widths[i] = Math.max(this.widths[i] ?? 0, Math.min(length, 60))
    })
    this.row++
  }

  heading(text: string, size = 12) {
    const cell = this.sheet.getCell(this.row, 1)
    cell.value = text
    cell.font = { bold: true, size }
    this.row++
  }

  text(text: string, italic = false) {
    const cell = this.sheet.getCell(this.row, 1)
    cell.value = text
    if (italic) cell.font = { italic: true, color: { argb: "FF64748B" } }
    this.row++
  }

  header(labels: string[]) {
    this.put(labels, (cell) => {
      cell.font = { bold: true }
      cell.fill = HEADER_FILL
      cell.border = { bottom: { style: "thin", color: { argb: "FFCBD5E1" } } }
    })
  }

  skip(rows = 1) {
    this.row += rows
  }

  finish() {
    this.widths.forEach((w, i) => {
      this.sheet.getColumn(i + 1).width = Math.max(10, w + 2)
    })
  }
}

function numberCell(value: unknown, format?: "currency" | "percent"): CellValue {
  if (value === null || value === undefined || value === "") return null
  if (value instanceof Date) return isNaN(value.getTime()) ? null : value
  if (typeof value === "number") return format === "percent" ? value / 100 : value
  return String(value)
}

function writeChart(
  workbook: Workbook,
  sheet: Worksheet,
  w: SheetWriter,
  chart: ChartSpec,
  image?: (chart: ChartSpec) => ChartImage | null
) {
  const top = w.row
  w.heading(chart.title)
  if (chart.legend) w.text(chart.legend, true)
  const hasSecond = chart.items.some((i) => i.second !== undefined)
  const labels = chart.valueLabels ?? (hasSecond ? ["Value", "Second value"] : ["Value"])
  w.header(["", ...labels.slice(0, hasSecond ? 2 : 1)])
  if (chart.items.length === 0) w.text("No data available", true)
  for (const item of chart.items) {
    w.put(hasSecond ? [item.label, item.count, item.second ?? null] : [item.label, item.count])
  }
  let end = w.row

  const picture = chart.items.length ? image?.(chart) : null
  if (picture) {
    const id = workbook.addImage({ base64: picture.base64, extension: "png" })
    sheet.addImage(id, { tl: { col: CHART_COLUMN, row: top - 1 }, ext: { width: picture.width, height: picture.height } })
    end = Math.max(end, top + Math.ceil(picture.height / ROW_HEIGHT_PX) + 1)
  }
  w.row = end
  w.skip()
}

function writeBlock(workbook: Workbook, sheet: Worksheet, w: SheetWriter, block: Block, image?: (chart: ChartSpec) => ChartImage | null) {
  switch (block.kind) {
    case "stats":
      w.heading("Key figures")
      w.header(["Figure", "Value", "Detail"])
      for (const s of block.items) {
        w.put([s.title, typeof s.value === "number" ? s.value : String(s.value), s.detail ?? null], (cell, col) => {
          if (col === 1 && s.format === "currency" && typeof s.value === "number") cell.numFmt = CURRENCY
        })
      }
      w.skip()
      return
    case "charts":
      for (const chart of block.items) writeChart(workbook, sheet, w, chart, image)
      return
    case "table": {
      const { title, columns, rows, empty } = block.table
      w.heading(`${title} (${rows.length})`)
      if (rows.length === 0) {
        w.text(empty ?? "No records match the selected filters.", true)
      } else {
        w.header(columns.map((c) => c.label))
        for (const row of rows) {
          w.put(columns.map((c) => numberCell(c.value(row), c.format)), (cell, col) => {
            const format = columns[col].format
            if (typeof cell.value === "number" && format === "currency") cell.numFmt = CURRENCY
            if (typeof cell.value === "number" && format === "percent") cell.numFmt = "0%"
          })
        }
      }
      w.skip()
      return
    }
    case "note":
      w.text(block.plain, true)
      w.skip()
      return
  }
}

export function buildWorkbook(
  ExcelJS: typeof ExcelJSType,
  sheets: ExportSheet[],
  options: { title: string; exportedAt: Date; chartImage?: (chart: ChartSpec) => ChartImage | null }
): Workbook {
  const workbook = new ExcelJS.Workbook()
  workbook.created = options.exportedAt
  const used = new Set<string>()

  const summary = workbook.addWorksheet(sheetName("Summary", used))
  const s = new SheetWriter(summary)
  s.heading(options.title, 16)
  s.text(`Exported ${options.exportedAt.toLocaleString("en-ZA")}`, true)
  s.skip()
  s.header(["Sheet", "Filters"])
  const names = sheets.map((sheet) => sheetName(sheet.name, used))
  sheets.forEach((sheet, i) => s.put([names[i], sheet.filters || "None"]))
  s.finish()

  sheets.forEach((sheet, i) => {
    const ws = workbook.addWorksheet(names[i])
    const w = new SheetWriter(ws)
    w.heading(`${options.title} – ${sheet.name}`, 14)
    w.text(`Filters: ${sheet.filters || "None"}`, true)
    w.skip()
    for (const block of sheet.blocks) writeBlock(workbook, ws, w, block, options.chartImage)
    w.finish()
  })

  return workbook
}
