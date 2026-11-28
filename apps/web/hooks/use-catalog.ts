"use client"

import {
  adjustStock,
  createCategory,
  createProduct,
  deleteCategory,
  deleteProduct,
  getProduct,
  importDigitalKeys,
  listCategories,
  listProducts,
  listStockAdjustments,
  postProductToChannel,
  updateCategory,
  updateProduct,
  uploadProductImage,
} from "@/lib/api/catalog"
import {
  impersonationCall,
  missingId,
  splitCall,
  useCursorQuery,
  useServerMutation,
  useServerQuery,
  type CallFields,
  type ReadScope,
} from "@/hooks/use-server-call"

type WithCall<T> = T & CallFields

export function useCategories(storeId?: string, scope?: ReadScope) {
  const session = scope?.impersonationSessionId ?? ""
  return useServerQuery({
    key: `categories:${storeId ?? ""}:${session}`,
    enabled: (scope?.enabled ?? true) && Boolean(storeId),
    query: () =>
      storeId
        ? listCategories(
            storeId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useCreateCategory(storeId: string) {
  return useServerMutation(
    (input: WithCall<Parameters<typeof createCategory>[1]>) => {
      const { body, call } = splitCall(input)
      return createCategory(storeId, body, call)
    }
  )
}

export function useUpdateCategory(storeId: string) {
  return useServerMutation(
    (
      input: WithCall<Parameters<typeof updateCategory>[2]> & {
        categoryId: string
      }
    ) => {
      const { body, call } = splitCall(input)
      return updateCategory(storeId, input.categoryId, body, call)
    }
  )
}

export function useDeleteCategory(storeId: string) {
  return useServerMutation((input: { categoryId: string } & CallFields) =>
    deleteCategory(storeId, input.categoryId, splitCall(input).call)
  )
}

export function useProducts(
  storeId?: string,
  scope?: ReadScope & { limit?: number }
) {
  const session = scope?.impersonationSessionId ?? ""
  const limit = scope?.limit
  return useCursorQuery({
    key: `products:${storeId ?? ""}:${limit ?? ""}:${session}`,
    enabled: (scope?.enabled ?? true) && Boolean(storeId),
    load: (cursor) =>
      storeId
        ? listProducts(
            storeId,
            { cursor, limit },
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useProduct(
  storeId?: string,
  productId?: string,
  scope?: ReadScope
) {
  const session = scope?.impersonationSessionId ?? ""
  return useServerQuery({
    key: `product:${storeId ?? ""}:${productId ?? ""}:${session}`,
    enabled: (scope?.enabled ?? true) && Boolean(storeId && productId),
    query: () =>
      storeId && productId
        ? getProduct(
            storeId,
            productId,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Product id")),
  })
}

export function useCreateProduct(storeId: string) {
  return useServerMutation(
    (input: WithCall<Parameters<typeof createProduct>[1]>) => {
      const { body, call } = splitCall(input)
      return createProduct(storeId, body, call)
    }
  )
}

export function useUpdateProduct(storeId: string) {
  return useServerMutation(
    (
      input: WithCall<Parameters<typeof updateProduct>[2]> & {
        productId: string
      }
    ) => {
      const { body, call } = splitCall(input)
      return updateProduct(storeId, input.productId, body, call)
    }
  )
}

export function useDeleteProduct(storeId: string) {
  return useServerMutation((input: { productId: string } & CallFields) =>
    deleteProduct(storeId, input.productId, splitCall(input).call)
  )
}

export function usePostProductToChannel(storeId: string) {
  return useServerMutation((input: { productId: string } & CallFields) =>
    postProductToChannel(storeId, input.productId, splitCall(input).call)
  )
}

export function useStockHistory(
  storeId?: string,
  scope?: ReadScope & { limit?: number }
) {
  const session = scope?.impersonationSessionId ?? ""
  const limit = scope?.limit ?? 50
  return useServerQuery({
    key: `stock-history:${storeId ?? ""}:${limit}:${session}`,
    enabled: (scope?.enabled ?? true) && Boolean(storeId),
    query: () =>
      storeId
        ? listStockAdjustments(
            storeId,
            limit,
            impersonationCall(scope?.impersonationSessionId)
          )
        : Promise.resolve(missingId("Store id")),
  })
}

export function useAdjustStock(storeId: string) {
  return useServerMutation((input: Parameters<typeof adjustStock>[1]) =>
    adjustStock(storeId, input)
  )
}

export function useUploadProductImage(storeId: string) {
  return useServerMutation(
    (input: WithCall<Parameters<typeof uploadProductImage>[1]>) => {
      const { body, call } = splitCall(input)
      return uploadProductImage(storeId, body, call)
    }
  )
}

export function useImportDigitalKeys(storeId: string) {
  return useServerMutation(
    (
      input: WithCall<Parameters<typeof importDigitalKeys>[2]> & {
        variantId: string
      }
    ) => {
      const { body, call } = splitCall(input)
      return importDigitalKeys(storeId, input.variantId, body, call)
    }
  )
}
