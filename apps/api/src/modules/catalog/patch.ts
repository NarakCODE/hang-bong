import type { Product } from "@hangbong/db"

export type ProductPatchFields = Partial<{
  name: string
  nameKm: string
  description: string
  categoryId: string | null
  active: boolean
  imageLabel: string
  imageUrl: string | null
  galleryUrls: string[]
}>

export function buildProductUpdateValues(
  existing: Pick<
    Product,
    | "name"
    | "nameKm"
    | "description"
    | "categoryId"
    | "active"
    | "imageLabel"
    | "imageUrl"
    | "galleryUrlsJson"
  >,
  patch: ProductPatchFields
) {
  const nextGalleryUrls =
    patch.galleryUrls === undefined
      ? existing.galleryUrlsJson
      : patch.galleryUrls
  const nextImageUrl =
    patch.imageUrl !== undefined
      ? patch.imageUrl
      : patch.galleryUrls !== undefined
        ? (patch.galleryUrls[0] ?? null)
        : existing.imageUrl
  return {
    name: patch.name === undefined ? existing.name : patch.name,
    nameKm: patch.nameKm === undefined ? existing.nameKm : patch.nameKm,
    description:
      patch.description === undefined
        ? existing.description
        : patch.description,
    categoryId:
      patch.categoryId === undefined ? existing.categoryId : patch.categoryId,
    active: patch.active === undefined ? existing.active : patch.active,
    imageLabel:
      patch.imageLabel === undefined || patch.imageLabel.trim() === ""
        ? existing.imageLabel
        : patch.imageLabel.trim(),
    imageUrl: nextImageUrl,
    galleryUrlsJson: nextGalleryUrls,
  }
}
