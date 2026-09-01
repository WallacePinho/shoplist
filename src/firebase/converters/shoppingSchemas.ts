import { z } from 'zod';

import {
  CATALOG_SOURCES,
  PURCHASE_FINALIZATION_STATES,
  PURCHASE_SESSION_STATUSES,
  type DomainTimestamp,
  type PriceRecord,
  type PurchaseSession,
  type PurchaseSessionItemRecord,
  type Store,
  type UnitReference,
} from '@/shared/types';

export const PENDING_ITEMS_RESOLUTIONS = [
  'keep_in_list',
  'complete_list',
  'create_new_list',
] as const;

export interface PersistedStore extends Store {
  notes: string | null;
  deletedAt: DomainTimestamp | null;
}

export interface PersistedPurchaseSession extends PurchaseSession {
  defaultStoreId: string | null;
  defaultStoreNameSnapshot: string | null;
  completedBy: string | null;
  completedByNameSnapshot: string | null;
  completedAt: DomainTimestamp | null;
  cancelledBy: string | null;
  cancelledAt: DomainTimestamp | null;
  estimatedTotalCents: number | null;
  paidTotalCents: number | null;
  finalizationCommitId: string | null;
  finalizationStartedAt: DomainTimestamp | null;
  pendingItemsResolution: PurchaseSession['pendingItemsResolution'] | null;
  pendingListId: string | null;
  pendingListNameSnapshot: string | null;
}

export interface PersistedPurchaseSessionItemRecord extends PurchaseSessionItemRecord {
  catalogSource: PurchaseSessionItemRecord['catalogSource'] | null;
  catalogItemId: string | null;
  categoryNameSnapshot: string | null;
  quantity: number | null;
  unit: UnitReference | null;
  paidUnitPriceCents: number | null;
  paidTotalPriceCents: number | null;
  storeOverrideId: string | null;
  storeOverrideNameSnapshot: string | null;
}

export interface PersistedPriceRecord extends PriceRecord {
  catalogSource: PriceRecord['catalogSource'] | null;
  catalogItemId: string | null;
  categoryNameSnapshot: string | null;
  storeId: string | null;
  storeNameSnapshot: string | null;
  quantity: number | null;
  unitSnapshot: string | null;
  unitPriceCents: number | null;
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
const nullableNameSchema = z.string().trim().min(1).max(120).nullable();
const nullableCentsSchema = z.number().int().nonnegative().safe().nullable();

const unitReferenceSchema: z.ZodType<UnitReference> = z
  .object({
    id: nullableIdSchema.optional(),
    name: z.string().trim().min(1).max(120),
    abbreviation: z.string().trim().min(1).max(20),
  })
  .strict();

export const storeDocumentSchema: z.ZodType<PersistedStore> = z
  .object({
    id: z.string().trim().min(1).max(256),
    ownerUid: z.string().trim().min(1).max(128),
    name: z.string().trim().min(1).max(120),
    normalizedName: z.string().trim().min(1).max(120),
    notes: z.string().trim().max(4_000).nullable(),
    archived: z.boolean(),
    deletedAt: timestampSchema.nullable(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();

export const purchaseSessionDocumentSchema: z.ZodType<PersistedPurchaseSession> = z
  .object({
    id: z.string().trim().min(1).max(256),
    listId: z.string().trim().min(1).max(256),
    listNameSnapshot: z.string().trim().min(1).max(120),
    status: z.enum(PURCHASE_SESSION_STATUSES),
    defaultStoreId: nullableIdSchema,
    defaultStoreNameSnapshot: nullableNameSchema,
    startedBy: z.string().trim().min(1).max(128),
    startedAt: timestampSchema,
    completedBy: z.string().trim().min(1).max(128).nullable(),
    completedByNameSnapshot: nullableNameSchema,
    completedAt: timestampSchema.nullable(),
    cancelledBy: z.string().trim().min(1).max(128).nullable(),
    cancelledAt: timestampSchema.nullable(),
    estimatedTotalCents: nullableCentsSchema,
    paidTotalCents: nullableCentsSchema,
    purchasedItemCount: z.number().int().nonnegative(),
    pendingItemCount: z.number().int().nonnegative(),
    finalizationState: z.enum(PURCHASE_FINALIZATION_STATES),
    finalizationCommitId: nullableIdSchema,
    finalizationStartedAt: timestampSchema.nullable(),
    pendingItemsResolution: z.enum(PENDING_ITEMS_RESOLUTIONS).nullable(),
    pendingListId: nullableIdSchema,
    pendingListNameSnapshot: nullableNameSchema,
    materializedItemCount: z.number().int().nonnegative(),
    createdAt: timestampSchema,
    updatedAt: timestampSchema,
  })
  .strict();

export const purchaseSessionItemRecordDocumentSchema: z.ZodType<PersistedPurchaseSessionItemRecord> =
  z
    .object({
      id: z.string().trim().min(1).max(256),
      listId: z.string().trim().min(1).max(256),
      purchaseSessionId: z.string().trim().min(1).max(256),
      listItemId: z.string().trim().min(1).max(256),
      productKey: z.string().trim().min(1).max(512),
      catalogSource: z.enum(CATALOG_SOURCES).nullable(),
      catalogItemId: nullableIdSchema,
      itemNameSnapshot: z.string().trim().min(1).max(120),
      categoryNameSnapshot: nullableNameSchema,
      quantity: z.number().positive().max(1_000_000).nullable(),
      unit: unitReferenceSchema.nullable(),
      purchased: z.boolean(),
      paidUnitPriceCents: nullableCentsSchema,
      paidTotalPriceCents: nullableCentsSchema,
      storeOverrideId: nullableIdSchema,
      storeOverrideNameSnapshot: nullableNameSchema,
      updatedBy: z.string().trim().min(1).max(128),
      createdAt: timestampSchema,
      updatedAt: timestampSchema,
    })
    .strict();

export const priceRecordDocumentSchema: z.ZodType<PersistedPriceRecord> = z
  .object({
    id: z.string().trim().min(1).max(520),
    listId: z.string().trim().min(1).max(256),
    listNameSnapshot: z.string().trim().min(1).max(120),
    listItemId: z.string().trim().min(1).max(256),
    purchaseSessionId: z.string().trim().min(1).max(256),
    finalizationCommitId: z.string().trim().min(1).max(256),
    productKey: z.string().trim().min(1).max(512),
    catalogSource: z.enum(CATALOG_SOURCES).nullable(),
    catalogItemId: nullableIdSchema,
    itemNameSnapshot: z.string().trim().min(1).max(120),
    normalizedItemName: z.string().trim().min(1).max(120),
    searchTokens: z.array(z.string().trim().min(1).max(120)).max(80),
    searchPrefixes: z.array(z.string().trim().min(1).max(120)).max(120),
    categoryNameSnapshot: nullableNameSchema,
    storeId: nullableIdSchema,
    storeNameSnapshot: nullableNameSchema,
    quantity: z.number().positive().max(1_000_000).nullable(),
    unitSnapshot: z.string().trim().min(1).max(80).nullable(),
    unitPriceCents: nullableCentsSchema,
    priceKnown: z.boolean(),
    totalPriceCents: nullableCentsSchema,
    purchasedAt: timestampSchema,
    recordedBy: z.string().trim().min(1).max(128),
  })
  .strict()
  .superRefine((record, context) => {
    if (record.priceKnown !== (record.totalPriceCents !== null)) {
      context.addIssue({
        code: 'custom',
        message: 'Preço conhecido e total devem permanecer consistentes.',
        path: ['totalPriceCents'],
      });
    }
  });
