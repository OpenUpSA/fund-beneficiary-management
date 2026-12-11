// Run with: node -r tsx/cjs scripts/tests/approved-amount.test.ts
import * as formStatus from "../../lib/form-status"
import assert from "node:assert/strict"
import * as currency from "../../lib/currency"
import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"
import ts from "typescript"

const source = ts.transpileModule(
  readFileSync("app/api/lda-form/[lda_form_id]/route.ts", "utf8"),
  { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } },
).outputText

async function patchAmount(amount: unknown) {
  const saved: unknown[] = []
  const unused = {}
  const dependencies: Record<string, unknown> = {
    "next/server": { NextResponse: { json: (data: unknown, init?: ResponseInit) => Response.json(data, init) } },
    "next-auth": { getServerSession: async () => ({ user: { id: "1", role: "ADMIN" } }) },
    "next/cache": { revalidateTag: () => undefined },
    "@prisma/client": { Prisma: {} },
    "@/lib/auth": { NEXT_AUTH_OPTIONS: {} },
    "@/lib/permissions": { permissions: { canViewLDA: () => true }, canApproveForm: () => true },
    "@/lib/form-events": unused,
    "@/lib/form-validation/validate-submission": unused,
    "@/lib/lda-form-prefill": unused,
    "@/lib/template-placeholders": unused,
    "@/lib/report-rules": unused,
    "@/lib/form-title": unused,
    "@/lib/primary-form": unused,
    "@/lib/currency": currency,
    "@/lib/form-status": formStatus,
    "@/db": { default: { localDevelopmentAgencyForm: {
      findUnique: async () => ({ localDevelopmentAgencyId: 1, formTemplate: { approveRoles: [], category: null } }),
      update: async ({ data }: { data: { amount: unknown } }) => {
        saved.push(data.amount)
        return { id: 1, ...data }
      },
    } } },
  }
  const exports: Record<string, (req: unknown, context: unknown) => Promise<Response>> = {}
  runInNewContext(source, {
    exports,
    require: (name: string) => {
      assert.ok(name in dependencies, `Unexpected dependency: ${name}`)
      return dependencies[name]
    },
    console: { error: () => undefined },
  })
  const response = await exports.PATCH({ json: async () => ({ amount }) }, { params: { lda_form_id: "1" } })
  return { status: response.status, saved }
}

async function main() {
  const accepted: Array<[string | number, number]> = [
    ["R 42 000,00", 42000],
    ["R 42 000,00", 42000],
    ["R 15449,30", 15449.3],
    ["R 15449.30", 15449.3],
    ["R 15 449,30", 15449.3],
    ["R 15,449.30", 15449.3],
    ["R 15.449,30", 15449.3],
    ["R 1,234,567", 1234567],
    ["42000", 42000],
    ["R42000,5", 42000.5],
    ["R 0", 0],
    [5000, 5000],
    ["  r 500 ", 500],
  ]
  for (const [typed, amount] of accepted) {
    const { status, saved } = await patchAmount(typed)
    assert.deepEqual([typed, status, saved], [typed, 200, [amount]])
  }

  // Empty, unclear ("42.000" may mean 42 or 42 thousand) or malformed: nothing is saved
  const refused = ["", "R", "R 42.000", "R 42,000", "R 42 00", "R 1,23,4", "-500", "R 12a", "R 1.2.3", -5, NaN, Infinity, null, {}, true]
  for (const typed of refused) {
    const { status, saved } = await patchAmount(typed)
    assert.deepEqual([typed, status, saved], [typed, 400, []])
  }

  console.log("approved-amount: South African format, other separators and refused amounts passed")
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
