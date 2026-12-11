"use client"

import { useState, useMemo, useCallback, useDeferredValue, useTransition } from "react"
import { format } from "date-fns"
import { useTranslations } from "next-intl"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Mail } from "lucide-react"

import { Card, CardContent } from "@/components/ui/card"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { FilterBar } from "@/components/ui/filter-bar"
import { FilterOption } from "@/components/ui/filter-button"
import { Link } from "@/i18n/routing"
import { LDA_TERMINOLOGY } from "@/constants/lda"
import { UserListItem, userLinkedLDAs } from "@/types/models"
import { MAX_INVITES_PER_REQUEST } from "@/lib/password-status"
import type { InviteResult } from "@/app/api/user/send-invites/route"

const ROLES = ['USER', 'PROGRAMME_OFFICER', 'ADMIN', 'SUPER_USER'] as const

interface FilteredUsersProps {
  users: UserListItem[]
}

type PasswordState = 'set' | 'invited' | 'expired' | 'not_set'

const PASSWORD_STATES: FilterOption[] = [
  { id: 'set', label: 'Set' },
  { id: 'invited', label: 'Invited' },
  { id: 'expired', label: 'Invite expired' },
  { id: 'not_set', label: 'Not set' },
]

function passwordState(user: UserListItem): PasswordState {
  if (user.passwordSet) return 'set'
  if (user.inviteExpiresAt && new Date(user.inviteExpiresAt) > new Date()) return 'invited'
  if (user.invitedAt) return 'expired'
  return 'not_set'
}

function PasswordBadge({ user }: { user: UserListItem }) {
  switch (passwordState(user)) {
    case 'set':
      return <Badge variant="outline">Set</Badge>
    case 'invited':
      return (
        <Badge variant="secondary" title={`Link expires ${format(new Date(user.inviteExpiresAt!), 'PPp')}`}>
          Invited {format(new Date(user.invitedAt!), 'd MMM')}
        </Badge>
      )
    case 'expired':
      return <Badge variant="secondary" title={`Invited ${format(new Date(user.invitedAt!), 'PPp')}`}>Invite expired</Badge>
    default:
      return <Badge variant="secondary">Not set</Badge>
  }
}

export function FilteredUsers({ users }: FilteredUsersProps) {
  const tC = useTranslations('common')
  const [, startTransition] = useTransition()
  const [searchTerm, setSearchTerm] = useState("")
  const [activeFilters, setActiveFilters] = useState<Record<string, FilterOption[]>>({})
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [sending, setSending] = useState(false)
  const router = useRouter()

  // Defer filtering while the user types -> smoother input
  const deferredSearch = useDeferredValue(searchTerm)

  // Role label matches the table (LDA terminology for USER, translations otherwise)
  const roleLabel = useCallback(
    (role: string) => (role === 'USER' ? LDA_TERMINOLOGY.userRole : tC(`roles.${role}`)),
    [tC]
  )

  // Each user's linked LDAs: membership (LDA users) + PO assignments, deduped
  const usersWithLdas = useMemo(
    () => users.map((user) => ({ ...user, ldas: userLinkedLDAs(user) })),
    [users]
  )

  const filterConfigs = useMemo(() => {
    // LDA options: union of every LDA linked to any listed user
    const ldaOptions = new Map<number, string>()
    for (const user of usersWithLdas) {
      for (const lda of user.ldas) ldaOptions.set(lda.id, lda.name)
    }
    return [
      {
        type: 'role',
        label: 'Role',
        options: ROLES.map((role) => ({ id: role, label: roleLabel(role) })),
      },
      {
        type: 'lda',
        label: LDA_TERMINOLOGY.shortName,
        options: [...ldaOptions]
          .sort((a, b) => a[1].localeCompare(b[1]))
          .map(([id, label]) => ({ id: String(id), label })),
      },
      {
        type: 'approved',
        label: 'Approved',
        options: [
          { id: 'true', label: 'Yes' },
          { id: 'false', label: 'No' },
        ] as FilterOption[],
      },
      {
        type: 'password',
        label: 'Password',
        options: PASSWORD_STATES,
      },
    ]
  }, [usersWithLdas, roleLabel])

  const filteredUsers = useMemo(() => {
    const query = deferredSearch.trim().toLowerCase()
    return usersWithLdas.filter((user) => {
      // Search matches name, email or any linked LDA name
      const searchMatch =
        query === "" ||
        user.name.toLowerCase().includes(query) ||
        user.email.toLowerCase().includes(query) ||
        user.ldas.some((lda) => lda.name.toLowerCase().includes(query))

      const filtersMatch = Object.entries(activeFilters).every(([filterKey, selectedOptions]) => {
        if (selectedOptions.length === 0) return true
        switch (filterKey) {
          case 'role':
            return selectedOptions.some((option) => String(option.id) === user.role)
          case 'lda':
            return selectedOptions.some((option) =>
              user.ldas.some((lda) => String(lda.id) === String(option.id))
            )
          case 'approved':
            return selectedOptions.some((option) => String(option.id) === String(user.approved))
          case 'password':
            return selectedOptions.some((option) => option.id === passwordState(user))
          default:
            return true
        }
      })

      return searchMatch && filtersMatch
    })
  }, [usersWithLdas, deferredSearch, activeFilters])

  const handleSearch = useCallback((value: string) => {
    startTransition(() => setSearchTerm(value))
  }, [])

  const handleFilterChange = useCallback((filterKey: string, selectedOptions: FilterOption[]) => {
    startTransition(() => {
      setActiveFilters((prev) => ({ ...prev, [filterKey]: selectedOptions }))
    })
  }, [])

  const handleResetFilters = useCallback(() => {
    startTransition(() => setActiveFilters({}))
  }, [])

  // Bulk actions apply to the selected users that the filters still show
  const selectedUsers = useMemo(
    () => filteredUsers.filter((user) => selected.has(user.id)),
    [filteredUsers, selected]
  )
  const toInvite = selectedUsers.filter((user) => !user.passwordSet)
  const allShownSelected = filteredUsers.length > 0 && selectedUsers.length === filteredUsers.length

  const toggleUser = (id: number, checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      if (checked) next.add(id)
      else next.delete(id)
      return next
    })
  }

  const toggleAllShown = (checked: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev)
      for (const user of filteredUsers) {
        if (checked) next.add(user.id)
        else next.delete(user.id)
      }
      return next
    })
  }

  const sendInvites = async () => {
    const ids = toInvite.map((user) => user.id)
    setSending(true)
    const toastId = toast.loading(`Sending invites… 0 of ${ids.length}`)
    const results: InviteResult[] = []
    try {
      for (let i = 0; i < ids.length; i += MAX_INVITES_PER_REQUEST) {
        const res = await fetch('/api/user/send-invites', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userIds: ids.slice(i, i + MAX_INVITES_PER_REQUEST) }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error || 'Failed to send invites')
        results.push(...data.results)
        toast.loading(`Sending invites… ${results.length} of ${ids.length}`, { id: toastId })
      }
    } catch (error) {
      toast.error((error as Error).message, { id: toastId })
    } finally {
      const sent = results.filter((r) => r.status === 'sent').length
      const failed = results.filter((r) => r.status === 'failed')
      if (results.length) {
        if (failed.length) {
          toast.error(`Sent ${sent} invite(s). ${failed.length} failed: ${failed.map((r) => r.email).join(', ')}`, { id: toastId, duration: 15000 })
        } else {
          toast.success(`Sent ${sent} invite(s)`, { id: toastId })
        }
      }
      setSending(false)
      setConfirmOpen(false)
      setSelected(new Set())
      router.refresh()
    }
  }

  return (
    <div className="mt-4 space-y-4">
      <div className="flex items-center gap-2">
        <Input
          type="search"
          placeholder="Filter users..."
          className="pr-8 h-9 max-w-xs"
          value={searchTerm}
          onChange={(e) => handleSearch(e.target.value)}
        />
        <FilterBar
          onFilterChange={handleFilterChange}
          onResetFilters={handleResetFilters}
          filterConfigs={filterConfigs}
          activeFilters={activeFilters}
        />
      </div>

      {selectedUsers.length > 0 && (
        <div className="flex items-center gap-2 rounded-md border bg-muted/50 px-3 py-2 text-sm">
          <span>{selectedUsers.length} selected</span>
          <Button size="sm" className="h-7 gap-1" onClick={() => setConfirmOpen(true)} disabled={sending}>
            <Mail size={14} /> Send invite
          </Button>
          <Button size="sm" variant="ghost" className="h-7" onClick={() => setSelected(new Set())} disabled={sending}>
            Clear
          </Button>
        </div>
      )}

      <AlertDialog open={confirmOpen} onOpenChange={(open) => !sending && setConfirmOpen(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send invites?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                {toInvite.length > 0 ? (
                  <p>
                    {toInvite.length} user(s) will get the usual &quot;set your password&quot; email.
                    The link expires after 24 hours. Anyone sent an invite before gets a new link.
                  </p>
                ) : (
                  <p>Everyone selected has already set a password.</p>
                )}
                {selectedUsers.length > toInvite.length && (
                  <p>
                    {selectedUsers.length - toInvite.length} selected user(s) already set a password and
                    will be skipped. They can use &quot;Forgot password&quot;.
                  </p>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={sending || toInvite.length === 0}
              onClick={(e) => { e.preventDefault(); sendInvites() }}
            >
              {sending ? 'Sending…' : `Send ${toInvite.length} invite(s)`}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Card className="w-full">
        <CardContent className="p-0">
          <Table className="text-xs w-full">
            <TableHeader>
              <TableRow>
                <TableHead className="w-8">
                  <Checkbox
                    aria-label="Select all shown users"
                    checked={allShownSelected ? true : selectedUsers.length > 0 ? 'indeterminate' : false}
                    onCheckedChange={(checked) => toggleAllShown(checked === true)}
                  />
                </TableHead>
                <TableHead>Name</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Email</TableHead>
                <TableHead className="w-[400px]">{LDA_TERMINOLOGY.shortName}</TableHead>
                <TableHead>Approved</TableHead>
                <TableHead>Password</TableHead>
                <TableHead className="text-nowrap">Created At</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filteredUsers.map((user) => (
                <TableRow key={user.id} data-state={selected.has(user.id) ? 'selected' : undefined}>
                  <TableCell>
                    <Checkbox
                      aria-label={`Select ${user.name}`}
                      checked={selected.has(user.id)}
                      onCheckedChange={(checked) => toggleUser(user.id, checked === true)}
                    />
                  </TableCell>
                  <TableCell>
                    <Link href={`/dashboard/users/${user.id}`}>{user.name}</Link>
                  </TableCell>
                  <TableCell className="text-nowrap">{roleLabel(user.role)}</TableCell>
                  <TableCell className="text-nowrap">{user.email}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {user.ldas.slice(0, 2)?.map((lda) => (
                        <Badge
                          key={lda.id}
                          variant="outline"
                          className="px-2 py-1 text-xs text-gray-700 rounded-sm"
                        >
                          <span className="max-w-[100px] overflow-hidden text-ellipsis whitespace-nowrap" title={lda.name}>{lda.name}</span>
                        </Badge>
                      ))}
                      {user.ldas?.length > 2 && (
                        <Badge variant="outline" className="px-2 py-1 text-xs rounded-sm">
                          <span title={`${user.ldas.slice(2).map((lda) => lda.name).join(', ')}`}>{user.ldas.length - 2} more...</span>
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge className="w-full justify-center" variant={user.approved ? 'default' : 'destructive'}>{user.approved ? 'Yes' : 'No'}</Badge>
                  </TableCell>
                  <TableCell className="text-nowrap"><PasswordBadge user={user} /></TableCell>
                  <TableCell className="text-nowrap">{format(user.updatedAt, 'PPpp')}</TableCell>
                </TableRow>
              ))}
              {filteredUsers.length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} className="text-center text-muted-foreground py-6">
                    No users found.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  )
}
