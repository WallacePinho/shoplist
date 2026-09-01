import { z } from 'zod';

import {
  CATALOG_SOURCES,
  COMPLETED_ITEMS_BEHAVIORS,
  LIST_ROLES,
  LIST_STATUSES,
  LIST_TYPES,
  PRIORITIES,
  SORT_MODES,
  WISHLIST_STATUSES,
  type AppList,
  type CatalogSource,
  type DomainTimestamp,
  type ListItem,
  type ListMember,
} from '@/shared/types';

export const LIST_PURGE_STATES = ['none', 'purging', 'ready'] as const;
export type ListPurgeState = (typeof LIST_PURGE_STATES)[number];
export const LIST_DUPLICATION_STATES = ['copying', 'ready'] as const;
export type ListDuplicationState = (typeof LIST_DUPLICATION_STATES)[number];
export const LIST_DUPLICATION_OPERATION_STATES = ['initializing', 'copying', 'ready'] as const;
export type ListDuplicationOperationState = (typeof LIST_DUPLICATION_OPERATION_STATES)[number];

export interface PersistedAppList extends AppList {
  completedItemsBehavior: NonNullable<AppList['completedItemsBehavior']>;
  activePurchaseSessionId: string | null;
  deletedAt: DomainTimestamp | null;
  purgeAfter?: DomainTimestamp | null;
  purgeState?: ListPurgeState;
  itemCount?: number;
  completedItemCount?: number;
  estimatedTotalCents?: number;
  paidTotalCents?: number;
  /** Last single-item aggregate mutation, used by Rules to validate editor deltas. */
  summaryMutationItemId?: string | null;
  /** Present only on lists created by the resumable duplication protocol. */
  duplicationOperationId?: string;
  duplicationRequestHash?: string;
  duplicationSourceListId?: string;
  duplicationState?: ListDuplicationState;
  duplicationExpectedItemCount?: number;
  duplicationItemsCopied?: number;
  duplicationExpectedMemberCount?: number;
  duplicationMembersCopied?: number;
}

export interface PersistedListMember extends ListMember {
  invitationId?: string | null;
}

export interface PersistedListDuplicationOperation {
  readonly id: string;
  readonly ownerUid: string;
  readonly targetListId: string;
  readonly sourceListId: string;
  readonly requestHash: string;
  readonly state: ListDuplicationOperationState;
  readonly createdAt: DomainTimestamp;
  readonly updatedAt: DomainTimestamp;
}

export interface PersistedListItem extends ListItem {
  catalogSource: CatalogSource | null;
  catalogItemId: string | null;
  completedAt: DomainTimestamp | null;
  completedBy: string | null;
  deletedAt: DomainTimestamp | null;
}

export function hasValidPersistedListItemIdentity(
  item: Pick<PersistedListItem, 'productKey' | 'catalogSource' | 'catalogItemId'>,
): boolean {
  if (item.catalogSource === null) {
    return item.catalogItemId === null && /^lineage:.+$/u.test(item.productKey);
  }
  if (item.catalogItemId === null) return false;
  if (item.catalogSource === 'global') {
    return item.productKey === `global:${item.catalogItemId}`;
  }

  const prefix = 'personal:';
  const suffix = `:${item.catalogItemId}`;
  if (!item.productKey.startsWith(prefix) || !item.productKey.endsWith(suffix)) return false;
  const ownerUid = item.productKey.slice(prefix.length, -suffix.length);
  return ownerUid.length > 0 && ownerUid.length <= 128;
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

const nullableOptionalString = (maximumLength: number) =>
  z.string().trim().max(maximumLength).nullable().optional();

const optionalCentsSchema = z.number().int().nonnegative().safe().nullable().optional();

const unitReferenceSchema = z
  .object({
    id: nullableOptionalString(256),
    name: z.string().trim().min(1).max(120),
    abbreviation: z.string().trim().min(1).max(20),
  })
  .strict();

const recurrenceSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('weekly'), interval: z.number().int().min(1).max(520) }).strict(),
  z.object({ type: z.literal('monthly'), interval: z.number().int().min(1).max(120) }).strict(),
]);

const itemLinkSchema = z
  .object({
    id: z.string().trim().min(1).max(256),
    label: nullableOptionalString(80),
    url: z
      .string()
      .url()
      .max(2_048)
      .refine((value) => /^https?:/.test(value)),
  })
  .strict();

export const appListDocumentSchema: z.ZodType<PersistedAppList> = z
  .object({
    id: z.string().min(1).max(256),
    name: z.string().trim().min(1).max(120),
    normalizedName: z.string().min(1).max(120),
    searchTokens: z.array(z.string().min(1).max(120)).max(80).optional(),
    searchPrefixes: z.array(z.string().min(1).max(120)).max(120).optional(),
    description: nullableOptionalString(2_000),
    type: z.enum(LIST_TYPES),
    categoryId: nullableOptionalString(256),
    categoryNameSnapshot: nullableOptionalString(120),
    ownerUid: z.string().min(1).max(128),
    status: z.enum(LIST_STATUSES),
    budgetCents: optionalCentsSchema,
    sortMode: z.enum(SORT_MODES),
    completedItemsBehavior: z.enum(COMPLETED_ITEMS_BEHAVIORS),
    activePurchaseSessionId: z.string().min(1).max(256).nullable(),
    deletedAt: timestampSchema.nullable(),
    purgeAfter: timestampSchema.nullable().optional(),
    purgeState: z.enum(LIST_PURGE_STATES).optional(),
    itemCount: z.number().int().nonnegative().optional(),
    completedItemCount: z.number().int().nonnegative().optional(),
    estimatedTotalCents: z.number().int().nonnegative().safe().optional(),
    paidTotalCents: z.number().int().nonnegative().safe().optional(),
    summaryMutationItemId: z.string().min(1).max(256).nullable().optional(),
    duplicationOperationId: z.string().min(1).max(256).optional(),
    duplicationRequestHash: z
      .string()
      .regex(/^[a-f0-9]{64}$/u)
      .optional(),
    duplicationSourceListId: z.string().min(1).max(256).optional(),
    duplicationState: z.enum(LIST_DUPLICATION_STATES).optional(),
    duplicationExpectedItemCount: z.number().int().nonnegative().optional(),
    duplicationItemsCopied: z.number().int().nonnegative().optional(),
    duplicationExpectedMemberCount: z.number().int().nonnegative().optional(),
    duplicationMembersCopied: z.number().int().nonnegative().optional(),
    createdBy: z.string().min(1).max(128),
    createdAt: timestampSchema,
    updatedBy: z.string().min(1).max(128),
    updatedAt: timestampSchema,
  })
  .strict()
  .superRefine((list, context) => {
    const duplicationFields = [
      list.duplicationOperationId,
      list.duplicationRequestHash,
      list.duplicationSourceListId,
      list.duplicationState,
      list.duplicationExpectedItemCount,
      list.duplicationItemsCopied,
      list.duplicationExpectedMemberCount,
      list.duplicationMembersCopied,
    ];
    const presentFields = duplicationFields.filter((value) => value !== undefined).length;
    if (presentFields === 0) return;
    if (presentFields !== duplicationFields.length) {
      context.addIssue({
        code: 'custom',
        path: ['duplicationState'],
        message: 'Metadados de duplicação devem ser persistidos em conjunto.',
      });
      return;
    }

    const expectedItems = list.duplicationExpectedItemCount ?? 0;
    const copiedItems = list.duplicationItemsCopied ?? 0;
    const expectedMembers = list.duplicationExpectedMemberCount ?? 0;
    const copiedMembers = list.duplicationMembersCopied ?? 0;
    if (copiedItems > expectedItems || copiedMembers > expectedMembers) {
      context.addIssue({
        code: 'custom',
        path: ['duplicationState'],
        message: 'O progresso da duplicação excede o total esperado.',
      });
    }
    if (
      list.duplicationState === 'ready' &&
      (copiedItems !== expectedItems || copiedMembers !== expectedMembers)
    ) {
      context.addIssue({
        code: 'custom',
        path: ['duplicationState'],
        message: 'Uma duplicação pronta precisa ter materializado todo o conteúdo.',
      });
    }
  });

export const listMemberDocumentSchema: z.ZodType<PersistedListMember> = z
  .object({
    uid: z.string().min(1).max(128),
    role: z.enum(LIST_ROLES),
    joinedAt: timestampSchema,
    invitedBy: nullableOptionalString(128),
    invitationId: nullableOptionalString(256),
    displayNameSnapshot: nullableOptionalString(120),
    photoURLSnapshot: nullableOptionalString(2_048),
  })
  .strict();

export const listDuplicationOperationDocumentSchema: z.ZodType<PersistedListDuplicationOperation> =
  z
    .object({
      id: z.string().min(1).max(256),
      ownerUid: z.string().min(1).max(128),
      targetListId: z.string().min(1).max(256),
      sourceListId: z.string().min(1).max(256),
      requestHash: z.string().regex(/^[a-f0-9]{64}$/u),
      state: z.enum(LIST_DUPLICATION_OPERATION_STATES),
      createdAt: timestampSchema,
      updatedAt: timestampSchema,
    })
    .strict();

export const listItemDocumentSchema: z.ZodType<PersistedListItem> = z
  .object({
    id: z.string().min(1).max(256),
    listId: z.string().min(1).max(256),
    productKey: z.string().min(1).max(512),
    catalogSource: z.enum(CATALOG_SOURCES).nullable(),
    catalogItemId: z.string().trim().max(256).nullable(),
    name: z.string().trim().min(1).max(120),
    normalizedName: z.string().min(1).max(120),
    categoryId: nullableOptionalString(256),
    categoryNameSnapshot: nullableOptionalString(120),
    quantity: z.number().positive().max(1_000_000).nullable().optional(),
    unit: unitReferenceSchema.nullable().optional(),
    notes: nullableOptionalString(4_000),
    priority: z.enum(PRIORITIES).nullable().optional(),
    tags: z.array(z.string().trim().min(1).max(120)).max(30).optional(),
    estimatedUnitPriceCents: optionalCentsSchema,
    estimatedTotalPriceCents: optionalCentsSchema,
    paidUnitPriceCents: optionalCentsSchema,
    paidTotalPriceCents: optionalCentsSchema,
    storeOverrideId: nullableOptionalString(256),
    storeNameSnapshot: nullableOptionalString(120),
    targetPerson: nullableOptionalString(120),
    links: z.array(itemLinkSchema).max(10).optional(),
    recurring: recurrenceSchema.nullable().optional(),
    wishlistStatus: z.enum(WISHLIST_STATUSES).nullable().optional(),
    completed: z.boolean(),
    completedAt: timestampSchema.nullable(),
    completedBy: z.string().min(1).max(128).nullable(),
    sortOrder: z.number().finite().optional(),
    deletedAt: timestampSchema.nullable(),
    createdBy: z.string().min(1).max(128),
    createdAt: timestampSchema,
    updatedBy: z.string().min(1).max(128),
    updatedAt: timestampSchema,
  })
  .strict()
  .superRefine((item, context) => {
    if (!hasValidPersistedListItemIdentity(item)) {
      context.addIssue({
        code: 'custom',
        path: ['productKey'],
        message: 'productKey, catalogSource e catalogItemId não correspondem.',
      });
    }
  });
