import { createZodFirestoreConverter } from './zodFirestoreConverter';
import {
  appListDocumentSchema,
  listDuplicationOperationDocumentSchema,
  listItemDocumentSchema,
  listMemberDocumentSchema,
} from './listSchemas';

export const appListConverter = createZodFirestoreConverter(appListDocumentSchema);
export const listMemberConverter = createZodFirestoreConverter(listMemberDocumentSchema, {
  field: 'uid',
  persisted: true,
});
export const listItemConverter = createZodFirestoreConverter(listItemDocumentSchema);
export const listDuplicationOperationConverter = createZodFirestoreConverter(
  listDuplicationOperationDocumentSchema,
);
