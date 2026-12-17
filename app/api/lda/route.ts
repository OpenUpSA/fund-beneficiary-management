import { NextRequest, NextResponse } from "next/server"
import prisma from "@/db"
import { getServerSession } from "next-auth"
import { NEXT_AUTH_OPTIONS } from "@/lib/auth"
import { permissions } from "@/lib/permissions"

export const dynamic = "force-dynamic"
export const runtime = "nodejs"

export async function GET() {

  const session = await getServerSession(NEXT_AUTH_OPTIONS);
  const user = session?.user || null
  const canViewAllLDAs = permissions.canViewAllLDAs(user)

  const where = canViewAllLDAs
    ? {}
    : {
      id: { in: user?.ldaIds ?? [] }, // or use relation-based ACL here instead
    };

  const records = await prisma.localDevelopmentAgency.findMany({
    where,
    select: {
      id: true,
      name: true,
      fundingStatusId: true,
      organisationStatus: true,
      developmentStageId: true,
      locationId: true,
      programmeOfficerId: true,
      fundingStatus: { select: { id: true, label: true } },
      developmentStage: { select: { id: true, label: true } },
      focusAreas: { select: { id: true, label: true, icon: true } },
      programmeOfficer: { select: { id: true, name: true } },
      fundLocalDevelopmentAgencies: { select: { fund: { select: { id: true, name: true } } } },
      organisationDetail: {
        select: {
          physicalProvince: true,
          physicalStreet: true,
          physicalComplexName: true,
          physicalComplexNumber: true,
          physicalCity: true,
          physicalPostalCode: true,
          physicalDistrict: true,
          latitude: true,
          longitude: true,
        },
      },
    },
  });

  return NextResponse.json(records);
}

export async function POST(req: NextRequest) {
  try {

    const session = await getServerSession(NEXT_AUTH_OPTIONS);
    const user = session?.user || null
    const canCreateLDA = permissions.canCreateLDA(user)

    if (!canCreateLDA) {
      return NextResponse.json({ error: "Permission denied" }, { status: 403 })
    }
    
    const data = await req.json()
    // The chosen programme officer; a PO who leaves it empty becomes the LDA's officer,
    // so they can go on editing the LDA they added
    const chosenOfficerId = parseInt(data.programmeOfficerId)
    const programmeOfficerId = Number.isInteger(chosenOfficerId)
      ? chosenOfficerId
      : user && permissions.isProgrammeOfficer(user) ? parseInt(user.id) : undefined
    const query = {
      data: {
        name: data.name,
        about: data.about,
        ...(programmeOfficerId !== undefined && {
          programmeOfficer: { connect: { id: programmeOfficerId } },
        }),
        developmentStage: {
          connect: { id: parseInt(data.developmentStageId) }
        },
        totalFundingRounds: data.totalFundingRounds,
        focusAreas: data.focusAreas && data.focusAreas.length > 0 ? {
          connect: data.focusAreas.map((focusAreaId: number) => ({ id: focusAreaId })),
        } : undefined,
        registrationStatus: data.registrationStatus,
        registrationCode: data.registrationCode,
        registrationDate: data.registrationDate,
        organisationStatus: data.organisationStatus,
        organisationDetail: {
          create: {
            contactNumber: data.contactNumber || '',
            email: data.email || '',
            website: data.website || '',
            physicalStreet: data.physicalStreet || '',
            physicalComplexName: data.physicalComplexName || '',
            physicalComplexNumber: data.physicalComplexNumber || '',
            physicalCity: data.physicalCity || '',
            physicalPostalCode: data.physicalPostalCode || '',
            physicalProvince: data.physicalProvince || '',
            physicalDistrict: data.physicalDistrict || '',
            useDifferentPostalAddress: data.useDifferentPostalAddress || false,
            postalStreet: data.useDifferentPostalAddress ? data.postalStreet : data.physicalStreet || '',
            postalComplexName: data.useDifferentPostalAddress ? data.postalComplexName : data.physicalComplexName || '',
            postalComplexNumber: data.useDifferentPostalAddress ? data.postalComplexNumber : data.physicalComplexNumber || '',
            postalCity: data.useDifferentPostalAddress ? data.postalCity : data.physicalCity || '',
            postalProvince: data.useDifferentPostalAddress ? data.postalProvince : data.physicalProvince || '',
            postalDistrict: data.useDifferentPostalAddress ? data.postalDistrict : data.physicalDistrict || '',
            postalCode: data.useDifferentPostalAddress ? data.postalCode : data.physicalPostalCode || '',
            latitude: data.latitude || null,
            longitude: data.longitude || null,
            mapAddress: data.mapAddress || '',
          }
        },
        operations: { create: {} },
      },
    }
    const record = await prisma.localDevelopmentAgency.create(query)

    return NextResponse.json(record)
  } catch (error) {
    console.error("Failed to create LDA:", error);
    return NextResponse.json({ error: "Failed to create", detail: (error as Error).message }, { status: 500 });
  }
}