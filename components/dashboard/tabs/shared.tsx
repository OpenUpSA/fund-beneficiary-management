"use client"

import type { ReactNode } from "react"
import { Link } from "@/i18n/routing"
import { formatRand } from "@/lib/currency"
import { statusDisplay } from "@/lib/form-status"

export const rand = (n: number) => formatRand(n)
export const date = (v: string | Date | null | undefined) => (v ? new Date(v).toLocaleDateString("en-ZA") : "—")
export const status = (label: string) => statusDisplay(label)
export const percent = (part: number, whole: number) => (whole ? `${Math.round((100 * part) / whole)}%` : "—")
export const toDate = (v: string | Date | null | undefined) => (v ? new Date(v) : null)

const linkClass = "text-slate-700 underline underline-offset-2 hover:text-slate-950"

export const LdaLink = ({ id, name }: { id: number; name: string }) => (
  <Link href={`/dashboard/ldas/${id}`} className={linkClass}>{name}</Link>
)
export const FormLink = ({ ldaId, id, children }: { ldaId: number; id: number; children: ReactNode }) => (
  <Link href={`/dashboard/ldas/${ldaId}/funding-reports/${id}`} className={linkClass}>{children}</Link>
)
export const FunderLink = ({ id, name }: { id: number; name: string }) => (
  <Link href={`/dashboard/funders/${id}`} className={linkClass}>{name}</Link>
)
export const FundLink = ({ id, name }: { id: number; name: string }) => (
  <Link href={`/dashboard/funds/${id}`} className={linkClass}>{name}</Link>
)

export const Grid = ({ children, cols = 3 }: { children: ReactNode; cols?: 2 | 3 | 4 }) => (
  <div className={`grid grid-cols-1 gap-4 items-start ${cols === 4 ? "md:grid-cols-2 xl:grid-cols-4 print:grid-cols-4" : cols === 2 ? "md:grid-cols-2 print:grid-cols-2" : "md:grid-cols-3 print:grid-cols-3"}`}>{children}</div>
)
export const Note = ({ children }: { children: ReactNode }) => <p className="text-xs text-muted-foreground">{children}</p>
