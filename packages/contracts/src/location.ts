import { z } from "zod"
import {
  COMMUNE_CODE_RE,
  DISTRICT_CODE_RE,
  PROVINCE_CODE_RE,
} from "@hangbong/location"

export const locationCoordinatesSchema = z.object({
  lat: z.number().finite().min(-90).max(90),
  lng: z.number().finite().min(-180).max(180),
})

export const provinceCodeSchema = z
  .string()
  .trim()
  .regex(PROVINCE_CODE_RE, "Province code must be a 2-digit NCDD PCode")

export const districtCodeSchema = z
  .string()
  .trim()
  .regex(DISTRICT_CODE_RE, "District code must be a 4-digit NCDD PCode")

export const communeCodeSchema = z
  .string()
  .trim()
  .regex(COMMUNE_CODE_RE, "Commune code must be a 6-digit NCDD PCode")

export const structuredLocationInputSchema = z.object({
  provinceCode: provinceCodeSchema,
  districtCode: districtCodeSchema.nullable().optional(),
  communeCode: communeCodeSchema.nullable().optional(),
  street: z.string().trim().max(160).nullable().optional(),
  landmark: z.string().trim().max(120).nullable().optional(),
  coordinates: locationCoordinatesSchema.nullable().optional(),
  datasetVersion: z.string().trim().min(1).max(32).nullable().optional(),
})
export type StructuredLocationInputDto = z.infer<
  typeof structuredLocationInputSchema
>

export const structuredLocationSnapshotSchema = z.object({
  datasetVersion: z.string().min(1).max(32),
  countryCode: z.literal("KH"),
  provinceCode: provinceCodeSchema,
  provinceNameEn: z.string().min(1),
  provinceNameKm: z.string().min(1),
  districtCode: districtCodeSchema.nullable(),
  districtNameEn: z.string().nullable(),
  districtNameKm: z.string().nullable(),
  communeCode: communeCodeSchema.nullable(),
  communeNameEn: z.string().nullable(),
  communeNameKm: z.string().nullable(),
  street: z.string().nullable(),
  landmark: z.string().nullable(),
  coordinates: locationCoordinatesSchema.nullable(),
  formattedEn: z.string().min(1),
  formattedKm: z.string().min(1),
})
export type StructuredLocationSnapshotDto = z.infer<
  typeof structuredLocationSnapshotSchema
>

export const deliveryZoneCoverageSchema = z.object({
  provinceCodes: z.array(provinceCodeSchema).max(25).default([]),
  districtCodes: z.array(districtCodeSchema).max(210).default([]),
  communeCodes: z.array(communeCodeSchema).max(500).default([]),
})
export type DeliveryZoneCoverageDto = z.infer<typeof deliveryZoneCoverageSchema>
