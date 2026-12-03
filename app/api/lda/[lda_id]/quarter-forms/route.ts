import { NextRequest, NextResponse } from "next/server"
import prisma from "@/db"
import { getServerSession } from "next-auth"
import { NEXT_AUTH_OPTIONS } from "@/lib/auth"
import { canReadForm } from "@/lib/permissions"
import { normalizeToUtcDay } from "@/lib/form-period-dates"
import { frisClaimKey } from "@/lib/fris-category"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET(
  req: NextRequest,
  { params }: { params: { lda_id: string } }
) {
  try {
    const session = await getServerSession(NEXT_AUTH_OPTIONS)
    if (!session?.user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 })
    }

    const ldaId = parseInt(params.lda_id)
    if (isNaN(ldaId)) {
      return NextResponse.json({ error: "Invalid LDA ID" }, { status: 400 })
    }

    // Get query parameters
    const { searchParams } = new URL(req.url)
    const quarterStart = searchParams.get("quarterStart")
    const quarterEnd = searchParams.get("quarterEnd")
    const templateNames = searchParams.get("templateNames")?.split(",").filter(Boolean) || []
    let formCategories = searchParams.get("formCategories")?.split(",").filter(Boolean) || []
    if (formCategories.includes("fris_claim")) {
      const frisKey = await frisClaimKey()
      formCategories = formCategories.map((key) => (key === "fris_claim" ? frisKey : key))
    }

    if (!quarterStart || !quarterEnd) {
      return NextResponse.json(
        { error: "quarterStart and quarterEnd are required" },
        { status: 400 }
      )
    }

    const startDate = normalizeToUtcDay(new Date(quarterStart)).date
    const endDate = normalizeToUtcDay(new Date(quarterEnd)).date

    // Get the Approved status
    const approvedStatus = await prisma.formStatus.findFirst({
      where: { label: "Approved" },
    })

    if (!approvedStatus) {
      return NextResponse.json({ error: "Approved status not found" }, { status: 500 })
    }

    // Build where clause - only return approved forms
    // Filter by formData.activity_date falling within the reporting period
    const whereClause: {
      localDevelopmentAgencyId: number
      formStatusId: number
      formTemplate?: { name?: { in: string[] }; category?: { key: { in: string[] } } }
    } = {
      localDevelopmentAgencyId: ldaId,
      formStatusId: approvedStatus.id,
    }

    // Add template filters if specified
    if (templateNames.length > 0 || formCategories.length > 0) {
      whereClause.formTemplate = {}
      if (templateNames.length > 0) {
        whereClause.formTemplate.name = { in: templateNames }
      }
      if (formCategories.length > 0) {
        whereClause.formTemplate.category = { key: { in: formCategories } }
      }
    }

    // Fetch all approved forms for this LDA with the specified categories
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
      orderBy: {
        createdAt: "desc",
      },
    })

    // Filter forms where formData.activity_date falls within the reporting period
    // and the template grants this user's role read access
    const filteredForms = forms.filter((form) => {
      if (!canReadForm(session.user, form.formTemplate.readRoles)) return false

      const formData = form.formData as Record<string, unknown> | null
      if (!formData?.activity_date) return false

      // Compare days: dates are often saved as local midnight (22:00 UTC the evening before)
      const activityDate = normalizeToUtcDay(new Date(formData.activity_date as string)).date
      return activityDate >= startDate && activityDate <= endDate
    })

    // Format response - include activity_date for display
    const formattedForms = filteredForms.map((form) => {
      const formData = form.formData as Record<string, unknown> | null
      return {
        id: form.id,
        title: form.title,
        templateName: form.formTemplate.name,
        templateType: form.formTemplate.templateType,
        formCategory: form.formTemplate.category?.key ?? null,
        status: form.formStatus.label,
        activityDate: formData?.activity_date || null,
        fundingStart: form.fundingStart,
        fundingEnd: form.fundingEnd,
        amount: form.amount,
      }
    })

    return NextResponse.json(formattedForms)
  } catch (error) {
    console.error("Failed to fetch quarter forms:", error)
    return NextResponse.json(
      { error: "Failed to fetch forms" },
      { status: 500 }
    )
  }
}
