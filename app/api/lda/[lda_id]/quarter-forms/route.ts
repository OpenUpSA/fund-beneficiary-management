import { NextRequest, NextResponse } from "next/server"
import { getServerSession } from "next-auth"
import { NEXT_AUTH_OPTIONS } from "@/lib/auth"
import { listQuarterForms } from "@/lib/quarter-forms"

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

    const { searchParams } = new URL(req.url)
    const quarterStart = searchParams.get("quarterStart")
    const quarterEnd = searchParams.get("quarterEnd")
    if (!quarterStart || !quarterEnd) {
      return NextResponse.json(
        { error: "quarterStart and quarterEnd are required" },
        { status: 400 }
      )
    }

    const forms = await listQuarterForms(session.user, ldaId, quarterStart, quarterEnd, {
      templateNames: searchParams.get("templateNames")?.split(",").filter(Boolean) || [],
      formCategories: searchParams.get("formCategories")?.split(",").filter(Boolean) || [],
    })
    return NextResponse.json(forms)
  } catch (error) {
    console.error("Failed to fetch quarter forms:", error)
    return NextResponse.json(
      { error: "Failed to fetch forms" },
      { status: 500 }
    )
  }
}
