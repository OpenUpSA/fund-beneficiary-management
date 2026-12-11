// Form status rules shared by the API and the form page. No database access.

/** Sent back to the LDA to fix and submit again. Keeps its submitted date. */
export const CHANGES_REQUESTED = "ChangesRequested"

// Statuses in which the LDA can change its answers and submit the form
const EDITABLE_STATUSES = ["Draft", CHANGES_REQUESTED]

export const canEditAnswers = (label: string | undefined | null): boolean =>
  !!label && EDITABLE_STATUSES.includes(label)

/** Approval fields to save when a form moves to `label`. */
export function statusChangeData(label: string, userId: number, now: Date): {
  approved: Date | null
  approvedById: number | null
  submitted?: undefined
} {
  if (label === "Approved") return { approved: now, approvedById: userId }
  if (label === "Draft") return { approved: null, approvedById: null, submitted: undefined }
  return { approved: null, approvedById: null }
}

/** A status as people read it: "ChangesRequested" -> "Changes requested", "UnderReview" -> "Under review". Others as they are. */
export const statusDisplay = (label: string): string =>
  label === CHANGES_REQUESTED ? "Changes requested" : label === "UnderReview" ? "Under review" : label
