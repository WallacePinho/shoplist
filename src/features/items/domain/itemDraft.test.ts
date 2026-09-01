import type { CatalogItem } from '@/shared/types';

import { productKeyForCatalogItem, snapshotCatalogItem, toEditableFields } from './itemDraft';

const globalItem: CatalogItem = {
  id: 'rice',
  source: 'global',
  name: 'Arroz',
  normalizedName: 'arroz',
  categoryId: 'food',
  defaultUnit: { name: 'pacote', abbreviation: 'pct' },
  tags: ['privado'],
  archived: false,
};

describe('item snapshots', () => {
  it('keeps explicit catalog identity and excludes catalog tags from shared snapshots', () => {
    const snapshot = snapshotCatalogItem(globalItem, {
      actorUid: 'user-1',
      categoryName: 'Alimentos',
      sortOrder: 2_048,
    });

    expect(snapshot).toMatchObject({
      productKey: 'global:rice',
      catalogSource: 'global',
      catalogItemId: 'rice',
      categoryNameSnapshot: 'Alimentos',
      normalizedName: 'arroz',
      tags: [],
      sortOrder: 2_048,
    });
  });

  it('includes the owner in a personal product key and rejects another owner', () => {
    expect(
      productKeyForCatalogItem({ id: 'my-rice', source: 'personal', ownerUid: 'user-1' }, 'user-1'),
    ).toBe('personal:user-1:my-rice');
    expect(() =>
      productKeyForCatalogItem({ id: 'private', source: 'personal', ownerUid: 'user-2' }, 'user-1'),
    ).toThrow(/outro usuário/);
  });

  it('normalizes labels and validates all persistable fields', () => {
    const fields = toEditableFields({
      name: '  Pão de Açúcar  ',
      tags: [' urgente ', 'URGENTE', 'café da manhã'],
      links: [{ id: 'store', label: 'Loja', url: 'https://example.com/item' }],
      sortOrder: 10,
    });
    expect(fields.name).toBe('Pão de Açúcar');
    expect(fields.normalizedName).toBe('pao de acucar');
    expect(fields.tags).toEqual(['urgente', 'café da manhã']);
  });
});
