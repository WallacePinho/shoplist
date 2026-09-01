import {
  Box,
  Button,
  Code,
  Heading,
  Link as ChakraLink,
  SimpleGrid,
  Stack,
  Text,
} from '@chakra-ui/react';
import { Database, Info, LibraryBig, Store, Tags } from 'lucide-react';
import { Link as RouterLink } from 'react-router-dom';
import type { ReactNode } from 'react';

import { getAppEnvironment, type AppEnvironment } from '@/app/config/env';
import { ItemCategoryManager, ItemReferenceManager, useItemReferenceData } from '@/features/items';
import { StoresManager } from '@/features/shopping';
import { ErrorState, LoadingState, PageHeader } from '@/shared/components';

function SettingsPanel({
  children,
  description,
  title,
}: {
  readonly children: ReactNode;
  readonly description: string;
  readonly title: string;
}) {
  return (
    <Box
      bg="app.surface"
      borderColor="app.border"
      borderRadius="panel"
      borderWidth="1px"
      p={{ base: '5', md: '6' }}
    >
      <Stack gap="4">
        <Stack gap="1">
          <Heading as="h2" fontSize="lg">
            {title}
          </Heading>
          <Text color="app.muted" fontSize="sm">
            {description}
          </Text>
        </Stack>
        {children}
      </Stack>
    </Box>
  );
}

export function CatalogSettingsPage() {
  const references = useItemReferenceData();

  return (
    <Stack gap="6">
      <PageHeader
        description="Organize itens, categorias de listas e produtos, unidades e tags pessoais."
        eyebrow="Configurações"
        title="Catálogo e referências"
      />

      <SimpleGrid columns={{ base: 1, md: 2 }} gap="4" maxW="4xl">
        <SettingsPanel
          description="Crie, edite, favorite e arquive os itens que pertencem ao seu catálogo."
          title="Itens do catálogo"
        >
          <Button asChild alignSelf="flex-start" variant="outline">
            <RouterLink to="/app/catalog">
              <LibraryBig aria-hidden="true" /> Abrir catálogo
            </RouterLink>
          </Button>
        </SettingsPanel>

        <SettingsPanel
          description="As categorias organizam listas sem alterar o comportamento definido pelo tipo."
          title="Categorias de listas"
        >
          <Button asChild alignSelf="flex-start" variant="outline">
            <RouterLink to="/app/settings/list-categories">
              <Tags aria-hidden="true" /> Organizar categorias
            </RouterLink>
          </Button>
        </SettingsPanel>

        <SettingsPanel
          description="Cadastre mercados e lojas privados para reutilizar durante as sessões de compra."
          title="Estabelecimentos"
        >
          <Button asChild alignSelf="flex-start" variant="outline">
            <RouterLink to="/app/settings/stores">
              <Store aria-hidden="true" /> Organizar estabelecimentos
            </RouterLink>
          </Button>
        </SettingsPanel>
      </SimpleGrid>

      <Box maxW="4xl">
        <SettingsPanel
          description="Crie, renomeie, ordene, arquive ou remova categorias privadas usadas pelo catálogo e pelos itens."
          title="Categorias de itens"
        >
          {references.loading ? (
            <LoadingState label="Carregando categorias de itens" rows={3} />
          ) : references.error !== null ? (
            <ErrorState onRetry={references.retry} />
          ) : (
            <ItemCategoryManager categories={references.value.personalCategories} />
          )}
        </SettingsPanel>
      </Box>

      <Box maxW="4xl">
        <SettingsPanel
          description="Unidades e tags são privadas. Somente tags atribuídas explicitamente a um item entram numa lista compartilhada."
          title="Unidades e tags pessoais"
        >
          {references.loading ? (
            <LoadingState label="Carregando unidades e tags" rows={3} />
          ) : references.error !== null ? (
            <ErrorState onRetry={references.retry} />
          ) : (
            <ItemReferenceManager referenceData={references.value} />
          )}
        </SettingsPanel>
      </Box>
    </Stack>
  );
}

export function StoresSettingsPage() {
  return (
    <Stack gap="6">
      <PageHeader
        description="Gerencie os estabelecimentos privados usados como padrão ou exceção em cada compra."
        eyebrow="Configurações"
        title="Estabelecimentos"
      />
      <Box maxW="4xl">
        <StoresManager />
      </Box>
    </Stack>
  );
}

export function DataSettingsPage() {
  return (
    <Stack gap="6">
      <PageHeader
        description="Restaure dados removidos ou conclua exclusões permanentes de forma explícita."
        eyebrow="Configurações"
        title="Dados"
      />
      <Box maxW="3xl">
        <SettingsPanel
          description="Listas e itens usam exclusão lógica antes da destruição permanente."
          title="Lixeira"
        >
          <Button asChild alignSelf="flex-start" variant="outline">
            <RouterLink to="/app/trash">
              <Database aria-hidden="true" /> Abrir lixeira
            </RouterLink>
          </Button>
        </SettingsPanel>
      </Box>
    </Stack>
  );
}

export function AboutPage({ environment: providedEnvironment }: { environment?: AppEnvironment }) {
  const environment = providedEnvironment ?? getAppEnvironment();
  const environmentLabel = environment.firebaseEmulators.enabled
    ? 'Desenvolvimento local — Firebase Emulator Suite'
    : import.meta.env.PROD
      ? 'Produção'
      : 'Desenvolvimento — Firebase remoto';

  return (
    <Stack gap="6">
      <PageHeader
        description="Informações desta instalação do Junto Lista."
        eyebrow="Configurações"
        title="Sobre"
      />
      <Box maxW="3xl">
        <SettingsPanel
          description="O mesmo aplicativo React é distribuído na web, como PWA e no wrapper Android."
          title="Junto Lista"
        >
          <Stack as="dl" gap="3">
            <Box>
              <Text as="dt" color="app.muted" fontSize="sm">
                Versão
              </Text>
              <Code as="dd">{__APP_VERSION__}</Code>
            </Box>
            <Box>
              <Text as="dt" color="app.muted" fontSize="sm">
                Ambiente
              </Text>
              <Text as="dd">{environmentLabel}</Text>
            </Box>
            <Box>
              <Text as="dt" color="app.muted" fontSize="sm">
                Projeto Firebase
              </Text>
              <Code as="dd">{environment.firebase.projectId}</Code>
            </Box>
          </Stack>
          <ChakraLink asChild alignSelf="flex-start" color="app.accent" fontWeight="semibold">
            <RouterLink to="/app/settings">
              <Info aria-hidden="true" /> Voltar ao perfil
            </RouterLink>
          </ChakraLink>
        </SettingsPanel>
      </Box>
    </Stack>
  );
}
