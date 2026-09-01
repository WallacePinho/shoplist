import { Box, Flex, Progress, SimpleGrid, Stack, Text } from '@chakra-ui/react';

import { formatCurrency } from '@/shared/utils';

import type { PurchaseBudgetSummary } from '../domain';

export interface PurchaseBudgetCardProps {
  readonly summary: PurchaseBudgetSummary;
  readonly active?: boolean;
}

function Amount({
  estimated = false,
  label,
  value,
}: {
  readonly estimated?: boolean;
  readonly label: string;
  readonly value: number;
}) {
  return (
    <Stack gap="0">
      <Text color="app.muted" fontSize="xs">
        {label}
      </Text>
      <Text fontSize={{ base: 'md', md: 'lg' }} fontWeight="semibold">
        {estimated ? '~ ' : ''}
        {formatCurrency(value)}
      </Text>
    </Stack>
  );
}

export function PurchaseBudgetCard({ active = false, summary }: PurchaseBudgetCardProps) {
  return (
    <Box bg="app.surface" borderColor="app.border" borderRadius="panel" borderWidth="1px" p="4">
      <SimpleGrid columns={{ base: 2, md: active ? 4 : 3 }} gap="4">
        {summary.budgetCents !== null ? (
          <Amount label="Orçamento" value={summary.budgetCents} />
        ) : null}
        <Amount estimated label="Estimado" value={summary.estimatedTotalCents} />
        {active ? <Amount label="Comprado" value={summary.paidTotalCents} /> : null}
        {active ? (
          <Amount estimated label="Estimativa restante" value={summary.remainingEstimatedCents} />
        ) : null}
      </SimpleGrid>
      {summary.budgetProgressPercent !== null ? (
        <Stack gap="2" mt="4">
          <Progress.Root
            colorPalette={
              summary.budgetRemainingCents !== null && summary.budgetRemainingCents < 0
                ? 'red'
                : 'teal'
            }
            size="sm"
            value={summary.budgetProgressPercent}
          >
            <Progress.Track>
              <Progress.Range />
            </Progress.Track>
          </Progress.Root>
          <Flex justify="space-between">
            <Text color="app.muted" fontSize="xs">
              Projeção {formatCurrency(summary.projectedTotalCents)}
            </Text>
            <Text
              color={
                summary.budgetRemainingCents !== null && summary.budgetRemainingCents < 0
                  ? 'red.fg'
                  : 'app.muted'
              }
              fontSize="xs"
            >
              {summary.budgetRemainingCents !== null && summary.budgetRemainingCents < 0
                ? `${formatCurrency(Math.abs(summary.budgetRemainingCents))} acima`
                : `${formatCurrency(summary.budgetRemainingCents ?? 0)} disponíveis`}
            </Text>
          </Flex>
        </Stack>
      ) : null}
    </Box>
  );
}
