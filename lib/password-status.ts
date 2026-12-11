/**
 * Whether a user has set a password, and their latest invite.
 *
 * The schema has no "password set" flag: users are created with a random
 * password and set their own through a set-password (invite) or reset link. So
 * a user has set a password once they have used one of those links.
 */
export type PasswordStatus = {
  passwordSet: boolean
  /** Latest unused set-password link, if any */
  invitedAt: string | null
  inviteExpiresAt: string | null
}

type Token = { type: string; createdAt: Date; expiresAt: Date; usedAt: Date | null }

export function passwordStatus(tokens: Token[]): PasswordStatus {
  const passwordSet = tokens.some((t) => t.usedAt !== null)
  const invite = tokens
    .filter((t) => t.type === 'SET_PASSWORD' && t.usedAt === null)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0]
  return {
    passwordSet,
    invitedAt: invite ? invite.createdAt.toISOString() : null,
    inviteExpiresAt: invite ? invite.expiresAt.toISOString() : null,
  }
}

export const PASSWORD_TOKEN_SELECT = {
  select: { type: true, createdAt: true, expiresAt: true, usedAt: true },
} as const

// /api/user/send-invites takes at most this many users; the Users page sends
// larger selections in batches.
export const MAX_INVITES_PER_REQUEST = 25
