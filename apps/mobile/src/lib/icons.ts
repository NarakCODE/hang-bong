import { createElement, type ReactElement } from 'react'
import { Text, useColorScheme, type ColorValue } from 'react-native'
import RemixIcon, { type IconName as RemixIconName } from 'react-native-remix-icon'

export { RemixIcon, type RemixIconName }

/**
 * Exhaustive SF Symbol → Remix Icon mapping matching `apps/web`'s `@remixicon/react`.
 * Keep native `NativeTabs` (`sf`/`md`) and `Stack.Toolbar` (`icon=`) on platform symbols;
 * use this adapter for all in-screen icons.
 */
export const SF_TO_REMIX: Record<string, RemixIconName> = {
  // Navigation & actions
  'arrow.clockwise': 'refresh-line',
  'arrow.right': 'arrow-right-line',
  'arrow.turn.down.right': 'corner-down-right-line',
  'arrow.up.circle.fill': 'arrow-up-circle-fill',
  'arrow.uturn.backward.circle': 'arrow-go-back-line',
  'arrow.uturn.backward.circle.fill': 'arrow-go-back-fill',
  'chevron.right': 'arrow-right-s-line',
  ellipsis: 'more-line',
  'ellipsis.circle': 'more-line',
  'ellipsis.circle.fill': 'more-fill',
  'line.3.horizontal.decrease.circle': 'filter-3-line',
  'line.3.horizontal.decrease.circle.fill': 'filter-3-fill',
  link: 'link',
  magnifyingglass: 'search-line',
  plus: 'add-line',
  'plus.app.fill': 'add-box-fill',
  'plus.circle.fill': 'add-circle-fill',
  'square.and.arrow.up': 'upload-2-line',
  'square.grid.2x2': 'layout-grid-line',
  'square.grid.2x2.fill': 'layout-grid-fill',
  trash: 'delete-bin-line',
  'xmark.circle': 'close-circle-line',
  'xmark.circle.fill': 'close-circle-fill',
  'xmark.octagon.fill': 'stop-circle-fill',
  'minus.circle.fill': 'indeterminate-circle-fill',

  // Status & feedback
  checkmark: 'check-line',
  'checkmark.circle': 'checkbox-circle-line',
  'checkmark.circle.fill': 'checkbox-circle-fill',
  'checkmark.seal.fill': 'verified-badge-fill',
  'checkmark.shield.fill': 'shield-check-fill',
  'circle.lefthalf.filled': 'contrast-line',
  clock: 'time-line',
  'clock.badge.checkmark.fill': 'history-line',
  'clock.badge.xmark': 'time-line',
  'clock.fill': 'time-fill',
  'exclamationmark.circle.fill': 'error-warning-fill',
  'exclamationmark.octagon.fill': 'alarm-warning-fill',
  'exclamationmark.shield.fill': 'shield-cross-fill',
  'exclamationmark.triangle.fill': 'alert-fill',
  hourglass: 'hourglass-line',
  'lock.fill': 'lock-fill',
  'lock.shield.fill': 'shield-keyhole-fill',
  nosign: 'forbid-line',
  'pause.circle': 'pause-circle-line',
  'pause.circle.fill': 'pause-circle-fill',
  'play.circle': 'play-circle-line',
  'questionmark.circle': 'question-line',
  sparkles: 'sparkling-2-fill',
  'wifi.exclamationmark': 'wifi-off-line',

  // Visibility & security
  eye: 'eye-line',
  'eye.slash': 'eye-off-line',
  'key.fill': 'key-2-fill',

  // Commerce, catalog & payments
  'bag.badge.plus': 'shopping-bag-3-fill',
  'bag.fill': 'shopping-bag-fill',
  'banknote.fill': 'cash-fill',
  'building.columns.fill': 'bank-fill',
  'chart.bar.fill': 'bar-chart-fill',
  'creditcard.fill': 'bank-card-fill',
  'cup.and.saucer.fill': 'cup-fill',
  'dollarsign.circle.fill': 'money-dollar-circle-fill',
  'drop.fill': 'drop-fill',
  'fork.knife': 'restaurant-fill',
  'bolt.fill': 'flashlight-fill',
  qrcode: 'qr-code-line',
  'qrcode.viewfinder': 'qr-scan-2-line',
  'shippingbox.fill': 'box-3-fill',
  'storefront.fill': 'store-2-fill',
  'wallet.pass.fill': 'wallet-3-fill',
  bicycle: 'e-bike-2-fill',

  // Categories, files & media
  'camera.fill': 'camera-fill',
  'doc.text.fill': 'file-text-fill',
  'doc.text.magnifyingglass': 'file-search-line',
  folder: 'folder-line',
  'folder.badge.plus': 'folder-add-fill',
  'folder.fill': 'folder-fill',
  photo: 'image-line',
  tray: 'inbox-line',
  'video.fill': 'video-fill',

  // Communication, notifications & time
  bell: 'notification-3-line',
  'bell.badge': 'notification-badge-line',
  'bell.badge.fill': 'notification-badge-fill',
  'bell.fill': 'notification-3-fill',
  'bell.slash.fill': 'notification-off-fill',
  'bubble.left.and.bubble.right': 'chat-3-line',
  'bubble.left.and.bubble.right.fill': 'chat-3-fill',
  'bubble.left.and.exclamationmark.bubble.right.fill': 'feedback-fill',
  'bubble.left.fill': 'chat-1-fill',
  'calendar.badge.clock': 'calendar-todo-fill',
  'calendar.badge.exclamationmark': 'calendar-close-fill',
  'envelope.badge.fill': 'mail-unread-fill',
  globe: 'global-line',
  megaphone: 'megaphone-line',
  'megaphone.fill': 'megaphone-fill',
  'message.fill': 'message-2-fill',
  'paperplane.fill': 'send-plane-fill',
  'phone.bubble.fill': 'phone-fill',
  'phone.bubble.left.fill': 'phone-fill',
  'phone.circle.fill': 'phone-fill',
  'phone.fill': 'phone-fill',
  'text.bubble': 'chat-3-line',

  // People & settings
  'gearshape.fill': 'settings-3-fill',
  house: 'home-5-line',
  'house.fill': 'home-5-fill',
  'map.fill': 'map-2-fill',
  'mappin.and.ellipse': 'map-pin-fill',
  'person.2.fill': 'team-fill',
  'person.3.fill': 'group-fill',
  'person.badge.plus': 'user-add-fill',
  'person.circle': 'account-circle-line',
  'person.circle.fill': 'account-circle-fill',
  'person.crop.circle.fill': 'account-circle-fill',
  'person.text.rectangle': 'user-3-fill',
}

export function sfToRemix(name: string): RemixIconName {
  if (name in SF_TO_REMIX) {
    return SF_TO_REMIX[name]!
  }
  // Allow callers to pass a Remix Icon name directly without mapping.
  if (name.includes('-') && !name.includes('.')) {
    return name as RemixIconName
  }
  return 'question-line'
}

export function AppRemixIcon({
  name,
  color,
  size = 18,
  fallback,
}: {
  name: string
  color?: ColorValue
  size?: number
  fallback?: ReactElement | null
}) {
  const isDark = useColorScheme() === 'dark'
  // `react-native-svg` natively resolves `Color.ios.*` (`OpaqueColorValue`) via `RCTConvert`.
  const resolvedColor = (color ?? (isDark ? '#ffffff' : '#000000')) as string
  const remixName = sfToRemix(name)

  return createElement(RemixIcon, {
    name: remixName,
    size,
    color: resolvedColor,
    fallback:
      fallback ??
      createElement(Text, { style: { color: resolvedColor, fontSize: size } }, '•'),
  })
}
