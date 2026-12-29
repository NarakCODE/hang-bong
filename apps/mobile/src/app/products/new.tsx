import { formatMinor, hasStorePermission } from '@hangbong/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router, Stack } from 'expo-router'
import { useMemo, useState } from 'react'
import {
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  Switch,
  Text,
  TextInput,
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
import { StateView } from '@/components/ui'
import {
  catalogApi,
  FULFILLMENT_TYPES,
  invalidateCatalogQueries,
  orderCategoriesTree,
  parsePriceToMinor,
  SKU_REGEX,
  suggestSku,
  type FulfillmentType,
} from '@/lib/catalog-api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'

export default function NewProductScreen() {
  const theme = useTheme()
  const queryClient = useQueryClient()
  const { token, store } = useSession()

  const canEdit = Boolean(store && hasStorePermission(store.role, 'catalog:edit'))

  const [name, setName] = useState('')
  const [nameKm, setNameKm] = useState('')
  const [description, setDescription] = useState('')
  const [categoryId, setCategoryId] = useState<string | null>(null)
  const [categoryModalOpen, setCategoryModalOpen] = useState(false)
  const [fulfillmentType, setFulfillmentType] = useState<FulfillmentType>('physical')
  const [variantTitle, setVariantTitle] = useState('Default')
  const [priceInput, setPriceInput] = useState('')
  const [sku, setSku] = useState('')
  const [stockInput, setStockInput] = useState('0')
  const [lowStockInput, setLowStockInput] = useState('0')
  const [active, setActive] = useState(true)
  const [formError, setFormError] = useState<string | null>(null)

  const storeDetailQuery = useQuery({
    queryKey: ['store-detail', store?.id],
    enabled: Boolean(store && token),
    queryFn: ({ signal }) => catalogApi.getStoreDetail(store!.id, token, signal),
  })

  const categoriesQuery = useQuery({
    queryKey: ['catalog', 'categories', store?.id],
    enabled: Boolean(store && token),
    queryFn: ({ signal }) => catalogApi.listCategories(store!.id, token, signal),
  })

  const currency = storeDetailQuery.data?.currency
  const orderedCategories = useMemo(
    () => orderCategoriesTree(categoriesQuery.data ?? []),
    [categoriesQuery.data]
  )
  const selectedCategory = useMemo(
    () => categoriesQuery.data?.find((cat) => cat.id === categoryId) ?? null,
    [categoriesQuery.data, categoryId]
  )

  const parsedPriceMinor = useMemo(
    () => (currency ? parsePriceToMinor(priceInput, currency) : null),
    [priceInput, currency]
  )

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!store) throw new Error('Select a store first.')
      if (!currency) throw new Error('Store currency has not finished loading.')

      const trimmedName = name.trim()
      if (!trimmedName) throw new Error('Product name is required.')

      const trimmedVariantTitle = variantTitle.trim() || 'Default'
      if (parsedPriceMinor === null) {
        throw new Error(
          currency === 'KHR'
            ? 'Enter a whole-number price in riels (e.g. 15000).'
            : 'Enter a valid USD price (e.g. 12.50).'
        )
      }

      const finalSku = (sku.trim() || suggestSku(trimmedName)).toUpperCase()
      if (!SKU_REGEX.test(finalSku) || finalSku.length > 64) {
        throw new Error('SKU must start with a letter or digit and use only letters, digits, ., _, or -.')
      }

      const parsedStock =
        fulfillmentType === 'physical' ? Number.parseInt(stockInput.trim() || '0', 10) : 0
      if (!Number.isSafeInteger(parsedStock) || parsedStock < 0 || parsedStock > 1_000_000) {
        throw new Error('Initial stock must be a whole number between 0 and 1,000,000.')
      }

      const parsedLowStock =
        fulfillmentType === 'physical' ? Number.parseInt(lowStockInput.trim() || '0', 10) : 0
      if (
        !Number.isSafeInteger(parsedLowStock) ||
        parsedLowStock < 0 ||
        parsedLowStock > 1_000_000
      ) {
        throw new Error('Low stock threshold must be a whole number between 0 and 1,000,000.')
      }

      return catalogApi.createProduct(store.id, token, {
        name: trimmedName,
        nameKm: nameKm.trim(),
        description: description.trim(),
        categoryId,
        fulfillmentType,
        active,
        variants: [
          {
            title: trimmedVariantTitle,
            sku: finalSku,
            priceMinor: parsedPriceMinor,
            stockQty: parsedStock,
            lowStockThreshold: parsedLowStock,
          },
        ],
      })
    },
    onSuccess: async () => {
      triggerHaptic('success')
      if (store) await invalidateCatalogQueries(queryClient, store.id)
      router.back()
    },
    onError: (error) => {
      triggerHaptic('error')
      setFormError(error instanceof Error ? error.message : 'Could not create product.')
    },
  })

  const handleSubmit = () => {
    setFormError(null)
    createMutation.mutate()
  }

  if (!store) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'New Product' }} />
        <StateView
          title="No store selected"
          message="Create or select a store before adding products."
          action={{ label: 'Create Store', onPress: () => router.replace('/stores/new') }}
        />
      </View>
    )
  }

  if (!canEdit) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'New Product' }} />
        <StateView
          title="View-only access"
          message="Your role does not have permission to create products."
          action={{ label: 'Close', onPress: () => router.back() }}
        />
      </View>
    )
  }

  if (storeDetailQuery.isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'New Product' }} />
        <StateView loading message="Loading store currency…" />
      </View>
    )
  }

  if (storeDetailQuery.error || !currency) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'New Product' }} />
        <StateView
          title="Could not load store details"
          message={storeDetailQuery.error?.message ?? 'Store currency is unavailable.'}
          action={{ label: 'Try again', onPress: () => void storeDetailQuery.refetch() }}
        />
      </View>
    )
  }

  const priceFooter =
    formError ??
    (priceInput.trim().length === 0
      ? currency === 'KHR'
        ? 'Store currency is KHR. Enter whole riels without decimals (e.g. 15000).'
        : 'Store currency is USD. Enter dollars and optional cents (e.g. 12.50).'
      : parsedPriceMinor !== null
        ? `Will save as ${formatMinor(parsedPriceMinor, currency)}.`
        : currency === 'KHR'
          ? 'KHR prices must be whole numbers with no decimals.'
          : 'Enter a valid USD amount with up to 2 decimal places.')

  const priceFooterTone = formError
    ? 'error'
    : priceInput.trim().length > 0 && parsedPriceMinor === null
      ? 'error'
      : priceInput.trim().length > 0 && parsedPriceMinor !== null
        ? 'success'
        : 'muted'

  return (
    <KeyboardAvoidingView
      behavior={process.env.EXPO_OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
      <ScrollView
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 20 }}>
        <GroupedSection header="Product details">
          <GroupedInputRow
            label="Name"
            testID="product-name-input"
            value={name}
            onChangeText={(value) => {
              setName(value)
              if (formError) setFormError(null)
            }}
            placeholder="e.g. Iced Latte"
            autoCapitalize="sentences"
            style={{
              flex: 1,
              minHeight: 44,
              fontSize: 17,
              lineHeight: 24,
              color: theme.text,
            }}
          />
          <GroupedDivider />
          <GroupedInputRow
            label="Khmer"
            testID="product-name-km-input"
            value={nameKm}
            onChangeText={setNameKm}
            placeholder="Optional Khmer name"
            style={{
              flex: 1,
              minHeight: 44,
              fontSize: 17,
              lineHeight: 26,
              color: theme.text,
            }}
          />
          <GroupedDivider />
          <GroupedInputRow
            label="Details"
            testID="product-description-input"
            value={description}
            onChangeText={setDescription}
            placeholder="Optional description"
            multiline
            numberOfLines={3}
            style={{
              flex: 1,
              minHeight: 72,
              paddingVertical: 10,
              fontSize: 16,
              lineHeight: 24,
              color: theme.text,
              textAlignVertical: 'top',
            }}
          />
        </GroupedSection>

        <GroupedSection
          header="Category & fulfillment"
          footer={
            fulfillmentType === 'digital_key'
              ? 'Digital key stock starts at 0. Import keys from the product screen after saving.'
              : fulfillmentType === 'service'
                ? 'Services do not track inventory counts.'
                : 'Physical products track stock and support low-stock alerts.'
          }>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Choose category"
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
              opacity: pressed ? 0.65 : 1,
            })}>
            <Text style={{ color: theme.text, fontSize: 17, width: 92 }}>Category</Text>
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                fontSize: 17,
                lineHeight: 24,
                color: selectedCategory ? theme.text : theme.muted,
              }}>
              {selectedCategory ? selectedCategory.name : 'No category'}
            </Text>
            <AppIcon name="chevron.right" fallbackText=">" color={theme.muted} size={13} />
          </Pressable>
          <GroupedDivider />
          <View style={{ paddingHorizontal: 12, paddingVertical: 10 }}>
            <NativeSegmented
              options={FULFILLMENT_TYPES}
              value={fulfillmentType}
              onChange={(next) => {
                triggerHaptic('light')
                setFulfillmentType(next)
              }}
            />
          </View>
        </GroupedSection>

        <GroupedSection
          header="Pricing & inventory"
          footer={priceFooter}
          footerTone={priceFooterTone}>
          <GroupedInputRow
            label={currency === 'KHR' ? 'Price (៛)' : 'Price ($)'}
            testID="product-price-input"
            value={priceInput}
            onChangeText={(value) => {
              setPriceInput(value)
              if (formError) setFormError(null)
            }}
            placeholder={currency === 'KHR' ? '15000' : '12.50'}
            keyboardType={currency === 'KHR' ? 'number-pad' : 'decimal-pad'}
            style={{
              flex: 1,
              minHeight: 44,
              fontSize: 17,
              color: theme.text,
              fontVariant: ['tabular-nums'],
            }}
          />
          <GroupedDivider />
          <GroupedInputRow
            label="Variant"
            testID="product-variant-input"
            value={variantTitle}
            onChangeText={setVariantTitle}
            placeholder="Default"
          />
          <GroupedDivider />
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              minHeight: 46,
              paddingLeft: 16,
              paddingRight: 12,
              gap: 8,
            }}>
            <Text style={{ color: theme.text, fontSize: 17, width: 92 }}>SKU</Text>
            <TextInput
              testID="product-sku-input"
              accessibilityLabel="SKU"
              value={sku}
              onChangeText={(value) => {
                setSku(value)
                if (formError) setFormError(null)
              }}
              placeholder="Auto if blank"
              placeholderTextColor={theme.muted as string}
              autoCapitalize="characters"
              autoCorrect={false}
              clearButtonMode="while-editing"
              style={{
                flex: 1,
                minHeight: 44,
                fontSize: 16,
                color: theme.text,
              }}
            />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Generate SKU"
              hitSlop={8}
              onPress={() => {
                triggerHaptic('light')
                setSku(suggestSku(name))
              }}
              style={({ pressed }) => ({
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 8,
                backgroundColor: theme.chip,
                opacity: pressed ? 0.6 : 1,
              })}>
              <Text style={{ color: theme.accent, fontSize: 13, fontWeight: '600' }}>Auto</Text>
            </Pressable>
          </View>
          {fulfillmentType === 'physical' ? (
            <>
              <GroupedDivider />
              <GroupedInputRow
                label="Stock"
                testID="product-stock-input"
                value={stockInput}
                onChangeText={(value) => setStockInput(value.replace(/\D/g, ''))}
                placeholder="0"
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
              <GroupedInputRow
                label="Low alert"
                testID="product-low-stock-input"
                value={lowStockInput}
                onChangeText={(value) => setLowStockInput(value.replace(/\D/g, ''))}
                placeholder="0 (disabled)"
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

        <GroupedSection
          header="Visibility"
          footer={
            active
              ? 'Published products appear immediately in your Telegram storefront.'
              : 'Draft products stay hidden from customers until published.'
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
            <Text style={{ color: theme.text, fontSize: 17 }}>Publish immediately</Text>
            <Switch
              testID="product-publish-switch"
              value={active}
              onValueChange={(next) => {
                triggerHaptic('light')
                setActive(next)
              }}
            />
          </View>
        </GroupedSection>

        <NativeButton
          testID="product-create-submit"
          label="Create Product"
          onPress={handleSubmit}
          pending={createMutation.isPending}
          disabled={!name.trim() || parsedPriceMinor === null}
        />
      </ScrollView>

      <Stack.Screen
        options={{
          title: 'New Product',
          headerLeft:
            process.env.EXPO_OS !== 'ios'
              ? () => (
                  <Pressable onPress={() => router.back()} hitSlop={8}>
                    <Text style={{ color: theme.accent, fontSize: 17 }}>Cancel</Text>
                  </Pressable>
                )
              : undefined,
        }}
      />
      {process.env.EXPO_OS === 'ios' ? (
        <Stack.Toolbar placement="left">
          <Stack.Toolbar.Button onPress={() => router.back()}>Cancel</Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}
      {process.env.EXPO_OS === 'ios' ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button
            variant="done"
            disabled={!name.trim() || parsedPriceMinor === null || createMutation.isPending}
            onPress={handleSubmit}>
            Save
          </Stack.Toolbar.Button>
        </Stack.Toolbar>
      ) : null}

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
          <ScrollView contentContainerStyle={{ padding: 16, gap: 20 }}>
            <GroupedSection>
              <Pressable
                onPress={() => {
                  triggerHaptic('light')
                  setCategoryId(null)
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
                      setCategoryId(category.id)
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
            {orderedCategories.length === 0 ? (
              <Text style={{ color: theme.muted, fontSize: 14, textAlign: 'center' }}>
                No categories yet. You can manage categories from the Catalog tab.
              </Text>
            ) : null}
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </KeyboardAvoidingView>
  )
}
