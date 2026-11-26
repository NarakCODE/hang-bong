"use client"

export default function DashboardError({ error }: { error: Error }) {
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-2 p-6">
      <h1 className="text-title-mini-medium text-text-primary">
        HangBong API is unavailable
      </h1>
      <p className="text-body-small-regular text-text-secondary">
        {error.message}
      </p>
    </div>
  )
}
