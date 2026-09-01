import { createSystem, defaultConfig, defineConfig } from '@chakra-ui/react';

const config = defineConfig({
  cssVarsPrefix: 'shoplist',
  globalCss: {
    'html, body, #root': {
      minHeight: '100%',
    },
    body: {
      bg: 'app.canvas',
      color: 'app.text',
      fontFamily: 'body',
      textRendering: 'optimizeLegibility',
    },
    '::selection': {
      bg: 'app.selection',
    },
  },
  theme: {
    tokens: {
      fonts: {
        body: {
          value:
            'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        },
        heading: {
          value:
            'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        },
      },
      radii: {
        control: { value: '0.75rem' },
        panel: { value: '1rem' },
        floating: { value: '1.25rem' },
      },
      shadows: {
        panel: {
          value: '0 1px 2px rgba(15, 23, 42, 0.04), 0 10px 30px rgba(15, 23, 42, 0.05)',
        },
        floating: {
          value: '0 12px 32px rgba(15, 23, 42, 0.18)',
        },
      },
    },
    semanticTokens: {
      colors: {
        app: {
          canvas: {
            value: { base: '{colors.gray.50}', _dark: '{colors.gray.950}' },
          },
          surface: {
            value: { base: '{colors.white}', _dark: '{colors.gray.900}' },
          },
          elevated: {
            value: { base: '{colors.white}', _dark: '{colors.gray.900}' },
          },
          subtle: {
            value: { base: '{colors.gray.100}', _dark: '{colors.gray.800}' },
          },
          text: {
            value: { base: '{colors.gray.900}', _dark: '{colors.gray.50}' },
          },
          muted: {
            value: { base: '{colors.gray.600}', _dark: '{colors.gray.400}' },
          },
          border: {
            value: { base: '{colors.gray.200}', _dark: '{colors.gray.700}' },
          },
          borderStrong: {
            value: { base: '{colors.gray.300}', _dark: '{colors.gray.600}' },
          },
          accent: {
            value: { base: '{colors.teal.600}', _dark: '{colors.teal.300}' },
          },
          accentHover: {
            value: { base: '{colors.teal.700}', _dark: '{colors.teal.200}' },
          },
          accentSubtle: {
            value: { base: '{colors.teal.50}', _dark: '{colors.teal.950}' },
          },
          accentContrast: {
            value: { base: '{colors.white}', _dark: '{colors.gray.950}' },
          },
          danger: {
            value: { base: '{colors.red.600}', _dark: '{colors.red.300}' },
          },
          dangerSubtle: {
            value: { base: '{colors.red.50}', _dark: '{colors.red.950}' },
          },
          warning: {
            value: { base: '{colors.orange.700}', _dark: '{colors.orange.300}' },
          },
          selection: {
            value: { base: '{colors.teal.200}', _dark: '{colors.teal.700}' },
          },
          focusRing: {
            value: { base: '{colors.teal.500}', _dark: '{colors.teal.300}' },
          },
        },
      },
    },
  },
});

/** Chakra system shared by every web, PWA and Capacitor surface. */
export const system = createSystem(defaultConfig, config);
