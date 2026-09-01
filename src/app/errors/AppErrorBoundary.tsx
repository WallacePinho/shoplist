import { Box, Button } from '@chakra-ui/react';
import { Component, type ErrorInfo, type ReactNode } from 'react';

import { EnvironmentConfigurationError } from '@/app/config/env';
import { ErrorState } from '@/shared/components';

type AppErrorBoundaryProps = {
  children: ReactNode;
};

type AppErrorBoundaryState = {
  failed: boolean;
  error: Error | null;
};

export class AppErrorBoundary extends Component<AppErrorBoundaryProps, AppErrorBoundaryState> {
  public state: AppErrorBoundaryState = { failed: false, error: null };

  public static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return { failed: true, error };
  }

  public componentDidCatch(error: Error, info: ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error('Unhandled application error', error, info.componentStack);
    }
  }

  public render(): ReactNode {
    if (!this.state.failed) return this.props.children;

    const configurationError = this.state.error instanceof EnvironmentConfigurationError;

    return (
      <Box maxW="xl" mx="auto" px="4" py={{ base: '12', md: '20' }}>
        <ErrorState
          description={
            configurationError
              ? this.state.error?.message
              : 'O aplicativo encontrou um erro inesperado. Seus dados salvos não foram apagados.'
          }
          title={
            configurationError
              ? 'Configure o Firebase para iniciar'
              : 'Não conseguimos abrir esta tela'
          }
        />
        <Button
          colorPalette="teal"
          display="flex"
          mt="4"
          mx="auto"
          onClick={() => window.location.reload()}
        >
          Recarregar aplicativo
        </Button>
      </Box>
    );
  }
}
