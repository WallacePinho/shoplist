import { Box, Heading, Stack, Text } from '@chakra-ui/react';

import { PageHeader } from '@/shared/components';
import { formatDateTimePtBr } from '@/shared/utils';

import { useSync } from './SyncContext';
import { SyncStatus } from './SyncStatus';

export function SyncSettingsPage() {
  const sync = useSync();

  return (
    <Stack gap="6">
      <PageHeader
        description="Acompanhe conectividade, dados em cache e alterações aguardando o servidor."
        eyebrow="Configurações"
        title="Sincronização"
      />

      <Box
        bg="app.surface"
        borderColor="app.border"
        borderRadius="panel"
        borderWidth="1px"
        maxW="3xl"
        p={{ base: '5', md: '6' }}
      >
        <Stack gap="5">
          <SyncStatus />
          <Stack gap="1">
            <Heading as="h2" fontSize="md">
              Última confirmação do servidor
            </Heading>
            <Text color="app.muted" fontSize="sm">
              {sync.lastServerConfirmationAt === null
                ? 'Ainda aguardando uma resposta do servidor nesta sessão.'
                : formatDateTimePtBr(sync.lastServerConfirmationAt)}
            </Text>
          </Stack>
          <Text color="app.muted" fontSize="sm">
            O cache do aplicativo permite continuar com dados já carregados. Escritas compatíveis
            são enviadas automaticamente quando a conexão volta; o botão de tentativa apenas reativa
            a rede e nunca é necessário para salvar normalmente.
          </Text>
        </Stack>
      </Box>
    </Stack>
  );
}
