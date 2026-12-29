import { formatMinor, hasStorePermission } from '@hangbong/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Image } from 'expo-image'
import { router, Stack, useLocalSearchParams } from 'expo-router'
import type { SFSymbol } from 'expo-symbols'
import { useMemo, useRef, useState } from 'react'
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  useColorScheme,
  View,
} from 'react-native'
import { SafeAreaView } from 'react-native-safe-area-context'

import {
  AppIcon,
  GroupedDivider,
  GroupedInputRow,
  GroupedSection,
  triggerHaptic,
} from '@/components/auth-ui'
import { NativeButton } from '@/components/native-button'
import { NativeSegmented } from '@/components/native-segmented'
import { StateView, StatusChip } from '@/components/ui'
import { mediaSource } from '@/lib/api'
import {
  catalogApi,
  createIdempotencyKey,
  formatMinorForInput,
  fulfillmentTypeLabel,
  invalidateCatalogQueries,
  orderCategoriesTree,
  parsePriceToMinor,
  productStockSummary,
  SKU_REGEX,
  STOCK_ADJUSTMENT_REASONS,
  stockReasonLabel,
  variantStockTone,
  type CatalogVariant,
  type StockAdjustmentReason,
} from '@/lib/catalog-api'
import { formatWhen } from '@/lib/format'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'

type StockDirection = 'add' | 'remove'

type HeroTint = { bg: string; fg: string }

const HERO_LIGHT: HeroTint[] = [
  { bg: 'rgba(255, 159, 10, 0.14)', fg: '#B85C00' },
  { bg: 'rgba(0, 122, 255, 0.12)', fg: '#0062CC' },
  { bg: 'rgba(48, 176, 199, 0.15)', fg: '#007C91' },
  { bg: 'rgba(88, 86, 214, 0.13)', fg: '#4644B8' },
  { bg: 'rgba(255, 45, 85, 0.12)', fg: '#C4183C' },
  { bg: 'rgba(52, 199, 89, 0.14)', fg: '#1D7D36' },
]

const HERO_DARK: HeroTint[] = [
  { bg: 'rgba(255, 159, 10, 0.22)', fg: '#FFB340' },
  { bg: 'rgba(10, 132, 255, 0.22)', fg: '#64ADFF' },
  { bg: 'rgba(64, 200, 224, 0.22)', fg: '#5AD6EB' },
  { bg: 'rgba(94, 92, 230, 0.24)', fg: '#9A98FF' },
  { bg: 'rgba(255, 55, 95, 0.22)', fg: '#FF708D' },
  { bg: 'rgba(48, 209, 88, 0.22)', fg: '#5CE07B' },
]

function productHeroBadge(
  label: string,
  fulfillmentType: 'physical' | 'digital_key' | 'service',
  isDark: boolean,
  active: boolean
): { tint: HeroTint; icon: SFSymbol; fallback: string } {
  const palette = isDark ? HERO_DARK : HERO_LIGHT
  if (!active) {
    return {
      tint: {
        bg: isDark ? 'rgba(142, 142, 147, 0.20)' : 'rgba(142, 142, 147, 0.14)',
        fg: isDark ? '#98989D' : '#6C6C70',
      },
      icon: 'shippingbox.fill',
      fallback: 'Box',
    }
  }
  if (fulfillmentType === 'digital_key') return { tint: palette[3]!, icon: 'key.fill', fallback: 'Key' }
  if (fulfillmentType === 'service') return { tint: palette[2]!, icon: 'sparkles', fallback: 'Svc' }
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
  let hash = 0
  for (let i = 0; i < lower.length; i += 1) {
    hash = (hash * 31 + lower.charCodeAt(i)) | 0
  }
  return { tint: palette[Math.abs(hash) % palette.length]!, icon: 'shippingbox.fill', fallback: 'Box' }
}

export default function ProductDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>()
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'
  const queryClient = useQueryClient()
  const { token, store } = useSession()

  const canEdit = Boolean(store && hasStorePermission(store.role, 'catalog:edit'))
  const canAdjustStock = Boolean(store && hasStorePermission(store.role, 'inventory:adjust'))

  const [refreshing, setRefreshing] = useState(false)

  // Editable product draft overrides (falls back to server product until edited)
  const [draft, setDraft] = useState<{
    name?: string
    nameKm?: string
    description?: string
    categoryId?: string | null
  }>({})
  const [categoryModalOpen, setCategoryModalOpen] = useState(false)
  const [detailsNotice, setDetailsNotice] = useState<{
    tone: 'muted' | 'error' | 'success'
    text: string
  } | null>(null)

  // Variant editor modal
  const [editingVariant, setEditingVariant] = useState<CatalogVariant | null>(null)
  const [variantTitle, setVariantTitle] = useState('')
  const [variantSku, setVariantSku] = useState('')
  const [variantPriceInput, setVariantPriceInput] = useState('')
  const [variantLowStock, setVariantLowStock] = useState('0')
  const [variantError, setVariantError] = useState<string | null>(null)

  // Stock adjustment state
  const [selectedVariantId, setSelectedVariantId] = useState<string | null>(null)
  const [stockDirection, setStockDirection] = useState<StockDirection>('add')
  const [stockQtyInput, setStockQtyInput] = useState('1')
  const [stockReason, setStockReason] = useState<StockAdjustmentReason>('restock')
  const [stockNote, setStockNote] = useState('')
  const [stockNotice, setStockNotice] = useState<{
    tone: 'muted' | 'error' | 'success'
    text: string
  } | null>(null)
  const idempotencyKeyRef = useRef<string>(createIdempotencyKey('stock'))

  // Digital key bulk import
  const [keysText, setKeysText] = useState('')
  const [keysNotice, setKeysNotice] = useState<{
    tone: 'muted' | 'error' | 'success'
    text: string
  } | null>(null)

  const productQuery = useQuery({
    queryKey: ['catalog', 'product', store?.id, id],
    enabled: Boolean(store && token && id),
    queryFn: ({ signal }) => catalogApi.getProduct(store!.id, id, token, signal),
  })

  const categoriesQuery = useQuery({
    queryKey: ['catalog', 'categories', store?.id],
    enabled: Boolean(store && token),
    queryFn: ({ signal }) => catalogApi.listCategories(store!.id, token, signal),
  })

  const adjustmentsQuery = useQuery({
    queryKey: ['catalog', 'stock-adjustments', store?.id],
    enabled: Boolean(store && token && productQuery.data?.fulfillmentType === 'physical'),
    queryFn: ({ signal }) => catalogApi.listStockAdjustments(store!.id, token, 50, signal),
  })

  const product = productQuery.data
  const name = draft.name ?? product?.name ?? ''
  const nameKm = draft.nameKm ?? product?.nameKm ?? ''
  const description = draft.description ?? product?.description ?? ''
  const categoryId =
    draft.categoryId !== undefined ? draft.categoryId : (product?.categoryId ?? null)

  const orderedCategories = useMemo(
    () => orderCategoriesTree(categoriesQuery.data ?? []),
    [categoriesQuery.data]
  )

  const selectedCategory = useMemo(
    () => categoriesQuery.data?.find((c) => c.id === categoryId) ?? null,
    [categoriesQuery.data, categoryId]
  )

  const selectedVariant = useMemo(
    () => product?.variants.find((v) => v.id === selectedVariantId) ?? product?.variants[0] ?? null,
    [product, selectedVariantId]
  )

  const productLogs = useMemo(
    () => (adjustmentsQuery.data?.data ?? []).filter((log) => log.productId === id).slice(0, 8),
    [adjustmentsQuery.data, id]
  )

  const resetIdempotencyKey = () => {
    idempotencyKeyRef.current = createIdempotencyKey('stock')
  }

  const updateDetailsMutation = useMutation({
    mutationFn: async () => {
      if (!store || !product) throw new Error('Product is not loaded.')
      const trimmed = name.trim()
      if (!trimmed) throw new Error('Product name is required.')
      return catalogApi.updateProduct(store.id, product.id, token, {
        name: trimmed,
        nameKm: nameKm.trim(),
        description: description.trim(),
        categoryId,
      })
    },
    onSuccess: async () => {
      triggerHaptic('success')
      setDraft({})
      setDetailsNotice({ tone: 'success', text: 'Product details saved.' })
      if (store && product) await invalidateCatalogQueries(queryClient, store.id, product.id)
    },
    onError: (error) => {
      triggerHaptic('error')
      setDetailsNotice({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Could not update product.',
      })
    },
  })

  const toggleActiveMutation = useMutation({
    mutationFn: async (nextActive: boolean) => {
      if (!store || !product) throw new Error('Product is not loaded.')
      return catalogApi.updateProduct(store.id, product.id, token, { active: nextActive })
    },
    onSuccess: async (_data, nextActive) => {
      triggerHaptic('success')
      setDetailsNotice({
        tone: 'success',
        text: nextActive ? 'Product published.' : 'Product moved to draft.',
      })
      if (store && product) await invalidateCatalogQueries(queryClient, store.id, product.id)
    },
    onError: (error) => {
      triggerHaptic('error')
      Alert.alert(
        'Status update failed',
        error instanceof Error ? error.message : 'Could not update visibility.'
      )
    },
  })

  const saveVariantMutation = useMutation({
    mutationFn: async () => {
      if (!store || !product || !editingVariant) throw new Error('Variant not selected.')
      const trimmedTitle = variantTitle.trim()
      if (!trimmedTitle) throw new Error('Variant title is required.')
      const trimmedSku = variantSku.trim().toUpperCase()
      if (!SKU_REGEX.test(trimmedSku) || trimmedSku.length > 64) {
        throw new Error('SKU must start with a letter or digit and use only letters, digits, ., _, or -.')
      }
      const priceMinor = parsePriceToMinor(variantPriceInput, editingVariant.currency)
      if (priceMinor === null) {
        throw new Error(
          editingVariant.currency === 'KHR'
            ? 'Enter a whole-number price in riels.'
            : 'Enter a valid USD price with up to 2 decimal places.'
        )
      }
      const threshold = Number.parseInt(variantLowStock.trim() || '0', 10)
      if (!Number.isSafeInteger(threshold) || threshold < 0 || threshold > 1_000_000) {
        throw new Error('Low stock alert must be between 0 and 1,000,000.')
      }

      const nextVariants = product.variants.map((variant) =>
        variant.id === editingVariant.id
          ? {
              id: variant.id,
              title: trimmedTitle,
              sku: trimmedSku,
              priceMinor,
              lowStockThreshold: threshold,
              barcode: variant.barcode,
              liveCode: variant.liveCode,
            }
          : {
              id: variant.id,
              title: variant.title,
              sku: variant.sku,
              priceMinor: variant.priceMinor,
              lowStockThreshold: variant.lowStockThreshold,
              barcode: variant.barcode,
              liveCode: variant.liveCode,
            }
      )

      return catalogApi.updateProduct(store.id, product.id, token, { variants: nextVariants })
    },
    onSuccess: async () => {
      triggerHaptic('success')
      setEditingVariant(null)
      setVariantError(null)
      if (store && product) await invalidateCatalogQueries(queryClient, store.id, product.id)
    },
    onError: (error) => {
      triggerHaptic('error')
      setVariantError(error instanceof Error ? error.message : 'Could not update variant.')
    },
  })

  const rawMagnitude = Number.parseInt(stockQtyInput.trim(), 10)
  const validMagnitude =
    Number.isSafeInteger(rawMagnitude) && rawMagnitude > 0 && rawMagnitude <= 1_000_000
      ? rawMagnitude
      : null
  const delta = validMagnitude === null ? 0 : stockDirection === 'add' ? validMagnitude : -validMagnitude
  const currentStock = selectedVariant?.stockQty ?? 0
  const reservedStock = selectedVariant?.reservedQty ?? 0
  const nextStock = currentStock + delta
  const nextAvailable = nextStock - reservedStock
  const dropsBelowReserved = selectedVariant !== null && (nextStock < reservedStock || nextStock < 0)

  const adjustStockMutation = useMutation({
    mutationFn: async () => {
      if (!store || !selectedVariant) throw new Error('Select a variant first.')
      if (delta === 0) throw new Error('Enter a quantity greater than 0.')
      if (dropsBelowReserved) {
        throw new Error(
          `Cannot drop stock below reserved quantity (${reservedStock}).`
        )
      }
      return catalogApi.adjustStock(
        store.id,
        token,
        {
          variantId: selectedVariant.id,
          delta,
          reason: stockReason,
          note: stockNote.trim() || undefined,
        },
        idempotencyKeyRef.current
      )
    },
    onSuccess: async (res) => {
      triggerHaptic('success')
      resetIdempotencyKey()
      setStockNote('')
      setStockQtyInput('1')
      setStockNotice({
        tone: 'success',
        text: `Stock updated to ${res.stockQty} (${res.resultingAvailable} available).`,
      })
      if (store && product) await invalidateCatalogQueries(queryClient, store.id, product.id)
    },
    onError: (error) => {
      triggerHaptic('error')
      setStockNotice({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Could not adjust stock.',
      })
    },
  })

  const importKeysMutation = useMutation({
    mutationFn: async () => {
      if (!store || !selectedVariant) throw new Error('Select a variant first.')
      if (!keysText.trim()) throw new Error('Paste at least one key line.')
      return catalogApi.importDigitalKeys(store.id, selectedVariant.id, token, keysText)
    },
    onSuccess: async (res) => {
      triggerHaptic('success')
      setKeysText('')
      setKeysNotice({
        tone: 'success',
        text: `Imported ${res.inserted} key${res.inserted === 1 ? '' : 's'}. Total stock: ${res.stockQty}.`,
      })
      if (store && product) await invalidateCatalogQueries(queryClient, store.id, product.id)
    },
    onError: (error) => {
      triggerHaptic('error')
      setKeysNotice({
        tone: 'error',
        text: error instanceof Error ? error.message : 'Could not import keys.',
      })
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async () => {
      if (!store || !product) throw new Error('Product is not loaded.')
      return catalogApi.deleteProduct(store.id, product.id, token)
    },
    onSuccess: async (res) => {
      triggerHaptic('success')
      if (store && product) await invalidateCatalogQueries(queryClient, store.id, product.id)
      if (res.deleted) {
        router.back()
      } else {
        Alert.alert(
          'Product archived',
          'This product is linked to existing orders, so it was moved to draft instead of deleted.'
        )
      }
    },
    onError: (error) => {
      triggerHaptic('error')
      Alert.alert(
        'Delete failed',
        error instanceof Error ? error.message : 'Could not delete product.'
      )
    },
  })

  const openVariantEditor = (variant: CatalogVariant) => {
    if (!canEdit) return
    triggerHaptic('light')
    setVariantTitle(variant.title)
    setVariantSku(variant.sku)
    setVariantPriceInput(formatMinorForInput(variant.priceMinor, variant.currency))
    setVariantLowStock(String(variant.lowStockThreshold))
    setVariantError(null)
    setEditingVariant(variant)
  }

  const confirmDelete = () => {
    if (!product || !canEdit) return
    triggerHaptic('light')
    Alert.alert(
      'Delete Product?',
      `Delete "${product.name}" from your catalog? If it already has orders, it will be unpublished instead.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteMutation.mutate(),
        },
      ]
    )
  }

  if (!store) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Product' }} />
        <StateView
          title="No store selected"
          message="Select or create a store to view this product."
          action={{ label: 'Create Store', onPress: () => router.push('/stores/new') }}
        />
      </View>
    )
  }

  if (productQuery.isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Product' }} />
        <StateView loading />
      </View>
    )
  }

  if (productQuery.error || !product) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Product' }} />
        <StateView
          title="Could not load product"
          message={productQuery.error?.message ?? 'Product not found.'}
          action={{ label: 'Try again', onPress: () => void productQuery.refetch() }}
        />
      </View>
    )
  }

  const stockSummary = productStockSummary(product)
  const heroBadge = productHeroBadge(
    `${selectedCategory?.name ?? ''} ${product.name}`,
    product.fulfillmentType,
    isDark,
    product.active
  )
  const detailsDirty =
    name.trim() !== product.name ||
    nameKm.trim() !== product.nameKm ||
    description.trim() !== product.description ||
    categoryId !== product.categoryId

  const applyQuickDelta = (amount: number) => {
    triggerHaptic('light')
    resetIdempotencyKey()
    setStockNotice(null)
    setStockDirection(amount >= 0 ? 'add' : 'remove')
    setStockQtyInput(String(Math.abs(amount)))
  }

  return (
    <KeyboardAvoidingView
      behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 56, gap: 24 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true)
              await Promise.all([
                productQuery.refetch(),
                categoriesQuery.refetch(),
                adjustmentsQuery.refetch(),
              ])
              setRefreshing(false)
            }}
          />
        }>
        {/* Header summary */}
        <View
          style={{
            backgroundColor: theme.card,
            borderRadius: 20,
            borderCurve: 'continuous',
            overflow: 'hidden',
            boxShadow: isDark ? undefined : `0 8px 24px ${heroBadge.tint.bg}`,
          }}>
          {product.imageUrl ? (
            <Image
              source={mediaSource(product.imageUrl, token)}
              contentFit="cover"
              style={{
                width: '100%',
                height: 208,
                backgroundColor: heroBadge.tint.bg,
                borderBottomWidth: StyleSheet.hairlineWidth,
                borderBottomColor: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(60,60,67,0.10)',
              }}
            />
          ) : (
            <View
              style={{
                height: 128,
                backgroundColor: heroBadge.tint.bg,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <View
                style={{
                  width: 64,
                  height: 64,
                  borderRadius: 20,
                  borderCurve: 'continuous',
                  backgroundColor: isDark ? 'rgba(0,0,0,0.22)' : 'rgba(255,255,255,0.72)',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <AppIcon
                  name={heroBadge.icon}
                  fallbackText={heroBadge.fallback}
                  color={heroBadge.tint.fg}
                  size={30}
                />
              </View>
            </View>
          )}
          <View style={{ padding: 16, gap: 8 }}>
            <Text style={{ color: theme.text, fontSize: 22, fontWeight: '700', lineHeight: 30 }}>
              {product.name}
            </Text>
            {product.nameKm ? (
              <Text style={{ color: theme.muted, fontSize: 16, lineHeight: 24 }}>
                {product.nameKm}
              </Text>
            ) : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
              <StatusChip
                label={product.active ? 'Published' : 'Draft'}
                tone={product.active ? 'green' : 'gray'}
              />
              <StatusChip label={fulfillmentTypeLabel(product.fulfillmentType)} tone="blue" />
              <StatusChip label={stockSummary.label} tone={stockSummary.tone} />
            </View>
          </View>
        </View>

        {/* Visibility */}
        <GroupedSection
          header="Visibility"
          footer={
            canEdit
              ? product.active
                ? 'Visible in your storefront and Telegram bot.'
                : 'Hidden from customers while in draft.'
              : 'Read-only: your role cannot change product visibility.'
          }>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              minHeight: 48,
              paddingHorizontal: 16,
              gap: 12,
            }}>
            <Text style={{ color: theme.text, fontSize: 17 }}>
              {product.active ? 'Published' : 'Draft'}
            </Text>
            <Switch
              testID="product-detail-active-switch"
              value={product.active}
              disabled={!canEdit || toggleActiveMutation.isPending}
              onValueChange={(next) => {
                triggerHaptic('light')
                toggleActiveMutation.mutate(next)
              }}
            />
          </View>
        </GroupedSection>

        {/* Details */}
        <GroupedSection
          header="Product details"
          footer={
            detailsNotice?.text ??
            (!canEdit ? 'Read-only: requires catalog edit permission.' : undefined)
          }
          footerTone={detailsNotice?.tone ?? 'muted'}>
          <GroupedInputRow
            label="Name"
            value={name}
            editable={canEdit}
            onChangeText={(value) => {
              setDraft((prev) => ({ ...prev, name: value }))
              setDetailsNotice(null)
            }}
            placeholder="Product name"
            style={{
              flex: 1,
              minHeight: 44,
              fontSize: 17,
              lineHeight: 24,
              color: canEdit ? theme.text : theme.muted,
            }}
          />
          <GroupedDivider />
          <GroupedInputRow
            label="Khmer"
            value={nameKm}
            editable={canEdit}
            onChangeText={(value) => {
              setDraft((prev) => ({ ...prev, nameKm: value }))
              setDetailsNotice(null)
            }}
            placeholder="Optional Khmer name"
            style={{
              flex: 1,
              minHeight: 44,
              fontSize: 17,
              lineHeight: 26,
              color: canEdit ? theme.text : theme.muted,
            }}
          />
          <GroupedDivider />
          <GroupedInputRow
            label="Details"
            value={description}
            editable={canEdit}
            onChangeText={(value) => {
              setDraft((prev) => ({ ...prev, description: value }))
              setDetailsNotice(null)
            }}
            placeholder="Optional description"
            multiline
            numberOfLines={3}
            style={{
              flex: 1,
              minHeight: 72,
              paddingVertical: 10,
              fontSize: 16,
              lineHeight: 24,
              color: canEdit ? theme.text : theme.muted,
              textAlignVertical: 'top',
            }}
          />
          <GroupedDivider />
          <Pressable
            disabled={!canEdit}
            onPress={() => {
              triggerHaptic('light')
              setCategoryModalOpen(true)
            }}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              minHeight: 46,
              paddingHorizontal: 16,
              gap: 12,
              opacity: pressed && canEdit ? 0.65 : 1,
            })}>
            <Text style={{ color: theme.text, fontSize: 17, width: 92 }}>Category</Text>
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                fontSize: 17,
                lineHeight: 24,
                color: selectedCategory ? (canEdit ? theme.text : theme.muted) : theme.muted,
              }}>
              {selectedCategory ? selectedCategory.name : 'No category'}
            </Text>
            {canEdit ? (
              <AppIcon name="chevron.right" fallbackText=">" color={theme.muted} size={13} />
            ) : null}
          </Pressable>
        </GroupedSection>

        {canEdit && detailsDirty ? (
          <NativeButton
            testID="product-detail-save"
            label="Save Changes"
            onPress={() => updateDetailsMutation.mutate()}
            pending={updateDetailsMutation.isPending}
            disabled={!name.trim()}
          />
        ) : null}

        {/* Variants */}
        <GroupedSection
          header={`Variants (${product.variants.length})`}
          footer={canEdit ? 'Tap a variant to edit title, SKU, price, or low-stock alert.' : undefined}>
          {product.variants.map((variant, index) => (
            <View key={variant.id}>
              {index > 0 ? <GroupedDivider /> : null}
              <Pressable
                disabled={!canEdit}
                onPress={() => openVariantEditor(variant)}
                style={({ pressed }) => ({
                  paddingHorizontal: 16,
                  paddingVertical: 12,
                  gap: 6,
                  opacity: pressed && canEdit ? 0.65 : 1,
                })}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text
                    numberOfLines={1}
                    style={{
                      flex: 1,
                      color: theme.text,
                      fontSize: 16,
                      fontWeight: '600',
                      lineHeight: 22,
                    }}>
                    {variant.title}
                  </Text>
                  <Text
                    style={{
                      color: theme.text,
                      fontSize: 16,
                      fontWeight: '600',
                      fontVariant: ['tabular-nums'],
                    }}>
                    {formatMinor(variant.priceMinor, variant.currency)}
                  </Text>
                  {canEdit ? (
                    <AppIcon name="chevron.right" fallbackText=">" color={theme.muted} size={12} />
                  ) : null}
                </View>
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 8,
                  }}>
                  <Text selectable style={{ color: theme.muted, fontSize: 13 }}>
                    {`SKU: ${variant.sku}${variant.liveCode ? ` · Code ${variant.liveCode}` : ''}`}
                  </Text>
                  {product.fulfillmentType !== 'service' ? (
                    <StatusChip
                      label={
                        variant.reservedQty > 0
                          ? `${variant.availableQty} avail (${variant.reservedQty} rsv)`
                          : `${variant.availableQty} in stock`
                      }
                      tone={variantStockTone(variant, product.fulfillmentType)}
                    />
                  ) : null}
                </View>
              </Pressable>
            </View>
          ))}
        </GroupedSection>

        {/* Stock adjustment (physical) */}
        {product.fulfillmentType === 'physical' && selectedVariant ? (
          <GroupedSection
            header="Stock adjustment"
            footer={
              stockNotice?.text ??
              (!canAdjustStock
                ? 'Requires inventory adjustment permission (owner, manager, or fulfillment).'
                : dropsBelowReserved
                  ? `Stock cannot go below ${reservedStock} reserved unit${reservedStock === 1 ? '' : 's'}.`
                  : undefined)
            }
            footerTone={
              stockNotice?.tone ?? (dropsBelowReserved ? 'error' : 'muted')
            }>
            {product.variants.length > 1 ? (
              <>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ paddingHorizontal: 14, paddingVertical: 10, gap: 8 }}>
                  {product.variants.map((variant) => {
                    const active = variant.id === selectedVariant.id
                    return (
                      <Pressable
                        key={variant.id}
                        onPress={() => {
                          triggerHaptic('light')
                          resetIdempotencyKey()
                          setStockNotice(null)
                          setSelectedVariantId(variant.id)
                        }}
                        style={{
                          paddingHorizontal: 12,
                          paddingVertical: 7,
                          borderRadius: 999,
                          backgroundColor: active ? theme.accent : theme.chip,
                        }}>
                        <Text
                          style={{
                            color: active ? theme.onAccent : theme.text,
                            fontSize: 13,
                            fontWeight: '600',
                          }}>
                          {variant.title}
                        </Text>
                      </Pressable>
                    )
                  })}
                </ScrollView>
                <GroupedDivider />
              </>
            ) : null}

            {/* Live current -> next readout */}
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 16,
                paddingVertical: 16,
                gap: 12,
              }}>
              <View
                style={{
                  flex: 1,
                  backgroundColor: theme.groupedBackground,
                  borderRadius: 14,
                  borderCurve: 'continuous',
                  paddingVertical: 12,
                  paddingHorizontal: 14,
                  gap: 4,
                }}>
                <Text
                  style={{
                    color: theme.muted,
                    fontSize: 11,
                    fontWeight: '600',
                    letterSpacing: 0.4,
                  }}>
                  CURRENT
                </Text>
                <Text
                  style={{
                    color: theme.text,
                    fontSize: 32,
                    fontWeight: '700',
                    lineHeight: 40,
                    fontVariant: ['tabular-nums'],
                  }}>
                  {currentStock}
                </Text>
                <Text style={{ color: theme.muted, fontSize: 12, fontVariant: ['tabular-nums'] }}>
                  {`${selectedVariant.availableQty} avail`}
                  {reservedStock > 0 ? ` · ${reservedStock} rsv` : ''}
                </Text>
              </View>

              <View
                style={{
                  width: 32,
                  height: 32,
                  borderRadius: 16,
                  backgroundColor: theme.chip,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                <AppIcon name="arrow.right" fallbackText="→" color={theme.muted} size={15} />
              </View>

              <View
                style={{
                  flex: 1,
                  alignItems: 'flex-end',
                  backgroundColor: dropsBelowReserved
                    ? theme.tones.red.bg
                    : delta > 0
                      ? theme.tones.green.bg
                      : delta < 0
                        ? theme.tones.amber.bg
                        : theme.groupedBackground,
                  borderRadius: 14,
                  borderCurve: 'continuous',
                  paddingVertical: 12,
                  paddingHorizontal: 14,
                  gap: 4,
                }}>
                <Text
                  style={{
                    color: dropsBelowReserved
                      ? theme.systemRed
                      : delta > 0
                        ? theme.systemGreen
                        : delta < 0
                          ? theme.systemOrange
                          : theme.muted,
                    fontSize: 11,
                    fontWeight: '600',
                    letterSpacing: 0.4,
                  }}>
                  NEXT
                </Text>
                <Text
                  style={{
                    color: dropsBelowReserved
                      ? theme.systemRed
                      : delta > 0
                        ? theme.systemGreen
                        : delta < 0
                          ? theme.systemOrange
                          : theme.text,
                    fontSize: 32,
                    fontWeight: '700',
                    lineHeight: 40,
                    fontVariant: ['tabular-nums'],
                  }}>
                  {validMagnitude === null ? currentStock : nextStock}
                </Text>
                <Text
                  style={{
                    color: dropsBelowReserved ? theme.systemRed : theme.muted,
                    fontSize: 12,
                    fontVariant: ['tabular-nums'],
                  }}>
                  {validMagnitude === null
                    ? 'Enter quantity'
                    : `${nextAvailable} avail (${delta > 0 ? `+${delta}` : delta})`}
                </Text>
              </View>
            </View>

            {canAdjustStock ? (
              <>
                <GroupedDivider />
                <View style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
                  <NativeSegmented
                    options={[
                      { value: 'add', label: 'Add (+)' },
                      { value: 'remove', label: 'Remove (−)' },
                    ]}
                    value={stockDirection}
                    onChange={(next) => {
                      triggerHaptic('light')
                      resetIdempotencyKey()
                      setStockNotice(null)
                      setStockDirection(next)
                    }}
                  />
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: 10, gap: 8 }}>
                  {[-10, -5, -1, 1, 5, 10, 25].map((preset) => (
                    <Pressable
                      key={preset}
                      onPress={() => applyQuickDelta(preset)}
                      style={({ pressed }) => ({
                        paddingHorizontal: 11,
                        paddingVertical: 6,
                        borderRadius: 999,
                        backgroundColor: theme.chip,
                        opacity: pressed ? 0.6 : 1,
                      })}>
                      <Text
                        style={{
                          color: preset > 0 ? theme.systemGreen : theme.systemRed,
                          fontSize: 13,
                          fontWeight: '600',
                          fontVariant: ['tabular-nums'],
                        }}>
                        {preset > 0 ? `+${preset}` : `${preset}`}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>

                <GroupedDivider />
                <GroupedInputRow
                  label="Quantity"
                  testID="stock-delta-input"
                  value={stockQtyInput}
                  onChangeText={(value) => {
                    resetIdempotencyKey()
                    setStockNotice(null)
                    setStockQtyInput(value.replace(/\D/g, ''))
                  }}
                  placeholder="1"
                  keyboardType="number-pad"
                  style={{
                    flex: 1,
                    minHeight: 44,
                    fontSize: 17,
                    color: theme.text,
                    fontVariant: ['tabular-nums'],
                  }}
                />

                <GroupedDivider />
                <View style={{ paddingHorizontal: 14, paddingVertical: 10, gap: 8 }}>
                  <Text style={{ color: theme.muted, fontSize: 12, fontWeight: '500' }}>
                    REASON
                  </Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                    {STOCK_ADJUSTMENT_REASONS.map((item) => {
                      const active = stockReason === item.value
                      return (
                        <Pressable
                          key={item.value}
                          onPress={() => {
                            triggerHaptic('light')
                            resetIdempotencyKey()
                            setStockReason(item.value)
                          }}
                          style={{
                            paddingHorizontal: 11,
                            paddingVertical: 6,
                            borderRadius: 999,
                            backgroundColor: active ? theme.accent : theme.chip,
                          }}>
                          <Text
                            style={{
                              color: active ? theme.onAccent : theme.text,
                              fontSize: 13,
                              fontWeight: '500',
                            }}>
                            {item.label}
                          </Text>
                        </Pressable>
                      )
                    })}
                  </View>
                </View>

                <GroupedDivider />
                <GroupedInputRow
                  label="Note"
                  testID="stock-note-input"
                  value={stockNote}
                  onChangeText={(value) => {
                    resetIdempotencyKey()
                    setStockNote(value)
                  }}
                  placeholder="Optional reason note"
                />

                <View style={{ padding: 12 }}>
                  <NativeButton
                    testID="stock-adjust-submit"
                    label={
                      validMagnitude === null
                        ? 'Apply Stock Change'
                        : stockDirection === 'add'
                          ? `Add ${validMagnitude} Unit${validMagnitude === 1 ? '' : 's'}`
                          : `Remove ${validMagnitude} Unit${validMagnitude === 1 ? '' : 's'}`
                    }
                    onPress={() => adjustStockMutation.mutate()}
                    pending={adjustStockMutation.isPending}
                    disabled={validMagnitude === null || dropsBelowReserved}
                  />
                </View>
              </>
            ) : null}
          </GroupedSection>
        ) : null}

        {/* Digital key import */}
        {product.fulfillmentType === 'digital_key' && selectedVariant ? (
          <GroupedSection
            header="Digital keys"
            footer={
              keysNotice?.text ??
              (canEdit
                ? 'Paste one key per line (up to 500 keys per import). Duplicate lines are skipped.'
                : 'Read-only: requires catalog edit permission to import digital keys.')
            }
            footerTone={keysNotice?.tone ?? 'muted'}>
            <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 6 }}>
              <Text style={{ color: theme.muted, fontSize: 13, fontVariant: ['tabular-nums'] }}>
                {`${selectedVariant.availableQty} available key${selectedVariant.availableQty === 1 ? '' : 's'} · Manual stock deltas are disabled for digital keys.`}
              </Text>
              {canEdit ? (
                <TextInput
                  multiline
                  value={keysText}
                  onChangeText={(value) => {
                    setKeysText(value)
                    setKeysNotice(null)
                  }}
                  placeholder={'KEY-1234-ABCD\nKEY-5678-EFGH'}
                  placeholderTextColor={theme.muted as string}
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={{
                    minHeight: 96,
                    padding: 10,
                    borderRadius: 10,
                    backgroundColor: theme.groupedBackground,
                    color: theme.text,
                    fontSize: 14,
                    textAlignVertical: 'top',
                  }}
                />
              ) : null}
            </View>
            {canEdit ? (
              <View style={{ paddingHorizontal: 12, paddingBottom: 12 }}>
                <NativeButton
                  label="Import Keys"
                  onPress={() => importKeysMutation.mutate()}
                  pending={importKeysMutation.isPending}
                  disabled={!keysText.trim()}
                />
              </View>
            ) : null}
          </GroupedSection>
        ) : null}

        {/* Recent stock history */}
        {productLogs.length > 0 ? (
          <GroupedSection header="Recent stock history">
            {productLogs.map((log, index) => (
              <View key={log.id}>
                {index > 0 ? <GroupedDivider /> : null}
                <View style={{ paddingHorizontal: 16, paddingVertical: 10, gap: 3 }}>
                  <View
                    style={{
                      flexDirection: 'row',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                    }}>
                    <Text style={{ color: theme.text, fontSize: 15, fontWeight: '500', flex: 1 }}>
                      {`${stockReasonLabel(log.reason)} · ${log.variantTitle}`}
                    </Text>
                    <Text
                      style={{
                        color: log.delta >= 0 ? theme.systemGreen : theme.systemRed,
                        fontSize: 15,
                        fontWeight: '700',
                        fontVariant: ['tabular-nums'],
                      }}>
                      {log.delta > 0 ? `+${log.delta}` : log.delta}
                    </Text>
                  </View>
                  <Text style={{ color: theme.muted, fontSize: 12, fontVariant: ['tabular-nums'] }}>
                    {`${log.resultingAvailable} avail after · ${log.actorName} · ${formatWhen(log.createdAt)}`}
                  </Text>
                  {log.note ? (
                    <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 19 }}>
                      {log.note}
                    </Text>
                  ) : null}
                </View>
              </View>
            ))}
          </GroupedSection>
        ) : null}

        {/* Delete */}
        {canEdit ? (
          <GroupedSection>
            <View style={{ padding: 12 }}>
              <NativeButton
                testID="product-delete-button"
                label="Delete Product"
                variant="danger"
                onPress={confirmDelete}
                pending={deleteMutation.isPending}
              />
            </View>
          </GroupedSection>
        ) : null}
      </ScrollView>

      <Stack.Screen options={{ title: product.name }} />

      {/* Category picker modal */}
      <Modal
        visible={categoryModalOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setCategoryModalOpen(false)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: 16,
              paddingVertical: 14,
              borderBottomWidth: 0.5,
              borderBottomColor: theme.border,
              backgroundColor: theme.card,
            }}>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: '600' }}>Category</Text>
            <Pressable onPress={() => setCategoryModalOpen(false)} hitSlop={8}>
              <Text style={{ color: theme.accent, fontSize: 17, fontWeight: '600' }}>Done</Text>
            </Pressable>
          </View>
          <ScrollView contentContainerStyle={{ padding: 16 }}>
            <GroupedSection>
              <Pressable
                onPress={() => {
                  triggerHaptic('light')
                  setDraft((prev) => ({ ...prev, categoryId: null }))
                  setDetailsNotice(null)
                  setCategoryModalOpen(false)
                }}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  minHeight: 48,
                  paddingHorizontal: 16,
                  gap: 12,
                }}>
                <Text style={{ flex: 1, color: theme.text, fontSize: 17 }}>No category</Text>
                {categoryId === null ? (
                  <AppIcon name="checkmark" fallbackText="✓" color={theme.accent} size={16} />
                ) : null}
              </Pressable>
              {orderedCategories.map(({ category, depth }) => (
                <View key={category.id}>
                  <GroupedDivider inset={depth === 1 ? 32 : 16} />
                  <Pressable
                    onPress={() => {
                      triggerHaptic('light')
                      setDraft((prev) => ({ ...prev, categoryId: category.id }))
                      setDetailsNotice(null)
                      setCategoryModalOpen(false)
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      minHeight: 48,
                      paddingLeft: depth === 1 ? 32 : 16,
                      paddingRight: 16,
                      gap: 12,
                    }}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text
                        numberOfLines={1}
                        style={{ color: theme.text, fontSize: 17, lineHeight: 24 }}>
                        {category.name}
                      </Text>
                      {category.nameKm ? (
                        <Text
                          numberOfLines={1}
                          style={{ color: theme.muted, fontSize: 13, lineHeight: 20 }}>
                          {category.nameKm}
                        </Text>
                      ) : null}
                    </View>
                    {categoryId === category.id ? (
                      <AppIcon name="checkmark" fallbackText="✓" color={theme.accent} size={16} />
                    ) : null}
                  </Pressable>
                </View>
              ))}
            </GroupedSection>
          </ScrollView>
        </SafeAreaView>
      </Modal>

      {/* Variant editor modal */}
      <Modal
        visible={editingVariant !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setEditingVariant(null)}>
        <SafeAreaView style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
          <KeyboardAvoidingView
            behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
            style={{ flex: 1 }}>
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingHorizontal: 16,
                paddingVertical: 14,
                borderBottomWidth: 0.5,
                borderBottomColor: theme.border,
                backgroundColor: theme.card,
              }}>
              <Pressable onPress={() => setEditingVariant(null)} hitSlop={8}>
                <Text style={{ color: theme.accent, fontSize: 17 }}>Cancel</Text>
              </Pressable>
              <Text style={{ color: theme.text, fontSize: 17, fontWeight: '600' }}>
                Edit Variant
              </Text>
              <Pressable
                disabled={saveVariantMutation.isPending}
                onPress={() => saveVariantMutation.mutate()}
                hitSlop={8}>
                <Text style={{ color: theme.accent, fontSize: 17, fontWeight: '600' }}>Save</Text>
              </Pressable>
            </View>
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: 16, gap: 20 }}>
              <GroupedSection
                header="Variant"
                footer={
                  variantError ??
                  (editingVariant?.currency === 'KHR'
                    ? 'Enter price in whole riels (KHR).'
                    : 'Enter price in dollars (USD).')
                }
                footerTone={variantError ? 'error' : 'muted'}>
                <GroupedInputRow
                  label="Title"
                  value={variantTitle}
                  onChangeText={(value) => {
                    setVariantTitle(value)
                    setVariantError(null)
                  }}
                  placeholder="Default"
                />
                <GroupedDivider />
                <GroupedInputRow
                  label="SKU"
                  value={variantSku}
                  onChangeText={(value) => {
                    setVariantSku(value)
                    setVariantError(null)
                  }}
                  autoCapitalize="characters"
                  autoCorrect={false}
                />
                <GroupedDivider />
                <GroupedInputRow
                  label={editingVariant?.currency === 'KHR' ? 'Price (៛)' : 'Price ($)'}
                  value={variantPriceInput}
                  onChangeText={(value) => {
                    setVariantPriceInput(value)
                    setVariantError(null)
                  }}
                  keyboardType={editingVariant?.currency === 'KHR' ? 'number-pad' : 'decimal-pad'}
                  style={{
                    flex: 1,
                    minHeight: 44,
                    fontSize: 17,
                    color: theme.text,
                    fontVariant: ['tabular-nums'],
                  }}
                />
                {product.fulfillmentType !== 'service' ? (
                  <>
                    <GroupedDivider />
                    <GroupedInputRow
                      label="Low alert"
                      value={variantLowStock}
                      onChangeText={(value) => setVariantLowStock(value.replace(/\D/g, ''))}
                      keyboardType="number-pad"
                      style={{
                        flex: 1,
                        minHeight: 44,
                        fontSize: 17,
                        color: theme.text,
                        fontVariant: ['tabular-nums'],
                      }}
                    />
                  </>
                ) : null}
              </GroupedSection>
              <NativeButton
                label="Save Variant"
                onPress={() => saveVariantMutation.mutate()}
                pending={saveVariantMutation.isPending}
              />
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </KeyboardAvoidingView>
  )
}
