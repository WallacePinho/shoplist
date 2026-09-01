import {
  onSnapshot,
  type DocumentReference,
  type Query,
  type Unsubscribe,
} from 'firebase/firestore';

export interface RepositorySnapshotMetadata {
  readonly fromCache: boolean;
  readonly hasPendingWrites: boolean;
}

export interface RepositoryDocumentSnapshot<T> extends RepositorySnapshotMetadata {
  readonly data: T | null;
}

export interface RepositoryCollectionSnapshot<T> extends RepositorySnapshotMetadata {
  readonly data: readonly T[];
}

export interface RepositoryObserver<T> {
  next(value: T): void;
  error(error: unknown): void;
}

export function subscribeToDocument<T>(
  reference: DocumentReference<T>,
  observer: RepositoryObserver<RepositoryDocumentSnapshot<T>>,
): Unsubscribe {
  return onSnapshot(
    reference,
    { includeMetadataChanges: true },
    (snapshot) => {
      observer.next({
        data: snapshot.exists() ? snapshot.data() : null,
        fromCache: snapshot.metadata.fromCache,
        hasPendingWrites: snapshot.metadata.hasPendingWrites,
      });
    },
    (error) => observer.error(error),
  );
}

export function subscribeToQuery<T>(
  sourceQuery: Query<T>,
  observer: RepositoryObserver<RepositoryCollectionSnapshot<T>>,
): Unsubscribe {
  return onSnapshot(
    sourceQuery,
    { includeMetadataChanges: true },
    (snapshot) => {
      observer.next({
        data: snapshot.docs.map((document) => document.data()),
        fromCache: snapshot.metadata.fromCache,
        hasPendingWrites: snapshot.metadata.hasPendingWrites,
      });
    },
    (error) => observer.error(error),
  );
}
