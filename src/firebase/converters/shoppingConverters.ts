import { createZodFirestoreConverter } from './zodFirestoreConverter';
import {
  priceRecordDocumentSchema,
  purchaseSessionDocumentSchema,
  purchaseSessionItemRecordDocumentSchema,
  storeDocumentSchema,
} from './shoppingSchemas';

export const storeConverter = createZodFirestoreConverter(storeDocumentSchema);
export const purchaseSessionConverter = createZodFirestoreConverter(purchaseSessionDocumentSchema);
export const purchaseSessionItemRecordConverter = createZodFirestoreConverter(
  purchaseSessionItemRecordDocumentSchema,
);
export const priceRecordConverter = createZodFirestoreConverter(priceRecordDocumentSchema);
