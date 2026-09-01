import { render, screen } from '@testing-library/react';

import { UiProvider } from '@/app/providers';

import { ActivityFeedSection } from './ActivityFeedSection';

vi.mock('@/features/sharing/ui/ActivityFeed', () => ({
  ActivityFeed: ({ listId }: { readonly listId: string }) => (
    <div data-testid="activity-feed">{listId}</div>
  ),
}));

function renderSection(enabled: boolean) {
  return render(
    <UiProvider>
      <ActivityFeedSection enabled={enabled} listId="list-a" />
    </UiProvider>,
  );
}

describe('ActivityFeedSection', () => {
  it('does not mount activity when its feature flag is disabled', () => {
    renderSection(false);

    expect(screen.queryByRole('heading', { name: 'Atividade recente' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('activity-feed')).not.toBeInTheDocument();
  });

  it('renders activity for the current list when its feature flag is enabled', () => {
    renderSection(true);

    expect(screen.getByRole('heading', { name: 'Atividade recente' })).toBeInTheDocument();
    expect(screen.getByTestId('activity-feed')).toHaveTextContent('list-a');
  });
});
