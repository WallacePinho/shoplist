import { Box, HStack, SimpleGrid, Skeleton, Stack } from '@chakra-ui/react';

export type LoadingStateVariant = 'cards' | 'detail' | 'list';

export type LoadingStateProps = {
  rows?: number;
  label?: string;
  variant?: LoadingStateVariant;
};

const titleWidths = ['42%', '57%', '36%', '51%'] as const;
const detailWidths = ['68%', '48%', '61%', '55%'] as const;

function ListSkeleton({ rows }: { readonly rows: number }) {
  return (
    <Stack gap="0">
      {Array.from({ length: rows }, (_, index) => (
        <HStack
          borderBottomColor="app.border"
          borderBottomWidth={index === rows - 1 ? '0' : '1px'}
          gap="3"
          key={index}
          py="3.5"
        >
          <Skeleton borderRadius="control" height="10" flexShrink="0" width="10" />
          <Stack flex="1" gap="2">
            <Skeleton
              borderRadius="full"
              height="3.5"
              maxW={titleWidths[index % titleWidths.length]}
            />
            <Skeleton
              borderRadius="full"
              height="3"
              maxW={detailWidths[index % detailWidths.length]}
            />
          </Stack>
          <Box display={{ base: 'none', sm: 'block' }} width="20">
            <Skeleton borderRadius="full" height="3.5" width="full" />
          </Box>
        </HStack>
      ))}
    </Stack>
  );
}

function CardSkeleton({ rows }: { readonly rows: number }) {
  return (
    <SimpleGrid columns={{ base: 1, md: 2, xl: 3 }} gap="4">
      {Array.from({ length: rows }, (_, index) => (
        <Stack
          borderColor="app.border"
          borderRadius="panel"
          borderWidth="1px"
          gap="4"
          key={index}
          minH="10rem"
          p="5"
        >
          <HStack justify="space-between">
            <Skeleton borderRadius="full" height="5" width={titleWidths[index % 4]} />
            <Skeleton borderRadius="full" height="6" width="16" />
          </HStack>
          <Skeleton borderRadius="full" height="3" width={detailWidths[index % 4]} />
          <Skeleton borderRadius="full" height="3" width="48%" />
          <HStack justify="space-between" mt="auto">
            <Skeleton borderRadius="full" height="5" width="20" />
            <Skeleton borderRadius="control" height="8" width="24" />
          </HStack>
        </Stack>
      ))}
    </SimpleGrid>
  );
}

function DetailSkeleton({ rows }: { readonly rows: number }) {
  return (
    <Stack
      borderColor="app.border"
      borderRadius="panel"
      borderWidth="1px"
      gap="5"
      maxW="4xl"
      p={{ base: '4', md: '6' }}
    >
      <Stack gap="2">
        <Skeleton borderRadius="full" height="6" maxW="44%" />
        <Skeleton borderRadius="full" height="3" maxW="68%" />
      </Stack>
      {Array.from({ length: rows }, (_, index) => (
        <Stack gap="2" key={index}>
          <Skeleton borderRadius="full" height="3" maxW="24%" />
          <Skeleton borderRadius="control" height="10" width="full" />
        </Stack>
      ))}
      <Skeleton alignSelf="flex-end" borderRadius="control" height="10" width="32" />
    </Stack>
  );
}

export function LoadingState({
  label = 'Carregando conteúdo',
  rows = 4,
  variant = 'list',
}: LoadingStateProps) {
  return (
    <Box aria-busy="true" aria-label={label} data-loading-variant={variant} role="status">
      {variant === 'cards' ? (
        <CardSkeleton rows={rows} />
      ) : variant === 'detail' ? (
        <DetailSkeleton rows={rows} />
      ) : (
        <ListSkeleton rows={rows} />
      )}
    </Box>
  );
}
