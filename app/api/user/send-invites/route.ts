import { NextRequest, NextResponse } from "next/server"
import { revalidateTag } from "next/cache"
import { getServerSession } from "next-auth"
import prisma from "@/db"
import { NEXT_AUTH_OPTIONS } from "@/lib/auth"
import { permissions } from "@/lib/permissions"
import { createPasswordResetToken } from "@/lib/token"
import { sendSetPasswordEmail } from "@/lib/email"
import { passwordStatus, PASSWORD_TOKEN_SELECT, MAX_INVITES_PER_REQUEST } from "@/lib/password-status"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

// Resend allows 2 requests a second by default
const SEND_GAP_MS = 600

export type InviteResult = {
  userId: number
  email: string
  status: "sent" | "skipped" | "failed"
  message?: string
}

/**
 * Send the usual set-password email (as when a user is created with that
 * option) to each given user who hasn't set a password yet. Users who have
 * are skipped; they can use "Forgot password".
 */
export async function POST(req: NextRequest) {
  const session = await getServerSession(NEXT_AUTH_OPTIONS)
  const currentUser = session?.user || null
  if (!currentUser || !permissions.isAdmin(currentUser)) {
    return NextResponse.json({ error: "Permission denied" }, { status: 403 })
  }

  const body = await req.json().catch(() => ({}))
  const userIds: number[] = Array.isArray(body.userIds)
    ? Array.from(new Set<number>(body.userIds.map(Number).filter(Number.isInteger)))
    : []
  if (userIds.length === 0) {
    return NextResponse.json({ error: "No users given" }, { status: 400 })
  }
  if (userIds.length > MAX_INVITES_PER_REQUEST) {
    return NextResponse.json({ error: `At most ${MAX_INVITES_PER_REQUEST} users per request` }, { status: 400 })
  }

  const users = await prisma.user.findMany({
    where: { id: { in: userIds } },
    select: { id: true, name: true, email: true, passwordResetTokens: PASSWORD_TOKEN_SELECT },
  })

  const results: InviteResult[] = []
  let sentAny = false
  for (const id of userIds) {
    const user = users.find((u) => u.id === id)
    if (!user) {
      results.push({ userId: id, email: "", status: "failed", message: "User not found" })
      continue
    }
    if (passwordStatus(user.passwordResetTokens).passwordSet) {
      results.push({ userId: id, email: user.email, status: "skipped", message: "Already set a password" })
      continue
    }

    if (sentAny) await new Promise((r) => setTimeout(r, SEND_GAP_MS))
    try {
      const token = await createPasswordResetToken(user.id, "SET_PASSWORD")
      const result = await sendSetPasswordEmail(user.email, token, user.name)
      sentAny = true
      results.push(
        result.success
          ? { userId: id, email: user.email, status: "sent" }
          : { userId: id, email: user.email, status: "failed", message: "error" in result ? String(result.error) : "Failed to send" }
      )
    } catch (error) {
      console.error(`Failed to send invite to user ${id}:`, error)
      results.push({ userId: id, email: user.email, status: "failed", message: "Failed to send" })
    }
  }

  revalidateTag("users:list")
  return NextResponse.json({ results })
}
