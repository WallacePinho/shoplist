import { createZodFirestoreConverter } from './zodFirestoreConverter';
import {
  personalCatalogItemDocumentSchema,
  personalCategoryDocumentSchema,
  personalTagDocumentSchema,
  personalUnitDocumentSchema,
} from './catalogSchemas';

export const personalCatalogItemConverter = createZodFirestoreConverter(
  personalCatalogItemDocumentSchema,
);
export const personalCategoryConverter = createZodFirestoreConverter(
  personalCategoryDocumentSchema,
);
export const personalUnitConverter = createZodFirestoreConverter(personalUnitDocumentSchema);
export const personalTagConverter = createZodFirestoreConverter(personalTagDocumentSchema);
