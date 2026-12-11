// Database reads for the dashboard. The numbers are worked out in the other lib/dashboard files.
import { prisma } from "@/db"
import { ldaWhere, type DashboardFilters } from "./filters"
import type { DashboardForm, ProvinceRef } from "./forms-shared"
import type { DashboardLda } from "./programme-officers"
import { caseTypesFromTemplate } from "./narrative-data"
import { narrativeFields, type TemplateField } from "./tabs"

export async function loadProvinces(): Promise<ProvinceRef[]> {
  return prisma.province.findMany({ orderBy: { id: "asc" }, select: { code: true, name: true, shortCode: true } })
}

/** Forms of these categories, from LDAs matching the filters. */
export async function loadForms(categoryKeys: string[], filters: DashboardFilters): Promise<DashboardForm[]> {
  const rows = await prisma.localDevelopmentAgencyForm.findMany({
    where: {
      formTemplate: { category: { key: { in: categoryKeys } } },
      localDevelopmentAgency: ldaWhere(filters),
    },
    select: {
      id: true, localDevelopmentAgencyId: true, submitted: true, approved: true, dueDate: true,
      fundingStart: true, createdById: true, formData: true,
      formStatus: { select: { label: true } },
      formTemplate: { select: { name: true, category: { select: { key: true } } } },
      createdBy: { select: { name: true } },
      localDevelopmentAgency: {
        select: {
          name: true, programmeOfficerId: true,
          programmeOfficer: { select: { name: true } },
          organisationDetail: { select: { physicalProvince: true } },
        },
      },
    },
    orderBy: { id: "asc" },
  })
  return rows.map((f) => ({
    id: f.id,
    ldaId: f.localDevelopmentAgencyId,
    ldaName: f.localDevelopmentAgency.name.trim(),
    province: f.localDevelopmentAgency.organisationDetail?.physicalProvince ?? null,
    poId: f.localDevelopmentAgency.programmeOfficerId,
    poName: f.localDevelopmentAgency.programmeOfficer?.name ?? null,
    categoryKey: f.formTemplate.category?.key ?? "",
    templateName: f.formTemplate.name,
    status: f.formStatus.label,
    submitted: f.submitted,
    approved: f.approved,
    dueDate: f.dueDate,
    periodStart: f.fundingStart,
    createdById: f.createdById,
    createdByName: f.createdBy?.name ?? null,
    formData: (f.formData ?? {}) as Record<string, unknown>,
  }))
}

export async function loadLdas(filters: DashboardFilters): Promise<DashboardLda[]> {
  const ldas = await prisma.localDevelopmentAgency.findMany({
    where: ldaWhere(filters),
    select: {
      id: true, name: true, organisationStatus: true, programmeOfficerId: true,
      programmeOfficer: { select: { name: true } },
      organisationDetail: { select: { physicalProvince: true } },
    },
    orderBy: { name: "asc" },
  })
  return ldas.map((l) => ({
    id: l.id,
    name: l.name.trim(),
    province: l.organisationDetail?.physicalProvince ?? null,
    active: l.organisationStatus === "active",
    poId: l.programmeOfficerId,
    poName: l.programmeOfficer?.name ?? null,
  }))
}

/** Forms per category key, across all LDAs. Decides which optional tabs show. */
export async function categoryCounts(): Promise<Record<string, number>> {
  const templates = await prisma.formTemplate.findMany({
    select: { category: { select: { key: true } }, _count: { select: { localDevelopmentAgencyForms: true } } },
  })
  const counts: Record<string, number> = {}
  for (const t of templates) {
    const key = t.category?.key
    if (key) counts[key] = (counts[key] ?? 0) + t._count.localDevelopmentAgencyForms
  }
  return counts
}

/** Questions of the Narrative Report templates that have forms, for deciding which tabs show. */
export async function narrativeTemplateFields(): Promise<TemplateField[]> {
  const templates = await prisma.formTemplate.findMany({
    where: { category: { key: "narrative_report" }, localDevelopmentAgencyForms: { some: {} } },
    select: { form: true },
  })
  return templates.flatMap((t) => narrativeFields(t.form))
}

/** Years the Year filter offers: from the oldest form to next year. */
export async function yearRange(): Promise<number[]> {
  const { _min } = await prisma.localDevelopmentAgencyForm.aggregate({ _min: { fundingStart: true } })
  const last = new Date().getUTCFullYear() + 1
  const first = Math.min(_min.fundingStart?.getUTCFullYear() ?? last - 1, last - 1)
  return Array.from({ length: last - first + 1 }, (_, i) => last - i)
}

/** Case types from the newest active Narrative Report template. */
export async function loadCaseTypes() {
  const template = await prisma.formTemplate.findFirst({
    where: { category: { key: "narrative_report" } },
    orderBy: [{ active: "desc" }, { id: "desc" }],
    select: { form: true },
  })
  return caseTypesFromTemplate(template?.form ?? null)
}

export async function loadFocusAreas(): Promise<Map<number, string>> {
  const rows = await prisma.focusArea.findMany({ select: { id: true, label: true } })
  return new Map(rows.map((r) => [r.id, r.label]))
}
