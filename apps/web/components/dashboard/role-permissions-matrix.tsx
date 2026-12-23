"use client"

import * as React from "react"
import { RiCheckLine } from "@remixicon/react"

import { Select, SelectItem } from "@workspace/ui/components/base/select/select"
import {
  hasStorePermission,
  STORE_ROLE_META,
  type StorePermission,
  type StoreRole,
} from "@/lib/hangbong-types"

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

        <div className="divide-y divide-separator-border overflow-hidden rounded-xl border border-border-button-default bg-background-full">
          {groups.map((group) => (
            <div key={group.id} className="divide-y divide-separator-border">
              <div className="bg-background-secondary-default/60 px-3.5 py-2 text-body-2-medium text-text-secondary">
                {group.title}
              </div>
              {group.permissions.map((perm) => {
                const allowed = hasStorePermission(mobileRole, perm)
                return (
                  <div
                    key={perm}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5"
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
        </div>
      </div>

      {/* Desktop (>= sm): full RBAC matrix */}
      <div className="hidden overflow-hidden rounded-xl border border-border-button-default bg-background-full sm:block">
        <table className="w-full table-fixed border-collapse text-left">
          <thead>
            <tr className="border-b border-border-button-default bg-background-secondary-default/60 text-body-2-medium text-text-secondary">
              <th className="w-[40%] px-4 py-3 font-medium">Permission</th>
              {MATRIX_ROLES.map((role) => (
                <th
                  key={role}
                  className="w-[12%] px-2 py-3 text-center font-medium"
                >
                  <span className="block truncate">
                    {STORE_ROLE_META[role].label}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-separator-border">
            {groups.map((group) => (
              <React.Fragment key={group.id}>
                <tr className="bg-background-secondary-default/40">
                  <td
                    colSpan={MATRIX_ROLES.length + 1}
                    className="px-4 py-2 text-body-2-medium text-text-secondary"
                  >
                    {group.title}
                  </td>
                </tr>
                {group.permissions.map((perm) => (
                  <tr
                    key={perm}
                    className="transition-none hover:bg-background-secondary-default"
                  >
                    <td className="px-4 py-3 text-body-regular text-text-primary">
                      <span className="block truncate">{labels[perm]}</span>
                    </td>
                    {MATRIX_ROLES.map((role) => {
                      const allowed = hasStorePermission(role, perm)
                      return (
                        <td key={role} className="px-2 py-3 text-center">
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
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}
