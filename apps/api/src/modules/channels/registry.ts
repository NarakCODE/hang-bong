import {
  ERROR_CODES,
  type ChannelAdapter,
  type ChannelProvider,
} from "@hangbong/contracts"

import { env } from "../../env.js"
import { AppError } from "../../lib/errors.js"

import { InstagramChannelAdapter } from "./instagram-adapter.js"
import { MessengerChannelAdapter } from "./messenger-adapter.js"
import { TelegramChannelAdapter } from "./telegram-adapter.js"

export class ChannelRegistry {
  private readonly adapters = new Map<ChannelProvider, ChannelAdapter>()

  register(adapter: ChannelAdapter): this {
    this.adapters.set(adapter.provider, adapter)
    return this
  }

  has(provider: ChannelProvider): boolean {
    return this.adapters.has(provider)
  }

  listProviders(): ChannelProvider[] {
    return Array.from(this.adapters.keys())
  }

  get(provider: ChannelProvider): ChannelAdapter {
    const adapter = this.adapters.get(provider)
    if (!adapter) {
      throw new AppError(
        ERROR_CODES.CHANNEL_UNSUPPORTED,
        400,
        `Channel provider '${provider}' is not supported or enabled`
      )
    }
    return adapter
  }
}

export function createChannelRegistry(options?: {
  telegramAdapter?: ChannelAdapter
  messengerAdapter?: ChannelAdapter
  instagramAdapter?: ChannelAdapter
  messengerEnabled?: boolean
  instagramEnabled?: boolean
}): ChannelRegistry {
  const registry = new ChannelRegistry()
  registry.register(options?.telegramAdapter ?? new TelegramChannelAdapter())
  if (options?.messengerEnabled ?? env.OMNICHANNEL_MESSENGER_ENABLED) {
    registry.register(options?.messengerAdapter ?? new MessengerChannelAdapter())
  }
  if (options?.instagramEnabled ?? env.OMNICHANNEL_INSTAGRAM_ENABLED) {
    registry.register(options?.instagramAdapter ?? new InstagramChannelAdapter())
  }
  return registry
}

export const defaultChannelRegistry = createChannelRegistry()
