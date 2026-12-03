/**
 * Group existing forms under their primary forms (primaryFormId).
 *
 * New forms are grouped automatically when they're created or their dates
 * change, and changing a category's role or parent, or a template's category,
 * regroups everything. Run this after setting up categories on an existing
 * database, or after editing form dates directly in the database. The rules
 * are in lib/primary-form.ts (planRegroup).
 *
 *   yarn link-primary-forms            # dry run, prints every move
 *   yarn link-primary-forms --commit   # apply in one transaction
 *
 * Reports made by hand (not created from a plan) go under the primary form their
 * report category is attached to, by date. With --commit, each one is then
 * matched to the planned report of its kind and period, so the daily job won't
 * create a second one (lib/report-rules.ts, adoptReports).
 *
 * Also lists LDAs with overlapping primary forms of the same category. The app
 * blocks new overlaps, but older data may have them; a form in the overlap goes
 * under the primary that started most recently. Fix those dates by hand.
 */
import prisma from "../db"
import { applyRegroup, planRegroup } from "../lib/primary-form"
import { adoptReports } from "../lib/report-rules"

const commit = process.argv.includes("--commit")
const day = (date: Date) => date.toISOString().slice(0, 10)

async function reportOverlaps() {
  const primaries = await prisma.localDevelopmentAgencyForm.findMany({
    where: { formTemplate: { category: { role: "PRIMARY" } }, formStatus: { label: { not: "Rejected" } } },
    select: {
      id: true,
      title: true,
      fundingStart: true,
      fundingEnd: true,
      localDevelopmentAgency: { select: { name: true } },
      formTemplate: { select: { formCategoryId: true } },
    },
    orderBy: [{ localDevelopmentAgencyId: "asc" }, { fundingStart: "asc" }],
  })
  const overlaps: string[] = []
  primaries.forEach((a, i) => {
    for (const b of primaries.slice(i + 1)) {
      if (a.localDevelopmentAgency.name !== b.localDevelopmentAgency.name) continue
      if (a.formTemplate.formCategoryId !== b.formTemplate.formCategoryId) continue
      if (a.fundingStart <= b.fundingEnd && b.fundingStart <= a.fundingEnd) {
        overlaps.push(
          `${a.localDevelopmentAgency.name}: #${a.id} "${a.title}" (${day(a.fundingStart)} – ${day(a.fundingEnd)}) ` +
          `overlaps #${b.id} "${b.title}" (${day(b.fundingStart)} – ${day(b.fundingEnd)})`
        )
      }
    }
  })
  if (overlaps.length > 0) {
    console.log(`\n${overlaps.length} overlapping primary form pair(s) — fix their dates:`)
    overlaps.forEach((line) => console.log(`  ${line}`))
  }
}

async function main() {
  const changes = await planRegroup()
  console.log(`${changes.length} form(s) to regroup`)
  for (const c of changes) {
    console.log(`#${c.id} "${c.title}": ${c.from ?? "ungrouped"} -> ${c.to ?? "ungrouped"}`)
  }

  await reportOverlaps()

  if (!commit) {
    console.log("\nDry run. Re-run with --commit to apply.")
    return
  }
  await applyRegroup(changes)
  console.log(`\nApplied ${changes.length} update(s).`)

  // Reports made by hand now under a primary take the place of its matching planned reports
  const primaries = await prisma.localDevelopmentAgencyForm.findMany({
    where: { formTemplate: { category: { role: "PRIMARY" } } },
    select: { id: true, title: true },
  })
  let matched = 0
  for (const primary of primaries) {
    const count = await adoptReports(primary.id)
    if (count > 0) console.log(`  #${primary.id} "${primary.title}": ${count} report(s) made by hand matched to planned reports`)
    matched += count
  }
  console.log(`Matched ${matched} report(s) made by hand to planned reports.`)
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => prisma.$disconnect())
