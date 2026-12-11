/**
 * One-off fix: forms with "2027" in the title whose dates are in 2026 (the 2027
 * Grant Funding Applications were created with the 2026 dates by mistake) move
 * forward one year, keeping their length: 2026-01-01 – 2026-09-30 becomes
 * 2027-01-01 – 2027-09-30.
 *
 * With --commit it then repairs everything that followed from the wrong dates:
 *   1. regroups all forms (the 2026 forms that landed under a 2027 application
 *      move to the 2026 grant; reports made by hand go under their grant)
 *   2. re-plans the moved forms' reports for their new dates
 *   3. matches reports made by hand to planned reports (no duplicates from the daily job)
 *   4. refreshes automatic titles
 *
 * Safe to run again if it stops halfway: each step only does what's left.
 *
 *   yarn fix-2027-grant-dates            # dry run: lists what it would change
 *   yarn fix-2027-grant-dates --commit   # apply
 */
import prisma from "../db"
import { applyRegroup, planRegroup, primaryOverlapError } from "../lib/primary-form"
import { adoptReports, recalculateReports } from "../lib/report-rules"
import { refreshTitles } from "../lib/form-title"

const commit = process.argv.includes("--commit")
const day = (date: Date) => date.toISOString().slice(0, 10)
const nextYear = (date: Date) => {
  const moved = new Date(date)
  moved.setUTCFullYear(date.getUTCFullYear() + 1)
  return moved
}
const START_2027 = new Date(Date.UTC(2027, 0, 1))

async function main() {
  const forms = await prisma.localDevelopmentAgencyForm.findMany({
    where: { title: { contains: "2027" }, fundingEnd: { lt: START_2027 } },
    select: {
      id: true,
      title: true,
      fundingStart: true,
      fundingEnd: true,
      localDevelopmentAgencyId: true,
      localDevelopmentAgency: { select: { name: true } },
      formStatus: { select: { label: true } },
      formTemplate: { select: { formCategoryId: true, category: { select: { role: true } } } },
      _count: { select: { secondaryForms: true } },
    },
    orderBy: [{ localDevelopmentAgency: { name: "asc" } }, { id: "asc" }],
  })

  // Forms a previous run already moved: if it stopped halfway, the steps after the move still have to finish
  const alreadyMoved = await prisma.localDevelopmentAgencyForm.findMany({
    where: { title: { contains: "2027" }, fundingStart: { gte: START_2027 }, formTemplate: { category: { role: "PRIMARY" } } },
    select: { id: true },
  })

  console.log(`${forms.length} form(s) with "2027" in the title and dates in 2026:`)
  const clashes: string[] = []
  for (const f of forms) {
    const start = nextYear(f.fundingStart)
    const end = nextYear(f.fundingEnd)
    console.log(
      `  #${f.id} ${f.localDevelopmentAgency.name} "${f.title}" [${f.formStatus.label}]: ` +
      `${day(f.fundingStart)} – ${day(f.fundingEnd)} → ${day(start)} – ${day(end)}` +
      (f._count.secondaryForms > 0 ? ` (${f._count.secondaryForms} form(s) under it to re-check)` : "")
    )
    if (f.formTemplate.category?.role === "PRIMARY" && f.formTemplate.formCategoryId) {
      const clash = await primaryOverlapError(f.localDevelopmentAgencyId, f.formTemplate.formCategoryId, start, end, f.id)
      if (clash) clashes.push(`#${f.id} ${f.localDevelopmentAgency.name}: ${clash}`)
    }
  }
  if (clashes.length > 0) {
    console.log(`\n${clashes.length} form(s) would overlap another primary form after the move — fix these by hand first:`)
    clashes.forEach((line) => console.log(`  ${line}`))
    process.exitCode = 1
    return
  }

  if (!commit) {
    console.log("\nDry run. Re-run with --commit to apply.")
    return
  }

  await prisma.$transaction(forms.map((f) =>
    prisma.localDevelopmentAgencyForm.update({
      where: { id: f.id },
      data: { fundingStart: nextYear(f.fundingStart), fundingEnd: nextYear(f.fundingEnd) },
    })
  ))
  console.log(`\nMoved the dates of ${forms.length} form(s).`)

  const moves = await planRegroup()
  await applyRegroup(moves)
  console.log(`Regrouped ${moves.length} form(s):`)
  moves.forEach((m) => console.log(`  #${m.id} "${m.title}": ${m.from ?? "ungrouped"} → ${m.to ?? "ungrouped"}`))

  let added = 0
  for (const f of [...forms, ...alreadyMoved]) added += (await recalculateReports(f.id)).added
  console.log(`Planned ${added} report(s) for the 2027 forms.`)

  const primaries = await prisma.localDevelopmentAgencyForm.findMany({
    where: { formTemplate: { category: { role: "PRIMARY" } } },
    select: { id: true },
  })
  let matched = 0
  for (const p of primaries) matched += await adoptReports(p.id)
  console.log(`Matched ${matched} report(s) made by hand to planned reports.`)

  // Every grant and the forms under it, so a second run also fixes titles the first didn't get to
  const retitled = await refreshTitles([...new Set([...primaries.map((p) => p.id), ...moves.map((m) => m.id)])])
  console.log(`Updated ${retitled} automatic title(s).`)
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
