import { Button, Field, Flex, HStack, Input, NativeSelect, Stack, Text } from '@chakra-ui/react';
import { ListFilter, Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';

import type { Category, ListItem, SortMode } from '@/shared/types';
import type { ListTypeCapabilities } from '@/features/lists/domain';
import { formatCurrency, normalizeSearchText, parseCurrency } from '@/shared/utils';

import {
  DEFAULT_ITEM_FILTERS,
  ITEM_PRIORITY_LABELS,
  UNCATEGORIZED_FILTER_ID,
  WISHLIST_STATUS_LABELS,
  type ItemFilters,
  type ItemGroupMode,
} from '../domain';

const SORT_LABELS = Object.freeze({
  category: 'Categoria',
  alphabetical: 'Alfabética',
  created_at: 'Data de criação',
  priority: 'Prioridade',
  manual: 'Manual',
} satisfies Record<SortMode, string>);

export interface ItemFilterBarProps {
  readonly filters: ItemFilters;
  readonly onFiltersChange: (filters: ItemFilters) => void;
  readonly sortMode: SortMode;
  readonly onSortModeChange: (sortMode: SortMode) => void;
  readonly sortModeEditable: boolean;
  readonly groupMode: ItemGroupMode;
  readonly onGroupModeChange: (mode: ItemGroupMode) => void;
  readonly capabilities: Readonly<ListTypeCapabilities>;
  readonly categories: readonly Category[];
  readonly items: readonly ListItem[];
}

function uniqueValues(values: readonly (string | null | undefined)[]): readonly string[] {
  const indexed = new Map<string, string>();
  for (const rawValue of values) {
    const value = rawValue?.trim() ?? '';
    const key = normalizeSearchText(value);
    if (key.length > 0 && !indexed.has(key)) indexed.set(key, value);
  }
  return [...indexed.values()].sort((left, right) =>
    left.localeCompare(right, 'pt-BR', { sensitivity: 'base' }),
  );
}

function PriceFilterInput({
  label,
  onChange,
  value,
}: {
  readonly label: string;
  readonly value: number | null;
  readonly onChange: (value: number | null) => void;
}) {
  const [text, setText] = useState(value === null ? '' : formatCurrency(value));
  return (
    <Field.Root>
      <Field.Label>{label}</Field.Label>
      <Input
        inputMode="decimal"
        onBlur={() => {
          if (text.trim().length === 0) onChange(null);
          else {
            const parsed = parseCurrency(text);
            if (parsed !== null && parsed >= 0) {
              onChange(parsed);
              setText(formatCurrency(parsed));
            }
          }
        }}
        onChange={(event) => setText(event.currentTarget.value)}
        placeholder="R$ 0,00"
        value={text}
      />
    </Field.Root>
  );
}

export function ItemFilterBar({
  capabilities,
  categories,
  filters,
  groupMode,
  items,
  onFiltersChange,
  onGroupModeChange,
  onSortModeChange,
  sortMode,
  sortModeEditable,
}: ItemFilterBarProps) {
  const [expanded, setExpanded] = useState(false);
  const options = useMemo(
    () => ({
      tags: uniqueValues(items.flatMap((item) => item.tags ?? [])),
      targetPeople: uniqueValues(items.map((item) => item.targetPerson)),
      stores: items.reduce<readonly { readonly key: string; readonly label: string }[]>(
        (result, item) => {
          if (item.storeNameSnapshot == null) return result;
          const key =
            item.storeOverrideId ?? `snapshot:${normalizeSearchText(item.storeNameSnapshot)}`;
          return result.some((store) => store.key === key)
            ? result
            : [...result, { key, label: item.storeNameSnapshot }];
        },
        [],
      ),
    }),
    [items],
  );
  const activeFilterCount = Object.entries(filters).filter(([key, value]) => {
    if (key === 'query') return false;
    if (key === 'completion') return value !== 'all';
    return value !== null;
  }).length;
  const change = <Key extends keyof ItemFilters>(key: Key, value: ItemFilters[Key]) =>
    onFiltersChange({ ...filters, [key]: value });

  return (
    <Stack gap="3">
      <Flex direction={{ base: 'column', md: 'row' }} gap="2">
        <HStack flex="1" gap="2">
          <Search aria-hidden="true" size={18} />
          <Input
            aria-label="Pesquisar itens da lista"
            onChange={(event) => change('query', event.currentTarget.value)}
            placeholder="Buscar item, observação ou tag"
            value={filters.query}
          />
        </HStack>
        <HStack align="stretch" gap="2">
          <NativeSelect.Root disabled={!sortModeEditable} flex="1" minW={{ md: '11rem' }}>
            <NativeSelect.Field
              aria-label="Ordenar itens"
              onChange={(event) => onSortModeChange(event.currentTarget.value as SortMode)}
              value={sortMode}
            >
              {capabilities.availableSortModes.map((mode) => (
                <option key={mode} value={mode}>
                  {SORT_LABELS[mode]}
                </option>
              ))}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
          <Button
            aria-expanded={expanded}
            onClick={() => setExpanded((current) => !current)}
            variant={activeFilterCount > 0 ? 'solid' : 'outline'}
          >
            <ListFilter aria-hidden="true" />
            Filtros{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </Button>
        </HStack>
      </Flex>

      {expanded ? (
        <Stack bg="app.subtle" borderRadius="control" gap="3" p="3">
          <Flex direction={{ base: 'column', md: 'row' }} gap="3" wrap="wrap">
            <Field.Root flex="1" minW={{ md: '10rem' }}>
              <Field.Label>Estado</Field.Label>
              <NativeSelect.Root>
                <NativeSelect.Field
                  onChange={(event) =>
                    change('completion', event.currentTarget.value as ItemFilters['completion'])
                  }
                  value={filters.completion}
                >
                  <option value="all">Todos</option>
                  <option value="pending">Pendentes</option>
                  <option value="completed">Concluídos</option>
                </NativeSelect.Field>
                <NativeSelect.Indicator />
              </NativeSelect.Root>
            </Field.Root>

            <Field.Root flex="1" minW={{ md: '10rem' }}>
              <Field.Label>Categoria</Field.Label>
              <NativeSelect.Root>
                <NativeSelect.Field
                  onChange={(event) => change('categoryId', event.currentTarget.value || null)}
                  value={filters.categoryId ?? ''}
                >
                  <option value="">Todas</option>
                  <option value={UNCATEGORIZED_FILTER_ID}>Sem categoria</option>
                  {categories.map((category) => (
                    <option key={`${category.source}:${category.id}`} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </NativeSelect.Field>
                <NativeSelect.Indicator />
              </NativeSelect.Root>
            </Field.Root>

            {capabilities.supportsPriority ? (
              <Field.Root flex="1" minW={{ md: '10rem' }}>
                <Field.Label>Prioridade</Field.Label>
                <NativeSelect.Root>
                  <NativeSelect.Field
                    onChange={(event) =>
                      change(
                        'priority',
                        (event.currentTarget.value || null) as ItemFilters['priority'],
                      )
                    }
                    value={filters.priority ?? ''}
                  >
                    <option value="">Todas</option>
                    {Object.entries(ITEM_PRIORITY_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </NativeSelect.Field>
                  <NativeSelect.Indicator />
                </NativeSelect.Root>
              </Field.Root>
            ) : null}

            {capabilities.supportsWishlistStatus ? (
              <Field.Root flex="1" minW={{ md: '10rem' }}>
                <Field.Label>Status da wishlist</Field.Label>
                <NativeSelect.Root>
                  <NativeSelect.Field
                    onChange={(event) =>
                      change(
                        'wishlistStatus',
                        (event.currentTarget.value || null) as ItemFilters['wishlistStatus'],
                      )
                    }
                    value={filters.wishlistStatus ?? ''}
                  >
                    <option value="">Todos</option>
                    {Object.entries(WISHLIST_STATUS_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </NativeSelect.Field>
                  <NativeSelect.Indicator />
                </NativeSelect.Root>
              </Field.Root>
            ) : null}

            {options.tags.length > 0 ? (
              <Field.Root flex="1" minW={{ md: '10rem' }}>
                <Field.Label>Tag</Field.Label>
                <NativeSelect.Root>
                  <NativeSelect.Field
                    onChange={(event) => change('tag', event.currentTarget.value || null)}
                    value={filters.tag ?? ''}
                  >
                    <option value="">Todas</option>
                    {options.tags.map((tag) => (
                      <option key={tag} value={tag}>
                        {tag}
                      </option>
                    ))}
                  </NativeSelect.Field>
                  <NativeSelect.Indicator />
                </NativeSelect.Root>
              </Field.Root>
            ) : null}

            {capabilities.supportsTargetPerson && options.targetPeople.length > 0 ? (
              <Field.Root flex="1" minW={{ md: '10rem' }}>
                <Field.Label>Pessoa</Field.Label>
                <NativeSelect.Root>
                  <NativeSelect.Field
                    onChange={(event) => change('targetPerson', event.currentTarget.value || null)}
                    value={filters.targetPerson ?? ''}
                  >
                    <option value="">Todas</option>
                    {options.targetPeople.map((person) => (
                      <option key={person} value={person}>
                        {person}
                      </option>
                    ))}
                  </NativeSelect.Field>
                  <NativeSelect.Indicator />
                </NativeSelect.Root>
              </Field.Root>
            ) : null}

            {capabilities.supportsStores && options.stores.length > 0 ? (
              <Field.Root flex="1" minW={{ md: '10rem' }}>
                <Field.Label>Estabelecimento</Field.Label>
                <NativeSelect.Root>
                  <NativeSelect.Field
                    onChange={(event) => change('storeId', event.currentTarget.value || null)}
                    value={filters.storeId ?? ''}
                  >
                    <option value="">Todos</option>
                    {options.stores.map((store) => (
                      <option key={store.key} value={store.key}>
                        {store.label}
                      </option>
                    ))}
                  </NativeSelect.Field>
                  <NativeSelect.Indicator />
                </NativeSelect.Root>
              </Field.Root>
            ) : null}
          </Flex>

          {capabilities.supportsPrices ? (
            <Flex direction={{ base: 'column', sm: 'row' }} gap="3">
              <PriceFilterInput
                label="Preço mínimo"
                onChange={(value) => change('minimumPriceCents', value)}
                value={filters.minimumPriceCents}
              />
              <PriceFilterInput
                label="Preço máximo"
                onChange={(value) => change('maximumPriceCents', value)}
                value={filters.maximumPriceCents}
              />
            </Flex>
          ) : null}

          <Flex align="end" direction={{ base: 'column', sm: 'row' }} gap="3">
            <Field.Root flex="1">
              <Field.Label>Agrupar por</Field.Label>
              <NativeSelect.Root>
                <NativeSelect.Field
                  onChange={(event) =>
                    onGroupModeChange(event.currentTarget.value as ItemGroupMode)
                  }
                  value={groupMode}
                >
                  <option value="auto">Automático para esta lista</option>
                  <option value="none">Sem agrupamento</option>
                  {capabilities.supportsCategoryGrouping ? (
                    <option value="category">Categoria</option>
                  ) : null}
                  {capabilities.supportsTargetPerson ? (
                    <option value="target_person">Pessoa</option>
                  ) : null}
                </NativeSelect.Field>
                <NativeSelect.Indicator />
              </NativeSelect.Root>
            </Field.Root>
            {activeFilterCount > 0 ? (
              <Button onClick={() => onFiltersChange(DEFAULT_ITEM_FILTERS)} variant="ghost">
                <X aria-hidden="true" /> Limpar filtros
              </Button>
            ) : null}
          </Flex>
          {!sortModeEditable ? (
            <Text color="app.muted" fontSize="xs">
              Somente o proprietário altera a ordenação padrão da lista.
            </Text>
          ) : null}
        </Stack>
      ) : null}
    </Stack>
  );
}
