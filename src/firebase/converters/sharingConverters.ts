import { createZodFirestoreConverter } from './zodFirestoreConverter';
import { invitationDocumentSchema, listActivityDocumentSchema } from './sharingSchemas';

export const invitationConverter = createZodFirestoreConverter(invitationDocumentSchema);
export const listActivityConverter = createZodFirestoreConverter(listActivityDocumentSchema);
