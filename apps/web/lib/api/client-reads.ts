import { clientReadTransport } from "@/lib/api/client-http"
import { createReadApi } from "@/lib/api/read-endpoints"

export const clientReads = createReadApi(clientReadTransport)
