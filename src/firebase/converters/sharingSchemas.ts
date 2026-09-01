import { z } from 'zod';

import {
  ACTIVITY_TYPES,
  INVITABLE_LIST_ROLES,
  INVITATION_STATUSES,
  type DomainTimestamp,
  type JsonValue,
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

const nullableOptionalString = (maximumLength: number) =>
  z.string().trim().max(maximumLength).nullable().optional();

const invitationBaseShape = {
  id: z.string().min(1).max(256),
  listId: z.string().min(1).max(256),
  listNameSnapshot: z.string().trim().min(1).max(120),
  role: z.enum(INVITABLE_LIST_ROLES),
  invitedBy: z.string().min(1).max(128),
  inviterNameSnapshot: nullableOptionalString(120),
  status: z.enum(INVITATION_STATUSES),
  expiresAt: timestampSchema,
  createdAt: timestampSchema,
  respondedAt: timestampSchema.nullable(),
  respondedBy: z.string().min(1).max(128).nullable(),
  revokedAt: timestampSchema.nullable(),
  revokedBy: z.string().min(1).max(128).nullable(),
};

const emailInvitationDocumentSchema = z
  .object({
    ...invitationBaseShape,
    type: z.literal('email'),
    inviteeEmailNormalized: z
      .string()
      .email()
      .max(320)
      .refine((value) => value === value.trim() && value === value.toLowerCase()),
  })
  .strict();

const linkInvitationDocumentSchema = z
  .object({
    ...invitationBaseShape,
    type: z.literal('link'),
    tokenHash: z.string().regex(/^[0-9a-f]{64}$/u),
  })
  .strict();

export const invitationDocumentSchema = z.discriminatedUnion('type', [
  emailInvitationDocumentSchema,
  linkInvitationDocumentSchema,
]);

export type PersistedInvitation = z.infer<typeof invitationDocumentSchema>;

function isJsonValue(value: unknown): value is JsonValue {
  if (value === null || ['string', 'number', 'boolean'].includes(typeof value)) return true;
  if (Array.isArray(value)) return value.every(isJsonValue);
  if (typeof value !== 'object') return false;
  return Object.values(value).every(isJsonValue);
}

const activityMetadataSchema = z.custom<Readonly<Record<string, JsonValue>>>((value) => {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && isJsonValue(value);
}, 'Metadados de atividade inválidos.');

export const listActivityDocumentSchema = z
  .object({
    id: z.string().min(1).max(256),
    listId: z.string().min(1).max(256),
    type: z.enum(ACTIVITY_TYPES),
    actorUid: z.string().min(1).max(128),
    actorNameSnapshot: nullableOptionalString(120),
    itemId: nullableOptionalString(256),
    itemNameSnapshot: nullableOptionalString(120),
    memberUid: nullableOptionalString(128),
    memberNameSnapshot: nullableOptionalString(120),
    metadata: activityMetadataSchema.optional(),
    createdAt: timestampSchema,
    expiresAt: timestampSchema.nullable().optional(),
  })
  .strict();

export type PersistedListActivity = z.infer<typeof listActivityDocumentSchema>;
