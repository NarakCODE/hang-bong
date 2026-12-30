"use client"

import type { PlannedPostDto } from "@hangbong/contracts"

import { useHangBong } from "@/components/dashboard/hangbong-provider"
import { useMarkPlannedPostPosted } from "@/hooks"
import { storeProductLink, storeTrackedPostLink } from "@/lib/posts"
import { buildProductPostPreview } from "@/lib/product-post"
import { toast } from "@/lib/toast"

/** What a seller does with a reminder: copy the text, then say it is up. */
export function usePostActions(isKm: boolean, impersonationSessionId?: string) {
  const { activeStore, products } = useHangBong()
  const markPosted = useMarkPlannedPostPosted(
    activeStore.id,
    impersonationSessionId
  )

  const copyPost = async (post: PlannedPostDto): Promise<void> => {
    const product = products.find((entry) => entry.id === post.productId)
    if (!product) return
    const { copyText } = buildProductPostPreview({
      product,
      currency: activeStore.currency,
      caption: post.caption,
      shopLink: post.trackingToken
        ? storeTrackedPostLink(activeStore.slug, post.trackingToken)
        : storeProductLink(activeStore.slug, product.id),
    })
    try {
      await navigator.clipboard.writeText(copyText)
      toast.success(isKm ? "បានចម្លងការផុស" : "Post copied")
    } catch {
      toast.warning(isKm ? "មិនអាចចម្លងបានទេ" : "Could not copy the post")
    }
  }

  const confirmPosted = async (post: PlannedPostDto): Promise<boolean> => {
    const result = await markPosted.mutate({
      postId: post.id,
      impersonationSessionId,
    })
    if (result.ok) {
      toast.success(isKm ? "បានកត់ត្រាថាបានផុស" : "Marked as posted")
    } else {
      toast.warning(isKm ? "មិនអាចរក្សាទុកបានទេ" : result.message)
    }
    return result.ok
  }

  return { copyPost, confirmPosted, isConfirming: markPosted.pending }
}
