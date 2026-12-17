import prisma from "@/db"
import { canReadForm } from "@/lib/permissions"
import { normalizeToUtcDay } from "@/lib/form-period-dates"
import { frisClaimKey } from "@/lib/fris-category"

export interface QuarterForm {
  id: number
  title: string
  templateName: string
  templateType: string
  formCategory: string | null
  status: string
  activityDate: string | null
  fundingStart: Date | null
  fundingEnd: Date | null
  amount: unknown
}

interface Options {
  templateNames?: string[]
  formCategories?: string[]
}

type ReadUser = Parameters<typeof canReadForm>[0]

/**
 * An LDA's approved forms whose formData.activity_date falls in [start, end]
 * (by day), limited to templates the user may read. Lists the activities a
 * narrative report covers (the activities-funded-list layout).
 */
export async function listQuarterForms(
  user: ReadUser,
  ldaId: number,
  start: Date | string,
  end: Date | string,
  { templateNames = [], formCategories = [] }: Options = {},
): Promise<QuarterForm[]> {
  if (formCategories.includes("fris_claim")) {
    const frisKey = await frisClaimKey()
    formCategories = formCategories.map((key) => (key === "fris_claim" ? frisKey : key))
  }

  const startDate = normalizeToUtcDay(new Date(start)).date
  const endDate = normalizeToUtcDay(new Date(end)).date

  const approvedStatus = await prisma.formStatus.findFirst({ where: { label: "Approved" } })
  if (!approvedStatus) throw new Error("Approved status not found")

  const whereClause: {
    localDevelopmentAgencyId: number
    formStatusId: number
    formTemplate?: { name?: { in: string[] }; category?: { key: { in: string[] } } }
  } = {
    localDevelopmentAgencyId: ldaId,
    formStatusId: approvedStatus.id,
  }

  if (templateNames.length > 0 || formCategories.length > 0) {
    whereClause.formTemplate = {}
    if (templateNames.length > 0) whereClause.formTemplate.name = { in: templateNames }
    if (formCategories.length > 0) whereClause.formTemplate.category = { key: { in: formCategories } }
  }

  const forms = await prisma.localDevelopmentAgencyForm.findMany({
    where: whereClause,
    include: {
      formTemplate: {
        select: {
          id: true,
          name: true,
          templateType: true,
          category: { select: { key: true } },
          readRoles: true,
        },
      },
      formStatus: true,
    },
    orderBy: { createdAt: "desc" },
  })

  return forms
    .filter((form) => {
      if (!canReadForm(user, form.formTemplate.readRoles)) return false
      const formData = form.formData as Record<string, unknown> | null
      if (!formData?.activity_date) return false
      // Compare days: dates are often saved as local midnight (22:00 UTC the evening before)
      const activityDate = normalizeToUtcDay(new Date(formData.activity_date as string)).date
      return activityDate >= startDate && activityDate <= endDate
    })
    .map((form) => {
      const formData = form.formData as Record<string, unknown> | null
      return {
        id: form.id,
        title: form.title,
        templateName: form.formTemplate.name,
        templateType: form.formTemplate.templateType,
        formCategory: form.formTemplate.category?.key ?? null,
        status: form.formStatus.label,
        activityDate: (formData?.activity_date as string | undefined) || null,
        fundingStart: form.fundingStart,
        fundingEnd: form.fundingEnd,
        amount: form.amount,
      }
    })
}
