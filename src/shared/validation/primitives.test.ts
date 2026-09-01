import { entityIdSchema } from './primitives';

describe('entityIdSchema', () => {
  it('accepts one Firestore document segment and rejects a path', () => {
    expect(entityIdSchema.parse(' document-id ')).toBe('document-id');
    expect(() => entityIdSchema.parse('lists/document-id')).toThrow('barras');
  });
});
