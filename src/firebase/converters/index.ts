import { createZodFirestoreConverter } from './zodFirestoreConverter';
import {
  catalogItemDocumentSchema,
  categoryDocumentSchema,
  listTemplateDocumentSchema,
  userProfileDocumentSchema,
} from './schemas';

export const userProfileConverter = createZodFirestoreConverter(userProfileDocumentSchema, {
  field: 'uid',
  persisted: true,
});
export const catalogItemConverter = createZodFirestoreConverter(catalogItemDocumentSchema);
export const categoryConverter = createZodFirestoreConverter(categoryDocumentSchema);
export const listTemplateConverter = createZodFirestoreConverter(listTemplateDocumentSchema);

export * from './catalogConverters';
export * from './catalogSchemas';
export * from './historyConverters';
export * from './listConverters';
export * from './listSchemas';
export * from './sharingConverters';
export * from './sharingSchemas';
export * from './shoppingConverters';
export * from './shoppingSchemas';
export * from './schemas';
export * from './zodFirestoreConverter';
