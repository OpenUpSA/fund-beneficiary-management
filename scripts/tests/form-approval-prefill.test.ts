// Run with: node -r tsx/cjs scripts/tests/form-approval-prefill.test.ts
import * as formStatus from "../../lib/form-status"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"
import ts from "typescript"

const template = JSON.parse(readFileSync("form-templates/dft-report.json", "utf8"))
const applicationData: Record<string, unknown> = {
  activity_name: "Community workshop",
  activity_date: "2026-10-15",
  activity_type: "workshop",
  training_type: ["climate_change_workshop"],
  focus_areas: ["climate_change"],
  expected_participants: 20,
  why_activity_needed: "Community training",
  who_will_facilitate: "Local facilitator",
  activity_venue: "Community hall",
}
const reportData: Record<string, unknown> = {
  did_not_take_attendance: "true",
  attendance_not_taken: "Attendance register unavailable",
  activity_impact: "Participants learned new skills",
  activity_learnings: "Allow more time for questions",
  major_deviations: "no",
  total_cost: "100",
  po_monitoring_indicators: "Reviewed",
}

const sources = new Map<string, string>()
function loadModule(path: string, dependencies: Record<string, unknown>): Record<string, unknown> {
  if (!sources.has(path)) {
    sources.set(path, ts.transpileModule(readFileSync(path, "utf8"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
    }).outputText)
  }
  const exports = {}
  runInNewContext(sources.get(path)!, {
    exports,
    require: (name: string) => {
      assert.ok(name in dependencies, `Unexpected dependency: ${name}`)
      return dependencies[name]
    },
    console: { error: () => undefined, log: () => undefined },
  })
  return exports
}

async function request(options: {
  submit?: boolean
  saved?: Record<string, unknown>
  linked?: Record<string, unknown> | null
  canApprove?: boolean
  canView?: boolean
  /** Answers autosaved after approval was validated but before it's stored */
  autosave?: Record<string, unknown>
  failAt?: "merge" | "update" | "commit"
  status?: string
  body?: Record<string, unknown>
} = {}) {
  const saved = options.saved ?? reportData
  let record = {
    id: 1,
    localDevelopmentAgencyId: 1,
    formTemplateId: 1,
    formData: { ...saved } as Record<string, unknown>,
    formTemplate: {
      form: template,
      approveRoles: [],
      fillRoles: [],
    },
    formStatus: undefined as { id: number; label: string } | undefined,
    linkedForm: options.linked === null ? null : { formData: options.linked ?? applicationData },
    localDevelopmentAgency: { staffMembers: [] },
  }
  type UpdateData = {
    formStatusId?: number
    approved?: Date | null
    approvedById?: number | null
    submitted?: Date | null
    formData?: Record<string, unknown>
  }
  const updates: UpdateData[] = []
  const sequence: string[] = []
  const reportCalls: number[] = []
  let prefillReads = 0
  const fail = (step: typeof options.failAt) => {
    if (options.failAt === step) throw new Error("Database unavailable")
  }
  const client = {
    // Applies the jsonb merge the way PostgreSQL would: the right-hand operand wins
    $executeRaw: async (sql: TemplateStringsArray, ...values: unknown[]) => {
      fail("merge")
      const query = sql.join("?").replace(/\s+/g, " ").trim()
      assert.match(query, /^UPDATE "LocalDevelopmentAgencyForm" SET /)
      assert.match(query, / WHERE id = \?$/)
      assert.equal(values.length, 2, "Only the prefills and the form ID are parameters")
      assert.equal(values[1], record.id)
      const merged = JSON.parse(values[0] as string)
      const stored = `COALESCE("formData", '{}'::jsonb)`
      if (query.includes(`"formData" = ?::jsonb || ${stored}`)) {
        record.formData = { ...merged, ...record.formData }
      } else if (query.includes(`"formData" = ${stored} || ?::jsonb`)) {
        record.formData = { ...record.formData, ...merged }
      } else {
        assert.fail(`Unexpected merge: ${query}`)
      }
      sequence.push("merged")
      return 1
    },
    localDevelopmentAgencyForm: {
      // Reads are snapshots: later writes must not show up in an earlier read
      findUnique: async (args: { include?: unknown }) => {
        if (args.include) prefillReads++
        return structuredClone(record)
      },
      update: async ({ data }: { data: UpdateData }) => {
        fail("update")
        updates.push(data)
        Object.assign(record, data)
        if (data.formStatusId) {
          record.formStatus = { id: data.formStatusId, label: options.submit ? "UnderReview" : options.status ?? "Approved" }
        }
        sequence.push("saved")
        return structuredClone(record)
      },
    },
    formStatus: {
      // Looked up after validation, so this is where a concurrent autosave lands
      findFirst: async () => {
        Object.assign(record.formData, options.autosave)
        return { id: options.submit ? 2 : 3 }
      },
    },
  }
  const db = { default: {
    ...client,
    $transaction: async (run: (tx: typeof client) => Promise<unknown>) => {
      const before = structuredClone(record)
      try {
        const result = await run(client)
        fail("commit")
        sequence.push("committed")
        return result
      } catch (error) {
        record = before
        sequence.push("rolled back")
        throw error
      }
    },
  } }
  const dependencies: Record<string, unknown> = {
    "@/db": db,
    "@prisma/client": { Prisma: {} },
    "@/lib/auth": { NEXT_AUTH_OPTIONS: {} },
    "next/server": { NextResponse: { json: (data: unknown, init?: ResponseInit) => Response.json(data, init) } },
    "next-auth": { getServerSession: async () => ({ user: { id: "1", role: "SUPER_USER" } }) },
    "next/cache": { revalidateTag: () => undefined },
    "@/lib/permissions": {
      permissions: { canViewLDA: () => options.canView !== false },
      canApproveForm: () => options.canApprove !== false,
      canFillForm: () => true,
    },
    "@/lib/form-events": {
      triggerFormEvent: async (_event: string, form: typeof record) => {
        assert.equal(updates.length, 1, "Approval event must follow the successful save")
        assert.ok(form.formData.activity_name, "Event must receive persisted prefills")
        sequence.push("event")
      },
    },
    "@/lib/template-placeholders": {},
    "@/lib/currency": { parseAmount: Number },
    "@/lib/form-status": formStatus,
  }
  dependencies["@/lib/lda-form-prefill"] = loadModule("lib/lda-form-prefill.ts", dependencies)
  dependencies["@/lib/number-input"] = loadModule("lib/number-input.ts", dependencies)
  dependencies["@/lib/form-validation/validate-submission"] = loadModule("lib/form-validation/validate-submission.ts", dependencies)
  dependencies["@/lib/primary-form"] = { placeForm: async () => undefined, primaryOverlapError: async () => undefined }
  dependencies["@/lib/form-title"] = { refreshTitles: async () => 0 }
  // Report rules run on every status change (rules themselves are covered in report-rules.test.ts)
  dependencies["@/lib/report-rules"] = {
    applyStatusReports: async (id: number) => {
      reportCalls.push(id)
      return { created: [] }
    },
    recalculateReports: async () => undefined,
  }
  const route = loadModule(options.submit
    ? "app/api/lda-form/[lda_form_id]/submit/route.ts"
    : "app/api/lda-form/[lda_form_id]/route.ts", dependencies)
  const handler = route[options.submit ? "PUT" : "PATCH"] as (
    req: { json: () => Promise<unknown> },
    context: { params: { lda_form_id: string } },
  ) => Promise<Response>
  const response = await handler({
    json: async () => options.body ?? ({ formStatusLabel: options.status ?? "Approved" }),
  }, { params: { lda_form_id: "1" } })
  // Let the asynchronous approval event finish before checking its effects.
  await new Promise(resolve => setImmediate(resolve))
  return { response, body: await response.json(), updates, sequence, prefillReads, reportCalls, stored: JSON.parse(JSON.stringify(record)) as typeof record }
}

async function main() {
  const approved = await request()
  assert.equal(approved.response.status, 200)
  assert.deepEqual(approved.body.formData, { ...reportData, ...applicationData })
  assert.deepEqual(approved.stored.formData, { ...reportData, ...applicationData })
  assert.equal(approved.updates[0].formData, undefined, "Approval must not replace all answers with an earlier snapshot")
  assert.equal(approved.updates[0].formStatusId, 3)
  assert.ok(Number.isFinite(Date.parse(approved.updates[0].approved!.toISOString())))
  assert.equal(approved.updates[0].approvedById, 1, "The approver is recorded")
  assert.deepEqual(approved.sequence, ["merged", "saved", "committed", "event"])

  // An autosave landing between validation and persistence must survive approval
  const autosave = {
    activity_impact: "Newer answer",
    activity_name: "Name typed during approval",
    extra_notes: "Added during approval",
  }
  const concurrent = await request({ autosave })
  assert.equal(concurrent.response.status, 200)
  assert.deepEqual(concurrent.stored.formData, { ...reportData, ...applicationData, ...autosave })
  assert.deepEqual(concurrent.body.formData, concurrent.stored.formData, "The response shows the stored answers")
  assert.equal(concurrent.stored.formStatus?.label, "Approved")

  const preserved = await request({ saved: { ...reportData, activity_name: "Saved name" } })
  assert.equal(preserved.response.status, 200)
  assert.equal(preserved.body.formData.activity_name, "Saved name")

  const alreadySaved = await request({ saved: { ...reportData, ...applicationData } })
  assert.equal(alreadySaved.response.status, 200)
  assert.equal(alreadySaved.updates[0].formData, undefined, "Do not rewrite answers without new prefills")
  assert.deepEqual(alreadySaved.sequence, ["saved", "event"])

  const missingSource = await request({ linked: null })
  assert.equal(missingSource.response.status, 400)
  assert.deepEqual(missingSource.body.issues.map((issue: { fieldName: string }) => issue.fieldName), Object.keys(applicationData))
  assert.deepEqual(missingSource.sequence, [])

  const missingAnswer = await request({ saved: { ...reportData, activity_impact: "" } })
  assert.equal(missingAnswer.response.status, 400)
  assert.equal(missingAnswer.body.issues[0].fieldName, "activity_impact")
  assert.deepEqual(missingAnswer.sequence, [])

  const missingFeedback = await request({ saved: { ...reportData, po_monitoring_indicators: "" } })
  assert.equal(missingFeedback.response.status, 400)
  assert.match(missingFeedback.body.error, /admin feedback/)
  assert.deepEqual(missingFeedback.sequence, [])

  const invalidPrefill = await request({ linked: { ...applicationData, expected_participants: -1 } })
  assert.equal(invalidPrefill.response.status, 400)
  assert.equal(invalidPrefill.body.issues[0].message, "cannot be negative")
  assert.deepEqual(invalidPrefill.sequence, [])

  for (const options of [{ canApprove: false }, { canView: false }]) {
    const denied = await request(options)
    assert.equal(denied.response.status, 403)
    assert.equal(denied.prefillReads, 0)
    assert.deepEqual(denied.sequence, [])
  }

  for (const failAt of ["merge", "update", "commit"] as const) {
    const failed = await request({ failAt, autosave: { extra_notes: "Kept" } })
    assert.equal(failed.response.status, 500)
    assert.equal(failed.sequence[failed.sequence.length - 1], "rolled back", `No approval event when the ${failAt} fails`)
    assert.deepEqual(failed.stored.formData, { ...reportData, extra_notes: "Kept" }, `Prefills roll back when the ${failAt} fails`)
    assert.equal(failed.stored.formStatus, undefined)
    assert.deepEqual(failed.reportCalls, [])
  }

  const rejected = await request({ status: "Rejected" })
  assert.equal(rejected.response.status, 200)
  assert.equal(rejected.prefillReads, 0)
  assert.equal(rejected.updates[0].formData, undefined)
  assert.equal(rejected.updates[0].approvedById, null, "Leaving Approved clears the approver")
  assert.deepEqual(rejected.sequence, ["saved"])

  const submitted = await request({ submit: true })
  assert.equal(submitted.response.status, 200)
  assert.equal(submitted.updates[0].formStatusId, 2)
  assert.equal(submitted.updates[0].formData, undefined, "Submission should not persist prefills")
  assert.deepEqual(submitted.sequence, ["saved"])

  const incompleteSubmission = await request({ submit: true, linked: null })
  assert.equal(incompleteSubmission.response.status, 400)
  assert.deepEqual(incompleteSubmission.sequence, [])

  // Report rules run after a status change is saved (approval, rejection, submission), never on failed or field-only edits
  assert.deepEqual(approved.reportCalls, [1])
  assert.deepEqual(rejected.reportCalls, [1])
  assert.deepEqual(submitted.reportCalls, [1], "Submission runs them too, for reports that start on submission")
  assert.deepEqual(missingAnswer.reportCalls, [], "A refused approval creates nothing")
  assert.deepEqual(incompleteSubmission.reportCalls, [])
  const amountOnly = await request({ body: { amount: "500" } })
  assert.equal(amountOnly.response.status, 200)
  assert.deepEqual(amountOnly.reportCalls, [], "Editing the amount must not create or park reports")

  console.log("form-approval-prefill: approval persistence, submission, validation, permissions, event ordering and report-rule trigger checks passed")
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
