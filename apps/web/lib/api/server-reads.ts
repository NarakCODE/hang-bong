import { apiData, apiPage } from "@/lib/api/http"
import { createReadApi } from "@/lib/api/read-endpoints"

export const serverReads = createReadApi({
  data: apiData,
  page: apiPage,
})
