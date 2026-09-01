import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

const rootDirectory = path.dirname(fileURLToPath(import.meta.url));
const packageMetadata = createRequire(import.meta.url)('./package.json') as { version: string };

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(packageMetadata.version),
  },
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'auto',
      manifest: {
        id: '/',
        name: 'Junto Lista',
        short_name: 'Junto',
        description:
          'Listas pessoais e compartilhadas para compras, desejos, presentes e o dia a dia.',
        lang: 'pt-BR',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#176b54',
        background_color: '#f5f7f6',
        categories: ['productivity', 'shopping', 'utilities'],
        icons: [
          {
            src: '/icons/icon-192.png',
            sizes: '192x192',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any',
          },
          {
            src: '/icons/maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        cleanupOutdatedCaches: true,
        clientsClaim: true,
        skipWaiting: true,
        navigateFallback: '/index.html',
        // Public icons are already copied by Vite and matched here. The
        // manifest is injected by vite-plugin-pwa itself; including either a
        // second time would duplicate URLs in the generated precache list.
        globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
        globIgnores: [
          '**/icons/icon-192.png',
          '**/icons/icon-512.png',
          '**/icons/maskable-512.png',
        ],
        // Deliberately no runtime caching: Firestore/Auth own their persistence
        // and the service worker must never cache Firebase API responses.
        runtimeCaching: [],
      },
    }),
  ],
  resolve: {
    alias: {
      '@': path.resolve(rootDirectory, 'src'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/node_modules/firebase/')) {
            if (
              id.includes('/@firebase/firestore/') ||
              id.includes('/@firebase/webchannel-wrapper/') ||
              id.includes('/firebase/firestore/')
            ) {
              return 'firebase-firestore';
            }
            if (id.includes('/@firebase/auth/') || id.includes('/firebase/auth/')) {
              return 'firebase-auth';
            }
            return 'firebase-core';
          }
          if (
            id.includes('/node_modules/@chakra-ui/') ||
            id.includes('/node_modules/@emotion/') ||
            id.includes('/node_modules/@ark-ui/') ||
            id.includes('/node_modules/@zag-js/')
          ) {
            return 'ui';
          }
          if (
            id.includes('/node_modules/react/') ||
            id.includes('/node_modules/react-dom/') ||
            id.includes('/node_modules/react-router')
          ) {
            return 'react';
          }
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['./src/test/setup.ts'],
    css: false,
    // Chakra/jsdom suites are memory and CPU intensive. Keeping a bounded
    // worker pool avoids false timeouts caused by host-level contention while
    // preserving file-level parallelism in local development and CI.
    maxWorkers: 4,
    testTimeout: 10_000,
    exclude: ['**/node_modules/**', '**/dist/**', '**/*.rules.test.ts'],
    coverage: {
      reporter: ['text', 'html'],
    },
  },
});
