"use client"

import { StatusBadge } from "@/components/ui/status-badge"
import { Badge } from "../ui/badge"
import { Card, CardContent, CardHeader } from "../ui/card"
import { LocalDevelopmentAgencyFull, FundFull } from "@/types/models"
import { format } from "date-fns"
import dynamic from "next/dynamic"
import { Suspense } from "react"
import { AsyncFundList, FundListSkeleton } from "./fund-list"
import { usePermissions } from "@/hooks/use-permissions"
import { displayPlaceName } from "@/lib/place-names"
import { formatRand } from "@/lib/currency"
import { LDADetailsCard } from "./details-card"

// Dynamically import the map component to avoid SSR issues with Leaflet
const LDAMap = dynamic(
  () => import("@/components/ldas/map/lda-map"),
  { ssr: false }
);

interface Props {
  lda: LocalDevelopmentAgencyFull,
  funds: Promise<FundFull[]>
}

type FundAllocation = LocalDevelopmentAgencyFull["fundLocalDevelopmentAgencies"][number]

// Same allocation rule as the dashboard (lib/dashboard/entities.ts): an AD_HOC link uses its own
// amount, otherwise the fund's current default applies.
const allocationAmount = (funding: FundAllocation): number => {
  if (funding.amountType === "AD_HOC" && funding.amount) return Number(funding.amount)
  if (funding.fund.defaultAmount) return Number(funding.fund.defaultAmount)
  return 0
}



export const Overview: React.FC<Props> = ({ lda, funds }: Props) => {
  const { canViewFunds } = usePermissions()

  // Cancelled fund links don't count as funding received
  const fundAllocations = (lda.fundLocalDevelopmentAgencies || [])
    .filter(funding => funding.fundingStatus !== "Cancelled")
  const fundingRounds = fundAllocations.length
  const totalFunded = fundAllocations.reduce((sum, funding) => sum + allocationAmount(funding), 0)

  const currentYear = new Date().getFullYear()
  const currentYearFunding = fundAllocations
    .filter(funding => {
      const start = new Date(funding.fundingStart)
      const end = new Date(funding.fundingEnd)
      return start.getFullYear() <= currentYear && end.getFullYear() >= currentYear
    })
    .reduce((sum, funding) => sum + allocationAmount(funding), 0)

  // Format address from LDA details
  const formatAddress = (): string => {
    const details = lda.organisationDetail;
    if (!details) return "No address information";
    
    const addressParts = [];
    
    if (details.physicalComplexName) 
      addressParts.push(details.physicalComplexName);
    
    if (details.physicalStreet) 
      addressParts.push(details.physicalStreet);
    
    if (details.physicalCity) 
      addressParts.push(details.physicalCity);
    
    if (details.physicalDistrict)
      addressParts.push(displayPlaceName(details.physicalDistrict));

    if (details.physicalProvince)
      addressParts.push(displayPlaceName(details.physicalProvince));

    return addressParts.join(", ");
  };

  return (
    <div className="space-y-8">
      <h2 className="text-xl font-semibold">Organisational Overview</h2>
      
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-2">
        <div className="min-w-0">
          <LDADetailsCard lda={lda} />
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          {/* Funding Card */}
          <Card className="border border-slate-300">
            <CardHeader className="pb-2">
              <h3 className="text-lg font-medium">Funding</h3>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <div className="flex justify-between items-center">
                <span className="text-slate-900">Funding status:</span>
                <StatusBadge status={lda.fundingStatus?.label || "Unknown"} fallback="bg-blue-50" />
              </div>

              <div className="flex justify-between items-center">
                <span className="text-slate-900">Funding types:</span>
                <div className="space-x-2">
                  <Badge variant="outline">Core</Badge>
                  <Badge variant="outline">Project</Badge>
                </div>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-slate-900">Current core funding period:</span>
                <span>{lda.fundingStart && lda.fundingEnd ?
                  `${format(lda.fundingStart, 'dd/MM/yyyy')} - ${format(lda.fundingEnd, 'dd/MM/yyyy')}` :
                  "Not specified"}
                </span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-slate-900">Total funding rounds:</span>
                <span>{fundingRounds}</span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-slate-900">Project funders:</span>
                <div className="min-w-0 break-words text-right">
                  <Suspense fallback={<FundListSkeleton />}>
                    <AsyncFundList
                      fundsPromise={funds}
                      canViewFunds={canViewFunds}
                      ldaId={lda.id}
                      ldaName={lda.name}
                    />
                  </Suspense>
                </div>
              </div>

            </CardContent>
          </Card>

          {/* Location & Contact Card */}
          <Card className="border border-slate-300">
            <CardHeader className="pb-2">
              <h3 className="text-lg font-medium">Location & Contact</h3>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              {/* Map */}
              <div className="h-[200px] w-full rounded-md overflow-hidden border">
                {lda.organisationDetail?.latitude && lda.organisationDetail?.longitude ? (
                  <LDAMap
                    ldas={[lda]}
                    height="200px"
                    width="100%"
                  />
                ) : (
                  <div className="h-full w-full flex items-center justify-center bg-gray-100 text-gray-500">
                    No location data available
                  </div>
                )}
              </div>

              <div className="flex justify-between items-center">
                <span className="text-slate-900">Address:</span>
                <span className="text-right text-slate-700 underline">{formatAddress()}</span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-slate-900">Province:</span>
                {lda.organisationDetail?.physicalProvince ? (
                  <Badge variant="outline">
                    {displayPlaceName(lda.organisationDetail.physicalProvince)}
                  </Badge>
                ) : (
                  <span>-</span>
                )}
              </div>

              <div className="flex justify-between items-center">
                <span className="text-slate-900">Telephone:</span>
                <span className="text-right text-slate-700">{lda.organisationDetail?.contactNumber || "-"}</span>
              </div>

              <div className="flex justify-between items-center">
                <span className="text-slate-900">Website:</span>
                {lda.organisationDetail?.website ? (
                  <a
                    href={lda.organisationDetail.website}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-slate-700 underline"
                  >
                    {lda.organisationDetail.website}
                  </a>
                ) : (
                  <span>-</span>
                )}
              </div>

              <div className="flex justify-between items-center">
                <span className="text-slate-900">Email:</span>
                {lda.organisationDetail?.email ? (
                  <a
                    href={`mailto:${lda.organisationDetail.email}`}
                    className="text-slate-700 underline"
                  >
                    {lda.organisationDetail.email}
                  </a>
                ) : (
                  <span>-</span>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
      
      {/* Funding Overview Section */}
      <div className="space-y-4">
        <h2 className="text-xl font-semibold">Funding Overview</h2>
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Total Funding Card */}
          <Card>
            <CardContent className="pt-6 pb-4">
              <div className="space-y-1">
                <p className="text-sm text-gray-500">Total funded amount</p>
                <h3 className="text-2xl font-bold">{formatRand(totalFunded)}</h3>
                <p className="text-sm text-gray-500">{fundingRounds} Funding rounds</p>
              </div>
            </CardContent>
          </Card>

          {/* Current Year Funding */}
          <Card>
            <CardContent className="pt-6 pb-4">
              <div className="space-y-1">
                <p className="text-sm text-gray-500">Current year funding</p>
                <h3 className="text-2xl font-bold">{formatRand(currentYearFunding)}</h3>
                <p className="text-sm text-gray-500">Financial year {new Date().getFullYear()}</p>
              </div>
            </CardContent>
          </Card>

          {/* Per-fund allocations — one card per funding round (an LDA can only
              be linked once per fund, so these never duplicate a fund) */}
          {fundAllocations.map((funding, index) => (
            <Card key={funding.id || index}>
              <CardContent className="pt-6 pb-4">
                <div className="space-y-1">
                  <p className="text-sm text-gray-500">{funding.fund.name || 'Fund'} allocation</p>
                  <h3 className="text-2xl font-bold">{formatRand(allocationAmount(funding))}</h3>
                  <p className="text-sm text-gray-500">
                    {funding.amountType === "AD_HOC" ? "Ad hoc allocation" : "Default allocation"}
                  </p>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  )
}
