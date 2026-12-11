import { getServerSession } from "next-auth"
import { NextResponse } from "next/server"
import { NEXT_AUTH_OPTIONS } from "@/lib/auth"
import { permissions } from "@/lib/permissions"

/** Only ADMIN, PROGRAMME_OFFICER and SUPER_USER can see the dashboard. Returns an error response, or null when allowed. */
export async function dashboardAccessError(): Promise<NextResponse | null> {
  const session = await getServerSession(NEXT_AUTH_OPTIONS)
  if (!session?.user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  const u = session.user
  if (!permissions.isAdmin(u) && !permissions.isProgrammeOfficer(u) && !permissions.isSuperUser(u)) {
    return NextResponse.json({ error: "Permission denied" }, { status: 403 })
  }
  return null
}
