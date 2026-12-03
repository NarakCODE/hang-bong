"use client"

import {
  AppRoot,
  Cell,
  List,
  Section,
  Skeleton,
  Tabbar,
} from "@telegram-apps/telegram-ui"
import { ReceiptTextIcon, ShoppingBagIcon, ShoppingCartIcon } from "lucide-react"

import { useTelegramWebApp } from "@/components/storefront/telegram-webapp"
import { cn } from "@/lib/utils"

export default function StorefrontLoading() {
  const tg = useTelegramWebApp()

  return (
    <AppRoot
      appearance={tg.colorScheme}
      platform={tg.platform}
      className={cn(
        "hangbong-tma",
        tg.nativeTheme && "hangbong-tma-native",
        tg.colorScheme === "dark" && "dark"
      )}
    >
      <div className="hangbong-tma-shell mx-auto flex w-full max-w-lg flex-col">
        <List>
          <Section>
            <Cell
              Component="div"
              readOnly
              before={
                <Skeleton visible className="size-12 rounded-full" />
              }
              subtitle={
                <Skeleton visible className="mt-1 h-3.5 w-44 rounded-md" />
              }
            >
              <Skeleton visible className="h-4 w-36 rounded-md" />
            </Cell>
          </Section>

          <Skeleton visible className="h-11 w-full rounded-xl" />

          <div className="hangbong-tma-chips">
            <Skeleton visible className="h-9 w-16 rounded-lg" />
            <Skeleton visible className="h-9 w-24 rounded-lg" />
            <Skeleton visible className="h-9 w-20 rounded-lg" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            {Array.from({ length: 4 }).map((_, index) => (
              <Section key={index}>
                <Skeleton visible className="aspect-square w-full" />
                <Cell
                  Component="div"
                  readOnly
                  subtitle={<Skeleton visible className="mt-1 h-3.5 w-16 rounded-md" />}
                >
                  <Skeleton visible className="h-4 w-24 rounded-md" />
                </Cell>
              </Section>
            ))}
          </div>
        </List>

        <Tabbar
          role="navigation"
          aria-label="Storefront navigation"
          className="hangbong-tma-tabbar"
        >
          <Tabbar.Item text="Shop" selected disabled>
            <ShoppingBagIcon aria-hidden="true" className="size-7" />
          </Tabbar.Item>
          <Tabbar.Item text="Cart" disabled>
            <ShoppingCartIcon aria-hidden="true" className="size-7" />
          </Tabbar.Item>
          <Tabbar.Item text="Order" disabled>
            <ReceiptTextIcon aria-hidden="true" className="size-7" />
          </Tabbar.Item>
        </Tabbar>
      </div>
    </AppRoot>
  )
}
