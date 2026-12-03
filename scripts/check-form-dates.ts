/**
 * Read-only health check of form and report dates. Changes nothing; lists what
 * looks wrong so it can be fixed by hand (or by a one-off script).
 *
 *   yarn check-form-dates                      # print the issues
 *   yarn check-form-dates --csv issues.csv     # also save them as a CSV to share (one row per issue)
 *
 * Applications (primary forms, e.g. Grant Funding Application):
 *   - end date before start date
 *   - a very short period (under 28 days, e.g. 2026-07-15 – 2026-07-15)
 *   - overlapping another application of the same kind for the same LDA
 * All forms:
 *   - a year in the title outside the form's dates ("… (2027)" dated 2026)
 *   - dates not at UTC midnight (fix with `yarn normalize-period-dates`)
 * Forms under an application and reports:
 *   - end date before start date
 *   - reports covering less than a week (e.g. 2026-06-18 – 2026-06-18)
 *   - not under any application (no application of the LDA covers its start date)
 *   - start date outside the application it's grouped under
 * Planned reports (not created yet):
 *   - a period outside the dates of the form they're planned for
 */
import { writeFileSync } from "fs"
import prisma from "../db"
import { normalizeToUtcDay } from "../lib/form-period-dates"

const day = (date: Date) => date.toISOString().slice(0, 10)
const DAY_MS = 24 * 60 * 60 * 1000
const SHORT_PERIOD_DAYS = 28
const SHORT_REPORT_DAYS = 7
const INACTIVE_PRIMARY_STATUSES = ["Rejected"]

const csvIndex = process.argv.indexOf("--csv")
const csvPath = csvIndex === -1 ? null : process.argv[csvIndex + 1]
if (csvIndex !== -1 && (!csvPath || csvPath.startsWith("--"))) {
  console.error("Give a file name after --csv, e.g. --csv issues.csv")
  process.exit(1)
}

type Issue<F> = { form: F; detail?: string }
type Section<F> = { title: string; hint?: string; issues: Issue<F>[] }

const csvCell = (value: string | number) => {
  const text = String(value)
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

async function main() {
  const forms = await prisma.localDevelopmentAgencyForm.findMany({
    select: {
      id: true,
      title: true,
      fundingStart: true,
      fundingEnd: true,
      primaryFormId: true,
      linkedFormId: true,
      localDevelopmentAgencyId: true,
      localDevelopmentAgency: { select: { name: true } },
      formStatus: { select: { label: true } },
      formTemplate: { select: { formCategoryId: true, category: { select: { role: true } } } },
    },
    orderBy: [{ localDevelopmentAgencyId: "asc" }, { fundingStart: "asc" }, { id: "asc" }],
  })
  const byId = new Map(forms.map((f) => [f.id, f]))
  type Form = (typeof forms)[number]
  const isPrimary = (f: Form) => f.formTemplate.category?.role === "PRIMARY"
  const days = (f: { fundingStart: Date; fundingEnd: Date }) =>
    Math.round((f.fundingEnd.getTime() - f.fundingStart.getTime()) / DAY_MS) + 1
  const dates = (f: { fundingStart: Date; fundingEnd: Date }) => `${day(f.fundingStart)} – ${day(f.fundingEnd)}`
  const describe = (f: Form) =>
    `#${f.id} ${f.localDevelopmentAgency.name.trim()} · "${f.title}" [${f.formStatus.label}] ${dates(f)}`

  const primaries = forms.filter(isPrimary)
  const others = forms.filter((f) => !isPrimary(f))
  const activePrimaries = primaries.filter((p) => !INACTIVE_PRIMARY_STATUSES.includes(p.formStatus.label))

  const sections: Section<Form>[] = []
  const only = (list: Form[]) => list.map((form) => ({ form }))

  sections.push({
    title: "Applications ending before they start",
    issues: only(primaries.filter((f) => f.fundingEnd < f.fundingStart)),
  })

  sections.push({
    title: `Applications shorter than ${SHORT_PERIOD_DAYS} days`,
    hint: "Usually a mistyped end date. Forms dated after it can't be grouped under it.",
    issues: primaries
      .filter((f) => f.fundingEnd >= f.fundingStart && days(f) < SHORT_PERIOD_DAYS)
      .map((form) => ({ form, detail: `${days(form)} day(s)` })),
  })

  const overlaps: Issue<Form>[] = []
  activePrimaries.forEach((a, i) => {
    for (const b of activePrimaries.slice(i + 1)) {
      if (a.localDevelopmentAgencyId !== b.localDevelopmentAgencyId) continue
      if (a.formTemplate.formCategoryId !== b.formTemplate.formCategoryId) continue
      if (a.fundingStart <= b.fundingEnd && b.fundingStart <= a.fundingEnd) {
        overlaps.push({ form: a, detail: `overlaps #${b.id} "${b.title}" [${b.formStatus.label}] ${dates(b)}` })
      }
    }
  })
  sections.push({
    title: "Overlapping applications of the same kind (same LDA)",
    hint: "A form in the overlap goes under the application that started last.",
    issues: overlaps,
  })

  sections.push({
    title: "Year in the title outside the form's dates",
    issues: only(forms
      .filter((f) => {
        const years = [...f.title.matchAll(/\b(20\d{2})\b/g)].map((m) => Number(m[1]))
        if (years.length === 0) return false
        const first = f.fundingStart.getUTCFullYear()
        const last = Math.max(first, f.fundingEnd.getUTCFullYear())
        return !years.some((y) => y >= first && y <= last)
      })),
  })

  sections.push({
    title: "Forms and reports ending before they start",
    issues: only(others.filter((f) => f.fundingEnd < f.fundingStart)),
  })

  sections.push({
    title: `Reports covering less than ${SHORT_REPORT_DAYS} days`,
    hint: "Usually created with only one date filled in. The period decides which quarter a report counts for.",
    issues: others
      .filter((f) => f.formTemplate.category?.role === "REPORT" && f.fundingEnd >= f.fundingStart && days(f) < SHORT_REPORT_DAYS)
      .map((form) => ({ form, detail: `${days(form)} day(s)` })),
  })

  const ungrouped = others.filter((f) => f.primaryFormId === null)
  sections.push({
    title: "Forms and reports not under any application",
    hint: "No application of the LDA covers the start date (or the form's kind isn't attached to one). The LDA's applications are listed.",
    issues: ungrouped.map((f) => {
      const ldaPrimaries = primaries.filter((p) => p.localDevelopmentAgencyId === f.localDevelopmentAgencyId)
      const list = ldaPrimaries.length === 0 ? "none" : ldaPrimaries.map((p) => `#${p.id} ${dates(p)} ${p.formStatus.label}`).join("; ")
      return { form: f, detail: `applications: ${list}` }
    }),
  })

  sections.push({
    title: "Forms starting outside the application they're grouped under",
    hint: "Reports linked to a form follow that form, so they're left out. Run `yarn link-primary-forms` to regroup.",
    issues: others
      .filter((f) => f.primaryFormId !== null && f.linkedFormId === null)
      .flatMap((f) => {
        const p = byId.get(f.primaryFormId!)
        // Compare days, the same way grouping does
        const [start, from, to] = [f.fundingStart, p?.fundingStart, p?.fundingEnd].map((x) => x && normalizeToUtcDay(x).date)
        if (!p || !start || !from || !to || (start >= from && start <= to)) return []
        return [{ form: f, detail: `under #${p.id} "${p.title}" ${dates(p)}` }]
      }),
  })

  const notMidnight = forms.filter((f) =>
    [f.fundingStart, f.fundingEnd].some((d) => d.getUTCHours() + d.getUTCMinutes() + d.getUTCSeconds() + d.getUTCMilliseconds() > 0))
  sections.push({
    title: "Dates not at UTC midnight",
    hint: "Fix with `yarn normalize-period-dates`.",
    issues: notMidnight.map((form) => ({ form, detail: `${form.fundingStart.toISOString()} – ${form.fundingEnd.toISOString()}` })),
  })

  const planned = await prisma.plannedReport.findMany({
    where: { status: { in: ["PLANNED", "SKIPPED"] } },
    select: { id: true, label: true, status: true, periodStart: true, periodEnd: true, parentFormId: true },
    orderBy: [{ parentFormId: "asc" }, { periodStart: "asc" }],
  })
  sections.push({
    title: "Planned reports outside their form's dates",
    hint: "Usually edited by hand before the form's dates changed. Fix them in the form's Reports dialog (⋮ → Reports).",
    issues: planned.flatMap((r) => {
      const parent = byId.get(r.parentFormId)
      if (!parent) return []
      if (r.periodStart >= parent.fundingStart && r.periodEnd <= parent.fundingEnd && r.periodStart <= r.periodEnd) return []
      return [{ form: parent, detail: `planned ${r.label} (${r.status}) ${day(r.periodStart)} – ${day(r.periodEnd)}` }]
    }),
  })

  let total = 0
  for (const s of sections) {
    total += s.issues.length
    console.log(`\n${s.issues.length === 0 ? "✓" : "✗"} ${s.title}: ${s.issues.length}`)
    if (s.issues.length === 0) continue
    if (s.hint) console.log(`  ${s.hint}`)
    s.issues.forEach(({ form, detail }) => console.log(`  ${describe(form)}${detail ? `\n      ${detail}` : ""}`))
  }
  console.log(`\n${forms.length} form(s) and ${planned.length} planned report(s) checked; ${total} issue(s).`)

  if (csvPath) {
    const header = ["Check", "Form ID", "LDA", "Title", "Status", "Start", "End", "Days", "Details", "What to do"]
    const rows = sections.flatMap((s) => s.issues.map(({ form, detail }) => [
      s.title, form.id, form.localDevelopmentAgency.name.trim(), form.title, form.formStatus.label,
      day(form.fundingStart), day(form.fundingEnd), days(form), detail ?? "", s.hint ?? "",
    ]))
    // A byte-order mark so Excel reads the names (e.g. "’") as UTF-8
    writeFileSync(csvPath, "\uFEFF" + [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n")
    console.log(`Saved ${rows.length} row(s) to ${csvPath}`)
  }
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
