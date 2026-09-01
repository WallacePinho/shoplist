import type { AppList, DomainTimestamp, ListStatus } from '@/shared/types';

export const TRASH_RETENTION_DAYS = 7;

const ALLOWED_STATUS_TRANSITIONS = Object.freeze({
  active: Object.freeze(['completed', 'archived'] satisfies readonly ListStatus[]),
  completed: Object.freeze(['active', 'archived'] satisfies readonly ListStatus[]),
  archived: Object.freeze(['active', 'completed'] satisfies readonly ListStatus[]),
} satisfies Readonly<Record<ListStatus, readonly ListStatus[]>>);

export class InvalidListTransitionError extends Error {
  constructor(from: ListStatus, to: ListStatus) {
    super(`A lista não pode mudar de ${from} para ${to}.`);
    this.name = 'InvalidListTransitionError';
  }
}

export function canTransitionListStatus(from: ListStatus, to: ListStatus): boolean {
  const allowed: readonly ListStatus[] = ALLOWED_STATUS_TRANSITIONS[from];
  return from === to || allowed.includes(to);
}

export function assertListStatusTransition(
  list: Pick<AppList, 'status' | 'deletedAt'>,
  to: ListStatus,
) {
  if (list.deletedAt != null) {
    throw new InvalidListTransitionError(list.status, to);
  }

  if (!canTransitionListStatus(list.status, to)) {
    throw new InvalidListTransitionError(list.status, to);
  }
}

export function getTrashExpirationDate(
  deletedAt: DomainTimestamp,
  retentionDays = TRASH_RETENTION_DAYS,
): Date {
  const expiresAt = new Date(deletedAt.toMillis());
  expiresAt.setDate(expiresAt.getDate() + retentionDays);
  return expiresAt;
}

export function getTrashDaysRemaining(
  deletedAt: DomainTimestamp,
  now: Date = new Date(),
  retentionDays = TRASH_RETENTION_DAYS,
): number {
  const millisecondsRemaining =
    getTrashExpirationDate(deletedAt, retentionDays).getTime() - now.getTime();
  return Math.max(0, Math.ceil(millisecondsRemaining / 86_400_000));
}
