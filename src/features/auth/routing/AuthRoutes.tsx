import type { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';

import { AuthRouteError, AuthRouteLoading } from '../components';
import { useAuth } from '../context';
import { getSafeAuthReturnPath } from './authNavigation';

export interface AuthRouteProps {
  children?: ReactNode;
}

function routeContent(children: ReactNode | undefined): ReactNode {
  return children ?? <Outlet />;
}

export function ProtectedRoute({ children }: AuthRouteProps) {
  const auth = useAuth();
  const location = useLocation();

  if (auth.status === 'loading') {
    return <AuthRouteLoading />;
  }

  if (auth.status === 'error') {
    return <AuthRouteError error={auth.error} />;
  }

  if (auth.status === 'unauthenticated') {
    return <Navigate replace state={{ from: location }} to="/auth/login" />;
  }

  return routeContent(children);
}

export function PublicOnlyRoute({ children }: AuthRouteProps) {
  const auth = useAuth();
  const location = useLocation();

  if (auth.status === 'loading') {
    return <AuthRouteLoading />;
  }

  if (auth.status === 'error') {
    return <AuthRouteError error={auth.error} />;
  }

  if (auth.status === 'authenticated') {
    return <Navigate replace to={getSafeAuthReturnPath(location.state)} />;
  }

  return routeContent(children);
}
