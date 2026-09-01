import { ChakraProvider } from '@chakra-ui/react';
import { ThemeProvider, useTheme } from 'next-themes';
import type { PropsWithChildren } from 'react';

import { system } from '../theme';

export const UI_THEME_STORAGE_KEY = 'shoplist-theme';

export type UiThemePreference = 'light' | 'dark' | 'system';

export function UiProvider({ children }: PropsWithChildren) {
  return (
    <ChakraProvider value={system}>
      <ThemeProvider
        attribute="class"
        defaultTheme="system"
        disableTransitionOnChange
        enableSystem
        storageKey={UI_THEME_STORAGE_KEY}
      >
        {children}
      </ThemeProvider>
    </ChakraProvider>
  );
}

function isThemePreference(value: string | undefined): value is UiThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

/** A typed boundary around next-themes for the settings feature. */
export function useUiTheme() {
  const { resolvedTheme, setTheme, theme } = useTheme();

  return {
    preference: isThemePreference(theme) ? theme : 'system',
    resolvedTheme: resolvedTheme === 'dark' ? 'dark' : 'light',
    setPreference: (preference: UiThemePreference) => setTheme(preference),
  } as const;
}
