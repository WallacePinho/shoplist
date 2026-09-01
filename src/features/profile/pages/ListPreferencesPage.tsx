import { Box, Button, Heading, SimpleGrid, Stack, Text } from '@chakra-ui/react';
import { useState } from 'react';

import { FormError, FormSuccess, useAuth } from '@/features/auth';
import { LoadingState, PageHeader } from '@/shared/components';
import type { CompletedItemsBehavior, SortMode } from '@/shared/types';

const completedOptions: ReadonlyArray<{
  value: CompletedItemsBehavior;
  label: string;
  description: string;
}> = [
  {
    value: 'move_to_bottom',
    label: 'Mover para baixo',
    description: 'Mantém os concluídos visíveis no fim da lista.',
  },
  {
    value: 'keep_position',
    label: 'Manter posição',
    description: 'O item continua no lugar onde foi concluído.',
  },
  {
    value: 'collapse',
    label: 'Recolher',
    description: 'Agrupa os concluídos em uma seção recolhida.',
  },
];

const sortOptions: ReadonlyArray<{ value: SortMode; label: string }> = [
  { value: 'category', label: 'Categoria' },
  { value: 'alphabetical', label: 'Alfabética' },
  { value: 'created_at', label: 'Data de criação' },
  { value: 'priority', label: 'Prioridade' },
  { value: 'manual', label: 'Manual' },
];

function PreferenceButton({
  description,
  disabled,
  label,
  onSelect,
  selected,
}: {
  description?: string;
  disabled: boolean;
  label: string;
  onSelect: () => void;
  selected: boolean;
}) {
  return (
    <Button
      aria-pressed={selected}
      borderColor={selected ? 'app.accent' : 'app.border'}
      color={selected ? 'app.accent' : 'app.text'}
      disabled={disabled}
      height="auto"
      justifyContent="flex-start"
      onClick={onSelect}
      px="4"
      py="3.5"
      variant="outline"
      whiteSpace="normal"
    >
      <Stack align="start" gap="0" textAlign="left">
        <Text fontWeight="semibold">{label}</Text>
        {description ? (
          <Text color="app.muted" fontSize="xs" fontWeight="normal">
            {description}
          </Text>
        ) : null}
      </Stack>
    </Button>
  );
}

function ListPreferencesForm({
  initialCompletedBehavior,
  initialSortMode,
}: {
  initialCompletedBehavior: CompletedItemsBehavior;
  initialSortMode: SortMode;
}) {
  const auth = useAuth();
  const [completedBehavior, setCompletedBehavior] =
    useState<CompletedItemsBehavior>(initialCompletedBehavior);
  const [sortMode, setSortMode] = useState<SortMode>(initialSortMode);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setSaving(true);
    setSaved(false);
    setError(null);
    try {
      await auth.updatePreferences({
        completedItemsBehavior: completedBehavior,
        defaultSortMode: sortMode,
      });
      setSaved(true);
    } catch {
      setError('Não foi possível salvar as preferências. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Stack gap="6">
      {saved ? <FormSuccess message="Preferências salvas." /> : null}
      {error ? <FormError message={error} /> : null}

      <Stack gap="3">
        <Box>
          <Heading as="h2" fontSize="lg">
            Itens concluídos
          </Heading>
          <Text color="app.muted" fontSize="sm" mt="1">
            Define o comportamento padrão ao marcar um item.
          </Text>
        </Box>
        <SimpleGrid columns={{ base: 1, md: 3 }} gap="3">
          {completedOptions.map((option) => (
            <PreferenceButton
              description={option.description}
              disabled={saving}
              key={option.value}
              label={option.label}
              onSelect={() => setCompletedBehavior(option.value)}
              selected={completedBehavior === option.value}
            />
          ))}
        </SimpleGrid>
      </Stack>

      <Stack gap="3">
        <Box>
          <Heading as="h2" fontSize="lg">
            Ordenação padrão
          </Heading>
          <Text color="app.muted" fontSize="sm" mt="1">
            Novas listas podem usar esta escolha como ponto de partida.
          </Text>
        </Box>
        <SimpleGrid columns={{ base: 1, sm: 2, md: 3 }} gap="3">
          {sortOptions.map((option) => (
            <PreferenceButton
              disabled={saving}
              key={option.value}
              label={option.label}
              onSelect={() => setSortMode(option.value)}
              selected={sortMode === option.value}
            />
          ))}
        </SimpleGrid>
      </Stack>

      <Button
        alignSelf={{ base: 'stretch', sm: 'flex-start' }}
        colorPalette="teal"
        loading={saving}
        loadingText="Salvando..."
        onClick={() => void save()}
      >
        Salvar preferências
      </Button>
    </Stack>
  );
}

export function ListPreferencesPage() {
  const auth = useAuth();

  return (
    <>
      <PageHeader
        description="Escolha os padrões usados ao criar e organizar listas."
        eyebrow="Perfil"
        title="Preferências de listas"
      />

      <Box
        bg="app.surface"
        borderColor="app.border"
        borderRadius="panel"
        borderWidth="1px"
        maxW="4xl"
        p={{ base: '5', md: '6' }}
      >
        {auth.profileStatus === 'loading' || auth.profileStatus === 'idle' ? (
          <LoadingState label="Carregando preferências" rows={3} variant="detail" />
        ) : auth.profileStatus === 'error' || auth.profile === null ? (
          <FormError message="Não foi possível carregar suas preferências." />
        ) : (
          <ListPreferencesForm
            initialCompletedBehavior={auth.profile.preferences.completedItemsBehavior}
            initialSortMode={auth.profile.preferences.defaultSortMode ?? 'category'}
            key={auth.profile.uid}
          />
        )}
      </Box>
    </>
  );
}
