import type {
  DocumentData,
  FirestoreDataConverter,
  PartialWithFieldValue,
  QueryDocumentSnapshot,
  SetOptions,
  SnapshotOptions,
  WithFieldValue,
} from 'firebase/firestore';
import type { z } from 'zod';

export interface FirestoreDocumentIdConfiguration {
  /** Domain field corresponding to the Firestore document ID. */
  readonly field: string;
  /** Whether that field is also persisted in the document body. */
  readonly persisted: boolean;
}

export class FirestoreDocumentValidationError extends Error {
  readonly documentPath: string;

  constructor(documentPath: string, cause: unknown) {
    super(`O documento persistido em "${documentPath}" não corresponde ao modelo esperado.`, {
      cause,
    });
    this.name = 'FirestoreDocumentValidationError';
    this.documentPath = documentPath;
  }
}

class ZodFirestoreConverter<T extends object> implements FirestoreDataConverter<T> {
  constructor(
    private readonly schema: z.ZodType<T>,
    private readonly documentId: FirestoreDocumentIdConfiguration,
  ) {}

  toFirestore(modelObject: WithFieldValue<T>): WithFieldValue<DocumentData>;
  toFirestore(
    modelObject: PartialWithFieldValue<T>,
    options: SetOptions,
  ): PartialWithFieldValue<DocumentData>;
  toFirestore(
    modelObject: WithFieldValue<T> | PartialWithFieldValue<T>,
    options?: SetOptions,
  ): WithFieldValue<DocumentData> | PartialWithFieldValue<DocumentData> {
    void options;
    const document = Object.assign({}, modelObject) as DocumentData;
    if (!this.documentId.persisted) delete document[this.documentId.field];
    return document;
  }

  fromFirestore(snapshot: QueryDocumentSnapshot, options: SnapshotOptions): T {
    try {
      void options;
      const document: DocumentData = snapshot.data({ serverTimestamps: 'estimate' });
      if (this.documentId.persisted && document[this.documentId.field] !== snapshot.id) {
        throw new Error(`O campo ${this.documentId.field} deve coincidir com o ID do documento.`);
      }
      if (!this.documentId.persisted) document[this.documentId.field] = snapshot.id;
      return this.schema.parse(document);
    } catch (error: unknown) {
      throw new FirestoreDocumentValidationError(snapshot.ref.path, error);
    }
  }
}

/**
 * Creates a converter that validates every Firestore read with Zod and keeps a
 * document's ID outside its stored payload on writes.
 */
export function createZodFirestoreConverter<T extends object>(
  schema: z.ZodType<T>,
  documentId: FirestoreDocumentIdConfiguration = { field: 'id', persisted: false },
): FirestoreDataConverter<T> {
  return new ZodFirestoreConverter(schema, documentId);
}
