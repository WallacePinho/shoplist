import { describe, expect, it } from 'vitest';

import { LIST_TYPES } from '@/shared/types';

import { getListTypeDefinition, listTypeDefinitions } from './listTypeDefinitions';

describe('list type definitions', () => {
  it('defines user-facing metadata for every supported type', () => {
    expect(Object.keys(listTypeDefinitions).sort()).toEqual([...LIST_TYPES].sort());
    for (const type of LIST_TYPES) {
      expect(getListTypeDefinition(type)).toMatchObject({ type });
      expect(getListTypeDefinition(type).description.length).toBeGreaterThan(10);
    }
  });
});
