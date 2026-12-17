// Run with: node -r tsx/cjs scripts/tests/quarter-forms.test.ts
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"
import ts from "typescript"

function loadModule(path: string, dependencies: Record<string, unknown>): Record<string, unknown> {
  const exports = {}
  const code = ts.transpileModule(readFileSync(path, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText
  runInNewContext(code, {
    exports,
    URL,
    console: { error: () => undefined },
    require: (name: string) => {
      assert.ok(name in dependencies, `Unexpected dependency: ${name}`)
      return dependencies[name]
    },
  })
  return exports
}

// Activities an LDA's Narrative Report for Jul–Sep 2026 lists; `categories` are the ones that exist
async function list(categories: string[], forms: Array<{ id: number; category: string; date?: string }>) {
  const prisma = {
    formStatus: { findFirst: async () => ({ id: 2 }) },
    formCategory: { findUnique: async ({ where }: { where: { key: string } }) => (categories.includes(where.key) ? { id: 1 } : null) },
    localDevelopmentAgencyForm: {
      findMany: async ({ where }: { where: { formTemplate: { category: { key: { in: string[] } } } } }) =>
        forms.filter((f) => where.formTemplate.category.key.in.includes(f.category)).map((f) => ({
          id: f.id,
          formData: f.date ? { activity_date: f.date } : {},
          formTemplate: { readRoles: [], category: { key: f.category } },
          formStatus: { label: "Approved" },
        })),
    },
  }
  const dependencies: Record<string, unknown> = {
    "next/server": { NextResponse: { json: (data: unknown, init?: ResponseInit) => Response.json(data, init) } },
    "next-auth": { getServerSession: async () => ({ user: { id: "1" } }) },
    "@/lib/auth": {},
    "@/lib/permissions": { canReadForm: () => true },
    "@/db": { default: prisma },
  }
  dependencies["@/lib/form-period-dates"] = loadModule("lib/form-period-dates.ts", {})
  dependencies["@/lib/fris-category"] = loadModule("lib/fris-category.ts", dependencies)
  dependencies["@/lib/quarter-forms"] = loadModule("lib/quarter-forms.ts", dependencies)
  const route = loadModule("app/api/lda/[lda_id]/quarter-forms/route.ts", dependencies)
  const get = route.GET as (req: { url: string }, context: { params: { lda_id: string } }) => Promise<Response>
  const response = await get(
    { url: "http://x/api?quarterStart=2026-07-01&quarterEnd=2026-09-30&formCategories=dft_report,fris_claim" },
    { params: { lda_id: "1" } },
  )
  assert.equal(response.status, 200)
  return ((await response.json()) as Array<{ id: number }>).map((f) => f.id)
}

async function main() {
  // Days decide, whatever time the date was saved with (a South African midnight is 22:00 UTC the evening before)
  const dates: Array<[string | undefined, boolean]> = [
    ["2026-06-29T22:00:00.000Z", false],
    ["2026-06-30T22:00:00.000Z", true],
    ["2026-07-01T00:00:00.000Z", true],
    ["2026-07-01", true],
    ["2026-09-29T22:00:00.000Z", true],
    ["2026-09-30T10:00:00.000Z", true],
    ["2026-09-30T22:00:00.000Z", false],
    ["not a date", false],
    [undefined, false],
  ]
  const shown = await list(["dft_report"], dates.map(([date], id) => ({ id, category: "dft_report", date })))
  assert.deepEqual(shown, dates.flatMap(([, wanted], id) => (wanted ? [id] : [])))

  // FRIS claims sit in fris_claim where that category exists, otherwise in fris_application
  const fris = [
    { id: 1, category: "fris_claim", date: "2026-08-01" },
    { id: 2, category: "fris_application", date: "2026-08-01" },
  ]
  assert.deepEqual(await list(["fris_application"], fris.slice(1)), [2])
  assert.deepEqual(await list(["fris_application", "fris_claim"], fris), [1], "An application isn't counted as a claim")

  console.log("quarter-forms: period edges, saved times, missing dates and the FRIS category passed")
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
