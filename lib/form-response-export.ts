import { Form, Field } from "@/types/forms"
import { isCustomLayout, layoutAnswers, layoutView, LayoutContext } from "@/lib/custom-layout-data"

export type { LayoutContext } from "@/lib/custom-layout-data"

// Field types that hold no answer data
const SKIP_TYPES = new Set(["info", "data-table"])

export type FormData = Record<string, string>

/** A multiselect's stored values: comma-separated (as saved) or a JSON array. */
export function splitMultiValue(raw: string): string[] {
  if (!raw) return []
  if (raw.trim().startsWith("[")) {
    try {
      const values = JSON.parse(raw)
      if (Array.isArray(values)) return values.map(String)
    } catch { /* fall through */ }
  }
  return raw.split(",").map((v) => v.trim()).filter(Boolean)
}

function optionLabel(field: Field, value: string, ctx: LayoutContext): string {
  if (field.config?.dynamicOptionTable === "focus_areas") {
    return ctx.focusAreas?.find((fa) => String(fa.id) === value)?.label ?? value
  }
  return field.options?.find((o) => o.value === value)?.label ?? value
}

export function resolveLabel(field: Field, raw: string, ctx: LayoutContext = {}): string {
  if (field.type === "toggle" || field.type === "checkbox") {
    return raw === "true" ? "Yes" : raw === "false" ? "No" : raw
  }
  if (field.type === "radio" || field.type === "select") return raw ? optionLabel(field, raw, ctx) : raw
  if (field.type === "multiselect") return splitMultiValue(raw).map((v) => optionLabel(field, v, ctx)).join(", ")
  if (field.type === "fileUpload") {
    try {
      const files = JSON.parse(raw) as Array<{ name?: string; url?: string }>
      if (Array.isArray(files)) return files.map((f) => f.url || f.name || "").filter(Boolean).join(", ")
    } catch { /* plain value */ }
  }
  return raw
}

function repeatableIndices(raw: string): number[] {
  try {
    const parsed = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed : []
  } catch { return [] }
}

function labelOf(field: Field): string {
  const cardLabel = field.config?.cardLabel
  return field.label || (typeof cardLabel === "string" ? cardLabel : "") || field.name
}

interface Answer {
  question: string
  value: string
}

interface AnswerOptions {
  /** Emit a blank first entry for a repeatable with none, so matrix columns exist */
  blankRepeatable?: boolean
}

/** All of a top-level field's answers as question/answer pairs, in form order. */
function fieldAnswers(field: Field, formData: FormData, ctx: LayoutContext, opts: AnswerOptions = {}): Answer[] {
  if (SKIP_TYPES.has(field.type) || field.layout === "data-table") return []
  // Hidden top-level fields are internal markers (e.g. a layout's completion status)
  if (field.show === false) return []

  if (isCustomLayout(field)) {
    const view = layoutView(field, formData, ctx)
    // The activities list isn't stored on the form; without context, leave it out
    if (!view) return []
    return layoutAnswers(field, view).map(([question, value]) => ({ question, value }))
  }

  const plain = (question: string, f: Field, key: string): Answer =>
    ({ question, value: resolveLabel(f, formData[key] ?? "", ctx) })

  if (field.type === "group" && field.fields) {
    return field.fields
      .filter((sub) => !SKIP_TYPES.has(sub.type))
      .map((sub) => plain(`${labelOf(field)} – ${sub.label}`, sub, `${field.name}_${sub.name}`))
  }

  if (field.type === "repeatable" && field.template) {
    const indices = repeatableIndices(formData[field.name] ?? "")
    const entries: Array<number | null> = indices.length ? indices : opts.blankRepeatable ? [null] : []
    return entries.flatMap((idx, position) =>
      (field.template ?? []).flatMap((tmpl): Answer[] => {
        if (SKIP_TYPES.has(tmpl.type)) return []
        const prefix = `${labelOf(field)} #${position + 1} – ${labelOf(tmpl)}`
        const key = `${field.name}_${tmpl.name}_${idx}`
        // A group inside a repeatable saves each subfield as {parent}_{group}_{idx}_{sub}
        if (tmpl.type === "group" && tmpl.fields?.length) {
          return tmpl.fields.map((sub) =>
            idx === null
              ? { question: `${prefix} – ${sub.label}`, value: "" }
              : plain(`${prefix} – ${sub.label}`, sub, `${key}_${sub.name}`))
        }
        return [idx === null ? { question: prefix, value: "" } : plain(prefix, tmpl, key)]
      }))
  }

  return [plain(labelOf(field), field, field.name)]
}

/** Tall layout for a single response: [Section, Question, Answer] rows. */
export function buildResponseRows(form: Form, formData: FormData, ctx: LayoutContext = {}): string[][] {
  const rows: string[][] = [["Section", "Question", "Answer"]]
  for (const section of form.sections) {
    for (const field of section.fields) {
      for (const answer of fieldAnswers(field, formData, ctx)) {
        rows.push([section.title, answer.question, answer.value])
      }
    }
  }
  return rows
}

/**
 * Wide (matrix) layout for many responses of the same template: one column
 * per question, one row per response. Repeatables and custom layouts expand
 * into numbered column groups ("Challenge #1 – Description", "Garden #2 – …")
 * covering every entry any of the exported responses has.
 */
export function buildMatrix(
  form: Form,
  responseData: FormData[],
  contexts: LayoutContext[] = [],
): { header: string[]; rows: string[][] } {
  const header: string[] = []
  const columnKeys: string[] = []
  // Cells are keyed by field name too: two fields may share a label
  const perResponse: Array<Map<string, string>> = responseData.map(() => new Map())

  for (const section of form.sections) {
    for (const field of section.fields) {
      const seen = new Set<string>()
      responseData.forEach((data, i) => {
        for (const answer of fieldAnswers(field, data, contexts[i] ?? {}, { blankRepeatable: true })) {
          const key = `${field.name}\u0000${answer.question}`
          perResponse[i].set(key, answer.value)
          if (!seen.has(key)) {
            seen.add(key)
            columnKeys.push(key)
            header.push(answer.question)
          }
        }
      })
    }
  }

  return { header, rows: perResponse.map((answers) => columnKeys.map((key) => answers.get(key) ?? "")) }
}

// ── JSON export ──────────────────────────────────────────────────────────────

export interface ResponseMeta {
  ldaFormId: number
  ldaId: number
  ldaName: string
  status: string
  submitted: string | null
}

/** Resolve a single field's raw value into a JSON-friendly value. */
function jsonScalar(field: Field, raw: string, ctx: LayoutContext): unknown {
  if (field.type === "toggle" || field.type === "checkbox") {
    return raw === "true" ? true : raw === "false" ? false : raw || null
  }
  if (field.type === "multiselect") return splitMultiValue(raw).map((v) => optionLabel(field, v, ctx))
  if (field.type === "radio" || field.type === "select") return raw ? optionLabel(field, raw, ctx) : null
  if (field.type === "fileUpload") {
    try {
      const files = JSON.parse(raw)
      if (Array.isArray(files)) return files
    } catch { /* plain value */ }
  }
  return raw || null
}

function jsonValue(field: Field, formData: FormData, ctx: LayoutContext): unknown {
  if (isCustomLayout(field)) {
    const view = layoutView(field, formData, ctx)
    return view ? Object.fromEntries(layoutAnswers(field, view)) : null
  }
  if (field.type === "repeatable" && field.template) {
    return repeatableIndices(formData[field.name] ?? "").map((idx) => {
      const entry: Record<string, unknown> = {}
      for (const tmpl of field.template ?? []) {
        if (SKIP_TYPES.has(tmpl.type)) continue
        const key = `${field.name}_${tmpl.name}_${idx}`
        if (tmpl.type === "group" && tmpl.fields?.length) {
          entry[labelOf(tmpl)] = Object.fromEntries(
            tmpl.fields.map((sub) => [sub.label, jsonScalar(sub, formData[`${key}_${sub.name}`] ?? "", ctx)]))
        } else {
          entry[labelOf(tmpl)] = jsonScalar(tmpl, formData[key] ?? "", ctx)
        }
      }
      return entry
    })
  }
  return jsonScalar(field, formData[field.name] ?? "", ctx)
}

/**
 * Template-shaped JSON export: the form's sections and questions, with each
 * question carrying the list of responses (LDA id, name, and value).
 * Group subfields become their own questions; repeatables export as arrays
 * of entry objects keyed by subfield label; custom layouts as objects keyed
 * by the same question names the CSV uses.
 */
export function buildJsonExport(
  form: Form,
  template: { id: number; name: string },
  responses: Array<ResponseMeta & { formData: FormData; context?: LayoutContext }>
) {
  const respond = (valueOf: (data: FormData, ctx: LayoutContext) => unknown) =>
    responses.map((r) => ({
      ldaFormId: r.ldaFormId,
      ldaId: r.ldaId,
      ldaName: r.ldaName,
      value: valueOf(r.formData, r.context ?? {}),
    }))

  return {
    template: { id: template.id, name: template.name, title: form.title },
    responseCount: responses.length,
    responses: responses.map(({ ldaFormId, ldaId, ldaName, status, submitted }) => ({
      ldaFormId, ldaId, ldaName, status, submitted,
    })),
    sections: form.sections.map((section) => ({
      title: section.title,
      questions: section.fields
        .filter((field) => !SKIP_TYPES.has(field.type) && field.layout !== "data-table" && field.show !== false)
        .flatMap((field) => {
          if (field.type === "group" && field.fields && !isCustomLayout(field)) {
            return field.fields
              .filter((sub) => !SKIP_TYPES.has(sub.type))
              .map((sub) => ({
                name: `${field.name}_${sub.name}`,
                label: `${labelOf(field)} – ${sub.label}`,
                type: sub.type,
                responses: respond((data, ctx) => jsonScalar(sub, data[`${field.name}_${sub.name}`] ?? "", ctx)),
              }))
          }
          return [{
            name: field.name,
            label: labelOf(field),
            type: field.layout ?? field.type,
            responses: respond((data, ctx) => jsonValue(field, data, ctx)),
          }]
        }),
    })),
  }
}

export function toCSV(rows: string[][]): string {
  return rows.map((r) => r.map((c) => `"${(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n")
}
