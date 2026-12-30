import type { ProductStatusFilter } from '@hangbong/contracts'
import { hasStorePermission } from '@hangbong/contracts'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { Image } from 'expo-image'
import { router, Stack } from 'expo-router'
import { useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useColorScheme,
  View,
} from 'react-native'
import type { SFSymbol } from 'expo-symbols'

import { AppIcon, GroupedDivider, triggerHaptic } from '@/components/auth-ui'
import { NativeButton } from '@/components/native-button'
import { NativeSegmented } from '@/components/native-segmented'
import { StateView, StatusChip } from '@/components/ui'
import { mediaSource } from '@/lib/api'
import {
  catalogApi,
  orderCategoriesTree,
  productPriceLabel,
  productStockSummary,
  type CatalogCategory,
  type CatalogProduct,
  type OrderedCategoryItem,
} from '@/lib/catalog-api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'

type Segment = 'products' | 'categories'

type SoftTint = { bg: string; fg: string }

const PASTEL_LIGHT: SoftTint[] = [
  { bg: 'rgba(255, 159, 10, 0.14)', fg: '#B85C00' },
  { bg: 'rgba(0, 122, 255, 0.12)', fg: '#0062CC' },
  { bg: 'rgba(48, 176, 199, 0.15)', fg: '#007C91' },
  { bg: 'rgba(88, 86, 214, 0.13)', fg: '#4644B8' },
  { bg: 'rgba(255, 45, 85, 0.12)', fg: '#C4183C' },
  { bg: 'rgba(52, 199, 89, 0.14)', fg: '#1D7D36' },
]

const PASTEL_DARK: SoftTint[] = [
  { bg: 'rgba(255, 159, 10, 0.22)', fg: '#FFB340' },
  { bg: 'rgba(10, 132, 255, 0.22)', fg: '#64ADFF' },
  { bg: 'rgba(64, 200, 224, 0.22)', fg: '#5AD6EB' },
  { bg: 'rgba(94, 92, 230, 0.24)', fg: '#9A98FF' },
  { bg: 'rgba(255, 55, 95, 0.22)', fg: '#FF708D' },
  { bg: 'rgba(48, 209, 88, 0.22)', fg: '#5CE07B' },
]

function hashIndex(seed: string, length: number): number {
  let hash = 0
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0
  }
  return Math.abs(hash) % length
}

function resolveVisualBadge(
  label: string,
  kind: 'physical' | 'digital_key' | 'service' | 'category',
  isDark: boolean,
  active = true
): { tint: SoftTint; icon: SFSymbol; fallback: string } {
  const palette = isDark ? PASTEL_DARK : PASTEL_LIGHT
  if (!active) {
    return {
      tint: {
        bg: isDark ? 'rgba(142, 142, 147, 0.20)' : 'rgba(142, 142, 147, 0.14)',
        fg: isDark ? '#98989D' : '#6C6C70',
      },
      icon: kind === 'category' ? 'folder.fill' : 'shippingbox.fill',
      fallback: kind === 'category' ? 'Cat' : 'Box',
    }
  }
  if (kind === 'digital_key') {
    return { tint: palette[3]!, icon: 'key.fill', fallback: 'Key' }
  }
  if (kind === 'service') {
    return { tint: palette[2]!, icon: 'sparkles', fallback: 'Svc' }
  }
  const lower = label.toLowerCase()
  if (/coffee|latte|tea|matcha|drink|beverage|juice|smoothie|boba|water|milk|soda|កាហ្វេ|តែ|ភេសជ្ជៈ/.test(lower)) {
    return { tint: palette[0]!, icon: 'cup.and.saucer.fill', fallback: 'Cup' }
  }
  if (/bread|cake|bakery|pastry|croissant|cookie|donut|food|rice|noodle|meal|dessert|snack|burger|pizza|នំ|បាយ|ម្ហូប/.test(lower)) {
    return { tint: palette[4]!, icon: 'fork.knife', fallback: 'Food' }
  }
  if (/shirt|dress|pants|shoe|bag|wear|fashion|hat|cap|hoodie|apparel|jacket|អាវ|កាបូប|ស្បែកជើង/.test(lower)) {
    return { tint: palette[1]!, icon: 'bag.fill', fallback: 'Bag' }
  }
  if (/skin|cream|serum|soap|beauty|cosmetic|perfume|lotion|lip|shampoo|care/.test(lower)) {
    return { tint: palette[5]!, icon: 'drop.fill', fallback: 'Care' }
  }
  if (/phone|cable|charger|earbud|tech|gadget|laptop|case|electronic/.test(lower)) {
    return { tint: palette[3]!, icon: 'bolt.fill', fallback: 'Tech' }
  }
  const idx = hashIndex(lower || kind, palette.length)
  return {
    tint: palette[idx]!,
    icon: kind === 'category' ? 'folder.fill' : 'shippingbox.fill',
    fallback: kind === 'category' ? 'Cat' : 'Box',
  }
}

const STATUS_FILTERS: { value: ProductStatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'published', label: 'Published' },
  { value: 'draft', label: 'Draft' },
]

export default function CatalogScreen() {
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'
  const { token, store } = useSession()

  const canView = Boolean(store && hasStorePermission(store.role, 'catalog:view'))
  const canEdit = Boolean(store && hasStorePermission(store.role, 'catalog:edit'))

  const [segment, setSegment] = useState<Segment>('products')
  const [statusFilter, setStatusFilter] = useState<ProductStatusFilter>('all')
  const [searchText, setSearchText] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchText.trim()), 250)
    return () => clearTimeout(timer)
  }, [searchText])

  const storeDetailQuery = useQuery({
    queryKey: ['store-detail', store?.id],
    enabled: Boolean(store && token),
    queryFn: ({ signal }) => catalogApi.getStoreDetail(store!.id, token, signal),
  })

  const productsQuery = useInfiniteQuery({
    queryKey: ['catalog', 'products', store?.id, statusFilter, debouncedSearch],
    enabled: Boolean(store && token && canView),
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      catalogApi.listProducts(
        store!.id,
        token,
        {
          cursor: pageParam,
          limit: 20,
          status: statusFilter,
          q: debouncedSearch || undefined,
        },
        signal
      ),
    getNextPageParam: (lastPage) =>
      lastPage.meta.hasMore ? (lastPage.meta.nextCursor ?? undefined) : undefined,
  })

  const categoriesQuery = useQuery({
    queryKey: ['catalog', 'categories', store?.id],
    enabled: Boolean(store && token && canView),
    queryFn: ({ signal }) => catalogApi.listCategories(store!.id, token, signal),
  })

  const products = useMemo(
    () => productsQuery.data?.pages.flatMap((page) => page.data) ?? [],
    [productsQuery.data]
  )
  const counts = productsQuery.data?.pages[0]?.meta.counts
  const fallbackCurrency = storeDetailQuery.data?.currency ?? 'USD'

  const categoryNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const cat of categoriesQuery.data ?? []) {
      map.set(cat.id, cat.name)
    }
    return map
  }, [categoriesQuery.data])

  const orderedCategories = useMemo(() => {
    const tree = orderCategoriesTree(categoriesQuery.data ?? [])
    const q = searchText.trim().toLowerCase()
    if (!q) return tree
    return tree.filter(
      ({ category }) =>
        category.name.toLowerCase().includes(q) ||
        category.nameKm.toLowerCase().includes(q)
    )
  }, [categoriesQuery.data, searchText])

  const openNewProduct = () => {
    triggerHaptic('light')
    router.push('/products/new')
  }

  const openCategories = () => {
    triggerHaptic('light')
    router.push('/categories')
  }

  const handleRefresh = async () => {
    setRefreshing(true)
    await Promise.all([
      segment === 'products' ? productsQuery.refetch() : categoriesQuery.refetch(),
      storeDetailQuery.refetch(),
    ])
    setRefreshing(false)
  }

  const renderHeaderControls = () => (
    <View style={{ paddingTop: 8, paddingBottom: 16, gap: 12 }}>
      <NativeSegmented
        options={[
          { value: 'products', label: 'Products' },
          { value: 'categories', label: 'Categories' },
        ]}
        value={segment}
        onChange={(next) => {
          triggerHaptic('light')
          setSegment(next)
        }}
      />
      {segment === 'products' ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
          {STATUS_FILTERS.map((item) => {
            const active = statusFilter === item.value
            const count =
              item.value === 'all'
                ? counts?.all
                : item.value === 'published'
                  ? counts?.published
                  : counts?.draft
            return (
              <Pressable
                key={item.value}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => {
                  triggerHaptic('light')
                  setStatusFilter(item.value)
                }}
                style={({ pressed }) => ({
                  minHeight: 34,
                  justifyContent: 'center',
                  paddingHorizontal: 14,
                  paddingVertical: 6,
                  borderRadius: 999,
                  backgroundColor: active ? theme.accent : theme.card,
                  borderWidth: active || isDark ? 0 : StyleSheet.hairlineWidth,
                  borderColor: 'rgba(60, 60, 67, 0.14)',
                  opacity: pressed ? 0.72 : 1,
                })}>
                <Text
                  style={{
                    color: active ? theme.onAccent : theme.text,
                    fontSize: 13,
                    fontWeight: '600',
                    lineHeight: 18,
                    fontVariant: ['tabular-nums'],
                  }}>
                  {count !== undefined ? `${item.label} (${count})` : item.label}
                </Text>
              </Pressable>
            )
          })}
        </ScrollView>
      ) : (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            minHeight: 32,
            paddingHorizontal: 4,
          }}>
          <Text
            style={{
              color: theme.muted,
              fontSize: 13,
              fontWeight: '500',
              fontVariant: ['tabular-nums'],
            }}>
            {`${orderedCategories.length} categor${orderedCategories.length === 1 ? 'y' : 'ies'}`}
          </Text>
          <Pressable
            onPress={openCategories}
            hitSlop={8}
            style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
            <Text style={{ color: theme.accent, fontSize: 14, fontWeight: '600' }}>
              {canEdit ? 'Manage Categories' : 'View Details'}
            </Text>
          </Pressable>
        </View>
      )}
    </View>
  )

  const headerNode = (
    <>
      <Stack.Screen
        options={{
          title: 'Catalog',
          headerLargeTitle: true,
          headerRight:
            process.env.EXPO_OS !== 'ios'
              ? () => (
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
                    <Pressable accessibilityLabel="Manage categories" onPress={openCategories} hitSlop={8}>
                      <AppIcon name="folder" fallbackText="Cat" color={theme.accent} size={20} />
                    </Pressable>
                    {canEdit ? (
                      <Pressable accessibilityLabel="New product" onPress={openNewProduct} hitSlop={8}>
                        <AppIcon name="plus" fallbackText="+" color={theme.accent} size={22} />
                      </Pressable>
                    ) : null}
                  </View>
                )
              : undefined,
        }}
      />
      {store && canView ? (
        <Stack.SearchBar
          placeholder={segment === 'products' ? 'Search products or SKU' : 'Search categories'}
          onChangeText={(event) => setSearchText(event.nativeEvent.text)}
          onCancelButtonPress={() => setSearchText('')}
        />
      ) : null}
      {store && process.env.EXPO_OS === 'ios' ? (
        <Stack.Toolbar placement="right">
          {canEdit ? (
            <Stack.Toolbar.Menu icon="plus">
              <Stack.Toolbar.MenuAction icon="plus.square" onPress={openNewProduct}>
                New Product
              </Stack.Toolbar.MenuAction>
              <Stack.Toolbar.MenuAction icon="folder" onPress={openCategories}>
                Manage Categories
              </Stack.Toolbar.MenuAction>
            </Stack.Toolbar.Menu>
          ) : (
            <Stack.Toolbar.Button icon="folder" onPress={openCategories} />
          )}
        </Stack.Toolbar>
      ) : null}
    </>
  )

  if (!store) {
    return (
      <>
        <ScrollView
          style={{ flex: 1, backgroundColor: theme.groupedBackground }}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16 }}>
          <CatalogEmptyState
            icon="storefront.fill"
            fallback="Shop"
            tint={isDark ? PASTEL_DARK[1]! : PASTEL_LIGHT[1]!}
            title="No store selected"
            message="Create your first store to start adding products and categories."
            action={{ label: 'Create Store', onPress: () => router.push('/stores/new') }}
          />
        </ScrollView>
        {headerNode}
      </>
    )
  }

  if (!canView) {
    return (
      <>
        <ScrollView
          style={{ flex: 1, backgroundColor: theme.groupedBackground }}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 16 }}>
          <CatalogEmptyState
            icon="lock.fill"
            fallback="Lock"
            tint={isDark ? PASTEL_DARK[3]! : PASTEL_LIGHT[3]!}
            title="Catalog restricted"
            message="Your store role does not have permission to view the catalog."
          />
        </ScrollView>
        {headerNode}
      </>
    )
  }

  if (segment === 'products') {
    const isInitialLoading = productsQuery.isLoading && products.length === 0
    const isError = productsQuery.error && products.length === 0

    return (
      <>
        <FlatList<CatalogProduct>
          data={products}
          keyExtractor={(item) => item.id}
          style={{ flex: 1, backgroundColor: theme.groupedBackground }}
          contentInsetAdjustmentBehavior="automatic"
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingBottom: 112,
            flexGrow: products.length === 0 ? 1 : undefined,
          }}
          ListHeaderComponent={renderHeaderControls()}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} />
          }
          onEndReachedThreshold={0.4}
          onEndReached={() => {
            if (productsQuery.hasNextPage && !productsQuery.isFetchingNextPage) {
              void productsQuery.fetchNextPage()
            }
          }}
          renderItem={({ item, index }) => (
            <ProductRow
              product={item}
              token={token}
              fallbackCurrency={fallbackCurrency}
              categoryName={item.categoryId ? categoryNameById.get(item.categoryId) ?? null : null}
              isFirst={index === 0}
              isLast={index === products.length - 1}
              onPress={() => {
                triggerHaptic('light')
                router.push({ pathname: '/products/[id]', params: { id: item.id } })
              }}
            />
          )}
          ListFooterComponent={
            productsQuery.isFetchingNextPage ? (
              <View style={{ paddingVertical: 16, alignItems: 'center' }}>
                <ActivityIndicator color={theme.accent as string} />
              </View>
            ) : undefined
          }
          ListEmptyComponent={
            isInitialLoading ? (
              <StateView loading />
            ) : isError ? (
              <StateView
                title="Could not load products"
                message={productsQuery.error.message}
                action={{ label: 'Try again', onPress: () => void productsQuery.refetch() }}
              />
            ) : debouncedSearch || statusFilter !== 'all' ? (
              <CatalogEmptyState
                icon="magnifyingglass"
                fallback="Search"
                tint={isDark ? PASTEL_DARK[2]! : PASTEL_LIGHT[2]!}
                title="No matching products"
                message="Try a different search term or clear your status filter."
                action={{
                  label: 'Clear Filters',
                  onPress: () => {
                    setSearchText('')
                    setDebouncedSearch('')
                    setStatusFilter('all')
                  },
                }}
              />
            ) : (
              <CatalogEmptyState
                icon="shippingbox.fill"
                fallback="Box"
                tint={isDark ? PASTEL_DARK[0]! : PASTEL_LIGHT[0]!}
                title="No products yet"
                message="Add your first product with prices, photos, and stock to start selling."
                action={
                  canEdit ? { label: 'Add Product', onPress: openNewProduct } : undefined
                }
              />
            )
          }
        />
        {headerNode}
      </>
    )
  }

  const isCatLoading = categoriesQuery.isLoading && !categoriesQuery.data
  const isCatError = categoriesQuery.error && !categoriesQuery.data

  return (
    <>
      <FlatList<OrderedCategoryItem>
        data={orderedCategories}
        keyExtractor={(item) => item.category.id}
        style={{ flex: 1, backgroundColor: theme.groupedBackground }}
        contentInsetAdjustmentBehavior="automatic"
        contentContainerStyle={{
          paddingHorizontal: 16,
          paddingBottom: 112,
          flexGrow: orderedCategories.length === 0 ? 1 : undefined,
        }}
        ListHeaderComponent={renderHeaderControls()}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void handleRefresh()} />
        }
        renderItem={({ item, index }) => (
          <CategoryInlineRow
            category={item.category}
            depth={item.depth}
            parentName={item.parentName}
            isFirst={index === 0}
            isLast={index === orderedCategories.length - 1}
            onPress={openCategories}
          />
        )}
        ListEmptyComponent={
          isCatLoading ? (
            <StateView loading />
          ) : isCatError ? (
            <StateView
              title="Could not load categories"
              message={categoriesQuery.error.message}
              action={{ label: 'Try again', onPress: () => void categoriesQuery.refetch() }}
            />
          ) : searchText.trim() ? (
            <CatalogEmptyState
              icon="magnifyingglass"
              fallback="Search"
              tint={isDark ? PASTEL_DARK[2]! : PASTEL_LIGHT[2]!}
              title="No matching categories"
              message="Try a different search term."
              action={{ label: 'Clear Search', onPress: () => setSearchText('') }}
            />
          ) : (
            <CatalogEmptyState
              icon="folder.badge.plus"
              fallback="Cat"
              tint={isDark ? PASTEL_DARK[3]! : PASTEL_LIGHT[3]!}
              title="No categories yet"
              message="Group related products into color-coded categories for faster browsing."
              action={
                canEdit ? { label: 'Add Category', onPress: openCategories } : undefined
              }
            />
          )
        }
      />
      {headerNode}
    </>
  )
}

function CatalogEmptyState({
  icon,
  fallback,
  tint,
  title,
  message,
  action,
}: {
  icon: SFSymbol
  fallback: string
  tint: SoftTint
  title: string
  message: string
  action?: { label: string; onPress: () => void }
}) {
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'

  return (
    <View
      style={{
        flexGrow: 1,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 32,
        paddingVertical: 48,
        gap: 12,
      }}>
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: 20,
          borderCurve: 'continuous',
          backgroundColor: tint.bg,
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: 4,
          boxShadow: isDark ? undefined : `0 8px 20px ${tint.bg}`,
        }}>
        <AppIcon name={icon} fallbackText={fallback} color={tint.fg} size={28} />
      </View>
      <Text
        style={{
          color: theme.text,
          fontSize: 18,
          fontWeight: '600',
          lineHeight: 26,
          textAlign: 'center',
        }}>
        {title}
      </Text>
      <Text
        style={{
          color: theme.muted,
          fontSize: 14,
          lineHeight: 21,
          textAlign: 'center',
          maxWidth: 280,
        }}>
        {message}
      </Text>
      {action ? (
        <View style={{ marginTop: 8, minWidth: 168 }}>
          <NativeButton label={action.label} onPress={action.onPress} />
        </View>
      ) : null}
    </View>
  )
}

function ProductRow({
  product,
  token,
  fallbackCurrency,
  categoryName,
  isFirst,
  isLast,
  onPress,
}: {
  product: CatalogProduct
  token: string | null
  fallbackCurrency: 'USD' | 'KHR'
  categoryName: string | null
  isFirst: boolean
  isLast: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'
  const stock = productStockSummary(product)
  const priceLabel = productPriceLabel(product, fallbackCurrency)
  const badge = resolveVisualBadge(
    `${categoryName ?? ''} ${product.name}`,
    product.fulfillmentType,
    isDark,
    product.active
  )
  const metaBits: string[] = []
  if (categoryName) metaBits.push(categoryName)
  if (product.variants.length > 1) metaBits.push(`${product.variants.length} variants`)

  return (
    <View
      style={{
        backgroundColor: theme.card,
        borderTopLeftRadius: isFirst ? 16 : 0,
        borderTopRightRadius: isFirst ? 16 : 0,
        borderBottomLeftRadius: isLast ? 16 : 0,
        borderBottomRightRadius: isLast ? 16 : 0,
        borderCurve: 'continuous',
        overflow: 'hidden',
      }}>
      {!isFirst ? <GroupedDivider inset={84} /> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${product.name}, ${priceLabel}, ${stock.label}`}
        onPress={onPress}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          paddingHorizontal: 16,
          paddingVertical: 14,
          gap: 12,
          opacity: pressed ? 0.72 : 1,
        })}>
        {product.imageUrl ? (
          <Image
            source={mediaSource(product.imageUrl, token)}
            contentFit="cover"
            style={{
              width: 56,
              height: 56,
              borderRadius: 14,
              borderCurve: 'continuous',
              backgroundColor: badge.tint.bg,
              borderWidth: StyleSheet.hairlineWidth,
              borderColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(60,60,67,0.10)',
            }}
          />
        ) : (
          <View
            style={{
              width: 56,
              height: 56,
              borderRadius: 14,
              borderCurve: 'continuous',
              backgroundColor: badge.tint.bg,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <AppIcon
              name={badge.icon}
              fallbackText={badge.fallback}
              color={badge.tint.fg}
              size={24}
            />
          </View>
        )}

        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
            <Text
              numberOfLines={2}
              style={{
                flex: 1,
                color: theme.text,
                fontSize: 16,
                fontWeight: '600',
                lineHeight: 24,
              }}>
              {product.name}
            </Text>
            <Text
              style={{
                color: theme.text,
                fontSize: 17,
                fontWeight: '700',
                lineHeight: 26,
                textAlign: 'right',
                fontVariant: ['tabular-nums'],
              }}>
              {priceLabel}
            </Text>
          </View>

          {metaBits.length > 0 ? (
            <Text numberOfLines={1} style={{ color: theme.muted, fontSize: 13, lineHeight: 20 }}>
              {metaBits.join(' · ')}
            </Text>
          ) : null}

          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 8,
              marginTop: 2,
            }}>
            <StatusChip
              label={product.active ? 'Published' : 'Draft'}
              tone={product.active ? 'green' : 'gray'}
            />
            <StatusChip label={stock.label} tone={stock.tone} />
          </View>
        </View>
      </Pressable>
    </View>
  )
}

function CategoryInlineRow({
  category,
  depth,
  parentName,
  isFirst,
  isLast,
  onPress,
}: {
  category: CatalogCategory
  depth: 0 | 1
  parentName: string | null
  isFirst: boolean
  isLast: boolean
  onPress: () => void
}) {
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'
  const badge = resolveVisualBadge(category.name, 'category', isDark, category.active)
  const subtitleParts: string[] = []
  if (category.nameKm) subtitleParts.push(category.nameKm)
  if (parentName) subtitleParts.push(`Under ${parentName}`)
  subtitleParts.push(`Order ${category.sortOrder}`)

  return (
    <View
      style={{
        backgroundColor: theme.card,
        borderTopLeftRadius: isFirst ? 16 : 0,
        borderTopRightRadius: isFirst ? 16 : 0,
        borderBottomLeftRadius: isLast ? 16 : 0,
        borderBottomRightRadius: isLast ? 16 : 0,
        borderCurve: 'continuous',
        overflow: 'hidden',
      }}>
      {!isFirst ? <GroupedDivider inset={depth === 1 ? 72 : 58} /> : null}
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: 56,
          paddingLeft: depth === 1 ? 30 : 16,
          paddingRight: 16,
          paddingVertical: 12,
          gap: 12,
          opacity: pressed ? 0.72 : 1,
        })}>
        <View
          style={{
            width: depth === 1 ? 26 : 30,
            height: depth === 1 ? 26 : 30,
            borderRadius: 8,
            borderCurve: 'continuous',
            backgroundColor: badge.tint.bg,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <AppIcon
            name={depth === 1 ? 'arrow.turn.down.right' : badge.icon}
            fallbackText={badge.fallback}
            color={badge.tint.fg}
            size={depth === 1 ? 13 : 15}
          />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text
            numberOfLines={1}
            style={{
              color: theme.text,
              fontSize: 16,
              fontWeight: '600',
              lineHeight: 24,
            }}>
            {category.name}
          </Text>
          <Text
            numberOfLines={1}
            style={{
              color: theme.muted,
              fontSize: 13,
              lineHeight: 20,
              fontVariant: ['tabular-nums'],
            }}>
            {subtitleParts.join(' · ')}
          </Text>
        </View>
        {!category.active ? <StatusChip label="Hidden" tone="gray" /> : null}
        <AppIcon name="chevron.right" fallbackText=">" color={theme.muted} size={13} />
      </Pressable>
    </View>
  )
}
