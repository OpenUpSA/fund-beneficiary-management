// Run with: node -r tsx/cjs scripts/tests/send-invites.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"
import ts from "typescript"
import { passwordStatus } from "../../lib/password-status"
import * as passwordStatusModule from "../../lib/password-status"

// --- passwordStatus -------------------------------------------------------

const d = (s: string) => new Date(s)

assert.deepEqual(passwordStatus([]), { passwordSet: false, invitedAt: null, inviteExpiresAt: null })

assert.equal(
  passwordStatus([{ type: "RESET", createdAt: d("2026-12-01"), expiresAt: d("2026-12-01T01:00Z"), usedAt: d("2026-12-01T00:10Z") }]).passwordSet,
  true,
  "a used reset link means the password was set",
)

assert.deepEqual(
  passwordStatus([
    { type: "SET_PASSWORD", createdAt: d("2026-12-01"), expiresAt: d("2026-12-02"), usedAt: null },
    { type: "SET_PASSWORD", createdAt: d("2026-12-05"), expiresAt: d("2026-12-06"), usedAt: null },
    { type: "RESET", createdAt: d("2026-12-07"), expiresAt: d("2026-12-07T01:00Z"), usedAt: null },
  ]),
  { passwordSet: false, invitedAt: d("2026-12-05").toISOString(), inviteExpiresAt: d("2026-12-06").toISOString() },
  "latest unused set-password link is the invite; unused resets don't count",
)

// --- POST /api/user/send-invites -------------------------------------------

const source = ts.transpileModule(
  readFileSync("app/api/user/send-invites/route.ts", "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } },
).outputText

type MockUser = { id: number; name: string; email: string; passwordResetTokens: unknown[] }

async function post(body: unknown, { role = "ADMIN", users = [] as MockUser[], failEmail = "" } = {}) {
  const sent: string[] = []
  const tokensFor: number[] = []
  const dependencies: Record<string, unknown> = {
    "next/server": { NextResponse: { json: (data: unknown, init?: ResponseInit) => Response.json(data, init) } },
    "next/cache": { revalidateTag: () => undefined },
    "next-auth": { getServerSession: async () => ({ user: { id: "1", role } }) },
    "@/db": { default: { user: { findMany: async () => users } } },
    "@/lib/auth": { NEXT_AUTH_OPTIONS: {} },
    "@/lib/permissions": { permissions: { isAdmin: (u: { role: string }) => u.role === "ADMIN" || u.role === "SUPER_USER" } },
    "@/lib/token": { createPasswordResetToken: async (id: number) => { tokensFor.push(id); return `token-${id}` } },
    "@/lib/email": {
      sendSetPasswordEmail: async (email: string) => {
        if (email === failEmail) return { success: false, error: "bounced" }
        sent.push(email)
        return { success: true }
      },
    },
    "@/lib/password-status": passwordStatusModule,
  }
  const exports: Record<string, unknown> = {}
  runInNewContext(source, {
    exports,
    require: (name: string) => {
      if (!(name in dependencies)) throw new Error(`Unexpected dependency ${name}`)
      return dependencies[name]
    },
    console,
    setTimeout: (fn: () => void) => fn(), // no real pause between sends
    Promise, Array, Set, Number, String,
  })
  const handler = exports.POST as (req: unknown) => Promise<Response>
  const res = await handler({ json: async () => body })
  return { status: res.status, data: await res.json(), sent, tokensFor }
}

const usedToken = { type: "SET_PASSWORD", createdAt: d("2026-06-01"), expiresAt: d("2026-06-02"), usedAt: d("2026-06-01T05:00Z") }
const users: MockUser[] = [
  { id: 1, name: "New One", email: "one@example.org", passwordResetTokens: [] },
  { id: 2, name: "Has Password", email: "two@example.org", passwordResetTokens: [usedToken] },
  { id: 3, name: "Bounces", email: "three@example.org", passwordResetTokens: [] },
]

async function main() {
  {
    const { status, data, sent, tokensFor } = await post({ userIds: [1, 2, 3, 99] }, { users, failEmail: "three@example.org" })
    assert.equal(status, 200)
    assert.deepEqual(sent, ["one@example.org"])
    assert.deepEqual(tokensFor, [1, 3], "no new link for someone who already set a password")
    assert.deepEqual(
      data.results.map((r: { userId: number; status: string }) => [r.userId, r.status]),
      [[1, "sent"], [2, "skipped"], [3, "failed"], [99, "failed"]],
    )
  }

  for (const role of ["USER", "PROGRAMME_OFFICER"]) {
    const { status, sent } = await post({ userIds: [1] }, { role, users })
    assert.equal(status, 403, `${role} can't send invites`)
    assert.deepEqual(sent, [])
  }

  assert.equal((await post({ userIds: [] }, { users })).status, 400)
  assert.equal((await post({}, { users })).status, 400)
  const tooMany = Array.from({ length: passwordStatusModule.MAX_INVITES_PER_REQUEST + 1 }, (_, i) => i + 1)
  assert.equal((await post({ userIds: tooMany }, { users })).status, 400)

  console.log("send-invites tests passed")
}

main().catch((error) => { console.error(error); process.exit(1) })
