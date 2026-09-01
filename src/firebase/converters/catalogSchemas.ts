import { z } from 'zod';

import {
  CATEGORY_KINDS,
  type CatalogItem,
  type Category,
  type DomainTimestamp,
  type PersonalTag,
  type Unit,
  type UnitReference,
} from '@/shared/types';

export interface PersistedUnitReference extends UnitReference {
  id: string | null;
}

export interface PersistedPersonalCatalogItem extends CatalogItem {
  source: 'personal';
  ownerUid: string;
  categoryId: string | null;
  defaultUnit: PersistedUnitReference | null;
  tags: string[];
  basedOnGlobalItemId: string | null;
  aliases: string[];
  searchTokens: string[];
  searchPrefixes: string[];
  favorite: boolean;
  deletedAt: DomainTimestamp | null;
  createdAt: DomainTimestamp;
  updatedAt: DomainTimestamp;
}

export interface PersistedPersonalCategory extends Category {
  source: 'personal';
  ownerUid: string;
  deletedAt: DomainTimestamp | null;
  createdAt: DomainTimestamp;
  updatedAt: DomainTimestamp;
}

export interface PersistedPersonalUnit extends Unit {
  ownerUid: string;
  isCustom: true;
  deletedAt: DomainTimestamp | null;
  createdAt: DomainTimestamp;
  updatedAt: DomainTimestamp;
}

export interface PersistedPersonalTag extends PersonalTag {
  deletedAt: DomainTimestamp | null;
}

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

const nullableIdSchema = z.string().trim().min(1).max(256).nullable();

const persistedUnitReferenceSchema: z.ZodType<PersistedUnitReference> = z
  .object({
    id: nullableIdSchema,
    name: z.string().trim().min(1).max(120),
    abbreviation: z.string().trim().min(1).max(20),
  })
  .strict();

export const personalCatalogItemDocumentSchema: z.ZodType<PersistedPersonalCatalogItem> = z
  .object({
    id: z.string().trim().min(1).max(256),
    source: z.literal('personal'),
    ownerUid: z.string().trim().min(1).max(128),
    name: z.string().trim().min(1).max(120),
    normalizedName: z.string().min(1).max(120),
    categoryId: nullableIdSchema,
    defaultUnit: persistedUnitReferenceSchema.nullable(),
    tags: z.array(z.string().trim().min(1).max(120)).max(30),
    basedOnGlobalItemId: nullableIdSchema,
    aliases: z.array(z.string().trim().min(1).max(120)).max(30),
    searchTokens: z.array(z.string().min(1).max(120)).max(80),
    searchPrefixes: z.array(z.string().min(1).max(120)).max(120),
    favorite: z.boolean(),
    archived: z.boolean(),
    deletedAt: timestampSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();

export const personalCategoryDocumentSchema: z.ZodType<PersistedPersonalCategory> = z
  .object({
    id: z.string().trim().min(1).max(256),
    kind: z.enum(CATEGORY_KINDS),
    source: z.literal('personal'),
    ownerUid: z.string().trim().min(1).max(128),
    name: z.string().trim().min(1).max(120),
    normalizedName: z.string().min(1).max(120),
    sortOrder: z.number().finite().optional(),
    archived: z.boolean(),
    deletedAt: timestampSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();

export const personalUnitDocumentSchema: z.ZodType<PersistedPersonalUnit> = z
  .object({
    id: z.string().trim().min(1).max(256),
    ownerUid: z.string().trim().min(1).max(128),
    name: z.string().trim().min(1).max(120),
    normalizedName: z.string().min(1).max(120),
    abbreviation: z.string().trim().min(1).max(20),
    isCustom: z.literal(true),
    archived: z.boolean(),
    sortOrder: z.number().finite().optional(),
    deletedAt: timestampSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();

export const personalTagDocumentSchema: z.ZodType<PersistedPersonalTag> = z
  .object({
    id: z.string().trim().min(1).max(256),
    ownerUid: z.string().trim().min(1).max(128),
    name: z.string().trim().min(1).max(120),
    normalizedName: z.string().min(1).max(120),
    archived: z.boolean(),
    deletedAt: timestampSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();
