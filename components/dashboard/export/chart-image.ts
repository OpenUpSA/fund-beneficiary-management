import type { ChartSpec } from "../tabs/spec"
import type { ChartImage } from "./workbook"

// Draws a dashboard bar chart as a PNG, in the dashboard's colours, for the
// Excel export. Browser only (uses a canvas); returns null where there isn't one.

const WIDTH = 560
const ROW = 24
const TOP = 44
const LABEL_WIDTH = 210
const VALUE_WIDTH = 90
const SCALE = 2
const MAX_ITEMS = 30

function fit(ctx: CanvasRenderingContext2D, text: string, width: number): string {
  if (ctx.measureText(text).width <= width) return text
  let t = text
  while (t.length > 1 && ctx.measureText(`${t}…`).width > width) t = t.slice(0, -1)
  return `${t}…`
}

export function drawChart(chart: ChartSpec): ChartImage | null {
  if (typeof document === "undefined") return null
  const items = chart.items.slice(0, MAX_ITEMS)
  const height = TOP + items.length * ROW + 16
  const canvas = document.createElement("canvas")
  canvas.width = WIDTH * SCALE
  canvas.height = height * SCALE
  const ctx = canvas.getContext("2d")
  if (!ctx) return null
  ctx.scale(SCALE, SCALE)

  ctx.fillStyle = "#ffffff"
  ctx.fillRect(0, 0, WIDTH, height)
  ctx.strokeStyle = "#e2e8f0"
  ctx.strokeRect(0.5, 0.5, WIDTH - 1, height - 1)

  ctx.fillStyle = "#0f172a"
  ctx.font = "600 14px system-ui, -apple-system, Segoe UI, sans-serif"
  ctx.textBaseline = "middle"
  ctx.fillText(fit(ctx, chart.title, WIDTH - 32), 16, 22)

  const max = Math.max(...items.map((i) => i.count + (i.second ?? 0)), 1)
  const barLeft = 16 + LABEL_WIDTH
  const barWidth = WIDTH - barLeft - VALUE_WIDTH - 16

  items.forEach((item, index) => {
    const y = TOP + index * ROW + ROW / 2
    ctx.font = "13px system-ui, -apple-system, Segoe UI, sans-serif"
    ctx.fillStyle = "#1f2937"
    ctx.textAlign = "left"
    ctx.fillText(fit(ctx, item.label, LABEL_WIDTH - 12), 16, y)

    ctx.fillStyle = "#f1f5f9"
    ctx.fillRect(barLeft, y - 6, barWidth, 12)
    const first = (item.count / max) * barWidth
    ctx.fillStyle = "#5a779f"
    ctx.fillRect(barLeft, y - 6, first, 12)
    if (item.second !== undefined) {
      ctx.fillStyle = "#b5c2d1"
      ctx.fillRect(barLeft + first, y - 6, (item.second / max) * barWidth, 12)
    }

    ctx.font = "600 13px system-ui, -apple-system, Segoe UI, sans-serif"
    ctx.fillStyle = "#111827"
    ctx.textAlign = "right"
    const value = item.second === undefined
      ? item.count.toLocaleString("en-ZA")
      : `${item.count.toLocaleString("en-ZA")} / ${item.second.toLocaleString("en-ZA")}`
    ctx.fillText(value, WIDTH - 16, y)
  })

  const base64 = canvas.toDataURL("image/png")
  return { base64, width: WIDTH, height }
}
