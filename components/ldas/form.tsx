"use client"

import { zodResolver } from "@hookform/resolvers/zod"
import { useForm } from "react-hook-form"

// Import the form schema
import { FormSchema, FormValues } from "./manage-lda/form-schema"

import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Form } from "@/components/ui/form"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"

import { FocusArea, DevelopmentStage } from '@prisma/client'
import { UserWithLDAsBasic } from '@/types/models'
import { LocalDevelopmentAgencyFull, Province } from '@/types/models'
import { usePermissions } from '@/hooks/use-permissions'
import { useSession } from "next-auth/react"

import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { PlusIcon, SettingsIcon } from "lucide-react"
import { useState, useCallback, useEffect } from "react"
import { LDA_TERMINOLOGY } from "@/constants/lda"


// Import tab components
import { AdminTab } from "./manage-lda/admin"
import { DetailsTab } from "./manage-lda/details"
import { OperationsTab } from "./manage-lda/operations"
import { StaffTab } from "./manage-lda/staff"
import { AccessTab } from "./manage-lda/access"
import { ManageTab } from "./manage-lda/manage"
import { LogoUpload, LogoChange } from "./manage-lda/logo-upload"
import { getUploadErrorMessage } from "@/lib/upload-error"


interface FormDialogProps {
  lda?: LocalDevelopmentAgencyFull
  focusAreas: FocusArea[]
  developmentStages: DevelopmentStage[]
  programmeOfficers: UserWithLDAsBasic[]
  provinces: Province[]
  callback: (ldaId?: number) => void
}

// FormSchema is now imported from form-schema.ts

export function FormDialog({ lda, focusAreas, developmentStages, programmeOfficers, provinces, callback }: FormDialogProps) {
  const [open, setOpen] = useState(false);
  const [logoChange, setLogoChange] = useState<LogoChange>({});

  const { canCreateLDA, canManageLDA, isSuperUser, isProgrammeOfficer, currentUser } = usePermissions()
  const { update: updateSession } = useSession()
  
  const [operationsData, setOperationsData] = useState(
    {
      vision: { 
        value: lda?.operations?.vision ?? '',
        originalValue: lda?.operations?.vision ?? '',
        edited: false
      },
      mission: { 
        value: lda?.operations?.mission ?? '',
        originalValue: lda?.operations?.mission ?? '',
        edited: false
      },
      objectives: { 
        value: lda?.operations?.objectives ?? '',
        originalValue: lda?.operations?.objectives ?? '',
        edited: false
      },
      programmaticAreas: { 
        value: lda?.operations?.programmaticAreas ?? '',
        originalValue: lda?.operations?.programmaticAreas ?? '',
        edited: false
      },
      climateFocus: { 
        value: lda?.operations?.climateFocus ?? '',
        originalValue: lda?.operations?.climateFocus ?? '',
        edited: false
      },
      youthFocus: { 
        value: lda?.operations?.youthFocus ?? '',
        originalValue: lda?.operations?.youthFocus ?? '',
        edited: false
      },
      genderFocus: { 
        value: lda?.operations?.genderFocus ?? '',
        originalValue: lda?.operations?.genderFocus ?? '',
        edited: false
      },
      fundraisingStrategies: { 
        value: lda?.operations?.fundraisingStrategies ?? '',
        originalValue: lda?.operations?.fundraisingStrategies ?? '',
        edited: false
      },
      partnershipsWithinOutside: { 
        value: lda?.operations?.partnershipsWithinOutside ?? '',
        originalValue: lda?.operations?.partnershipsWithinOutside ?? '',
        edited: false
      },
      ensureOrgNotReliantOnScatOnly: { 
        value: lda?.operations?.ensureOrgNotReliantOnScatOnly ?? '',
        originalValue: lda?.operations?.ensureOrgNotReliantOnScatOnly ?? '',
        edited: false
      },
      nationalAdvocacyStrategies: { 
        value: lda?.operations?.nationalAdvocacyStrategies ?? '',
        originalValue: lda?.operations?.nationalAdvocacyStrategies ?? '',
        edited: false
      },
      monitoringAndLearning: { 
        value: lda?.operations?.monitoringAndLearning ?? '',
        originalValue: lda?.operations?.monitoringAndLearning ?? '',
        edited: false
      },
    }
  );

  async function handleOperationSave(field: string, value: string) {
    if (!lda) return;

    const currentOperations = operationsData;
    const updatedOperations = { ...operationsData, [field]: { 
      value,
      originalValue: value,
      edited: false 
    } };
    setOperationsData(updatedOperations);

    const toastId = toast.loading(`Saving organisation operations info...`);
    try {
      const response = await fetch(`/api/lda/${lda.id}/operations`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ [field]: value }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || `Failed to save ${field.replace(/([A-Z])/g, ' $1').toLowerCase()}`);
      }
      callback(lda.id);
      toast.dismiss(toastId);
      toast.success(`Organisation operations info saved successfully`);
    } catch (error) {
      console.error(`Error saving ${field}:`, error);
      toast.dismiss(toastId);
      toast.error(error instanceof Error ? error.message : `Failed to save ${field.replace(/([A-Z])/g, ' $1').toLowerCase()}`);
      setOperationsData(currentOperations);
    }
  }

  const handleOperationChange = useCallback((fieldName: string, value: string, isEdited: boolean) => {
    setOperationsData(prevData => ({
      ...prevData,
      [fieldName]: {
        ...(prevData[fieldName as keyof typeof prevData] || {}),
        value,
        edited: isEdited,
      },
    }));
  }, [setOperationsData]);

  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      name: lda ? lda.name : '',
      about: lda ? lda.about : '',
      registrationStatus: lda?.registrationStatus ?? 'not_registered', 
      registrationCode: lda?.registrationCode ?? '',
      registrationDate: lda?.registrationDate ? new Date(lda.registrationDate) : undefined,
      focusAreas: lda?.focusAreas?.map(fa => fa.id) ?? [],
      developmentStageId: lda?.developmentStageId?.toString() ?? undefined,
      // A programme officer adding an LDA looks after it unless they pick someone else
      programmeOfficerId: lda ? lda.programmeOfficerId?.toString() ?? undefined : isProgrammeOfficer() && currentUser ? String(currentUser.id) : undefined,
      organisationStatus: lda?.organisationStatus ?? 'active',
      contactNumber: lda?.organisationDetail?.contactNumber ?? '',
      email: lda?.organisationDetail?.email ?? '',
      website: lda?.organisationDetail?.website ?? '',
      physicalStreet: lda?.organisationDetail?.physicalStreet ?? '',
      physicalComplexName: lda?.organisationDetail?.physicalComplexName ?? '',
      physicalComplexNumber: lda?.organisationDetail?.physicalComplexNumber ?? '',
      physicalCity: lda?.organisationDetail?.physicalCity ?? '',
      physicalPostalCode: lda?.organisationDetail?.physicalPostalCode ?? '',
      physicalProvince: lda?.organisationDetail?.physicalProvince ?? '',
      physicalDistrict: lda?.organisationDetail?.physicalDistrict ?? '',
      useDifferentPostalAddress: lda?.organisationDetail?.useDifferentPostalAddress ?? false,
      postalStreet: lda?.organisationDetail?.postalStreet ?? '',
      postalComplexName: lda?.organisationDetail?.postalComplexName ?? '',
      postalComplexNumber: lda?.organisationDetail?.postalComplexNumber ?? '',
      postalCity: lda?.organisationDetail?.postalCity ?? '',
      postalCode: lda?.organisationDetail?.postalCode ?? '',
      postalProvince: lda?.organisationDetail?.postalProvince ?? '',
      postalDistrict: lda?.organisationDetail?.postalDistrict ?? '',
      country: lda?.organisationDetail?.country ?? '',
      region: lda?.organisationDetail?.region ?? '',
      // undefined (not 0): an LDA without coordinates must stay without
      // coordinates on save — 0,0 is a real point in the Atlantic.
      latitude: lda?.organisationDetail?.latitude ?? undefined,
      longitude: lda?.organisationDetail?.longitude ?? undefined,
      mapAddress: lda?.organisationDetail?.mapAddress ?? '',
    },
  })

  // The session may load after the form: fill in the programme officer once it does
  const poId = !lda && isProgrammeOfficer() && currentUser ? String(currentUser.id) : undefined
  useEffect(() => {
    if (poId && !form.getValues("programmeOfficerId")) form.setValue("programmeOfficerId", poId)
  }, [poId, form])

  async function onSubmit(data: FormValues) {
    let toastId;

    try {
      if (lda) {
        toastId = toast.loading(LDA_TERMINOLOGY.updatingMessage)
        let body: BodyInit = JSON.stringify(data)
        let headers: HeadersInit | undefined = { "Content-Type": "application/json" }
        if (logoChange.file || logoChange.remove) {
          const multipart = new FormData()
          multipart.set("data", JSON.stringify(data))
          if (logoChange.file) multipart.set("logo", logoChange.file)
          if (logoChange.remove) multipart.set("removeLogo", "true")
          body = multipart
          headers = undefined
        }
        const response = await fetch(`/api/lda/${lda.id}`, {
          method: "PUT",
          headers,
          body,
        })
        
        if (!response.ok) {
          throw new Error(await getUploadErrorMessage(response, LDA_TERMINOLOGY.updateError))
        }
        
        toast.dismiss(toastId)
        toast.success(LDA_TERMINOLOGY.updatedSuccess)
        await callback(lda.id)
      } else {
        toastId = toast.loading(LDA_TERMINOLOGY.creatingMessage)
        const response = await fetch(`/api/lda`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(data),
        })
        
        if (!response.ok) {
          const errorData = await response.json()
          throw new Error(errorData.error || LDA_TERMINOLOGY.createError)
        }

        toast.dismiss(toastId)
        toast.success(LDA_TERMINOLOGY.createdSuccess)
        // A PO's LDA list is kept in their session: reload it so they can edit the LDA they look after
        if (isProgrammeOfficer()) await updateSession({ refreshLdaIds: true }).catch(() => undefined)
        await callback()
      }
      setLogoChange({})
      setOpen(false)
      
    } catch (error) {
      toast.dismiss(toastId)
      toast.error(error instanceof Error ? error.message : 'An unexpected error occurred')
      setOpen(true) // Reopen the dialog to allow corrections
    }
  }

  function handleOpenChange(nextOpen: boolean) {
    if (form.formState.isSubmitting) return
    setLogoChange({})
    setOpen(nextOpen)
  }

  // Permission checks
  if (!lda && !canCreateLDA()) {
    // Hide Add LDA button if user can't create LDAs (SuperUsers, Admins and Programme Officers can)
    return null
  }

  if (lda && !canManageLDA(lda.id)) {
    // Hide Manage LDA button if user doesn't have permission to manage this specific LDA
    return null
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button className="gap-2 items-center" size="default">
          {lda ? <>
              <SettingsIcon className="h-4 w-4" />
              <span>{LDA_TERMINOLOGY.manageLabel}</span>
            </>
            : <>
              <PlusIcon className="h-4 w-4" />
              <span>{LDA_TERMINOLOGY.addLabel}</span>
            </>}
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-2xl w-full p-0 gap-0 flex flex-col">
        <DialogHeader className="p-5 border-b">
          <DialogTitle>{lda ? LDA_TERMINOLOGY.manageLabel : LDA_TERMINOLOGY.createLabel}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit, (errors) => {
                // Show validation errors in toast
                const errorFields = Object.keys(errors);
                if (errorFields.length > 0) {
                  const errorMessages = errorFields.map(field => {
                    const fieldName = field.replace(/([A-Z])/g, ' $1').toLowerCase();
                    return `${fieldName}: ${errors[field as keyof typeof errors]?.message || 'Invalid value'}`;
                  });
                  toast.error(
                    <div>
                      <p className="font-semibold mb-1">Please fix the following errors:</p>
                      <ul className="list-disc pl-4">
                        {errorMessages.map((msg, i) => <li key={i}>{msg}</li>)}
                      </ul>
                    </div>
                  );
                }
              })} className="flex-grow contents">
            <div className="flex-grow overflow-y-auto">
              <Tabs defaultValue="admin">
                <div className="bg-gray-100 p-2 px-4 sticky top-0 z-10">
                  <div className="max-w-[90vw] overflow-x-auto">
                    <TabsList className="gap-2">
                      <TabsTrigger value="admin" className="data-[state=active]:bg-white data-[state=active]:shadow-sm">Admin</TabsTrigger>
                      <TabsTrigger value="details" className="data-[state=active]:bg-white data-[state=active]:shadow-sm">Details</TabsTrigger>
                      {lda && <TabsTrigger value="operations" className="data-[state=active]:bg-white data-[state=active]:shadow-sm">Operations</TabsTrigger>}
                      {lda && <TabsTrigger value="staff" className="data-[state=active]:bg-white data-[state=active]:shadow-sm">Staff & Board</TabsTrigger>}
                      {lda && <TabsTrigger value="access" className="data-[state=active]:bg-white data-[state=active]:shadow-sm">User Access</TabsTrigger>}
                      {lda && isSuperUser() && <TabsTrigger value="manage" className="data-[state=active]:bg-white data-[state=active]:shadow-sm">Manage</TabsTrigger>}
                    </TabsList>
                  </div>
                </div>
                
                {/* Scrollable Content Area */}
                <div className="overflow-y-auto px-6 py-4" style={{ maxHeight: 'calc(90vh - 220px)' }}>
                  <TabsContent value="admin">
                    <AdminTab 
                      form={form}
                      focusAreas={focusAreas}
                      developmentStages={developmentStages}
                      programmeOfficers={programmeOfficers}
                      logoField={lda && (
                        <LogoUpload
                          currentLogo={lda.logo}
                          name={lda.name}
                          value={logoChange}
                          onChange={setLogoChange}
                          disabled={form.formState.isSubmitting}
                        />
                      )}
                    />
                  </TabsContent>
                  <TabsContent value="details">
                    <DetailsTab 
                      form={form} 
                      provinces={provinces} 
                    />
                  </TabsContent>
                  {lda && (
                    <>
                      <TabsContent value="operations">
                        <OperationsTab
                          operationsData={operationsData}
                          onSave={handleOperationSave}
                          onChange={handleOperationChange}
                        />
                      </TabsContent>
                      <TabsContent value="staff">
                        <StaffTab staffMembers={lda.staffMembers ?? []} ldaId={lda.id} callback={callback}/>
                      </TabsContent>
                      <TabsContent value="access">
                        <AccessTab userAccess={lda.userAccess ?? []} ldaId={lda.id} callback={callback}/>
                      </TabsContent>
                      {isSuperUser() && (
                        <TabsContent value="manage">
                          <ManageTab ldaId={lda.id} ldaName={lda.name} callback={callback}/>
                        </TabsContent>
                      )}
                    </>
                  )}
                </div>
              </Tabs>
            </div>
            <DialogFooter className="flex sm:justify-between flex-col sm:flex-row gap-2 px-4 pb-4 pt-2 border-t mt-auto">
              <Button type="button" onClick={() => handleOpenChange(false)} disabled={form.formState.isSubmitting} variant="secondary" className="sm:order-1 order-2">Cancel</Button>
              <Button type="submit" disabled={form.formState.isSubmitting} className="sm:order-2 order-1">{form.formState.isSubmitting ? "Saving…" : lda ? "Save and close" : LDA_TERMINOLOGY.createLabel}</Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
