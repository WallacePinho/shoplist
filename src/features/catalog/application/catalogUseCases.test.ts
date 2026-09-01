import {
  catalogTestItem,
  catalogTestTimestamp,
  createPersonalCatalogRepositoryStub,
} from '../testing/catalogTestUtils';
import {
  CatalogOwnershipError,
  createPersonalCatalogItem,
  createPersonalCatalogItemFromGlobal,
  prepareCatalogItemContent,
  saveGlobalCatalogItemAsFavorite,
  setPersonalCatalogItemArchived,
  softDeletePersonalCatalogItem,
  updatePersonalCatalogItem,
} from './catalogUseCases';
import type { PersonalCatalogRepository } from './catalogRepository';

describe('catalog use cases', () => {
  it('normalizes write content and de-duplicates aliases and tags', () => {
    const content = prepareCatalogItemContent({
      name: '  Pão de Açúcar  ',
      aliases: ['Mercado', ' mercado ', 'Supermercado'],
      tags: ['Favorito', ' favorito ', 'Perto'],
      categoryId: null,
      defaultUnit: null,
    });

    expect(content.name).toBe('Pão de Açúcar');
    expect(content.normalizedName).toBe('pao de acucar');
    expect(content.aliases).toEqual(['Mercado', 'Supermercado']);
    expect(content.tags).toEqual(['Favorito', 'Perto']);
    expect(content.searchTokens).toEqual(
      expect.arrayContaining(['pao', 'acucar', 'mercado', 'supermercado', 'favorito', 'perto']),
    );
    expect(content.searchPrefixes).toContain('acu');
  });

  it('creates personal items with processed search fields', async () => {
    const createItem = vi.fn<PersonalCatalogRepository['createItem']>((command) =>
      Promise.resolve(catalogTestItem({ id: 'coffee', name: command.name })),
    );
    const repository = createPersonalCatalogRepositoryStub({ createItem });

    await createPersonalCatalogItem(repository, 'user-a', {
      name: 'Café especial',
      aliases: ['café gourmet'],
      favorite: true,
    });

    expect(createItem).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUid: 'user-a',
        name: 'Café especial',
        normalizedName: 'cafe especial',
        favorite: true,
        basedOnGlobalItemId: null,
      }),
    );
  });

  it('copies a complete global snapshot without allowing later global mutations to overwrite it', async () => {
    const createItem = vi.fn<PersonalCatalogRepository['createItem']>((command) =>
      Promise.resolve(
        catalogTestItem({
          id: 'personal-rice',
          name: command.name,
          basedOnGlobalItemId: command.basedOnGlobalItemId,
        }),
      ),
    );
    const repository = createPersonalCatalogRepositoryStub({ createItem });
    const global = catalogTestItem({
      id: 'global-rice',
      source: 'global',
      name: 'Arroz',
      aliases: ['arroz branco'],
      categoryId: 'alimentos',
    });

    await createPersonalCatalogItemFromGlobal(repository, 'user-a', global, {
      name: 'Arroz Tio João 5kg',
      categoryId: global.categoryId,
      defaultUnit: global.defaultUnit,
      aliases: global.aliases,
      favorite: false,
    });
    global.name = 'Arroz global renomeado';

    expect(createItem).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUid: 'user-a',
        basedOnGlobalItemId: 'global-rice',
        name: 'Arroz Tio João 5kg',
        normalizedName: 'arroz tio joao 5kg',
      }),
    );
  });

  it('preserves the global origin on edit and rejects foreign/global mutations', async () => {
    const updateItem = vi.fn<PersonalCatalogRepository['updateItem']>(() => Promise.resolve());
    const repository = createPersonalCatalogRepositoryStub({ updateItem });
    const personal = catalogTestItem({ basedOnGlobalItemId: 'global-rice' });

    await updatePersonalCatalogItem(repository, 'user-a', personal, {
      name: 'Arroz editado',
      basedOnGlobalItemId: 'attempted-replacement',
    });

    expect(updateItem).toHaveBeenCalledWith(
      expect.objectContaining({ basedOnGlobalItemId: 'global-rice', name: 'Arroz editado' }),
    );
    await expect(
      setPersonalCatalogItemArchived(
        repository,
        'user-a',
        catalogTestItem({ source: 'global' }),
        true,
      ),
    ).rejects.toBeInstanceOf(CatalogOwnershipError);
    await expect(
      softDeletePersonalCatalogItem(repository, 'user-b', catalogTestItem({ ownerUid: 'user-a' })),
    ).rejects.toBeInstanceOf(CatalogOwnershipError);
  });

  it('restores an existing based-on-global item before favoriting instead of duplicating it', async () => {
    const existing = catalogTestItem({
      id: 'saved-rice',
      basedOnGlobalItemId: 'global-rice',
      favorite: false,
      deletedAt: catalogTestTimestamp(2_000),
    });
    const restoreDeletedItem = vi.fn<PersonalCatalogRepository['restoreDeletedItem']>(() =>
      Promise.resolve(),
    );
    const setFavorite = vi.fn<PersonalCatalogRepository['setFavorite']>(() => Promise.resolve());
    const createItem = vi.fn<PersonalCatalogRepository['createItem']>();
    const repository = createPersonalCatalogRepositoryStub({
      findByGlobalItemId: () => Promise.resolve(existing),
      restoreDeletedItem,
      setFavorite,
      createItem,
    });

    const result = await saveGlobalCatalogItemAsFavorite(
      repository,
      'user-a',
      catalogTestItem({ id: 'global-rice', source: 'global' }),
    );

    expect(result).toEqual({ created: false, itemId: 'saved-rice' });
    expect(restoreDeletedItem).toHaveBeenCalledWith({ actorUid: 'user-a', itemId: 'saved-rice' });
    expect(setFavorite).toHaveBeenCalledWith({
      actorUid: 'user-a',
      itemId: 'saved-rice',
      favorite: true,
    });
    expect(createItem).not.toHaveBeenCalled();
  });
});
