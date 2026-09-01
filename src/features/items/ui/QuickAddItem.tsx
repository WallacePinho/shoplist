import { Badge, Box, Button, HStack, Input, Spinner, Stack, Text } from '@chakra-ui/react';
import { Plus, Search, Sparkles, Star } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';

import type { CatalogItem, Category, ListItem, ListRole } from '@/shared/types';
import { hasListPermission } from '@/features/sharing/domain';
import { normalizeSearchText } from '@/shared/utils';

import { addCatalogItemToList, createPersonalCatalogAndAddToList } from '../application';
import { useItemFeature } from './ItemFeatureContext';
import { mapItemErrorToMessage } from './itemErrorMessage';
import { itemToaster } from './itemToaster';
import { nextItemSortOrder, useDebouncedItemValue, useQuickAddCatalog } from './useItemData';

export interface QuickAddItemProps {
  readonly listId: string;
  readonly role: ListRole;
  readonly currentItems: readonly ListItem[];
  readonly categories: readonly Category[];
  readonly disabled?: boolean;
  readonly onAdded?: (item: ListItem) => void;
}

interface SuggestionSectionProps {
  readonly icon?: typeof Star;
  readonly label: string;
  readonly items: readonly CatalogItem[];
  readonly busyKey: string | null;
  readonly onSelect: (item: CatalogItem) => void;
}

function SuggestionSection({
  busyKey,
  icon: Icon,
  items,
  label,
  onSelect,
}: SuggestionSectionProps) {
  if (items.length === 0) return null;
  return (
    <Stack aria-label={label} gap="1" role="group">
      <HStack color="app.muted" gap="1.5" px="3" pt="2">
        {Icon ? <Icon aria-hidden="true" size={14} /> : null}
        <Text fontSize="xs" fontWeight="semibold" textTransform="uppercase">
          {label}
        </Text>
      </HStack>
      {items.map((item) => {
        const key = `${item.source}:${item.id}`;
        return (
          <Button
            aria-label={`Adicionar ${item.name}, ${item.source === 'global' ? 'catálogo global' : 'meu catálogo'}`}
            disabled={busyKey !== null}
            height="auto"
            justifyContent="space-between"
            key={key}
            loading={busyKey === key}
            onClick={() => onSelect(item)}
            px="3"
            py="2.5"
            role="option"
            aria-selected="false"
            variant="ghost"
            width="full"
          >
            <Stack align="flex-start" gap="0" minW="0">
              <Text lineClamp={1}>{item.name}</Text>
              <Text color="app.muted" fontSize="xs">
                {item.source === 'global' ? 'Catálogo global' : 'Meu catálogo'}
              </Text>
            </Stack>
            {item.favorite ? (
              <Star aria-label="Favorito" fill="currentColor" size={15} />
            ) : (
              <Plus aria-hidden="true" size={16} />
            )}
          </Button>
        );
      })}
    </Stack>
  );
}

export function QuickAddItem({
  categories,
  currentItems,
  disabled = false,
  listId,
  onAdded,
  role,
}: QuickAddItemProps) {
  const { actorUid, personalCatalogRepository, repository } = useItemFeature();
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const debouncedQuery = useDebouncedItemValue(query, 250);
  const catalog = useQuickAddCatalog(debouncedQuery);
  const canCreate = hasListPermission(role, 'item:create') && !disabled;
  const normalizedQuery = normalizeSearchText(query);

  const sections = useMemo(() => {
    const favoriteKeys = new Set(catalog.favorites.map((item) => `${item.source}:${item.id}`));
    const frequentItems = catalog.frequent
      .map(({ item }) => item)
      .filter((item) => !favoriteKeys.has(`${item.source}:${item.id}`));
    const preferredKeys = new Set([
      ...favoriteKeys,
      ...frequentItems.map((item) => `${item.source}:${item.id}`),
    ]);
    const results = catalog.items.filter((item) => !preferredKeys.has(`${item.source}:${item.id}`));
    return {
      favorites: normalizedQuery.length === 0 ? catalog.favorites.slice(0, 5) : [],
      frequent: normalizedQuery.length === 0 ? frequentItems.slice(0, 5) : [],
      results: results.slice(0, 12),
    };
  }, [catalog.favorites, catalog.frequent, catalog.items, normalizedQuery.length]);

  const exactMatch = catalog.items.some((item) => item.normalizedName === normalizedQuery);
  const showSuggestions =
    canCreate && focused && (catalog.items.length > 0 || query.trim().length > 0);

  const finish = (item: ListItem) => {
    setQuery('');
    onAdded?.(item);
    inputRef.current?.focus();
    itemToaster.create({ title: 'Item adicionado.', type: 'success' });
  };

  const add = async (item: CatalogItem) => {
    const key = `${item.source}:${item.id}`;
    setBusyKey(key);
    try {
      const added = await addCatalogItemToList(repository, {
        actorUid,
        listId,
        role,
        item,
        categories,
        sortOrder: nextItemSortOrder(currentItems),
      });
      finish(added);
    } catch (error: unknown) {
      itemToaster.create({
        title: 'Não foi possível adicionar o item.',
        description: mapItemErrorToMessage(error),
        type: 'error',
        closable: true,
      });
    } finally {
      setBusyKey(null);
    }
  };

  const createAndAdd = async () => {
    const name = query.trim();
    if (name.length === 0) return;
    setBusyKey('__create__');
    try {
      const result = await createPersonalCatalogAndAddToList(
        { items: repository, personalCatalog: personalCatalogRepository },
        {
          actorUid,
          listId,
          role,
          catalogValues: {
            name,
            categoryId: null,
            defaultUnit: null,
            tags: [],
            aliases: [],
            favorite: false,
          },
          categories,
          sortOrder: nextItemSortOrder(currentItems),
        },
      );
      finish(result.listItem);
    } catch (error: unknown) {
      itemToaster.create({
        title: 'Não foi possível criar e adicionar o item.',
        description: mapItemErrorToMessage(error),
        type: 'error',
        closable: true,
      });
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <Box position="relative" zIndex="dropdown">
      <HStack
        bg="app.surface"
        borderColor={focused ? 'app.accent' : 'app.borderStrong'}
        borderRadius="control"
        borderWidth="1px"
        gap="2"
        px="3"
        py="1"
        shadow={focused ? '0 0 0 1px var(--shoplist-colors-app-focus-ring)' : undefined}
      >
        {catalog.loading ? (
          <Spinner aria-label="Buscando catálogo" size="sm" />
        ) : (
          <Search aria-hidden="true" color="currentColor" size={18} />
        )}
        <Input
          aria-autocomplete="list"
          aria-controls="quick-add-suggestions"
          aria-expanded={showSuggestions}
          aria-label="Adicionar item"
          border="0"
          disabled={!canCreate}
          onBlur={() => window.setTimeout(() => setFocused(false), 120)}
          onChange={(event) => setQuery(event.currentTarget.value)}
          onFocus={() => setFocused(true)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            const first = catalog.items[0];
            if (first !== undefined) void add(first);
            else void createAndAdd();
          }}
          placeholder={canCreate ? 'Adicionar item...' : 'Somente visualização'}
          ref={inputRef}
          value={query}
        />
        {catalog.fromCache ? <Badge variant="subtle">Dados em cache</Badge> : null}
      </HStack>

      {showSuggestions ? (
        <Stack
          bg="app.elevated"
          borderColor="app.border"
          borderRadius="panel"
          borderWidth="1px"
          gap="1"
          id="quick-add-suggestions"
          left="0"
          maxH="min(28rem, 60dvh)"
          overflowY="auto"
          position="absolute"
          role="listbox"
          shadow="floating"
          top="calc(100% + 0.5rem)"
          width="full"
        >
          <SuggestionSection
            busyKey={busyKey}
            icon={Star}
            items={sections.favorites}
            label="Favoritos"
            onSelect={(item) => void add(item)}
          />
          <SuggestionSection
            busyKey={busyKey}
            icon={Sparkles}
            items={sections.frequent}
            label="Usados frequentemente"
            onSelect={(item) => void add(item)}
          />
          <SuggestionSection
            busyKey={busyKey}
            items={sections.results}
            label={normalizedQuery.length === 0 ? 'Catálogo' : 'Resultados'}
            onSelect={(item) => void add(item)}
          />
          {query.trim().length > 0 && !exactMatch ? (
            <Button
              height="auto"
              justifyContent="flex-start"
              loading={busyKey === '__create__'}
              onClick={() => void createAndAdd()}
              px="3"
              py="3"
              variant="ghost"
            >
              <Plus aria-hidden="true" /> Criar “{query.trim()}” no meu catálogo
            </Button>
          ) : null}
          {catalog.error !== null ? (
            <Text color="app.danger" fontSize="sm" px="3" py="2" role="alert">
              Não foi possível atualizar as sugestões. Itens já carregados continuam disponíveis.
            </Text>
          ) : null}
        </Stack>
      ) : null}
    </Box>
  );
}
