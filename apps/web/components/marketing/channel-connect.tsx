"use client"

import * as React from "react"
import Link from "next/link"
import { Check, Copy, FileText, FolderOpen } from "lucide-react"

import { Button } from "@workspace/ui/components/ui/button"
import { SegmentedTabs } from "@workspace/ui/components/ui/segmented-tabs"
import { ChannelProviderIcon } from "@/components/inbox/channel-badge"
import {
  CHANNEL_CONNECT_SPECS,
  type ChannelConnectFile,
  type ChannelConnectId,
} from "@/components/marketing/demo-data"
import { cn } from "@/lib/utils"

export function ChannelConnect() {
  const [activeChannelId, setActiveChannelId] =
    React.useState<ChannelConnectId>("telegram")
  const [activeFileId, setActiveFileId] =
    React.useState<ChannelConnectFile["id"]>("trigger")
  const [copiedKey, setCopiedKey] = React.useState<string | null>(null)

  const activeChannel =
    CHANNEL_CONNECT_SPECS.find((item) => item.id === activeChannelId) ??
    CHANNEL_CONNECT_SPECS[0]!

  const activeFile =
    activeChannel.files.find((file) => file.id === activeFileId) ??
    activeChannel.files[0]!

  const copyToken = `${activeChannel.id}:${activeFile.id}`
  const isCopied = copiedKey === copyToken

  async function handleCopy() {
    try {
      await navigator.clipboard?.writeText(activeFile.snippet)
      setCopiedKey(copyToken)
      window.setTimeout(() => {
        setCopiedKey((current) => (current === copyToken ? null : current))
      }, 1500)
    } catch {
      // Ignore clipboard failures in restricted contexts.
    }
  }

  return (
    <section
      id="channels"
      aria-labelledby="channels-heading"
      className="scroll-mt-20 bg-bg-base py-16 text-text-primary sm:py-24"
    >
      <div className="mx-auto w-full max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2
            id="channels-heading"
            className="text-3xl font-medium tracking-tight text-balance sm:text-5xl"
          >
            <span className="block text-text-primary">One order ledger,</span>
            <span className="block text-text-secondary">
              across every chat channel.
            </span>
          </h2>
          <p className="mt-4 text-body-regular leading-relaxed text-text-secondary sm:text-title-mini-regular sm:leading-relaxed">
            {activeChannel.shortSummary}
          </p>
        </div>

        <div className="mt-8 flex justify-center">
          <div className="max-w-full rounded-xl border border-border-gray bg-bg-secondary p-1">
            <SegmentedTabs.Root
              value={activeChannel.id}
              onValueChange={(next) => {
                setActiveChannelId(next as ChannelConnectId)
                setCopiedKey(null)
              }}
              className="max-w-full"
            >
              <SegmentedTabs.List aria-label="Select messaging channel">
                {CHANNEL_CONNECT_SPECS.map((channel) => (
                  <SegmentedTabs.Trigger
                    key={channel.id}
                    value={channel.id}
                    className="gap-2"
                  >
                    <ChannelProviderIcon
                      provider={channel.id}
                      className="size-4"
                    />
                    <span>{channel.name}</span>
                  </SegmentedTabs.Trigger>
                ))}
              </SegmentedTabs.List>
            </SegmentedTabs.Root>
          </div>
        </div>

        {/* Concentric IDE-style dual pane */}
        <div className="mt-8 rounded-2xl border border-border-gray bg-bg-secondary p-2">
          <div className="grid grid-cols-1 gap-2 md:grid-cols-12">
            {/* Left File Tree */}
            <div className="flex flex-col justify-between gap-4 rounded-lg bg-bg-primary p-3 md:col-span-4">
              <div>
                <div className="flex items-center gap-2 px-2 py-1.5 text-body-mini-medium text-text-secondary">
                  <FolderOpen className="size-4 shrink-0" aria-hidden="true" />
                  <span className="truncate">roast-bkk1-store</span>
                </div>

                <ul className="mt-1 space-y-1">
                  {activeChannel.files.map((file) => {
                    const selected = file.id === activeFile.id
                    return (
                      <li key={file.id}>
                        <button
                          type="button"
                          aria-pressed={selected}
                          onClick={() => setActiveFileId(file.id)}
                          className={cn(
                            "flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left transition-colors duration-150 ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring motion-reduce:transition-none",
                            selected
                              ? "bg-control-selected text-text-primary"
                              : "text-text-secondary hover:bg-control-hover hover:text-text-primary"
                          )}
                        >
                          <span className="flex min-w-0 items-center gap-2">
                            <FileText
                              className="size-3.5 shrink-0 text-text-tertiary"
                              aria-hidden="true"
                            />
                            <span className="truncate font-mono text-body-mini-medium">
                              {file.filename}
                            </span>
                          </span>
                          <span className="hidden shrink-0 text-body-micro-regular text-text-tertiary lg:inline">
                            {file.subtitle}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>

              <div className="border-t border-border-gray px-2 pt-3 text-body-micro-regular text-text-tertiary">
                <p className="truncate font-mono">{activeChannel.endpointLabel}</p>
              </div>
            </div>

            {/* Right Code & Verification Viewer */}
            <div className="flex flex-col justify-between gap-4 rounded-lg bg-bg-primary p-4 md:col-span-8">
              <div>
                <div className="flex items-center justify-between gap-3 border-b border-border-gray pb-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-mono text-body-small-medium text-text-primary">
                      {activeFile.filename}
                    </span>
                    <span className="font-mono text-body-micro-regular text-text-tertiary">
                      {activeFile.format}
                    </span>
                  </div>

                  <Button
                    type="button"
                    mode="ghost"
                    size="small"
                    onClick={handleCopy}
                    iconStart={
                      isCopied ? (
                        <Check className="size-3.5" aria-hidden="true" />
                      ) : (
                        <Copy className="size-3.5" aria-hidden="true" />
                      )
                    }
                  >
                    {isCopied ? "Copied" : "Copy"}
                  </Button>
                </div>

                <pre className="mt-3 overflow-x-auto rounded-lg bg-bg-secondary p-4 font-mono text-body-mini-regular leading-relaxed text-text-primary">
                  <code>{activeFile.snippet}</code>
                </pre>
              </div>

              <div className="flex flex-col gap-2 border-t border-border-gray pt-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <span className="text-body-mini-medium text-text-primary">
                    {activeFile.checkLabel}:{" "}
                  </span>
                  <span className="text-body-mini-regular text-text-secondary">
                    {activeFile.checkCommand}
                  </span>
                </div>
                <Link
                  href="/signup?next=/onboarding"
                  className="shrink-0 text-body-mini-medium text-blue-emphasis underline-offset-4 hover:underline"
                >
                  Connect channel
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
