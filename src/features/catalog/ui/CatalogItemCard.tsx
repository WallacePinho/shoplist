import { Badge, Box, Button, Flex, HStack, Stack, Text, Wrap } from '@chakra-ui/react';
import { Archive, CopyPlus, Pencil, RotateCcw, Star, StarOff, Trash2 } from 'lucide-react';

import type { CatalogItem } from '@/shared/types';

export interface CatalogItemCardProps {
  readonly item: CatalogItem;
  readonly categoryName?: string;
  readonly busy?: boolean;
  readonly onArchive: (item: CatalogItem) => void;
  readonly onCopy: (item: CatalogItem) => void;
  readonly onDelete: (item: CatalogItem) => void;
  readonly onEdit: (item: CatalogItem) => void;
  readonly onFavorite: (item: CatalogItem) => void;
}

export function CatalogItemCard({
  busy = false,
  categoryName,
  item,
  onArchive,
  onCopy,
  onDelete,
  onEdit,
  onFavorite,
}: CatalogItemCardProps) {
  const personal = item.source === 'personal';
  const favoriteLabel = personal
    ? item.favorite === true
      ? `Remover ${item.name} dos favoritos`
      : `Adicionar ${item.name} aos favoritos`
    : `Salvar ${item.name} nos favoritos`;

  return (
    <Stack
      as="article"
      bg="app.surface"
      borderColor="app.border"
      borderRadius="panel"
      borderWidth="1px"
      gap="4"
      p={{ base: '4', md: '5' }}
      shadow="panel"
    >
      <Flex align="flex-start" gap="3" justify="space-between">
        <Stack flex="1" gap="1" minW="0">
          <HStack gap="2" wrap="wrap">
            <Text as="h3" fontSize="md" fontWeight="semibold" lineClamp="2">
              {item.name}
            </Text>
            {item.favorite === true ? (
              <Box aria-label="Favorito" color="orange.400">
                <Star aria-hidden="true" fill="currentColor" size={16} />
              </Box>
            ) : null}
          </HStack>
          <HStack color="app.muted" fontSize="sm" separator={<Text aria-hidden="true">·</Text>}>
            <Text>{categoryName ?? 'Sem categoria'}</Text>
            {item.defaultUnit ? <Text>{item.defaultUnit.abbreviation}</Text> : null}
          </HStack>
        </Stack>
        <Stack align="flex-end" gap="1">
          <Badge colorPalette={personal ? 'teal' : 'gray'} variant="subtle">
            {personal ? 'Meu catálogo' : 'Catálogo global'}
          </Badge>
          {item.archived ? <Badge variant="outline">Arquivado</Badge> : null}
        </Stack>
      </Flex>

      {item.aliases && item.aliases.length > 0 ? (
        <Text color="app.muted" fontSize="xs" lineClamp="1">
          Também encontra por: {item.aliases.join(', ')}
        </Text>
      ) : null}

      {item.tags && item.tags.length > 0 ? (
        <Wrap gap="1.5">
          {item.tags.slice(0, 4).map((tag) => (
            <Badge colorPalette="purple" key={tag} variant="subtle">
              {tag}
            </Badge>
          ))}
          {item.tags.length > 4 ? <Badge variant="outline">+{item.tags.length - 4}</Badge> : null}
        </Wrap>
      ) : null}

      <Flex borderTopColor="app.border" borderTopWidth="1px" gap="1" pt="3" wrap="wrap">
        <Button
          aria-label={favoriteLabel}
          disabled={busy || item.archived}
          onClick={() => onFavorite(item)}
          size="sm"
          variant="ghost"
        >
          {personal && item.favorite === true ? (
            <StarOff aria-hidden="true" />
          ) : (
            <Star aria-hidden="true" />
          )}
          <Text as="span" display={{ base: 'none', sm: 'inline' }}>
            {personal && item.favorite === true ? 'Desfavoritar' : 'Favoritar'}
          </Text>
        </Button>

        {personal ? (
          <>
            <Button
              aria-label={`Editar ${item.name}`}
              disabled={busy || item.archived}
              onClick={() => onEdit(item)}
              size="sm"
              variant="ghost"
            >
              <Pencil aria-hidden="true" />
              <Text as="span" display={{ base: 'none', md: 'inline' }}>
                Editar
              </Text>
            </Button>
            <Button
              aria-label={item.archived ? `Desarquivar ${item.name}` : `Arquivar ${item.name}`}
              disabled={busy}
              onClick={() => onArchive(item)}
              size="sm"
              variant="ghost"
            >
              {item.archived ? <RotateCcw aria-hidden="true" /> : <Archive aria-hidden="true" />}
              <Text as="span" display={{ base: 'none', md: 'inline' }}>
                {item.archived ? 'Desarquivar' : 'Arquivar'}
              </Text>
            </Button>
            <Button
              aria-label={`Remover ${item.name}`}
              colorPalette="red"
              disabled={busy}
              onClick={() => onDelete(item)}
              size="sm"
              variant="ghost"
            >
              <Trash2 aria-hidden="true" />
              <Text as="span" display={{ base: 'none', md: 'inline' }}>
                Remover
              </Text>
            </Button>
          </>
        ) : (
          <Button
            aria-label={`Criar item pessoal baseado em ${item.name}`}
            disabled={busy}
            marginInlineStart="auto"
            onClick={() => onCopy(item)}
            size="sm"
            variant="outline"
          >
            <CopyPlus aria-hidden="true" />
            Personalizar
          </Button>
        )}
      </Flex>
    </Stack>
  );
}
