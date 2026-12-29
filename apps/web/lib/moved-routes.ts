/**
 * Pages that moved inside the dashboard and Settings. `next.config.ts` turns
 * these into redirects, which keep the query string, so bookmarks and links in
 * sent notifications still work.
 */
export const MOVED_ROUTES: readonly { source: string; destination: string }[] =
  [
    { source: "/settings/labels", destination: "/dashboard/customers/labels" },
    {
      source: "/settings/quick-replies",
      destination: "/dashboard/automation?tab=quick-replies",
    },
    { source: "/settings/team", destination: "/dashboard/team" },
    { source: "/dashboard/billing", destination: "/settings/billing" },
    {
      source: "/dashboard/settings/labels",
      destination: "/dashboard/customers/labels",
    },
    {
      source: "/dashboard/settings/quick-replies",
      destination: "/dashboard/automation?tab=quick-replies",
    },
    { source: "/dashboard/settings/team", destination: "/dashboard/team" },
    { source: "/dashboard/calendar", destination: "/dashboard/marketing" },
    {
      source: "/dashboard/products/:productId/post",
      destination: "/dashboard/posts/write?product=:productId",
    },
  ]
