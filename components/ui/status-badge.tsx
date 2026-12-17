import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"

// One look for status chips across the app: active is green, switched off is grey
const TONES: Record<string, string> = {
  active: "bg-green-50 text-green-700 border-green-200",
  paused: "bg-orange-50 text-orange-700 border-orange-200",
  inactive: "bg-gray-50 text-gray-600 border-gray-200",
  archived: "bg-gray-50 text-gray-600 border-gray-200",
  cancelled: "bg-gray-50 text-gray-600 border-gray-200",
}

/** The chip classes for a status label; other labels keep `fallback`. */
export const statusTone = (status: string, fallback = "") => TONES[status.trim().toLowerCase()] ?? fallback

export function StatusBadge({ status, className, fallback }: { status: string; className?: string; fallback?: string }) {
  return (
    <Badge variant="outline" className={cn(statusTone(status, fallback), className)}>
      {status}
    </Badge>
  )
}
