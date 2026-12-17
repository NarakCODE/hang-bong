import { notFound } from "next/navigation"

import ProductFormPrototypeClient from "./_client"

export default function ProductFormPrototypePage() {
  if (process.env.NODE_ENV === "production") {
    notFound()
  }
  return <ProductFormPrototypeClient />
}
