import { Prisma } from "@prisma/client"

export type UserFull = Prisma.UserGetPayload<{
  include: {
    localDevelopmentAgencies: true
    ldaMembership: {
      include: { localDevelopmentAgency: { select: { id: true, name: true } } }
    }
  }
}>

// Lightweight user type for lists: matches /api/user GET select
export type UserWithLDAsBasic = Prisma.UserGetPayload<{
  select: {
    id: true
    name: true
    email: true
    role: true
    approved: true
    createdAt: true
    updatedAt: true
    localDevelopmentAgencies: {
      select: { id: true, name: true }
    }
    ldaMembership: {
      select: {
        localDevelopmentAgency: { select: { id: true, name: true } }
      }
    }
  }
}>

// The Users page list: as above, plus password status (admins only)
export type UserListItem = UserWithLDAsBasic & import('@/lib/password-status').PasswordStatus

// All LDAs a user is linked to: the one they belong to as a member plus any
// they are programme officer of (deduped, membership first).
export function userLinkedLDAs(user: {
  localDevelopmentAgencies: { id: number; name: string }[]
  ldaMembership?: { localDevelopmentAgency: { id: number; name: string } } | null
}): { id: number; name: string }[] {
  const ldas = [
    ...(user.ldaMembership ? [user.ldaMembership.localDevelopmentAgency] : []),
    ...user.localDevelopmentAgencies,
  ]
  return ldas.filter((lda, i) => ldas.findIndex((l) => l.id === lda.id) === i)
}

export type FunderFullWithoutFundFunders = Prisma.FunderGetPayload<{
  include: {
    focusAreas: true,
    organisationDetail: true,
    fundFunders: false
  }
}>

// Base FunderFull type from Prisma
type FunderFullBase = Prisma.FunderGetPayload<{
  include: {
    focusAreas: true,
    organisationDetail: true,
    fundFunders: {
      include: {
        fund: true
      }
    }
  }
}>

export type FundWithFocusAreas = Prisma.FundGetPayload<{
  include: {
    focusAreas: true,
  }
}>

export type FunderWithFocusAreas = Prisma.FunderGetPayload<{
  include: {
    focusAreas: true
  }
}>

export type FunderFull = Prisma.FunderGetPayload<{
  include: {
    focusAreas: true,
    organisationDetail: true,
    fundFunders: {
      include: {
        fund: {
          include: {
            focusAreas: true
          }
        }
      }
    }
  }
}>

// Extended FundFull type with transformed API response properties
export type LimitedFundModel = Prisma.FundGetPayload<{
  include: {
    focusAreas: true,
    fundFunders: {
      select: {
        id: true,
      }
    },
    fundLocalDevelopmentAgencies: {
      select: {
        id: true,
        fundingStatus: true,
        amount: true
      }
    }
  }
}>

export type FundFull = Prisma.FundGetPayload<{
  include: {
    focusAreas: true,
    organisationDetail: true,
    fundFunders: {
      include: {
        funder: true
      }
    },
    fundLocalDevelopmentAgencies: {
      include: {
        localDevelopmentAgency: true,
        fund: {
          select: {
            name: true,
            id: true
          }
        }
      }
    }
  }
}>

// Slim type for the LDA list page and map — only fields needed for display/filtering
export type LocalDevelopmentAgencyListItem = Prisma.LocalDevelopmentAgencyGetPayload<{
  select: {
    id: true
    name: true
    fundingStatusId: true
    organisationStatus: true
    developmentStageId: true
    locationId: true
    programmeOfficerId: true
    fundingStatus: { select: { id: true; label: true } }
    developmentStage: { select: { id: true; label: true } }
    focusAreas: { select: { id: true; label: true; icon: true } }
    programmeOfficer: { select: { id: true; name: true } }
    fundLocalDevelopmentAgencies: { select: { fund: { select: { id: true; name: true } } } }
    organisationDetail: {
      select: {
        physicalProvince: true
        physicalStreet: true
        physicalComplexName: true
        physicalComplexNumber: true
        physicalCity: true
        physicalPostalCode: true
        physicalDistrict: true
        latitude: true
        longitude: true
      }
    }
  }
}>

export type LocalDevelopmentAgencyFull = Prisma.LocalDevelopmentAgencyGetPayload<{
  include: {
    fundingStatus: true,
    location: true,
    focusAreas: true,
    developmentStage: true,
    programmeOfficer: true,
    organisationDetail: true,
    contacts: true,
    media: {
      include: {
        localDevelopmentAgency: {
          include: {
            focusAreas: true,
            developmentStage: true
          }
        }
      }
    }
    documents: {
      include: {
        localDevelopmentAgency: {
          include: {
            focusAreas: true,
            developmentStage: true
          }
        }
      }
    }
    operations: true,
    userAccess: true,
    staffMembers: true,
    fundLocalDevelopmentAgencies: {
      include: {
        fund: true
      }
    }
  }
}>

export type FormCategoryWithTemplates = Prisma.FormCategoryGetPayload<{
  include: {
    templates: {
      select: {
        id: true
        name: true
        active: true
        templateType: true
        description: true
        createdAt: true
        updatedAt: true
        _count: { select: { reportOverrides: true, localDevelopmentAgencyForms: true } }
      }
    }
    reportRules: { include: { _count: { select: { overrides: true, plannedReports: true } } } }
  }
}>

export type FormTemplateWithRelations = Prisma.FormTemplateGetPayload<{
  include: {
    category: true
    localDevelopmentAgencyForms: {
      include: {
        localDevelopmentAgency: true
      }
    }
  }
}>

export type LocalDevelopmentAgencyFormWithRelations = Prisma.LocalDevelopmentAgencyFormGetPayload<{
  include: {
    localDevelopmentAgency: true
  }
}>

export type MediaFull = Prisma.MediaGetPayload<{
  include: {
    localDevelopmentAgency: {
      include: {
        focusAreas: true,
        developmentStage: true
      }
    }
    createdBy: true
    mediaSourceType: true
  }
}>

export type DocumentFull = Prisma.DocumentGetPayload<{
  include: {
    localDevelopmentAgency: {
      include: {
        focusAreas: true,
        developmentStage: true
      }
    }
    createdBy: true
  }
}>

export type LocalDevelopmentAgencyFormFull = Prisma.LocalDevelopmentAgencyFormGetPayload<{
  include: {
    localDevelopmentAgency: {
      include: {
        focusAreas: true,
        developmentStage: true
      }
    }
    formStatus: true
    formTemplate: true
  }
}>

// Lightweight type for list views — omits large JSON blobs (formData, formTemplate.form)
export type LocalDevelopmentAgencyFormListItem = Prisma.LocalDevelopmentAgencyFormGetPayload<{
  omit: { formData: true }
  include: {
    localDevelopmentAgency: {
      include: {
        focusAreas: true,
        developmentStage: true,
        organisationDetail: true
      }
    }
    formStatus: true
    formTemplate: {
      omit: { form: true }
    }
    plannedAs: { select: { label: true } }
  }
}>

export type FundForFunder = Prisma.FundFunderGetPayload<{
  include: {
    fund: {
      include: {
        focusAreas: true,
      }
    }
  }
}>

export type FunderForFund = Prisma.FundFunderGetPayload<{
  include: {
    funder: true
  }
}>

export type FundedLDAs = Prisma.FundLocalDevelopmentAgencyGetPayload<{
  include: {
    localDevelopmentAgency: true,
    fund: {
      select: {
        name: true,
        id: true
      }
    }
  }
}>

// Use object instead of {} to satisfy lint rule
export type Province = Prisma.ProvinceGetPayload<object>
