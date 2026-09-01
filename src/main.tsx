import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from '@/app/App';
import { UiProvider } from '@/app/providers';

const rootElement = document.getElementById('root');

if (!rootElement) {
  throw new Error('Não foi possível encontrar o elemento raiz do aplicativo.');
}

createRoot(rootElement).render(
  <StrictMode>
    <UiProvider>
      <App />
    </UiProvider>
  </StrictMode>,
);
