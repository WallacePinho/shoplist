import { renderHook } from '@testing-library/react';
import type { PropsWithChildren } from 'react';

import type {
  GlobalCatalogReader,
  PersonalCatalogRepository,
} from '@/features/catalog/application';
import type { ListRepository } from '@/features/lists/application';
import type { PlatformService } from '@/shared/platform';

import type { ItemReferenceRepository, ListItemRepository } from '../application';
import { createListItemRepositoryStub, itemSnapshot } from '../testing/itemRepositoryStubs';
import { ItemFeatureContext, type ItemFeatureContextValue } from './ItemFeatureContext';
import { useListItems } from './useItemData';

describe('useListItems subscription lifecycle', () => {
  it('cancels the previous listener on source change and the active listener on unmount', () => {
    const unsubscribe = vi.fn();
    const watchItems = vi.fn<ListItemRepository['watchItems']>((_input, observer) => {
      observer.next(itemSnapshot());
      return unsubscribe;
    });
    const repository = createListItemRepositoryStub([], {
      watchItems,
    });
    const value: ItemFeatureContextValue = {
      actorUid: 'user-a',
      repository,
      listRepository: {} as ListRepository,
      referenceRepository: {} as ItemReferenceRepository,
      globalCatalogRepository: {} as GlobalCatalogReader,
      personalCatalogRepository: {} as PersonalCatalogRepository,
      platformService: {} as PlatformService,
    };
    const wrapper = ({ children }: PropsWithChildren) => (
      <ItemFeatureContext.Provider value={value}>{children}</ItemFeatureContext.Provider>
    );

    const rendered = renderHook(({ listId }) => useListItems(listId), {
      initialProps: { listId: 'list-a' },
      wrapper,
    });

    expect(watchItems).toHaveBeenCalledTimes(1);
    rendered.rerender({ listId: 'list-b' });
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(watchItems).toHaveBeenCalledTimes(2);

    rendered.unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(2);
  });
});
