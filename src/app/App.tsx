import { AppErrorBoundary } from './errors';
import { ApplicationProviders } from './providers';
import { AppRouter } from './router';

export function App() {
  return (
    <AppErrorBoundary>
      <ApplicationProviders>
        <AppRouter />
      </ApplicationProviders>
    </AppErrorBoundary>
  );
}
