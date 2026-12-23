"use client"

import type * as React from "react"
import { useRouter } from "next/navigation"

import {
  Tab,
  TabList,
  TabPanel,
  Tabs,
} from "@workspace/ui/components/base/tabs/tabs"
import { cx } from "@workspace/ui/utils/cx"

const TAB_HREFS = {
  customers: "/dashboard/customers",
  labels: "/dashboard/customers/labels",
} as const

export type CustomersTab = keyof typeof TAB_HREFS

/** The heading and tabs shared by the customer list and its labels. */
export function CustomersFrame({
  active,
  isKm,
  description,
  action,
  children,
}: {
  active: CustomersTab
  isKm: boolean
  description: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  const router = useRouter()

  return (
    <div className="flex w-full flex-1 flex-col gap-5 p-4 md:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h1
            className={cx(
              "text-title-1-medium text-text-primary",
              isKm && "leading-relaxed"
            )}
          >
            {isKm ? "អតិថិជន" : "Customers"}
          </h1>
          <p
            className={cx(
              "text-body-regular text-text-secondary",
              isKm && "leading-relaxed"
            )}
          >
            {description}
          </p>
        </div>
        {action ? <div className="flex shrink-0">{action}</div> : null}
      </div>

      {/* Each tab is its own page, so arrow keys move without opening one. */}
      <Tabs
        selectedKey={active}
        keyboardActivation="manual"
        onSelectionChange={(next) => {
          if (next !== active) router.push(TAB_HREFS[next as CustomersTab])
        }}
        className="flex flex-col gap-5"
      >
        <TabList aria-label={isKm ? "ផ្នែកអតិថិជន" : "Customer sections"}>
          <Tab id="customers">
            <span className={cx(isKm && "leading-relaxed")}>
              {isKm ? "បញ្ជីអតិថិជន" : "All customers"}
            </span>
          </Tab>
          <Tab id="labels">
            <span className={cx(isKm && "leading-relaxed")}>
              {isKm ? "ស្លាក" : "Labels"}
            </span>
          </Tab>
        </TabList>
        <TabPanel id={active} className="flex flex-col gap-5">
          {children}
        </TabPanel>
      </Tabs>
    </div>
  )
}
