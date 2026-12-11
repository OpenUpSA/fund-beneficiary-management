import { NextRequest, NextResponse } from "next/server"
import { Role } from "@prisma/client"
import prisma from "@/db"
import { createHash } from '@/lib/hash'
import { getServerSession } from "next-auth"
import { NEXT_AUTH_OPTIONS } from "@/lib/auth"
import { permissions } from "@/lib/permissions"
import { createPasswordResetToken } from "@/lib/token"
import { sendSetPasswordEmail } from "@/lib/email"
import { passwordStatus, PASSWORD_TOKEN_SELECT } from "@/lib/password-status"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET(req: NextRequest) {
  const session = await getServerSession(NEXT_AUTH_OPTIONS);
  const user = session?.user || null;

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  // Optional ?role= filter. Callers that only need one role (e.g. the
  // "Assigned programme officer" select) shouldn't receive every user.
  const roleParam = req.nextUrl.searchParams.get('role')
  if (roleParam !== null && !(roleParam in Role)) {
    return NextResponse.json({ error: `Unknown role '${roleParam}'` }, { status: 400 });
  }
  const role = roleParam as Role | null
  // Password status is only for the admin Users page
  const withPasswordStatus = permissions.isAdmin(user)

  const records = await prisma.user.findMany(
    {
      ...(role ? { where: { role } } : {}),
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        approved: true,
        createdAt: true,
        updatedAt: true,
        localDevelopmentAgencies: {
          select: {
            id: true,
            name: true
          }
        },
        ldaMembership: {
          select: {
            localDevelopmentAgency: {
              select: {
                id: true,
                name: true
              }
            }
          }
        },
        passwordResetTokens: PASSWORD_TOKEN_SELECT,
      }
    }
  )

  return NextResponse.json(records.map(({ passwordResetTokens, ...record }) =>
    withPasswordStatus ? { ...record, ...passwordStatus(passwordResetTokens) } : record
  ))
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(NEXT_AUTH_OPTIONS);
    const user = session?.user || null;
    
    if (!user) {
      return NextResponse.json({ error: "Authentication required" }, { status: 401 });
    }

    const data = await req.json()
    
    // Permission check: Only superuser and admin can create users
    if (!permissions.isSuperUser(user) && !permissions.isAdmin(user)) {
      return NextResponse.json({ error: "Permission denied - only superuser and admin can create users" }, { status: 403 });
    }

    // Additional permission check for admin users
    if (permissions.isAdmin(user) && !permissions.isSuperUser(user)) {
      // Admin can only create PROGRAMME_OFFICER and USER (LDA User)
      if (data.role !== 'PROGRAMME_OFFICER' && data.role !== 'USER') {
        return NextResponse.json({ error: "Permission denied - admin can only create Programme Officer and LDA User accounts" }, { status: 403 });
      }
    }

    // If sendSetPasswordEmail is true, generate a temporary password
    // The user will set their own password via email link
    const tempPassword = data.sendSetPasswordEmail ? 'temp_' + Math.random().toString(36).slice(2) : data.password
    const hashedPassword = await createHash(tempPassword)
    
    const query = {
      data: {
        name: data.name,
        email: data.email,
        role: data.role,
        approved: data.approved,
        passwordHash: hashedPassword,
        // LDA users belong to their LDA via the membership table — never via
        // programmeOfficerId, which is reserved for the assigned PO.
        ...(data.ldaId && data.role === 'USER' && {
          ldaMembership: {
            create: { localDevelopmentAgencyId: parseInt(data.ldaId) }
          }
        })
      },
      include: {
        localDevelopmentAgencies: true,
        ldaMembership: true
      }
    }
    const record = await prisma.user.create(query)

    // If requested, send set password email to the new user
    if (data.sendSetPasswordEmail) {
      try {
        const token = await createPasswordResetToken(record.id, 'SET_PASSWORD')
        await sendSetPasswordEmail(record.email, token, record.name)
      } catch (emailError) {
        console.error('Failed to send set password email:', emailError)
        // Don't fail the user creation, just log the error
      }
    }

    return NextResponse.json(record)
  } catch (error) {
    console.error("Failed to create user:", error);
    return NextResponse.json({ error: "Failed to create" }, { status: 500 })
  }
}