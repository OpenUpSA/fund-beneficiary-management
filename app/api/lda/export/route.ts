import { NextRequest, NextResponse } from "next/server"
import prisma from "@/db"
import { NEXT_AUTH_OPTIONS } from "@/lib/auth"
import { getServerSession } from "next-auth"
import { permissions } from "@/lib/permissions"
import { LDA_EXPORT_INCLUDE, buildLdaCsv } from "@/lib/lda-export"
import { LDA_TERMINOLOGY } from "@/constants/lda"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// CSV of the chosen LDAs, one row each, with the chosen columns (see lib/lda-export.ts)
export async function POST(req: NextRequest) {
  const session = await getServerSession(NEXT_AUTH_OPTIONS)
  const user = session?.user || null

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 })
  }
  // Same as the Admin Tools page this export lives on
  if (!permissions.isSuperUser(user)) {
    return NextResponse.json({ error: "Permission denied" }, { status: 403 })
  }

  const body = await req.json().catch(() => null)
  const ids: number[] = Array.isArray(body?.ids)
    ? body.ids.map((id: unknown) => Number(id)).filter((id: number) => Number.isInteger(id))
    : []
  const columns: string[] = Array.isArray(body?.columns)
    ? body.columns.filter((c: unknown): c is string => typeof c === "string")
    : []

  if (ids.length === 0) {
    return NextResponse.json({ error: "Choose at least one organisation" }, { status: 400 })
  }
  if (columns.length === 0) {
    return NextResponse.json({ error: "Choose at least one column" }, { status: 400 })
  }

  const [ldas, provinces, formStatuses] = await Promise.all([
    prisma.localDevelopmentAgency.findMany({
      where: { id: { in: ids } },
      include: LDA_EXPORT_INCLUDE,
      orderBy: { name: "asc" },
    }),
    prisma.province.findMany({ select: { code: true, name: true, districts: true } }),
    prisma.formStatus.findMany({ select: { id: true, label: true }, orderBy: { id: "asc" } }),
  ])

  // A byte-order mark so Excel reads the file as UTF-8 (names, dashes)
  const csv = "\uFEFF" + buildLdaCsv(ldas, columns, { provinces, formStatuses })
  const filename = `${LDA_TERMINOLOGY.shortNamePlural.replace(/\s+/g, "_")}_${new Date().toISOString().slice(0, 10)}.csv`

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv;charset=utf-8",
      "Content-Disposition": `attachment; filename="${filename}"`,
    },
  })
}
