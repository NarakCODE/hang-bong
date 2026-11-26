import { defineConfig } from "drizzle-kit"

import { loadRootEnv } from "./src/load-env.ts"

loadRootEnv()

const url = process.env.DATABASE_URL
if (!url) {
  throw new Error("DATABASE_URL is required to run drizzle-kit")
}

export default defineConfig({
  schema: "./src/schema.ts",
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url },
  strict: true,
})
