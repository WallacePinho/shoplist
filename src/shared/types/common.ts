/**
 * Structural representation of a Firestore Timestamp.
 *
 * Keeping the domain dependent on this small contract lets Firestore's
 * `Timestamp` be used directly while pure business rules stay Firebase-free.
 */
export interface DomainTimestamp {
  readonly seconds: number;
  readonly nanoseconds: number;
  toDate(): Date;
  toMillis(): number;
}

export interface CreatedAuditFields {
  createdBy: string;
  createdAt: DomainTimestamp;
}

export interface UpdatedAuditFields {
  updatedBy: string;
  updatedAt: DomainTimestamp;
}

export interface AuditFields extends CreatedAuditFields, UpdatedAuditFields {}

export interface SoftDeletable {
  deletedAt?: DomainTimestamp | null;
}

export const CATALOG_SOURCES = ['global', 'personal'] as const;
export type CatalogSource = (typeof CATALOG_SOURCES)[number];

export type JsonPrimitive = string | number | boolean | null;

export type JsonValue =
  | JsonPrimitive
  | { readonly [key: string]: JsonValue }
  | readonly JsonValue[];

export const SYNC_STATES = ['synced', 'syncing', 'offline'] as const;
export type SyncState = (typeof SYNC_STATES)[number];
