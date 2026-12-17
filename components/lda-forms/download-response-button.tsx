"use client"

import { DownloadIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Form } from "@/types/forms"
import { buildResponseRows, toCSV, FormData, LayoutContext } from "@/lib/form-response-export"

interface Props {
  title: string
  form: Form
  formData: FormData
  context?: LayoutContext
}

export function DownloadResponseButton({ title, form, formData, context }: Props) {
  const handleDownload = () => {
    const csv = toCSV(buildResponseRows(form, formData, context))
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = url
    a.download = `${title.replace(/\s+/g, "_")}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <Button variant="outline" onClick={handleDownload}>
      <span className="hidden md:inline">Download Response</span>
      <DownloadIcon />
    </Button>
  )
}
