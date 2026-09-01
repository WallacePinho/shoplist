import { z } from 'zod';

import {
  CATEGORY_KINDS,
  CATALOG_SOURCES,
  COMPLETED_ITEMS_BEHAVIORS,
  INVITABLE_LIST_ROLES,
  LIST_STATUSES,
  LIST_TYPES,
  PRIORITIES,
  PURCHASE_SESSION_STATUSES,
  SORT_MODES,
  THEME_PREFERENCES,
  WISHLIST_STATUSES,
} from '../types';
import { normalizeSearchText } from '../utils/search';
import {
  descriptionSchema,
  entityIdSchema,
  httpUrlSchema,
  nameSchema,
  nonNegativeCentsSchema,
  normalizedEmailSchema,
  notesSchema,
  quantitySchema,
} from './primitives';

const optionalEntityIdSchema = entityIdSchema.nullable().optional();
const optionalNameSchema = nameSchema.nullable().optional();
const optionalDescriptionSchema = descriptionSchema.nullable().optional();
const optionalNotesSchema = notesSchema.nullable().optional();
const optionalCentsSchema = nonNegativeCentsSchema.nullable().optional();

export const unitReferenceSchema = z.object({
  id: optionalEntityIdSchema,
  name: nameSchema,
  abbreviation: z
    .string()
    .trim()
    .min(1, 'Informe uma abreviação.')
    .max(20, 'Use no máximo 20 caracteres na abreviação.'),
});

export const itemLinkSchema = z.object({
  id: entityIdSchema,
  label: z
    .string()
    .trim()
    .max(80, 'Use no máximo 80 caracteres no nome do link.')
    .nullable()
    .optional(),
  url: httpUrlSchema,
});

export const recurrenceConfigSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('weekly'),
    interval: z
      .number()
      .int('O intervalo deve ser um número inteiro.')
      .min(1, 'O intervalo deve ser maior que zero.')
      .max(520, 'O intervalo semanal é muito alto.'),
  }),
  z.object({
    type: z.literal('monthly'),
    interval: z
      .number()
      .int('O intervalo deve ser um número inteiro.')
      .min(1, 'O intervalo deve ser maior que zero.')
      .max(120, 'O intervalo mensal é muito alto.'),
  }),
]);

export const userPreferencesSchema = z.object({
  theme: z.enum(THEME_PREFERENCES),
  completedItemsBehavior: z.enum(COMPLETED_ITEMS_BEHAVIORS),
  defaultSortMode: z.enum(SORT_MODES).optional(),
});

export const createUserProfileInputSchema = z.object({
  displayName: nameSchema,
  email: normalizedEmailSchema.nullable(),
  phoneNumber: z
    .string()
    .trim()
    .min(8, 'Informe um telefone válido.')
    .max(32, 'O telefone informado é muito longo.')
    .nullable()
    .optional(),
  photoURL: httpUrlSchema.nullable().optional(),
  preferences: userPreferencesSchema,
});

export const createListInputSchema = z.object({
  name: nameSchema,
  description: optionalDescriptionSchema,
  type: z.enum(LIST_TYPES),
  categoryId: optionalEntityIdSchema,
  categoryNameSnapshot: optionalNameSchema,
  budgetCents: optionalCentsSchema,
  sortMode: z.enum(SORT_MODES).optional(),
  completedItemsBehavior: z.enum(COMPLETED_ITEMS_BEHAVIORS).optional(),
});

export const updateListInputSchema = createListInputSchema
  .omit({ type: true })
  .partial()
  .extend({
    status: z.enum(LIST_STATUSES).optional(),
  });

export const catalogItemInputSchema = z.object({
  name: nameSchema,
  categoryId: optionalEntityIdSchema,
  defaultUnit: unitReferenceSchema.nullable().optional(),
  tags: z.array(nameSchema).max(30, 'Use no máximo 30 tags.').optional(),
  basedOnGlobalItemId: optionalEntityIdSchema,
  aliases: z.array(nameSchema).max(30, 'Use no máximo 30 nomes alternativos.').optional(),
  favorite: z.boolean().optional(),
  archived: z.boolean().optional(),
});

export const categoryInputSchema = z.object({
  kind: z.enum(CATEGORY_KINDS),
  name: nameSchema,
  sortOrder: z.number().finite().optional(),
});

export const unitInputSchema = z.object({
  name: nameSchema,
  abbreviation: z
    .string()
    .trim()
    .min(1, 'Informe uma abreviação.')
    .max(20, 'Use no máximo 20 caracteres na abreviação.'),
  sortOrder: z.number().finite().optional(),
});

export const personalTagInputSchema = z.object({
  name: nameSchema,
});

export const storeInputSchema = z.object({
  name: nameSchema,
  notes: optionalNotesSchema,
});

export const listItemInputSchema = z
  .object({
    catalogSource: z.enum(CATALOG_SOURCES).nullable().optional(),
    catalogItemId: optionalEntityIdSchema,
    name: nameSchema,
    categoryId: optionalEntityIdSchema,
    categoryNameSnapshot: optionalNameSchema,
    quantity: quantitySchema.nullable().optional(),
    unit: unitReferenceSchema.nullable().optional(),
    notes: optionalNotesSchema,
    priority: z.enum(PRIORITIES).nullable().optional(),
    tags: z.array(nameSchema).max(30, 'Use no máximo 30 tags.').optional(),
    estimatedUnitPriceCents: optionalCentsSchema,
    estimatedTotalPriceCents: optionalCentsSchema,
    paidUnitPriceCents: optionalCentsSchema,
    paidTotalPriceCents: optionalCentsSchema,
    storeOverrideId: optionalEntityIdSchema,
    storeNameSnapshot: optionalNameSchema,
    targetPerson: optionalNameSchema,
    links: z.array(itemLinkSchema).max(10, 'Use no máximo 10 links.').optional(),
    recurring: recurrenceConfigSchema.nullable().optional(),
    wishlistStatus: z.enum(WISHLIST_STATUSES).nullable().optional(),
    sortOrder: z.number().finite().optional(),
  })
  .transform((item) => ({
    ...item,
    normalizedName: normalizeSearchText(item.name),
  }));

export const createInvitationInputSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('email'),
    listId: entityIdSchema,
    role: z.enum(INVITABLE_LIST_ROLES),
    inviteeEmailNormalized: normalizedEmailSchema,
  }),
  z.object({
    type: z.literal('link'),
    listId: entityIdSchema,
    role: z.enum(INVITABLE_LIST_ROLES),
  }),
]);

export const startPurchaseSessionInputSchema = z.object({
  listId: entityIdSchema,
  defaultStoreId: optionalEntityIdSchema,
  defaultStoreNameSnapshot: optionalNameSchema,
});

export const purchaseSessionStatusSchema = z.enum(PURCHASE_SESSION_STATUSES);

export const priceRecordInputSchema = z.object({
  listId: entityIdSchema,
  listNameSnapshot: nameSchema,
  listItemId: entityIdSchema,
  purchaseSessionId: entityIdSchema,
  catalogSource: z.enum(CATALOG_SOURCES).nullable().optional(),
  catalogItemId: optionalEntityIdSchema,
  itemNameSnapshot: nameSchema,
  categoryNameSnapshot: optionalNameSchema,
  storeId: optionalEntityIdSchema,
  storeNameSnapshot: optionalNameSchema,
  quantity: quantitySchema.nullable().optional(),
  unitSnapshot: z
    .string()
    .trim()
    .min(1, 'Informe a unidade.')
    .max(80, 'A unidade informada é muito longa.')
    .nullable()
    .optional(),
  unitPriceCents: optionalCentsSchema,
  totalPriceCents: nonNegativeCentsSchema,
});

export type CreateUserProfileInput = z.infer<typeof createUserProfileInputSchema>;
export type CreateListInput = z.infer<typeof createListInputSchema>;
export type UpdateListInput = z.infer<typeof updateListInputSchema>;
export type CatalogItemInput = z.infer<typeof catalogItemInputSchema>;
export type CategoryInput = z.infer<typeof categoryInputSchema>;
export type UnitInput = z.infer<typeof unitInputSchema>;
export type PersonalTagInput = z.infer<typeof personalTagInputSchema>;
export type StoreInput = z.infer<typeof storeInputSchema>;
export type ListItemInput = z.infer<typeof listItemInputSchema>;
export type CreateInvitationInput = z.infer<typeof createInvitationInputSchema>;
export type StartPurchaseSessionInput = z.infer<typeof startPurchaseSessionInputSchema>;
export type PriceRecordInput = z.infer<typeof priceRecordInputSchema>;
