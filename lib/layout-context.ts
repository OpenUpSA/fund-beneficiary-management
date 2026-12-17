import prisma from "@/db"
import { Form, Field } from "@/types/forms"
import { LayoutContext } from "@/lib/custom-layout-data"
import { listQuarterForms } from "@/lib/quarter-forms"

type ReadUser = Parameters<typeof listQuarterForms>[0]

interface FormRecord {
  localDevelopmentAgencyId: number
  // Dates arrive as strings when the form was fetched through the API
  fundingStart: Date | string | null
  fundingEnd: Date | string | null
}

function activitiesField(form: Form | null): Field | undefined {
  return form?.sections?.flatMap((s) => s.fields).find((f) => f.layout === "activities-funded-list")
}

export async function fetchFocusAreas(): Promise<NonNullable<LayoutContext["focusAreas"]>> {
  const areas = await prisma.focusArea.findMany({ orderBy: { label: "asc" } })
  return areas.map(({ id, label, icon }) => ({ id, label, icon }))
}

/**
 * Data the read-only views of a form need beyond its formData: focus area
 * labels, and for an activities-funded-list the approved FRIS/DFT forms in
 * the form's period (as the live form lists them).
 */
export async function buildLayoutContext(
  user: ReadUser,
  form: Form | null,
  record: FormRecord,
  focusAreas?: LayoutContext["focusAreas"],
): Promise<LayoutContext> {
  const ctx: LayoutContext = { focusAreas: focusAreas ?? await fetchFocusAreas() }

  const field = activitiesField(form)
  if (field && record.fundingStart && record.fundingEnd) {
    try {
      const forms = await listQuarterForms(user, record.localDevelopmentAgencyId, record.fundingStart, record.fundingEnd, {
        formCategories: (field.config?.formCategories as string[] | undefined) ?? [],
      })
      // Plain values only: the context is passed on to client components
      ctx.fundedActivities = forms.map(({ id, title, templateName, status, activityDate }) =>
        ({ id, title, templateName, status, activityDate }))
    } catch (error) {
      console.error("Failed to list funded activities:", error)
    }
  } else if (field) {
    ctx.fundedActivities = []
  }
  return ctx
}
