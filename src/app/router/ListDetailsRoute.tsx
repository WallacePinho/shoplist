import { Stack } from '@chakra-ui/react';

import { ListItemsPanel } from '@/features/items/ui/ListItemsPanel';
import { getListTypeCapabilities } from '@/features/lists/domain/listTypeCapabilities';
import { ListDetailsPage } from '@/features/lists/ui/ListDetailsPage';
import { ListMemberIndicator } from '@/features/sharing/ui/ListMemberIndicator';
import { ShoppingPanel } from '@/features/shopping/ui/ShoppingPanel';

import { ActivityFeedSection } from './ActivityFeedSection';

/** Keeps the item, shopping and activity surfaces in the list-details route chunk. */
export function ListDetailsRoute() {
  return (
    <ListDetailsPage memberIndicator={(list) => <ListMemberIndicator listId={list.id} />}>
      {(list) => (
        <Stack gap="8">
          {getListTypeCapabilities(list.type).supportsPurchaseSessions ? (
            <ShoppingPanel list={list}>
              <ListItemsPanel list={list} />
            </ShoppingPanel>
          ) : (
            <ListItemsPanel list={list} />
          )}
          <ActivityFeedSection listId={list.id} />
        </Stack>
      )}
    </ListDetailsPage>
  );
}
