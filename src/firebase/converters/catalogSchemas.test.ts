import type { DomainTimestamp } from '@/shared/types';

import { personalCatalogItemConverter, personalCategoryConverter } from './catalogConverters';
import {
  personalCatalogItemDocumentSchema,
  personalCategoryDocumentSchema,
  personalTagDocumentSchema,
  personalUnitDocumentSchema,
  type PersistedPersonalCatalogItem,
} from './catalogSchemas';

function timestamp(milliseconds = 1_000): DomainTimestamp {
  return {
    seconds: Math.floor(milliseconds / 1_000),
    nanoseconds: (milliseconds % 1_000) * 1_000_000,
    toDate: () => new Date(milliseconds),
    toMillis: () => milliseconds,
  };
}

function persistedCatalogItem(): PersistedPersonalCatalogItem {
  return {
    id: 'rice',
    source: 'personal',
    ownerUid: 'user-a',
    name: 'Arroz integral',
    normalizedName: 'arroz integral',
    categoryId: null,
    defaultUnit: { id: null, name: 'pacote', abbreviation: 'pct' },
    tags: ['favorito'],
    basedOnGlobalItemId: 'global-rice',
    aliases: ['arroz marrom'],
    searchTokens: ['arroz', 'integral'],
    searchPrefixes: ['a', 'ar', 'arr'],
    favorite: true,
    archived: false,
    deletedAt: null,
    createdAt: timestamp(),
    updatedAt: timestamp(),
  };
}

describe('persisted catalog schemas', () => {
  it('accepts the complete personal catalog representation used by Rules', () => {
    const parsed = personalCatalogItemDocumentSchema.parse(persistedCatalogItem());
    expect(parsed).toEqual(
      expect.objectContaining({
        id: 'rice',
        source: 'personal',
        ownerUid: 'user-a',
        deletedAt: null,
      }),
    );
    expect(parsed.createdAt.toMillis()).toBe(1_000);
  });

  it('rejects missing explicit nulls, foreign sources and unknown fields', () => {
    const valid = persistedCatalogItem();
    const { deletedAt: _deletedAt, ...withoutDeletedAt } = valid;
    void _deletedAt;

    expect(personalCatalogItemDocumentSchema.safeParse(withoutDeletedAt).success).toBe(false);
    expect(
      personalCatalogItemDocumentSchema.safeParse({ ...valid, source: 'global' }).success,
    ).toBe(false);
    expect(personalCatalogItemDocumentSchema.safeParse({ ...valid, public: true }).success).toBe(
      false,
    );
  });

  it('validates personal item categories, custom units and tags independently', () => {
    const audit = {
      ownerUid: 'user-a',
      archived: false,
      deletedAt: null,
      createdAt: timestamp(),
      updatedAt: timestamp(),
    };

    expect(
      personalCategoryDocumentSchema.safeParse({
        id: 'pantry',
        ...audit,
        source: 'personal',
        kind: 'item',
        name: 'Despensa',
        normalizedName: 'despensa',
      }).success,
    ).toBe(true);
    expect(
      personalUnitDocumentSchema.safeParse({
        id: 'bundle',
        ...audit,
        name: 'fardo',
        normalizedName: 'fardo',
        abbreviation: 'fd',
        isCustom: true,
      }).success,
    ).toBe(true);
    expect(
      personalTagDocumentSchema.safeParse({
        id: 'favorite-brand',
        ...audit,
        name: 'Marca preferida',
        normalizedName: 'marca preferida',
      }).success,
    ).toBe(true);
    expect(
      personalUnitDocumentSchema.safeParse({
        id: 'global-unit',
        ...audit,
        name: 'caixa',
        normalizedName: 'caixa',
        abbreviation: 'cx',
        isCustom: false,
      }).success,
    ).toBe(false);
  });

  it('keeps document IDs outside Firestore payloads', () => {
    const catalogDocument = personalCatalogItemConverter.toFirestore(persistedCatalogItem());
    const categoryDocument = personalCategoryConverter.toFirestore({
      id: 'pantry',
      source: 'personal',
      ownerUid: 'user-a',
      kind: 'item',
      name: 'Despensa',
      normalizedName: 'despensa',
      archived: false,
      deletedAt: null,
      createdAt: timestamp(),
      updatedAt: timestamp(),
    });

    expect(catalogDocument).not.toHaveProperty('id');
    expect(categoryDocument).not.toHaveProperty('id');
  });
});
