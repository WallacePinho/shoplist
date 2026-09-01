import { Badge, Button, HStack, Stack, Text } from '@chakra-ui/react';
import { CloudCheck, CloudOff, CloudUpload, RefreshCw, TriangleAlert } from 'lucide-react';

import { useOptionalSync } from './SyncContext';

const ICONS = {
  synced: CloudCheck,
  syncing: CloudUpload,
  offline: CloudOff,
  error: TriangleAlert,
} as const;

const PALETTES = {
  synced: 'green',
  syncing: 'blue',
  offline: 'orange',
  error: 'red',
} as const;

export interface SyncStatusProps {
  readonly compact?: boolean;
}

export function SyncStatus({ compact = false }: SyncStatusProps) {
  const sync = useOptionalSync();
  if (sync === null) return null;
  const StatusIcon = ICONS[sync.state];

  return (
    <Stack align={compact ? 'center' : 'stretch'} gap={compact ? '1' : '2'}>
      <Badge
        alignSelf={compact ? 'center' : 'flex-start'}
        aria-live="polite"
        colorPalette={PALETTES[sync.state]}
        variant="subtle"
      >
        <StatusIcon aria-hidden="true" size={14} />
        {sync.label}
      </Badge>
      {!compact ? (
        <>
          <Text color="app.muted" fontSize="sm">
            {sync.description}
          </Text>
          {sync.state === 'offline' || sync.state === 'error' ? (
            <Button
              alignSelf="flex-start"
              onClick={() => void sync.retry()}
              size="xs"
              variant="ghost"
            >
              <RefreshCw aria-hidden="true" /> Tentar sincronizar agora
            </Button>
          ) : null}
        </>
      ) : null}
      {compact && sync.hasPendingWrites ? (
        <HStack color="app.muted" fontSize="2xs" gap="1">
          <Text>alterações pendentes</Text>
        </HStack>
      ) : null}
    </Stack>
  );
}
