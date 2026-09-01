import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { UiProvider } from '@/app/providers';
import type { AppEnvironment } from '@/app/config/env';

import { AboutPage, DataSettingsPage } from './SettingsPages';

const environment: AppEnvironment = {
  firebase: {
    apiKey: 'public-api-key',
    authDomain: 'localhost',
    projectId: 'shoplist-local',
    storageBucket: 'shoplist-local.appspot.com',
    messagingSenderId: '123',
    appId: 'app-id',
  },
  firebaseEmulators: {
    enabled: true,
    host: '127.0.0.1',
    authPort: 9099,
    firestorePort: 8080,
  },
};

describe('settings pages', () => {
  it('shows version and non-secret environment information', () => {
    render(
      <UiProvider>
        <MemoryRouter>
          <AboutPage environment={environment} />
        </MemoryRouter>
      </UiProvider>,
    );

    expect(screen.getByRole('heading', { name: 'Sobre' })).toBeInTheDocument();
    expect(screen.getByText('0.1.0')).toBeInTheDocument();
    expect(screen.getByText(/Firebase Emulator Suite/)).toBeInTheDocument();
    expect(screen.getByText('shoplist-local')).toBeInTheDocument();
    expect(screen.queryByText('public-api-key')).not.toBeInTheDocument();
  });

  it('keeps the data area connected to the real trash route', () => {
    render(
      <UiProvider>
        <MemoryRouter>
          <DataSettingsPage />
        </MemoryRouter>
      </UiProvider>,
    );

    expect(screen.getByRole('link', { name: 'Abrir lixeira' })).toHaveAttribute(
      'href',
      '/app/trash',
    );
  });
});
