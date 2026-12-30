import { hasStorePermission } from '@hangbong/contracts'
import { useQuery } from '@tanstack/react-query'
import { NativeTabs } from 'expo-router/native-tabs'

import { api } from '@/lib/api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'

type AnalyticsBadgePayload = {
  data: {
    awaitingVerificationCount: number
  }
}

export default function TabsLayout() {
  const theme = useTheme()
  const { token, user, store } = useSession()

  const canViewAnalytics =
    Boolean(token) &&
    user?.approvalStatus === 'approved' &&
    store !== undefined &&
    hasStorePermission(store.role, 'analytics:view')

  const analyticsBadgeQuery = useQuery({
    queryKey: ['analytics', store?.id, 'today'],
    enabled: canViewAnalytics,
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: ({ signal }) =>
      api<AnalyticsBadgePayload>(`/api/v1/stores/${store!.id}/analytics?range=today`, {
        token,
        signal,
      }).then((res) => res.data),
  })

  const awaitingCount = analyticsBadgeQuery.data?.awaitingVerificationCount ?? 0

  return (
    <NativeTabs tintColor={theme.accent} minimizeBehavior="onScrollDown">
      <NativeTabs.Trigger name="(home)">
        <NativeTabs.Trigger.Icon sf={{ default: 'house', selected: 'house.fill' }} md="home" />
        <NativeTabs.Trigger.Label>Home</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(orders)">
        <NativeTabs.Trigger.Icon
          sf={{ default: 'bag', selected: 'bag.fill' }}
          md="shopping_bag"
        />
        <NativeTabs.Trigger.Label>Orders</NativeTabs.Trigger.Label>
        {awaitingCount > 0 ? (
          <NativeTabs.Trigger.Badge>
            {awaitingCount > 99 ? '99+' : String(awaitingCount)}
          </NativeTabs.Trigger.Badge>
        ) : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(inbox)">
        <NativeTabs.Trigger.Icon
          sf={{
            default: 'bubble.left.and.bubble.right',
            selected: 'bubble.left.and.bubble.right.fill',
          }}
          md="chat"
        />
        <NativeTabs.Trigger.Label>Inbox</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(catalog)">
        <NativeTabs.Trigger.Icon
          sf={{ default: 'square.grid.2x2', selected: 'square.grid.2x2.fill' }}
          md="grid_view"
        />
        <NativeTabs.Trigger.Label>Catalog</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="(more)">
        <NativeTabs.Trigger.Icon
          sf={{ default: 'ellipsis.circle', selected: 'ellipsis.circle.fill' }}
          md="more_horiz"
        />
        <NativeTabs.Trigger.Label>More</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  )
}
