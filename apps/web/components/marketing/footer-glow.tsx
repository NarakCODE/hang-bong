"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"

import { Button } from "@workspace/ui/components/ui/button"
import { HangBongLogo } from "@/components/brand/hangbong-logo"
import "@/components/marketing/footer-glow.css"

const columns = [
  {
    title: "Product",
    links: [
      { label: "Features", href: "#features" },
      { label: "Pricing", href: "#pricing" },
      { label: "Store setup", href: "/onboarding" },
      { label: "Dashboard", href: "/dashboard" },
    ],
  },
  {
    title: "Account",
    links: [
      { label: "Create account", href: "/signup" },
      { label: "Sign in", href: "/login" },
      { label: "Forgot password", href: "/forgot-password" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "Privacy", href: "#features" },
      { label: "Terms", href: "#pricing" },
    ],
  },
] as const

export function FooterGlow({ onBookDemo }: { onBookDemo?: () => void }) {
  const router = useRouter()

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    router.push("/signup?next=/onboarding")
  }

  return (
    <footer id="footer" className="dh-footer">
      <div className="dh-footer-panel dark">
        <div className="dh-footer-pitch">
          <h2>Launch your Telegram store in minutes.</h2>
          <form onSubmit={handleSubmit}>
            <input
              type="email"
              name="email"
              placeholder="Work email"
              aria-label="Work email"
              required
            />
            <Button type="submit" mode="primary" size="small">
              Get started
            </Button>
          </form>
        </div>

        <div className="dh-footer-grid">
          <div className="dh-footer-brand">
            <Link href="/" aria-label="HangBong home">
              <HangBongLogo className="h-5 w-auto text-text-white" />
            </Link>
            <p>
              Telegram Mini App storefronts and Bakong KHQR settlement for
              modern merchants.
            </p>
          </div>

          {columns.map((column) => (
            <div key={column.title}>
              <h3>{column.title}</h3>
              {column.links.map((link) => (
                <Link key={link.label} href={link.href}>
                  {link.label}
                </Link>
              ))}
              {column.title === "Company" && onBookDemo ? (
                <button type="button" onClick={onBookDemo}>
                  Book a demo
                </button>
              ) : null}
            </div>
          ))}
        </div>

        <div className="dh-footer-base">
          <small>Copyright 2026 HangBong. All rights reserved.</small>
          <nav aria-label="Links">
            <Link href="/login">Sign in</Link>
            <Link href="/signup">Create account</Link>
          </nav>
        </div>
      </div>
    </footer>
  )
}
