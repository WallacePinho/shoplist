import { Box, Button, Heading, SimpleGrid, Stack, Text } from '@chakra-ui/react';
import { Laptop, Moon, Sun } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { useUiTheme, type UiThemePreference } from '@/app/providers';
import { FormError, useAuth } from '@/features/auth';
import { PageHeader } from '@/shared/components';
import type { ThemePreference } from '@/shared/types';

const themeOptions: ReadonlyArray<{
  value: ThemePreference;
  label: string;
  description: string;
  icon: typeof Sun;
}> = [
  { value: 'light', label: 'Claro', description: 'Sempre usar o tema claro.', icon: Sun },
  { value: 'dark', label: 'Escuro', description: 'Sempre usar o tema escuro.', icon: Moon },
  {
    value: 'system',
    label: 'Automático',
    description: 'Acompanhar a configuração do dispositivo.',
    icon: Laptop,
  },
];

function toUiThemePreference(value: ThemePreference): UiThemePreference {
  return value;
}

export function AppearancePage() {
  const auth = useAuth();
  const { preference, resolvedTheme, setPreference } = useUiTheme();
  const synchronizedPreference = useRef<ThemePreference | null>(null);
  const [saving, setSaving] = useState<ThemePreference | null>(null);
  const [error, setError] = useState<string | null>(null);
  const savedPreference = auth.profile?.preferences.theme;

  useEffect(() => {
    if (savedPreference !== undefined && synchronizedPreference.current !== savedPreference) {
      synchronizedPreference.current = savedPreference;
      setPreference(toUiThemePreference(savedPreference));
    }
  }, [savedPreference, setPreference]);

  const selectTheme = async (nextPreference: ThemePreference) => {
    if (nextPreference === preference || saving !== null) {
      return;
    }

    const previousPreference = preference;
    setSaving(nextPreference);
    setError(null);
    setPreference(toUiThemePreference(nextPreference));

    try {
      await auth.updatePreferences({ theme: nextPreference });
      synchronizedPreference.current = nextPreference;
    } catch {
      setPreference(previousPreference);
      setError('Não foi possível salvar o tema. Tente novamente.');
    } finally {
      setSaving(null);
    }
  };

  return (
    <>
      <PageHeader
        description="Use um tema fixo ou acompanhe a configuração do dispositivo."
        eyebrow="Perfil"
        title="Aparência"
      />

      <Stack gap="5" maxW="3xl">
        {error ? <FormError message={error} /> : null}

        <Box
          bg="app.surface"
          borderColor="app.border"
          borderRadius="panel"
          borderWidth="1px"
          p={{ base: '5', md: '6' }}
        >
          <Stack gap="5">
            <Box>
              <Heading as="h2" fontSize="lg">
                Tema
              </Heading>
              <Text color="app.muted" fontSize="sm" mt="1">
                Tema ativo agora: {resolvedTheme === 'dark' ? 'escuro' : 'claro'}.
              </Text>
            </Box>

            <SimpleGrid columns={{ base: 1, sm: 3 }} gap="3">
              {themeOptions.map((option) => {
                const Icon = option.icon;
                const selected = preference === option.value;

                return (
                  <Button
                    aria-pressed={selected}
                    borderColor={selected ? 'app.accent' : 'app.border'}
                    color={selected ? 'app.accent' : 'app.text'}
                    disabled={saving !== null}
                    height="auto"
                    justifyContent="flex-start"
                    key={option.value}
                    loading={saving === option.value}
                    onClick={() => void selectTheme(option.value)}
                    px="4"
                    py="4"
                    variant="outline"
                    whiteSpace="normal"
                  >
                    <Icon aria-hidden="true" />
                    <Stack align="start" gap="0" textAlign="left">
                      <Text fontWeight="semibold">{option.label}</Text>
                      <Text color="app.muted" fontSize="xs" fontWeight="normal">
                        {option.description}
                      </Text>
                    </Stack>
                  </Button>
                );
              })}
            </SimpleGrid>
          </Stack>
        </Box>
      </Stack>
    </>
  );
}
