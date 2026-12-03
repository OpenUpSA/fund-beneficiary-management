import prisma from "@/db"
import { normalizeToUtcDay } from "@/lib/form-period-dates"

// Grouping forms under a primary form (e.g. an LDA's Grant Funding Application
// for a year). Where a form sits comes from its template's *category*, never a
// template version, so next year's template needs no re-wiring: a form of a
// SECONDARY category goes under the LDA's primary form of the parent category
// whose funding period contains the form's start date. A report goes under the
// form it was created for; a report made by hand (no such form) goes, by its
// start date, under the primary form its report category is attached to
// (directly, or through a secondary category under it).

// A rejected primary doesn't hold a period: the LDA can apply again for it
const INACTIVE_PRIMARY_STATUSES = ["Rejected"]

const CATEGORY = { select: { id: true, role: true, parentCategoryId: true } } as const

type CategoryInfo = { id: number; role: string; parentCategoryId: number | null } | null
const isPrimary = (category: CategoryInfo) => category?.role === "PRIMARY"

const primaryFormsWhere = (ldaId: number, categoryId: number | number[]) => ({
  localDevelopmentAgencyId: ldaId,
  formTemplate: {
    formCategoryId: Array.isArray(categoryId) ? { in: categoryId } : categoryId,
    category: { role: "PRIMARY" as const },
  },
  formStatus: { label: { notIn: INACTIVE_PRIMARY_STATUSES } },
})

type Period = { fundingStart: Date; fundingEnd: Date }
const DAY_MS = 24 * 60 * 60 * 1000
/** Whether a day falls in a form's period. Compares days, so older dates saved with a time still count for the day they meant. */
const covers = (period: Period, date: Date) => {
  const day = normalizeToUtcDay(date).date
  return normalizeToUtcDay(period.fundingStart).date <= day && day <= normalizeToUtcDay(period.fundingEnd).date
}
/** A date that far either side is still worth checking with `covers` */
const around = (date: Date) => ({ before: new Date(date.getTime() - 2 * DAY_MS), after: new Date(date.getTime() + 2 * DAY_MS) })

type ParentCategory = { id: number; role: string; parentCategoryId: number | null }
/** The primary category a report attached to this category belongs under. */
const primaryCategoryOf = (parent: ParentCategory) =>
  parent.role === "PRIMARY" ? parent.id : parent.role === "SECONDARY" ? parent.parentCategoryId : null

/** Every report link, with where it's attached (a small table). */
const reportLinks = () =>
  prisma.reportRule.findMany({ select: { reportCategoryId: true, parentCategory: CATEGORY } })

/** The primary categories a report category is attached to, directly or through a secondary category. */
function primaryCategoriesOf(reportCategoryId: number, links: Awaited<ReturnType<typeof reportLinks>>): number[] {
  const ids = links
    .filter((l) => l.reportCategoryId === reportCategoryId)
    .map((l) => primaryCategoryOf(l.parentCategory))
    .filter((id): id is number => id !== null)
  return [...new Set(ids)]
}

/** The LDA's primary form of the category (or one of the categories) whose funding period contains `date`. */
export async function findPrimaryForm(ldaId: number, categoryId: number | number[], date: Date): Promise<number | null> {
  if (Array.isArray(categoryId) && categoryId.length === 0) return null
  const { before, after } = around(date)
  const primaries = await prisma.localDevelopmentAgencyForm.findMany({
    where: { ...primaryFormsWhere(ldaId, categoryId), fundingStart: { lte: after }, fundingEnd: { gte: before } },
    select: { id: true, fundingStart: true, fundingEnd: true },
  })
  // The one that started last, if they overlap
  return primaries
    .sort((a, b) => b.fundingStart.getTime() - a.fundingStart.getTime())
    .find((p) => covers(p, date))?.id ?? null
}

/**
 * Set a form's primary form. A linked form (e.g. DFT Report) follows its parent;
 * a form of a SECONDARY category is matched by its parent category and its start
 * date; a report made by hand by the primary categories its report category is
 * attached to and its start date. Returns the primary form id, if any.
 */
export async function assignPrimaryForm(formId: number): Promise<number | null> {
  const form = await prisma.localDevelopmentAgencyForm.findUnique({
    where: { id: formId },
    select: {
      localDevelopmentAgencyId: true,
      fundingStart: true,
      primaryFormId: true,
      formTemplate: { select: { category: CATEGORY } },
      linkedForm: { select: { id: true, primaryFormId: true, formTemplate: { select: { category: CATEGORY } } } },
    },
  })
  if (!form) return null

  let primaryFormId: number | null = null
  const category = form.formTemplate.category
  if (isPrimary(category)) {
    primaryFormId = null
  } else if (form.linkedForm) {
    primaryFormId = isPrimary(form.linkedForm.formTemplate.category) ? form.linkedForm.id : form.linkedForm.primaryFormId
  } else if (category?.role === "SECONDARY" && category.parentCategoryId) {
    primaryFormId = await findPrimaryForm(form.localDevelopmentAgencyId, category.parentCategoryId, form.fundingStart)
  } else if (category?.role === "REPORT") {
    const primaryCategories = primaryCategoriesOf(category.id, await reportLinks())
    primaryFormId = await findPrimaryForm(form.localDevelopmentAgencyId, primaryCategories, form.fundingStart)
  }

  if (primaryFormId !== form.primaryFormId) {
    await prisma.localDevelopmentAgencyForm.update({ where: { id: formId }, data: { primaryFormId } })
    // Its linked forms (e.g. the DFT Report of a DFT Application) move with it
    await prisma.localDevelopmentAgencyForm.updateMany({ where: { linkedFormId: formId }, data: { primaryFormId } })
  }
  return primaryFormId
}

/**
 * After a primary form is created or its dates change: re-check the forms
 * grouped under it, then attach the LDA's ungrouped forms that fall in its period.
 */
export async function attachSecondaryForms(primaryFormId: number): Promise<void> {
  const primary = await prisma.localDevelopmentAgencyForm.findUnique({
    where: { id: primaryFormId },
    select: {
      localDevelopmentAgencyId: true,
      fundingStart: true,
      fundingEnd: true,
      formTemplate: { select: { category: CATEGORY } },
    },
  })
  const category = primary?.formTemplate.category
  if (!primary || !category || !isPrimary(category)) return

  // Forms that may have fallen outside a changed period move elsewhere (or nowhere)
  const grouped = await prisma.localDevelopmentAgencyForm.findMany({
    where: { primaryFormId, linkedFormId: null },
    select: { id: true },
  })
  for (const { id } of grouped) await assignPrimaryForm(id)

  const ungroupedInPeriod = {
    localDevelopmentAgencyId: primary.localDevelopmentAgencyId,
    primaryFormId: null,
    linkedFormId: null,
    fundingStart: { gte: around(primary.fundingStart).before, lte: around(primary.fundingEnd).after },
  }
  const secondaries = await prisma.localDevelopmentAgencyForm.findMany({
    where: { ...ungroupedInPeriod, formTemplate: { category: { role: "SECONDARY", parentCategoryId: category.id } } },
    select: { id: true, fundingStart: true },
  })
  // Reports made by hand whose kind is attached under this primary's category
  const links = await reportLinks()
  const reportCategoryIds = [...new Set(links.filter((l) => primaryCategoryOf(l.parentCategory) === category.id).map((l) => l.reportCategoryId))]
  const reports = reportCategoryIds.length === 0 ? [] : await prisma.localDevelopmentAgencyForm.findMany({
    where: { ...ungroupedInPeriod, formTemplate: { formCategoryId: { in: reportCategoryIds } } },
    select: { id: true, fundingStart: true },
  })
  const attachedIds = [...secondaries, ...reports].filter((f) => covers(primary, f.fundingStart)).map((f) => f.id)
  if (attachedIds.length > 0) {
    await prisma.localDevelopmentAgencyForm.updateMany({ where: { id: { in: attachedIds } }, data: { primaryFormId } })
  }

  // Linked forms (reports of the primary or of the forms just attached) follow their parent
  await prisma.localDevelopmentAgencyForm.updateMany({
    where: { linkedFormId: { in: [primaryFormId, ...attachedIds] }, primaryFormId: null },
    data: { primaryFormId },
  })
}

/** Group a form after it is created or its dates change: as a primary or as a secondary. */
export async function placeForm(formId: number): Promise<void> {
  const form = await prisma.localDevelopmentAgencyForm.findUnique({
    where: { id: formId },
    select: { formTemplate: { select: { category: CATEGORY } } },
  })
  if (!form) return
  if (isPrimary(form.formTemplate.category)) await attachSecondaryForms(formId)
  else await assignPrimaryForm(formId)
}

export interface RegroupChange {
  id: number
  title: string
  from: number | null
  to: number | null
}

/**
 * Work out where every form belongs, from scratch — used when categories or a
 * template's category change, and by the backfill script. Returns only the forms that would move.
 */
export async function planRegroup(): Promise<RegroupChange[]> {
  const forms = await prisma.localDevelopmentAgencyForm.findMany({
    select: {
      id: true,
      title: true,
      localDevelopmentAgencyId: true,
      fundingStart: true,
      fundingEnd: true,
      primaryFormId: true,
      linkedFormId: true,
      formStatus: { select: { label: true } },
      formTemplate: { select: { category: CATEGORY } },
    },
  })
  type Row = (typeof forms)[number]
  const byId = new Map(forms.map((f) => [f.id, f]))
  const links = await reportLinks()
  const primaries = forms
    .filter((f) => isPrimary(f.formTemplate.category) && !INACTIVE_PRIMARY_STATUSES.includes(f.formStatus.label))
    .sort((a, b) => b.fundingStart.getTime() - a.fundingStart.getTime())

  const targets = new Map<number, number | null>()
  const resolve = (form: Row, depth = 0): number | null => {
    const known = targets.get(form.id)
    if (known !== undefined) return known
    let target: number | null = null
    const parent = form.linkedFormId ? byId.get(form.linkedFormId) : undefined
    const category = form.formTemplate.category
    if (isPrimary(category)) {
      target = null
    } else if (parent && depth < 10) {
      target = isPrimary(parent.formTemplate.category) ? parent.id : resolve(parent, depth + 1)
    } else if ((category?.role === "SECONDARY" && category.parentCategoryId) || category?.role === "REPORT") {
      // A secondary under its parent category's primary; a report made by hand under the primary its kind is attached to
      const primaryCategories = category.role === "REPORT" ? primaryCategoriesOf(category.id, links) : [category.parentCategoryId!]
      const primary = primaries.find((p) =>
        p.localDevelopmentAgencyId === form.localDevelopmentAgencyId &&
        p.formTemplate.category !== null && primaryCategories.includes(p.formTemplate.category.id) &&
        covers(p, form.fundingStart)
      )
      target = primary?.id ?? null
    }
    targets.set(form.id, target)
    return target
  }

  return forms
    .map((f) => ({ id: f.id, title: f.title, from: f.primaryFormId, to: resolve(f) }))
    .filter((change) => change.from !== change.to)
}

/** Save the moves from `planRegroup`. */
export async function applyRegroup(changes: RegroupChange[]): Promise<void> {
  await prisma.$transaction(
    changes.map(({ id, to }) => prisma.localDevelopmentAgencyForm.update({ where: { id }, data: { primaryFormId: to } }))
  )
}

/** Error when another primary form of the same category overlaps the given period for this LDA. */
export async function primaryOverlapError(
  ldaId: number,
  categoryId: number,
  start: Date,
  end: Date,
  excludeFormId?: number,
): Promise<string | undefined> {
  const clash = await prisma.localDevelopmentAgencyForm.findFirst({
    where: {
      ...primaryFormsWhere(ldaId, categoryId),
      ...(excludeFormId && { id: { not: excludeFormId } }),
      fundingStart: { lte: end },
      fundingEnd: { gte: start },
    },
    select: { title: true },
  })
  if (clash) return `"${clash.title}" already covers these dates. Primary forms of the same kind can't overlap.`
}
