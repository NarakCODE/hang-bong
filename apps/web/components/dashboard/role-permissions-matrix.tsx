"use client"

import * as React from "react"
import { RiCheckLine } from "@remixicon/react"

import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableHeader,
  TableRow,
} from "@workspace/ui/components/base/table/table"
import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import {
  hasStorePermission,
  STORE_ROLE_META,
  type StorePermission,
  type StoreRole,
} from "@/lib/hangbong-types"
import { DataTableCard, DataTableList } from "@/components/ui/data-table"

const MATRIX_ROLES: readonly StoreRole[] = [
  "owner",
  "manager",
  "cashier",
  "fulfillment",
  "catalog_editor",
]

export interface PermissionGroupDef {
  id: string
  title: string
  permissions: readonly StorePermission[]
}

interface RolePermissionsMatrixProps {
  groups: ReadonlyArray<PermissionGroupDef>
  labels: Record<StorePermission, string>
}

export function RolePermissionsMatrix({
  groups,
  labels,
}: RolePermissionsMatrixProps) {
  const [mobileRole, setMobileRole] = React.useState<StoreRole>("owner")

  return (
    <div className="flex flex-col gap-3">
      {/* Mobile (< sm): role dropdown + flat permission list */}
      <div className="flex flex-col gap-3 sm:hidden">
        <div className="flex items-center justify-between gap-3">
          <span className="text-body-medium text-text-primary">Role</span>
          <Select
            aria-label="Select role to view permissions"
            className="min-w-44 justify-between"
            selectedKey={mobileRole}
            onSelectionChange={(key) => {
              const next = String(key)
              setMobileRole(next as StoreRole)
            }}
          >
            {MATRIX_ROLES.map((role) => (
              <SelectItem
                id={role}
                key={role}
                textValue={STORE_ROLE_META[role].label}
              >
                {STORE_ROLE_META[role].label}
              </SelectItem>
            ))}
          </Select>
        </div>

        <DataTableCard>
          <DataTableList>
            {groups.map((group) => (
              <div key={group.id} className="divide-y divide-separator-border">
                <div className="bg-background-secondary-default px-3 py-2 text-body-2-medium text-text-tertiary">
                  {group.title}
                </div>
                {group.permissions.map((perm) => {
                  const allowed = hasStorePermission(mobileRole, perm)
                  return (
                    <div
                      key={perm}
                      className="flex items-center justify-between gap-3 px-3 py-2.5"
                    >
                      <span className="min-w-0 text-body-regular text-text-primary">
                        {labels[perm]}
                      </span>
                      <span className="shrink-0">
                        {allowed ? (
                          <>
                            <RiCheckLine
                              className="size-4 text-text-primary"
                              aria-hidden="true"
                            />
                            <span className="sr-only">Allowed</span>
                          </>
                        ) : (
                          <>
                            <span
                              className="text-body-regular text-text-tertiary"
                              aria-hidden="true"
                            >
                              —
                            </span>
                            <span className="sr-only">Not allowed</span>
                          </>
                        )}
                      </span>
                    </div>
                  )
                })}
              </div>
            ))}
          </DataTableList>
        </DataTableCard>
      </div>

      {/* Desktop (>= sm): full RBAC matrix */}
      <div className="hidden sm:block">
        <DataTableCard>
          <Table
            aria-label="Permissions by role"
            className="w-full table-fixed"
          >
            <TableHeader>
              <TableColumn isRowHeader className="w-[35%]">
                Permission
              </TableColumn>
              {MATRIX_ROLES.map((role) => (
                <TableColumn key={role} className="w-[13%] text-center">
                  <span className="block truncate">
                    {STORE_ROLE_META[role].label}
                  </span>
                </TableColumn>
              ))}
            </TableHeader>
            <TableBody>
              {groups.map((group) => (
                <React.Fragment key={group.id}>
                  <TableRow
                    id={`group-${group.id}`}
                    className="bg-background-secondary-default"
                  >
                    <TableCell
                      colSpan={MATRIX_ROLES.length + 1}
                      className="text-text-tertiary"
                    >
                      {group.title}
                    </TableCell>
                  </TableRow>
                  {group.permissions.map((perm) => (
                    <TableRow key={perm} id={perm}>
                      <TableCell>
                        <span className="block truncate">{labels[perm]}</span>
                      </TableCell>
                      {MATRIX_ROLES.map((role) => {
                        const allowed = hasStorePermission(role, perm)
                        return (
                          <TableCell key={role}>
                            <div className="flex items-center justify-center">
                              {allowed ? (
                                <>
                                  <RiCheckLine
                                    className="size-4 text-text-primary"
                                    aria-hidden="true"
                                  />
                                  <span className="sr-only">
                                    {STORE_ROLE_META[role].label}: allowed
                                  </span>
                                </>
                              ) : (
                                <>
                                  <span
                                    className="text-body-regular text-text-tertiary"
                                    aria-hidden="true"
                                  >
                                    —
                                  </span>
                                  <span className="sr-only">
                                    {STORE_ROLE_META[role].label}: not allowed
                                  </span>
                                </>
                              )}
                            </div>
                          </TableCell>
                        )
                      })}
                    </TableRow>
                  ))}
                </React.Fragment>
              ))}
            </TableBody>
          </Table>
        </DataTableCard>
      </div>
    </div>
  )
}
