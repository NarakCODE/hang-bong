import { BottomSheet } from '@expo/ui'
import {
  formatMinor,
  type ChannelProvider,
  type ConversationStatus,
  type Currency,
  type InboxAttachment,
  type InboxConversationItem,
  type InboxMessage,
  type InboxQuickReply,
  type MessageDeliveryStatus,
} from '@hangbong/contracts'
import { Image } from 'expo-image'
import type { SFSymbol } from 'expo-symbols'
import { useState } from 'react'
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useColorScheme,
  useWindowDimensions,
  View,
} from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'

import { AppIcon, triggerHaptic } from '@/components/auth-ui'
import { NativeSegmented } from '@/components/native-segmented'
import { Button, StateView } from '@/components/ui'
import { mediaSource } from '@/lib/api'
import {
  formatMessageTime,
  formatRelativeTime,
  inboxAttachmentUrl,
  inboxCustomerInitials,
  inboxCustomerName,
  isConversationPaused,
  textHasKhmer,
} from '@/lib/inbox-api'
import { useTheme } from '@/lib/theme'

export const CHANNEL_META: Record<
  ChannelProvider,
  { label: string; shortLabel: string; icon: SFSymbol; fallback: string; color: string }
> = {
  telegram: {
    label: 'Telegram',
    shortLabel: 'Telegram',
    icon: 'paperplane.fill',
    fallback: 'TG',
    color: '#229ED9',
  },
  messenger: {
    label: 'Messenger',
    shortLabel: 'Messenger',
    icon: 'message.fill',
    fallback: 'FB',
    color: '#0084FF',
  },
  instagram: {
    label: 'Instagram',
    shortLabel: 'Instagram',
    icon: 'camera.fill',
    fallback: 'IG',
    color: '#E1306C',
  },
  whatsapp: {
    label: 'WhatsApp',
    shortLabel: 'WhatsApp',
    icon: 'phone.circle.fill',
    fallback: 'WA',
    color: '#25D366',
  },
}

export const CONVERSATION_STATUS_META: Record<
  ConversationStatus,
  { label: string; icon: SFSymbol }
> = {
  open: { label: 'Open', icon: 'tray' },
  pending: { label: 'Pending', icon: 'clock' },
  resolved: { label: 'Resolved', icon: 'checkmark.circle' },
}

function readMetaString(meta: Record<string, unknown>, key: string): string | null {
  const value = meta[key]
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null
}

function readMetaNumber(meta: Record<string, unknown>, key: string): number | null {
  const value = meta[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function readMetaCurrency(meta: Record<string, unknown>): Currency | null {
  const raw = readMetaString(meta, 'currency')
  return raw === 'USD' || raw === 'KHR' ? raw : null
}

function isSafeImageUrl(url: string | null): url is string {
  if (!url) return false
  return url.startsWith('/') || url.startsWith('https://') || url.startsWith('http://')
}

export function InboxEmptyCard({
  icon,
  iconColor,
  iconBg,
  iconRing,
  shadowColor,
  title,
  message,
  primaryAction,
  secondaryAction,
}: {
  icon: SFSymbol
  iconColor?: string
  iconBg?: string
  iconRing?: string
  shadowColor?: string
  title: string
  message: string
  primaryAction?: { label: string; onPress: () => void; pending?: boolean }
  secondaryAction?: { label: string; onPress: () => void; pending?: boolean }
}) {
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'
  const resolvedColor = iconColor ?? (isDark ? '#409cff' : '#007aff')
  const resolvedBg =
    iconBg ?? (isDark ? 'rgba(10, 132, 255, 0.16)' : 'rgba(0, 122, 255, 0.10)')
  const resolvedRing =
    iconRing ?? (isDark ? 'rgba(64, 156, 255, 0.28)' : 'rgba(0, 122, 255, 0.16)')
  const resolvedShadow =
    shadowColor ?? (isDark ? 'rgba(0, 0, 0, 0)' : 'rgba(0, 122, 255, 0.16)')

  return (
    <View
      style={{
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 32,
        paddingVertical: 40,
        gap: 16,
      }}>
      <View
        style={{
          width: 64,
          height: 64,
          borderRadius: 20,
          borderCurve: 'continuous',
          backgroundColor: resolvedBg,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: resolvedRing,
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: isDark ? undefined : `0 8px 20px ${resolvedShadow}`,
        }}>
        <AppIcon name={icon} fallbackText="" color={resolvedColor} size={28} />
      </View>

      <View style={{ alignItems: 'center', gap: 8, maxWidth: 300 }}>
        <Text
          style={{
            color: theme.text,
            fontSize: 18,
            fontWeight: '700',
            textAlign: 'center',
            lineHeight: textHasKhmer(title) ? 28 : 24,
          }}>
          {title}
        </Text>
        <Text
          selectable
          style={{
            color: theme.muted,
            fontSize: 14,
            textAlign: 'center',
            lineHeight: textHasKhmer(message) ? 22 : 20,
          }}>
          {message}
        </Text>
      </View>

      {primaryAction || secondaryAction ? (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'center',
            gap: 12,
            marginTop: 4,
          }}>
          {secondaryAction ? (
            <Button
              label={secondaryAction.label}
              variant="secondary"
              pending={secondaryAction.pending}
              onPress={secondaryAction.onPress}
              style={{ minHeight: 44, paddingHorizontal: 20 }}
            />
          ) : null}
          {primaryAction ? (
            <Button
              label={primaryAction.label}
              variant="primary"
              pending={primaryAction.pending}
              onPress={primaryAction.onPress}
              style={{ minHeight: 44, paddingHorizontal: 20 }}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  )
}

export function CustomerAvatar({
  customer,
  channel,
  token,
  size = 48,
  showChannelBadge = true,
}: {
  customer: InboxConversationItem['customer']
  channel: ChannelProvider
  token: string | null
  size?: number
  showChannelBadge?: boolean
}) {
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const avatarUrl = isSafeImageUrl(customer.avatarUrl) ? customer.avatarUrl : null
  const imgFailed = avatarUrl !== null && failedUrl === avatarUrl
  const channelMeta = CHANNEL_META[channel]
  const badgeSize = Math.max(18, Math.round(size * 0.4))

  return (
    <View
      style={{
        width: size,
        height: size,
        flexShrink: 0,
        borderRadius: size / 2,
        boxShadow: isDark ? undefined : '0 2px 8px rgba(15, 23, 42, 0.08)',
      }}>
      {avatarUrl && !imgFailed ? (
        <Image
          source={mediaSource(avatarUrl, token)}
          contentFit="cover"
          onError={() => setFailedUrl(avatarUrl)}
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: theme.chip,
          }}
        />
      ) : (
        <View
          style={{
            width: size,
            height: size,
            borderRadius: size / 2,
            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.10)' : `${channelMeta.color}18`,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: isDark ? 'rgba(255, 255, 255, 0.12)' : `${channelMeta.color}28`,
            alignItems: 'center',
            justifyContent: 'center',
          }}>
          <Text
            style={{
              color: isDark ? theme.text : channelMeta.color,
              fontSize: Math.round(size * 0.36),
              fontWeight: '700',
              lineHeight: Math.round(size * 0.48),
            }}>
            {inboxCustomerInitials(customer)}
          </Text>
        </View>
      )}
      {showChannelBadge ? (
        <View
          style={{
            position: 'absolute',
            right: -2,
            bottom: -2,
            width: badgeSize,
            height: badgeSize,
            borderRadius: badgeSize / 2,
            backgroundColor: channelMeta.color,
            borderWidth: 2,
            borderColor: theme.card,
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: isDark ? undefined : '0 1px 3px rgba(15, 23, 42, 0.16)',
          }}>
          <AppIcon
            name={channelMeta.icon}
            fallbackText={channelMeta.fallback}
            color="#ffffff"
            size={Math.max(9, Math.round(badgeSize * 0.52))}
          />
        </View>
      ) : null}
    </View>
  )
}

export function ConversationRow({
  conversation,
  token,
  onPress,
}: {
  conversation: InboxConversationItem
  token: string | null
  onPress: () => void
}) {
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'
  const name = inboxCustomerName(conversation.customer)
  const preview = conversation.lastMessagePreview?.trim() || 'No messages yet'
  const isUnread = conversation.unreadCount > 0
  const isPaused = isConversationPaused(conversation)
  const windowClosed = conversation.messagingWindow?.canSend === false
  const channelMeta = CHANNEL_META[conversation.channel]
  const nameKhmer = textHasKhmer(name)
  const previewKhmer = textHasKhmer(preview)
  const baseBg = isUnread
    ? isDark
      ? 'rgba(10, 132, 255, 0.10)'
      : 'rgba(0, 122, 255, 0.045)'
    : theme.card

  return (
    <Pressable
      testID={`conversation-row-${conversation.id}`}
      accessibilityRole="button"
      accessibilityLabel={`${name}${isUnread ? `, ${conversation.unreadCount} unread` : ''}${isPaused ? ', AI paused' : ''}`}
      onPress={() => {
        triggerHaptic('light')
        onPress()
      }}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 14,
        minHeight: 76,
        gap: 12,
        backgroundColor: pressed ? theme.chip : baseBg,
      })}>
      <CustomerAvatar
        customer={conversation.customer}
        channel={conversation.channel}
        token={token}
        size={48}
      />

      <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text
            numberOfLines={1}
            style={{
              flex: 1,
              color: theme.text,
              fontSize: 16,
              fontWeight: isUnread ? '700' : '600',
              lineHeight: nameKhmer ? 24 : 21,
            }}>
            {name}
          </Text>
          {isPaused ? (
            <AppIcon
              name="pause.circle.fill"
              fallbackText="Paused"
              color={theme.systemOrange}
              size={15}
            />
          ) : null}
          <Text
            style={{
              color: isUnread ? theme.accent : theme.muted,
              fontSize: 13,
              fontWeight: isUnread ? '600' : '400',
              fontVariant: ['tabular-nums'],
            }}>
            {formatRelativeTime(conversation.lastMessageAt ?? conversation.createdAt)}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
          <Text
            numberOfLines={2}
            style={{
              flex: 1,
              color: isUnread ? theme.text : theme.muted,
              fontSize: 14,
              fontWeight: isUnread ? '600' : '400',
              opacity: isUnread ? 0.92 : 0.85,
              lineHeight: previewKhmer ? 22 : 20,
            }}>
            {preview}
          </Text>
          {isUnread ? (
            <View
              style={{
                minWidth: 22,
                height: 22,
                paddingHorizontal: 6,
                borderRadius: 11,
                backgroundColor: theme.accent,
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 1,
                boxShadow: isDark ? undefined : '0 2px 6px rgba(0, 122, 255, 0.28)',
              }}>
              <Text
                style={{
                  color: theme.onAccent,
                  fontSize: 12,
                  fontWeight: '700',
                  fontVariant: ['tabular-nums'],
                }}>
                {conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}
              </Text>
            </View>
          ) : null}
        </View>

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 6,
            marginTop: 2,
          }}>
          <View
            style={{
              backgroundColor: isDark ? `${channelMeta.color}24` : `${channelMeta.color}14`,
              paddingHorizontal: 7,
              paddingVertical: 2,
              borderRadius: 6,
              borderCurve: 'continuous',
            }}>
            <Text
              style={{
                color: isDark ? '#ffffff' : channelMeta.color,
                fontSize: 11,
                fontWeight: '600',
                opacity: isDark ? 0.88 : 1,
              }}>
              {channelMeta.shortLabel}
            </Text>
          </View>
          {isPaused ? (
            <View
              style={{
                backgroundColor: theme.tones.amber.bg,
                paddingHorizontal: 7,
                paddingVertical: 2,
                borderRadius: 6,
                borderCurve: 'continuous',
              }}>
              <Text
                style={{
                  color: theme.tones.amber.fg,
                  fontSize: 11,
                  fontWeight: '600',
                }}>
                Handover
              </Text>
            </View>
          ) : null}
          {conversation.status !== 'open' ? (
            <View
              style={{
                backgroundColor:
                  conversation.status === 'resolved'
                    ? theme.tones.green.bg
                    : theme.tones.gray.bg,
                paddingHorizontal: 7,
                paddingVertical: 2,
                borderRadius: 6,
                borderCurve: 'continuous',
              }}>
              <Text
                style={{
                  color:
                    conversation.status === 'resolved'
                      ? theme.tones.green.fg
                      : theme.tones.gray.fg,
                  fontSize: 11,
                  fontWeight: '600',
                }}>
                {CONVERSATION_STATUS_META[conversation.status].label}
              </Text>
            </View>
          ) : null}
          {windowClosed ? (
            <Text style={{ color: theme.systemRed, fontSize: 11, fontWeight: '600' }}>
              Window closed
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  )
}

function DeliveryIndicator({
  status,
  outbound,
}: {
  status: MessageDeliveryStatus
  outbound: boolean
}) {
  const theme = useTheme()
  if (!outbound) return null
  const iconColor =
    status === 'failed' || status === 'blocked'
      ? theme.systemRed
      : status === 'unknown'
        ? theme.systemOrange
        : 'rgba(255,255,255,0.82)'

  const meta: Record<MessageDeliveryStatus, { icon: SFSymbol; fallback: string }> = {
    pending: { icon: 'clock', fallback: '...' },
    sending: { icon: 'clock', fallback: '...' },
    sent: { icon: 'checkmark', fallback: '✓' },
    delivered: { icon: 'checkmark.circle', fallback: '✓✓' },
    read: { icon: 'checkmark.circle.fill', fallback: '✓✓' },
    unknown: { icon: 'questionmark.circle', fallback: '?' },
    failed: { icon: 'exclamationmark.circle.fill', fallback: '!' },
    blocked: { icon: 'nosign', fallback: '×' },
  }
  const item = meta[status]
  return <AppIcon name={item.icon} fallbackText={item.fallback} color={iconColor} size={12} />
}

function AttachmentImage({
  storeId,
  attachment,
  token,
  outbound,
}: {
  storeId: string
  attachment: InboxAttachment
  token: string | null
  outbound: boolean
}) {
  const theme = useTheme()
  const insets = useSafeAreaInsets()
  const [failed, setFailed] = useState(false)
  const [zoomed, setZoomed] = useState(false)
  const source = mediaSource(inboxAttachmentUrl(storeId, attachment.id), token)

  if (failed) {
    return (
      <View
        style={{
          width: 220,
          height: 110,
          borderRadius: 12,
          borderCurve: 'continuous',
          backgroundColor: outbound ? 'rgba(255,255,255,0.16)' : theme.chip,
          alignItems: 'center',
          justifyContent: 'center',
          gap: 4,
          padding: 12,
        }}>
        <AppIcon
          name="photo"
          fallbackText="Image"
          color={outbound ? theme.onAccent : theme.muted}
          size={20}
        />
        <Text
          style={{
            color: outbound ? theme.onAccent : theme.muted,
            fontSize: 12,
            textAlign: 'center',
          }}>
          Attachment unavailable
        </Text>
      </View>
    )
  }

  return (
    <>
      <Pressable
        accessibilityRole="imagebutton"
        accessibilityLabel="View attachment"
        onPress={() => setZoomed(true)}>
        <Image
          source={source}
          contentFit="cover"
          onError={() => setFailed(true)}
          style={{
            width: 220,
            height: 220,
            borderRadius: 12,
            borderCurve: 'continuous',
            backgroundColor: outbound ? 'rgba(255,255,255,0.16)' : theme.chip,
          }}
        />
      </Pressable>
      <Modal
        visible={zoomed}
        animationType="fade"
        onRequestClose={() => setZoomed(false)}>
        <View
          style={{
            flex: 1,
            backgroundColor: '#000000',
            paddingTop: insets.top,
            paddingBottom: insets.bottom,
          }}>
          <Image source={source} contentFit="contain" style={{ flex: 1 }} />
          <Button
            label="Close"
            variant="secondary"
            onPress={() => setZoomed(false)}
            style={{ margin: 16 }}
          />
        </View>
      </Modal>
    </>
  )
}

export function DaySeparator({ label }: { label: string }) {
  const theme = useTheme()
  return (
    <View style={{ alignItems: 'center', paddingVertical: 10 }}>
      <View
        style={{
          backgroundColor: theme.chip,
          borderRadius: 999,
          paddingHorizontal: 12,
          paddingVertical: 4,
        }}>
        <Text
          style={{
            color: theme.muted,
            fontSize: 12,
            fontWeight: '600',
            fontVariant: ['tabular-nums'],
          }}>
          {label}
        </Text>
      </View>
    </View>
  )
}

export function MessageBubble({
  storeId,
  message,
  token,
  canReply,
  retrying,
  onRetry,
}: {
  storeId: string
  message: InboxMessage
  token: string | null
  canReply: boolean
  retrying?: boolean
  onRetry?: (message: InboxMessage) => void
}) {
  const theme = useTheme()
  const isDark = useColorScheme() === 'dark'

  if (message.direction === 'system') {
    const text = message.body?.trim() || 'System update'
    return (
      <View style={{ alignItems: 'center', paddingHorizontal: 24, paddingVertical: 6 }}>
        <View
          style={{
            backgroundColor: theme.chip,
            borderRadius: 12,
            borderCurve: 'continuous',
            paddingHorizontal: 12,
            paddingVertical: 6,
          }}>
          <Text
            style={{
              color: theme.muted,
              fontSize: 13,
              textAlign: 'center',
              lineHeight: textHasKhmer(text) ? 21 : 18,
            }}>
            {text}
          </Text>
        </View>
      </View>
    )
  }

  const outbound = message.direction === 'outbound'
  const isAi = message.metadata?.senderType === 'ai'
  const textColor = outbound ? theme.onAccent : theme.text
  const secondaryTextColor = outbound ? 'rgba(255,255,255,0.8)' : theme.muted
  const body = message.body?.trim() || ''
  const isKhmer = textHasKhmer(body)
  const meta = message.metadata ?? {}
  const canRetry =
    outbound &&
    canReply &&
    Boolean(onRetry) &&
    (message.deliveryStatus === 'failed' || message.deliveryStatus === 'unknown')
  const showError =
    outbound &&
    (message.deliveryStatus === 'failed' ||
      message.deliveryStatus === 'blocked' ||
      message.deliveryStatus === 'unknown' ||
      Boolean(message.deliveryError))

  const renderRichCard = () => {
    if (message.type === 'product_card') {
      const name = readMetaString(meta, 'name') ?? (body || 'Product')
      const priceLabel = readMetaString(meta, 'priceLabel')
      const imageUrl = readMetaString(meta, 'imageUrl')
      return (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            padding: 8,
            borderRadius: 10,
            borderCurve: 'continuous',
            backgroundColor: outbound ? 'rgba(255,255,255,0.16)' : theme.groupedBackground,
          }}>
          {isSafeImageUrl(imageUrl) ? (
            <Image
              source={mediaSource(imageUrl, token)}
              contentFit="cover"
              style={{
                width: 44,
                height: 44,
                borderRadius: 8,
                backgroundColor: theme.chip,
              }}
            />
          ) : (
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 8,
                backgroundColor: outbound ? 'rgba(255,255,255,0.2)' : theme.chip,
                alignItems: 'center',
                justifyContent: 'center',
              }}>
              <AppIcon name="shippingbox.fill" fallbackText="Item" color={textColor} size={18} />
            </View>
          )}
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Text
              numberOfLines={2}
              style={{
                color: textColor,
                fontSize: 14,
                fontWeight: '600',
                lineHeight: textHasKhmer(name) ? 21 : 18,
              }}>
              {name}
            </Text>
            {priceLabel ? (
              <Text
                style={{
                  color: secondaryTextColor,
                  fontSize: 13,
                  fontWeight: '500',
                  fontVariant: ['tabular-nums'],
                }}>
                {priceLabel}
              </Text>
            ) : null}
          </View>
        </View>
      )
    }

    if (message.type === 'payment_request') {
      const title = readMetaString(meta, 'title') ?? 'KHQR Payment'
      const amountMinor = readMetaNumber(meta, 'amountMinor')
      const currency = readMetaCurrency(meta)
      const status = readMetaString(meta, 'status') ?? 'pending'
      const bankName = readMetaString(meta, 'qrBankName')
      return (
        <View
          style={{
            gap: 4,
            padding: 10,
            borderRadius: 10,
            borderCurve: 'continuous',
            backgroundColor: outbound ? 'rgba(255,255,255,0.16)' : theme.groupedBackground,
          }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View
              style={{
                backgroundColor: theme.tones.red.bg,
                paddingHorizontal: 6,
                paddingVertical: 1,
                borderRadius: 5,
              }}>
              <Text style={{ color: theme.tones.red.fg, fontSize: 10, fontWeight: '700' }}>
                KHQR
              </Text>
            </View>
            <Text
              numberOfLines={1}
              style={{
                flex: 1,
                color: textColor,
                fontSize: 14,
                fontWeight: '600',
                lineHeight: textHasKhmer(title) ? 21 : 18,
              }}>
              {title}
            </Text>
          </View>
          {amountMinor !== null && currency ? (
            <Text
              selectable
              style={{
                color: textColor,
                fontSize: 20,
                fontWeight: '700',
                fontVariant: ['tabular-nums'],
              }}>
              {formatMinor(amountMinor, currency)}
            </Text>
          ) : null}
          <Text style={{ color: secondaryTextColor, fontSize: 12 }}>
            {status.replaceAll('_', ' ')}
            {bankName ? ` · ${bankName}` : ''}
          </Text>
        </View>
      )
    }

    if (message.type === 'receipt') {
      return (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
          }}>
          <AppIcon name="doc.text.fill" fallbackText="Receipt" color={textColor} size={15} />
          <Text style={{ color: textColor, fontSize: 13, fontWeight: '600' }}>Payment Receipt</Text>
        </View>
      )
    }

    return null
  }

  return (
    <View
      style={{
        alignItems: outbound ? 'flex-end' : 'flex-start',
        paddingHorizontal: 16,
        paddingVertical: 4,
        gap: 4,
      }}>
      <View
        style={{
          maxWidth: '82%',
          backgroundColor: outbound ? theme.accent : theme.card,
          borderRadius: 20,
          borderCurve: 'continuous',
          borderBottomRightRadius: outbound ? 4 : 20,
          borderBottomLeftRadius: outbound ? 20 : 4,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: outbound
            ? 'rgba(255, 255, 255, 0.14)'
            : isDark
              ? 'rgba(255, 255, 255, 0.08)'
              : 'rgba(15, 23, 42, 0.06)',
          paddingHorizontal: 14,
          paddingVertical: 10,
          gap: 6,
          boxShadow: isDark
            ? undefined
            : outbound
              ? '0 2px 8px rgba(0, 122, 255, 0.18)'
              : '0 1px 4px rgba(15, 23, 42, 0.06)',
        }}>
        {isAi ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <AppIcon
              name="sparkles"
              fallbackText="AI"
              color={secondaryTextColor}
              size={11}
            />
            <Text style={{ color: secondaryTextColor, fontSize: 11, fontWeight: '600' }}>
              AI Reply
            </Text>
          </View>
        ) : null}

        {message.attachments.length > 0 ? (
          <View style={{ gap: 6 }}>
            {message.attachments.map((att) =>
              att.mimeType.toLowerCase().startsWith('audio/') ? (
                <View
                  key={att.id}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    paddingVertical: 4,
                    paddingHorizontal: 2,
                  }}>
                  <View
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: 14,
                      backgroundColor: outbound
                        ? 'rgba(255,255,255,0.2)'
                        : theme.chip,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}>
                    <AppIcon
                      name="mic.fill"
                      fallbackText="🎤"
                      color={outbound ? theme.onAccent : theme.accent}
                      size={14}
                    />
                  </View>
                  <Text
                    style={{
                      color: textColor,
                      fontSize: 15,
                      fontWeight: '500',
                    }}>
                    Voice message
                  </Text>
                </View>
              ) : (
                <AttachmentImage
                  key={att.id}
                  storeId={storeId}
                  attachment={att}
                  token={token}
                  outbound={outbound}
                />
              )
            )}
          </View>
        ) : null}

        {renderRichCard()}

        {body && message.type !== 'product_card' ? (
          <Text
            selectable
            style={{
              color: textColor,
              fontSize: 16,
              lineHeight: isKhmer ? 25 : 21,
            }}>
            {body}
          </Text>
        ) : !body &&
          message.attachments.length === 0 &&
          message.type !== 'product_card' &&
          message.type !== 'payment_request' &&
          message.type !== 'receipt' ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <AppIcon
              name={
                message.type === 'audio' || meta.attachmentKind === 'audio'
                  ? 'mic.fill'
                  : message.type === 'image' || meta.attachmentKind === 'image'
                    ? 'photo'
                    : 'paperclip'
              }
              fallbackText=""
              color={secondaryTextColor}
              size={14}
            />
            <Text style={{ color: secondaryTextColor, fontSize: 14 }}>
              {message.type === 'audio' || meta.attachmentKind === 'audio'
                ? meta.attachmentDownloadFailed
                  ? 'Voice message unavailable'
                  : 'Voice message'
                : message.type === 'image' || meta.attachmentKind === 'image'
                  ? meta.isSticker
                    ? 'Sticker'
                    : meta.attachmentDownloadFailed
                      ? 'Photo unavailable'
                      : 'Photo'
                  : meta.attachmentKind === 'video'
                    ? 'Video message'
                    : meta.attachmentKind === 'file'
                      ? readMetaString(meta, 'attachmentFilename') ?? 'File attachment'
                      : 'Media message'}
            </Text>
          </View>
        ) : null}

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'flex-end',
            gap: 4,
            marginTop: 1,
          }}>
          <Text
            style={{
              color: secondaryTextColor,
              fontSize: 11,
              fontVariant: ['tabular-nums'],
            }}>
            {formatMessageTime(message.createdAt)}
          </Text>
          <DeliveryIndicator status={message.deliveryStatus} outbound={outbound} />
        </View>
      </View>

      {showError ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 8,
            maxWidth: '82%',
            paddingHorizontal: 4,
          }}>
          <Text
            selectable
            style={{
              color:
                message.deliveryStatus === 'unknown' ? theme.systemOrange : theme.systemRed,
              fontSize: 12,
              flexShrink: 1,
            }}>
            {message.deliveryError ||
              (message.deliveryStatus === 'blocked'
                ? 'Blocked by channel policy'
                : message.deliveryStatus === 'unknown'
                  ? 'Delivery uncertain — confirm before retrying'
                  : 'Failed to send')}
          </Text>
          {canRetry ? (
            <Pressable
              accessibilityRole="button"
              disabled={retrying}
              hitSlop={8}
              onPress={() => onRetry?.(message)}
              style={({ pressed }) => ({ opacity: retrying ? 0.5 : pressed ? 0.6 : 1 })}>
              {retrying ? (
                <ActivityIndicator size="small" color={theme.accent as string} />
              ) : (
                <Text style={{ color: theme.accent, fontSize: 12, fontWeight: '600' }}>Retry</Text>
              )}
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  )
}

export function QuickRepliesSheet({
  visible,
  onDismiss,
  replies,
  loading,
  error,
  onRetry,
  defaultLanguage,
  canSendImmediately,
  sending,
  onInsert,
  onSend,
}: {
  visible: boolean
  onDismiss: () => void
  replies: InboxQuickReply[] | undefined
  loading: boolean
  error: Error | null
  onRetry: () => void
  defaultLanguage: 'en' | 'km'
  canSendImmediately: boolean
  sending: boolean
  onInsert: (text: string) => void
  onSend: (text: string) => void
}) {
  const theme = useTheme()
  const { height: windowHeight } = useWindowDimensions()
  const insets = useSafeAreaInsets()
  const [lang, setLang] = useState<'en' | 'km'>(defaultLanguage)
  const [search, setSearch] = useState('')

  const pickBody = (reply: InboxQuickReply) => {
    const preferred = lang === 'km' ? reply.bodyKm : reply.bodyEn
    const fallback = lang === 'km' ? reply.bodyEn : reply.bodyKm
    return (preferred.trim() || fallback.trim())
  }

  const trimmed = search.trim().toLowerCase()
  const filtered = (replies ?? []).filter((reply) => {
    if (!trimmed) return true
    return (
      reply.shortcut.toLowerCase().includes(trimmed) ||
      reply.title.toLowerCase().includes(trimmed) ||
      reply.bodyEn.toLowerCase().includes(trimmed) ||
      reply.bodyKm.toLowerCase().includes(trimmed)
    )
  })

  return (
    <BottomSheet
      isPresented={visible}
      onDismiss={onDismiss}
      snapPoints={['half', 'full']}
      showDragIndicator
      contentPadding={{ top: 12, left: 16, right: 16, bottom: 0 }}
      containerColor={theme.groupedBackground as string}>
      <View
        style={{
          width: '100%',
          maxHeight: Math.round(windowHeight * 0.78),
          gap: 12,
          paddingBottom: Math.max(insets.bottom, 16),
        }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text style={{ color: theme.text, fontSize: 18, fontWeight: '700' }}>Quick Replies</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close quick replies"
            hitSlop={10}
            onPress={onDismiss}
            style={({ pressed }) => ({ opacity: pressed ? 0.5 : 1 })}>
            <AppIcon name="xmark.circle.fill" fallbackText="Close" color={theme.muted} size={24} />
          </Pressable>
        </View>

        <NativeSegmented
          options={[
            { value: 'en', label: 'English' },
            { value: 'km', label: 'ភាសាខ្មែរ' },
          ]}
          value={lang}
          onChange={setLang}
        />

        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Filter by shortcut or keyword..."
          placeholderTextColor={theme.muted as string}
          autoCapitalize="none"
          clearButtonMode="while-editing"
          style={{
            minHeight: 38,
            borderRadius: 10,
            borderCurve: 'continuous',
            backgroundColor: theme.card,
            paddingHorizontal: 12,
            fontSize: 15,
            color: theme.text,
          }}
        />

        {loading && !replies ? (
          <StateView loading />
        ) : error && !replies ? (
          <StateView
            title="Could not load quick replies"
            message={error.message}
            action={{ label: 'Try again', onPress: onRetry }}
          />
        ) : filtered.length === 0 ? (
          <StateView
            title={trimmed ? 'No matching replies' : 'No quick replies yet'}
            message={
              trimmed
                ? 'Try a different keyword or clear the filter.'
                : 'Add quick replies in the web dashboard to reply faster from mobile.'
            }
          />
        ) : (
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
            {filtered.map((reply) => {
              const body = pickBody(reply)
              const bodyKhmer = textHasKhmer(body)
              return (
                <View
                  key={reply.id}
                  style={{
                    backgroundColor: theme.card,
                    borderRadius: 12,
                    borderCurve: 'continuous',
                    padding: 12,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                  }}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Insert ${reply.title}`}
                    onPress={() => {
                      if (!body) return
                      triggerHaptic('light')
                      onInsert(body)
                    }}
                    style={({ pressed }) => ({
                      flex: 1,
                      minWidth: 0,
                      gap: 3,
                      opacity: pressed ? 0.65 : 1,
                    })}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text
                        style={{
                          color: theme.accent,
                          fontSize: 13,
                          fontWeight: '600',
                        }}>
                        /{reply.shortcut}
                      </Text>
                      <Text
                        numberOfLines={1}
                        style={{
                          flex: 1,
                          color: theme.text,
                          fontSize: 15,
                          fontWeight: '600',
                          lineHeight: textHasKhmer(reply.title) ? 22 : 19,
                        }}>
                        {reply.title}
                      </Text>
                    </View>
                    <Text
                      numberOfLines={2}
                      style={{
                        color: theme.muted,
                        fontSize: 14,
                        lineHeight: bodyKhmer ? 22 : 19,
                      }}>
                      {body}
                    </Text>
                  </Pressable>

                  {canSendImmediately && body ? (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`Send ${reply.title} now`}
                      disabled={sending}
                      hitSlop={8}
                      onPress={() => {
                        triggerHaptic('light')
                        onSend(body)
                      }}
                      style={({ pressed }) => ({
                        width: 36,
                        height: 36,
                        borderRadius: 18,
                        backgroundColor: theme.chip,
                        alignItems: 'center',
                        justifyContent: 'center',
                        opacity: sending ? 0.45 : pressed ? 0.65 : 1,
                      })}>
                      <AppIcon
                        name="paperplane.fill"
                        fallbackText="Send"
                        color={theme.accent}
                        size={16}
                      />
                    </Pressable>
                  ) : null}
                </View>
              )
            })}
          </ScrollView>
        )}
      </View>
    </BottomSheet>
  )
}

export function ListSeparator({ inset = 76 }: { inset?: number }) {
  const theme = useTheme()
  return (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        backgroundColor: theme.border,
        marginLeft: inset,
      }}
    />
  )
}
