// Run with: node -r tsx/cjs scripts/tests/changes-requested.test.ts
import assert from "node:assert/strict"
import { canEditAnswers, statusChangeData, statusDisplay } from "../../lib/form-status"

// The LDA can change and submit its answers while the form is a draft or sent back for changes
assert.equal(canEditAnswers("Draft"), true)
assert.equal(canEditAnswers("ChangesRequested"), true)
for (const label of ["UnderReview", "Approved", "Rejected", "Paused", undefined]) {
  assert.equal(canEditAnswers(label), false, `${label} must not be editable`)
}

const now = new Date("2026-12-11T10:00:00Z")

// Asking for changes keeps the submitted date, so the report still counts as submitted
assert.deepEqual(statusChangeData("ChangesRequested", 7, now), { approved: null, approvedById: null })

// Approving records who and when
assert.deepEqual(statusChangeData("Approved", 7, now), { approved: now, approvedById: 7 })

// Back to Draft clears the approval and leaves the submitted date as it was
assert.deepEqual(statusChangeData("Draft", 7, now), { approved: null, approvedById: null, submitted: undefined })

assert.equal(statusDisplay("ChangesRequested"), "Changes requested")
assert.equal(statusDisplay("UnderReview"), "Under review")
assert.equal(statusDisplay("Approved"), "Approved")

console.log("changes-requested: all assertions passed")
