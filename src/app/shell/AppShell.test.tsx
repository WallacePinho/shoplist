import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { UiProvider } from '../providers';
import { AppShell } from './AppShell';

function renderShell(initialEntry = '/app/lists') {
  return render(
    <UiProvider>
      <MemoryRouter initialEntries={[initialEntry]}>
        <AppShell>
          <h1>Conteúdo da rota</h1>
        </AppShell>
      </MemoryRouter>
    </UiProvider>,
  );
}

describe('AppShell', () => {
  it('renders route content and accessible navigation landmarks', () => {
    renderShell();

    expect(screen.getByRole('main')).toContainElement(
      screen.getByRole('heading', { name: 'Conteúdo da rota' }),
    );
    expect(screen.getByRole('navigation', { name: 'Navegação principal' })).toBeInTheDocument();
    expect(
      screen.getByRole('navigation', { name: 'Seções do aplicativo', hidden: true }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Pular para o conteúdo' })).toHaveAttribute(
      'href',
      '#main-content',
    );
  });

  it('distinguishes the shared-list filter from personal lists', () => {
    renderShell('/app/lists?scope=shared');

    expect(screen.getByRole('link', { name: 'Compartilhadas', hidden: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    expect(screen.getByRole('link', { name: 'Minhas listas', hidden: true })).not.toHaveAttribute(
      'aria-current',
    );
  });
});
