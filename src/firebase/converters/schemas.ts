import { z } from 'zod';

import {
  CATEGORY_KINDS,
  CATALOG_SOURCES,
  COMPLETED_ITEMS_BEHAVIORS,
  LIST_TYPES,
  SORT_MODES,
  THEME_PREFERENCES,
  type CatalogItem,
  type Category,
  type DomainTimestamp,
  type ListTemplate,
  type UserProfile,
} from '@/shared/types';

const timestampSchema = z.custom<DomainTimestamp>((value) => {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<DomainTimestamp>;
  return (
    typeof candidate.seconds === 'number' &&
    typeof candidate.nanoseconds === 'number' &&
    typeof candidate.toDate === 'function' &&
    typeof candidate.toMillis === 'function'
  );
}, 'Timestamp inválido.');

const nullableOptionalString = (maxLength: number) =>
  z.string().max(maxLength).nullable().optional();

const unitReferenceDocumentSchema = z
  .object({
    id: nullableOptionalString(256),
    name: z.string().trim().min(1).max(120),
    abbreviation: z.string().trim().min(1).max(20),
  })
  .strict();

const recurrenceDocumentSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('weekly'), interval: z.number().int().min(1).max(520) }).strict(),
  z.object({ type: z.literal('monthly'), interval: z.number().int().min(1).max(120) }).strict(),
]);

export const userProfileDocumentSchema: z.ZodType<UserProfile> = z
  .object({
    uid: z.string().min(1).max(128),
    displayName: z.string().trim().min(1).max(120),
    email: z.string().email().nullable(),
    emailNormalized: z.string().email().toLowerCase().nullable(),
    phoneNumber: nullableOptionalString(32),
    photoURL: z.string().url().nullable().optional(),
    preferences: z
      .object({
        theme: z.enum(THEME_PREFERENCES),
        completedItemsBehavior: z.enum(COMPLETED_ITEMS_BEHAVIORS),
        defaultSortMode: z.enum(SORT_MODES).optional(),
      })
      .strict(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();

export const catalogItemDocumentSchema: z.ZodType<CatalogItem> = z
  .object({
    id: z.string().min(1).max(256),
    source: z.enum(CATALOG_SOURCES),
    ownerUid: z.string().min(1).max(128).optional(),
    name: z.string().trim().min(1).max(120),
    normalizedName: z.string().min(1).max(120),
    categoryId: nullableOptionalString(256),
    defaultUnit: unitReferenceDocumentSchema.nullable().optional(),
    tags: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
    basedOnGlobalItemId: nullableOptionalString(256),
    aliases: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
    searchTokens: z.array(z.string().min(1).max(120)).max(80).optional(),
    searchPrefixes: z.array(z.string().min(1).max(120)).max(120).optional(),
    favorite: z.boolean().optional(),
    archived: z.boolean(),
    deletedAt: timestampSchema.nullable().optional(),
    createdAt: timestampSchema.optional(),
    updatedAt: timestampSchema.optional(),
  })
  .strict();

export const categoryDocumentSchema: z.ZodType<Category> = z
  .object({
    id: z.string().min(1).max(256),
    kind: z.enum(CATEGORY_KINDS),
    source: z.enum(CATALOG_SOURCES),
    ownerUid: z.string().min(1).max(128).optional(),
    name: z.string().trim().min(1).max(120),
    normalizedName: z.string().min(1).max(120),
    sortOrder: z.number().finite().optional(),
    archived: z.boolean(),
    deletedAt: timestampSchema.nullable().optional(),
    createdAt: timestampSchema.optional(),
    updatedAt: timestampSchema.optional(),
  })
  .strict();

export const listTemplateDocumentSchema: z.ZodType<ListTemplate> = z
  .object({
    id: z.string().min(1).max(256),
    name: z.string().trim().min(1).max(120),
    description: nullableOptionalString(2_000),
    listType: z.enum(LIST_TYPES),
    suggestedSortMode: z.enum(SORT_MODES).optional(),
    items: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(120),
            categoryId: nullableOptionalString(256),
            categoryNameSnapshot: nullableOptionalString(120),
            quantity: z.number().positive().nullable().optional(),
            unit: unitReferenceDocumentSchema.nullable().optional(),
            recurring: recurrenceDocumentSchema.nullable().optional(),
          })
          .strict(),
      )
      .max(200),
  })
  .strict();
