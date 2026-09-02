import { Button } from '@chakra-ui/react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';

import { UiProvider } from '@/app/providers';

import { EmptyState, ErrorState, LoadingState, PageHeader } from '.';

function renderWithUi(node: ReactNode) {
  return render(<UiProvider>{node}</UiProvider>);
}

describe('shared UI states', () => {
  it('renders a page heading and its supporting copy', () => {
    renderWithUi(
      <PageHeader
        description="Organize tudo o que você precisa."
        eyebrow="Listas"
        title="Minhas listas"
      />,
    );

    expect(screen.getByRole('heading', { name: 'Minhas listas' })).toBeInTheDocument();
    expect(screen.getByText('Organize tudo o que você precisa.')).toBeInTheDocument();
  });

  it('stacks page copy and actions instead of compressing them on mobile', () => {
    renderWithUi(
      <PageHeader
        actions={<Button>Nova lista</Button>}
        description="Organize compras, desejos, presentes e tudo o que importa."
        title="Minhas listas"
      />,
    );

    expect(getComputedStyle(screen.getByRole('banner')).flexDirection).toBe('column');
    expect(screen.getByRole('button', { name: 'Nova lista' })).toBeVisible();
  });

  it('keeps the primary action available in an empty state', () => {
    renderWithUi(
      <EmptyState
        action={<Button>Nova lista</Button>}
        description="Crie uma para começar."
        title="Você ainda não tem nenhuma lista."
      />,
    );

    expect(screen.getByText('Você ainda não tem nenhuma lista.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Nova lista' })).toBeEnabled();
  });

  it('announces loading without exposing an empty screen', () => {
    renderWithUi(<LoadingState label="Carregando listas" rows={3} />);

    expect(screen.getByRole('status', { name: 'Carregando listas' })).toHaveAttribute(
      'aria-busy',
      'true',
    );
  });

  it('offers structural skeletons for card grids and detail forms', () => {
    const { rerender } = renderWithUi(
      <LoadingState label="Carregando catálogo" rows={3} variant="cards" />,
    );

    expect(screen.getByRole('status', { name: 'Carregando catálogo' })).toHaveAttribute(
      'data-loading-variant',
      'cards',
    );

    rerender(
      <UiProvider>
        <LoadingState label="Carregando formulário" rows={2} variant="detail" />
      </UiProvider>,
    );
    expect(screen.getByRole('status', { name: 'Carregando formulário' })).toHaveAttribute(
      'data-loading-variant',
      'detail',
    );
  });

  it('offers a retry action for recoverable errors', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    renderWithUi(<ErrorState onRetry={onRetry} />);

    await user.click(screen.getByRole('button', { name: 'Tentar novamente' }));

    expect(onRetry).toHaveBeenCalledOnce();
    expect(screen.getByRole('alert')).toHaveTextContent('Algo deu errado');
  });
});
