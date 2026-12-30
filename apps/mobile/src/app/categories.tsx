import { FieldGroup, Host, Icon, ListItem, RNHostView, Text as UIText } from '@expo/ui'
import { hasStorePermission } from '@hangbong/contracts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { router, Stack } from 'expo-router'
import type { SFSymbol } from 'expo-symbols'
import { useMemo, useState } from 'react'
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  Switch,
  Text,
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
import { StateView } from '@/components/ui'
import {
  catalogApi,
  invalidateCatalogQueries,
  orderCategoriesTree,
  type CatalogCategory,
} from '@/lib/catalog-api'
import { useSession } from '@/lib/session'
import { useTheme } from '@/lib/theme'

type CatTint = { bg: string; fg: string }

const CAT_LIGHT: CatTint[] = [
  { bg: 'rgba(255, 159, 10, 0.14)', fg: '#B85C00' },
  { bg: 'rgba(0, 122, 255, 0.12)', fg: '#0062CC' },
  { bg: 'rgba(48, 176, 199, 0.15)', fg: '#007C91' },
  { bg: 'rgba(88, 86, 214, 0.13)', fg: '#4644B8' },
  { bg: 'rgba(255, 45, 85, 0.12)', fg: '#C4183C' },
  { bg: 'rgba(52, 199, 89, 0.14)', fg: '#1D7D36' },
]

const CAT_DARK: CatTint[] = [
  { bg: 'rgba(255, 159, 10, 0.22)', fg: '#FFB340' },
  { bg: 'rgba(10, 132, 255, 0.22)', fg: '#64ADFF' },
  { bg: 'rgba(64, 200, 224, 0.22)', fg: '#5AD6EB' },
  { bg: 'rgba(94, 92, 230, 0.24)', fg: '#9A98FF' },
  { bg: 'rgba(255, 55, 95, 0.22)', fg: '#FF708D' },
  { bg: 'rgba(48, 209, 88, 0.22)', fg: '#5CE07B' },
]

function categoryBadgeMeta(
  name: string,
  isDark: boolean,
  active: boolean,
  depth: 0 | 1
): { tint: CatTint; icon: SFSymbol; fallback: string } {
  const palette = isDark ? CAT_DARK : CAT_LIGHT
  if (!active) {
    return {
      tint: {
        bg: isDark ? 'rgba(142, 142, 147, 0.20)' : 'rgba(142, 142, 147, 0.14)',
        fg: isDark ? '#98989D' : '#6C6C70',
      },
      icon: depth === 1 ? 'arrow.turn.down.right' : 'folder.fill',
      fallback: 'Cat',
    }
  }
  const lower = name.toLowerCase()
  let tint: CatTint
  let icon: SFSymbol = 'folder.fill'
  let fallback = 'Cat'
  if (/coffee|latte|tea|matcha|drink|beverage|juice|smoothie|boba|water|milk|soda|កាហ្វេ|តែ|ភេសជ្ជៈ/.test(lower)) {
    tint = palette[0]!
    icon = 'cup.and.saucer.fill'
    fallback = 'Cup'
  } else if (/bread|cake|bakery|pastry|croissant|cookie|donut|food|rice|noodle|meal|dessert|snack|burger|pizza|នំ|បាយ|ម្ហូប/.test(lower)) {
    tint = palette[4]!
    icon = 'fork.knife'
    fallback = 'Food'
  } else if (/shirt|dress|pants|shoe|bag|wear|fashion|hat|cap|hoodie|apparel|jacket|អាវ|កាបូប|ស្បែកជើង/.test(lower)) {
    tint = palette[1]!
    icon = 'bag.fill'
    fallback = 'Bag'
  } else if (/skin|cream|serum|soap|beauty|cosmetic|perfume|lotion|lip|shampoo|care/.test(lower)) {
    tint = palette[5]!
    icon = 'drop.fill'
    fallback = 'Care'
  } else if (/phone|cable|charger|earbud|tech|gadget|laptop|case|electronic/.test(lower)) {
    tint = palette[3]!
    icon = 'bolt.fill'
    fallback = 'Tech'
  } else {
    let hash = 0
    for (let i = 0; i < lower.length; i += 1) {
      hash = (hash * 31 + lower.charCodeAt(i)) | 0
    }
    tint = palette[Math.abs(hash) % palette.length]!
  }
  return {
    tint,
    icon: depth === 1 ? 'arrow.turn.down.right' : icon,
    fallback,
  }
}

export default function CategoriesScreen() {
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'
  const queryClient = useQueryClient()
  const { token, store } = useSession()

  const canEdit = Boolean(store && hasStorePermission(store.role, 'catalog:edit'))

  const [editorOpen, setEditorOpen] = useState(false)
  const [editing, setEditing] = useState<CatalogCategory | null>(null)
  const [name, setName] = useState('')
  const [nameKm, setNameKm] = useState('')
  const [parentId, setParentId] = useState<string | null>(null)
  const [sortOrderInput, setSortOrderInput] = useState('0')
  const [active, setActive] = useState(true)
  const [formError, setFormError] = useState<string | null>(null)

  const categoriesQuery = useQuery({
    queryKey: ['catalog', 'categories', store?.id],
    enabled: Boolean(store && token),
    queryFn: ({ signal }) => catalogApi.listCategories(store!.id, token, signal),
  })

  const categories = useMemo(
    () => categoriesQuery.data ?? [],
    [categoriesQuery.data]
  )
  const ordered = useMemo(() => orderCategoriesTree(categories), [categories])

  // Nesting is max 1 level deep, and a category with children cannot become a child.
  const eligibleParents = useMemo(() => {
    const hasChildren = new Set(
      categories.filter((cat) => Boolean(cat.parentId)).map((cat) => cat.parentId!)
    )
    if (editing && hasChildren.has(editing.id)) return []
    return categories.filter((cat) => !cat.parentId && cat.id !== editing?.id)
  }, [categories, editing])

  const openCreate = () => {
    if (!canEdit) return
    triggerHaptic('light')
    setEditing(null)
    setName('')
    setNameKm('')
    setParentId(null)
    setSortOrderInput(String(categories.length))
    setActive(true)
    setFormError(null)
    setEditorOpen(true)
  }

  const openEdit = (category: CatalogCategory) => {
    if (!canEdit) return
    triggerHaptic('light')
    setEditing(category)
    setName(category.name)
    setNameKm(category.nameKm)
    setParentId(category.parentId)
    setSortOrderInput(String(category.sortOrder))
    setActive(category.active)
    setFormError(null)
    setEditorOpen(true)
  }

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!store) throw new Error('Select a store first.')
      const trimmedName = name.trim()
      if (!trimmedName) throw new Error('Category name is required.')
      const sortOrder = Number.parseInt(sortOrderInput.trim() || '0', 10)
      if (!Number.isSafeInteger(sortOrder) || sortOrder < 0 || sortOrder > 10_000) {
        throw new Error('Sort order must be between 0 and 10,000.')
      }
      if (editing) {
        return catalogApi.updateCategory(store.id, editing.id, token, {
          name: trimmedName,
          nameKm: nameKm.trim(),
          parentId,
          sortOrder,
          active,
        })
      }
      return catalogApi.createCategory(store.id, token, {
        name: trimmedName,
        nameKm: nameKm.trim(),
        parentId,
        sortOrder,
        active,
      })
    },
    onSuccess: async () => {
      triggerHaptic('success')
      setEditorOpen(false)
      if (store) await invalidateCatalogQueries(queryClient, store.id)
    },
    onError: (error) => {
      triggerHaptic('error')
      setFormError(error instanceof Error ? error.message : 'Could not save category.')
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async (categoryId: string) => {
      if (!store) throw new Error('Select a store first.')
      return catalogApi.deleteCategory(store.id, categoryId, token)
    },
    onSuccess: async () => {
      triggerHaptic('success')
      setEditorOpen(false)
      if (store) await invalidateCatalogQueries(queryClient, store.id)
    },
    onError: (error) => {
      triggerHaptic('error')
      const message = error instanceof Error ? error.message : 'Could not delete category.'
      setFormError(message)
      Alert.alert('Cannot delete category', message)
    },
  })

  const confirmDelete = (category: CatalogCategory) => {
    if (!canEdit) return
    triggerHaptic('light')
    Alert.alert(
      'Delete Category?',
      `Remove "${category.name}"? Categories that still have products cannot be deleted.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => deleteMutation.mutate(category.id),
        },
      ]
    )
  }

  if (!store) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Categories' }} />
        <StateView
          title="No store selected"
          message="Create or select a store to manage categories."
          action={{ label: 'Create Store', onPress: () => router.push('/stores/new') }}
        />
      </View>
    )
  }

  if (categoriesQuery.isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Categories' }} />
        <StateView loading />
      </View>
    )
  }

  if (categoriesQuery.error) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.groupedBackground }}>
        <Stack.Screen options={{ title: 'Categories' }} />
        <StateView
          title="Could not load categories"
          message={categoriesQuery.error.message}
          action={{ label: 'Try again', onPress: () => void categoriesQuery.refetch() }}
        />
      </View>
    )
  }

  return (
    <>
      <Host style={{ flex: 1 }}>
        <FieldGroup>
          {ordered.length > 0 ? (
            <FieldGroup.Section title={`Categories (${ordered.length})`}>
              {ordered.map(({ category, depth, parentName }) => {
                const badge = categoryBadgeMeta(
                  parentName ? `${parentName} ${category.name}` : category.name,
                  isDark,
                  category.active,
                  depth
                )
                const subtitleParts: string[] = []
                if (category.nameKm) subtitleParts.push(category.nameKm)
                if (parentName) subtitleParts.push(`Under ${parentName}`)
                if (!category.active) subtitleParts.push('Hidden')
                subtitleParts.push(`Order ${category.sortOrder}`)
                return (
                  <ListItem
                    key={category.id}
                    testID={`category-row-${category.id}`}
                    onPress={canEdit ? () => openEdit(category) : undefined}
                    leading={
                      <RNHostView matchContents>
                        <View
                          style={{
                            width: depth === 1 ? 26 : 30,
                            height: depth === 1 ? 26 : 30,
                            borderRadius: 8,
                            borderCurve: 'continuous',
                            backgroundColor: badge.tint.bg,
                            alignItems: 'center',
                            justifyContent: 'center',
                            marginLeft: depth === 1 ? 12 : 0,
                          }}>
                          <AppIcon
                            name={badge.icon}
                            fallbackText={badge.fallback}
                            color={badge.tint.fg}
                            size={depth === 1 ? 13 : 15}
                          />
                        </View>
                      </RNHostView>
                    }
                    supportingText={subtitleParts.join(' · ')}
                    trailing={
                      canEdit ? <Icon name="chevron.right" size={14} color={theme.muted} /> : null
                    }>
                    {category.name}
                  </ListItem>
                )
              })}
              <FieldGroup.SectionFooter>
                <UIText>
                  {canEdit
                    ? 'Tap a category to rename, reorder, hide, or delete it. Sub-categories nest up to 1 level deep.'
                    : 'View-only access: your role cannot add, edit, or delete categories.'}
                </UIText>
              </FieldGroup.SectionFooter>
            </FieldGroup.Section>
          ) : (
            <FieldGroup.Section title="Categories">
              <ListItem
                leading={
                  <RNHostView matchContents>
                    <View
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 8,
                        borderCurve: 'continuous',
                        backgroundColor: (isDark ? CAT_DARK : CAT_LIGHT)[3]!.bg,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                      <AppIcon
                        name="folder.badge.plus"
                        fallbackText="Cat"
                        color={(isDark ? CAT_DARK : CAT_LIGHT)[3]!.fg}
                        size={15}
                      />
                    </View>
                  </RNHostView>
                }
                supportingText={
                  canEdit
                    ? 'Create categories to organize products for customers.'
                    : 'No categories have been created yet.'
                }>
                No categories yet
              </ListItem>
            </FieldGroup.Section>
          )}

          {canEdit ? (
            <FieldGroup.Section>
              <ListItem
                testID="category-add-row"
                onPress={openCreate}
                leading={<Icon name="plus.circle.fill" size={20} color={theme.accent} />}>
                <UIText textStyle={{ color: theme.accent }}>Add Category</UIText>
              </ListItem>
            </FieldGroup.Section>
          ) : null}
        </FieldGroup>
      </Host>

      <Stack.Screen
        options={{
          title: 'Categories',
          headerRight:
            canEdit && process.env.EXPO_OS !== 'ios'
              ? () => (
                  <Pressable onPress={openCreate} hitSlop={8}>
                    <AppIcon name="plus" fallbackText="+" color={theme.accent} size={22} />
                  </Pressable>
                )
              : undefined,
        }}
      />
      {canEdit && process.env.EXPO_OS === 'ios' ? (
        <Stack.Toolbar placement="right">
          <Stack.Toolbar.Button icon="plus" onPress={openCreate} />
        </Stack.Toolbar>
      ) : null}

      <Modal
        visible={editorOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setEditorOpen(false)}>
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
              <Pressable onPress={() => setEditorOpen(false)} hitSlop={8}>
                <Text style={{ color: theme.accent, fontSize: 17 }}>Cancel</Text>
              </Pressable>
              <Text style={{ color: theme.text, fontSize: 17, fontWeight: '600' }}>
                {editing ? 'Edit Category' : 'New Category'}
              </Text>
              <Pressable
                disabled={saveMutation.isPending || !name.trim()}
                onPress={() => {
                  setFormError(null)
                  saveMutation.mutate()
                }}
                hitSlop={8}>
                <Text
                  style={{
                    color: !name.trim() ? theme.muted : theme.accent,
                    fontSize: 17,
                    fontWeight: '600',
                  }}>
                  Save
                </Text>
              </Pressable>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 20 }}>
              <GroupedSection
                header="Details"
                footer={formError ?? undefined}
                footerTone={formError ? 'error' : 'muted'}>
                <GroupedInputRow
                  label="Name"
                  testID="category-name-input"
                  value={name}
                  onChangeText={(value) => {
                    setName(value)
                    setFormError(null)
                  }}
                  placeholder="e.g. Drinks"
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
                  testID="category-name-km-input"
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
                  label="Order"
                  testID="category-sort-input"
                  value={sortOrderInput}
                  onChangeText={(value) => setSortOrderInput(value.replace(/\D/g, ''))}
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
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    minHeight: 48,
                    paddingHorizontal: 16,
                  }}>
                  <Text style={{ color: theme.text, fontSize: 17 }}>Visible in storefront</Text>
                  <Switch
                    testID="category-active-switch"
                    value={active}
                    onValueChange={(next) => {
                      triggerHaptic('light')
                      setActive(next)
                    }}
                  />
                </View>
              </GroupedSection>

              {eligibleParents.length > 0 ? (
                <GroupedSection header="Parent category (optional)">
                  <Pressable
                    onPress={() => {
                      triggerHaptic('light')
                      setParentId(null)
                    }}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      minHeight: 46,
                      paddingHorizontal: 16,
                    }}>
                    <Text style={{ flex: 1, color: theme.text, fontSize: 17 }}>Top level</Text>
                    {parentId === null ? (
                      <AppIcon name="checkmark" fallbackText="✓" color={theme.accent} size={16} />
                    ) : null}
                  </Pressable>
                  {eligibleParents.map((parent) => (
                    <View key={parent.id}>
                      <GroupedDivider />
                      <Pressable
                        onPress={() => {
                          triggerHaptic('light')
                          setParentId(parent.id)
                        }}
                        style={{
                          flexDirection: 'row',
                          alignItems: 'center',
                          minHeight: 46,
                          paddingHorizontal: 16,
                          gap: 10,
                        }}>
                        <Text
                          numberOfLines={1}
                          style={{ flex: 1, color: theme.text, fontSize: 17, lineHeight: 24 }}>
                          {parent.name}
                        </Text>
                        {parentId === parent.id ? (
                          <AppIcon
                            name="checkmark"
                            fallbackText="✓"
                            color={theme.accent}
                            size={16}
                          />
                        ) : null}
                      </Pressable>
                    </View>
                  ))}
                </GroupedSection>
              ) : null}

              <NativeButton
                testID="category-save-button"
                label={editing ? 'Save Changes' : 'Create Category'}
                onPress={() => {
                  setFormError(null)
                  saveMutation.mutate()
                }}
                pending={saveMutation.isPending}
                disabled={!name.trim()}
              />

              {editing ? (
                <NativeButton
                  testID="category-delete-button"
                  label="Delete Category"
                  variant="danger"
                  onPress={() => confirmDelete(editing)}
                  pending={deleteMutation.isPending}
                />
              ) : null}
            </ScrollView>
          </KeyboardAvoidingView>
        </SafeAreaView>
      </Modal>
    </>
  )
}
