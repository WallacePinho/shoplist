import { lazy, Suspense, type ReactElement } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useNavigate } from 'react-router-dom';

import { AppShell } from '@/app/shell';
import { ProtectedRoute, PublicOnlyRoute } from '@/features/auth/routing/AuthRoutes';
import { useAccountDeletionEligibility } from '@/features/profile/services/AccountDeletionEligibilityContext';
import { LoadingState, type LoadingStateVariant } from '@/shared/components';

import { NotFoundPage } from './FoundationPage';

const ForgotPasswordPage = lazy(() =>
  import('@/features/auth/pages/ForgotPasswordPage').then((module) => ({
    default: module.ForgotPasswordPage,
  })),
);
const LoginPage = lazy(() =>
  import('@/features/auth/pages/LoginPage').then((module) => ({ default: module.LoginPage })),
);
const RegisterPage = lazy(() =>
  import('@/features/auth/pages/RegisterPage').then((module) => ({
    default: module.RegisterPage,
  })),
);
const CatalogPage = lazy(() =>
  import('@/features/catalog/ui/CatalogPage').then((module) => ({ default: module.CatalogPage })),
);
const HistoryPage = lazy(() =>
  import('@/features/history/ui/HistoryPage').then((module) => ({ default: module.HistoryPage })),
);
const CreateListPage = lazy(() =>
  import('@/features/lists/ui/ListForm').then((module) => ({ default: module.CreateListPage })),
);
const ListCategoryManager = lazy(() =>
  import('@/features/lists/ui/ListCategoryManager').then((module) => ({
    default: module.ListCategoryManager,
  })),
);
const ListsPage = lazy(() =>
  import('@/features/lists/ui/ListsPage').then((module) => ({ default: module.ListsPage })),
);
const ListDetailsRoute = lazy(() =>
  import('./ListDetailsRoute').then((module) => ({ default: module.ListDetailsRoute })),
);
const ListMembersRoute = lazy(() =>
  import('./ListMembersRoute').then((module) => ({ default: module.ListMembersRoute })),
);
const AppearancePage = lazy(() =>
  import('@/features/profile/pages/AppearancePage').then((module) => ({
    default: module.AppearancePage,
  })),
);
const ListPreferencesPage = lazy(() =>
  import('@/features/profile/pages/ListPreferencesPage').then((module) => ({
    default: module.ListPreferencesPage,
  })),
);
const ProfilePage = lazy(() =>
  import('@/features/profile/pages/ProfilePage').then((module) => ({
    default: module.ProfilePage,
  })),
);
const SearchPage = lazy(() =>
  import('@/features/search/ui/SearchPage').then((module) => ({ default: module.SearchPage })),
);
const InvitationLinkPage = lazy(() =>
  import('@/features/sharing/ui/InvitationLinkPage').then((module) => ({
    default: module.InvitationLinkPage,
  })),
);
const PendingInvitationsPage = lazy(() =>
  import('@/features/sharing/ui/PendingInvitationsPage').then((module) => ({
    default: module.PendingInvitationsPage,
  })),
);
const SyncSettingsPage = lazy(() =>
  import('@/features/sync/ui/SyncSettingsPage').then((module) => ({
    default: module.SyncSettingsPage,
  })),
);
const TrashPage = lazy(() =>
  import('@/features/trash/ui/TrashPage').then((module) => ({ default: module.TrashPage })),
);
const AboutPage = lazy(() =>
  import('./SettingsPages').then((module) => ({ default: module.AboutPage })),
);
const CatalogSettingsPage = lazy(() =>
  import('./SettingsPages').then((module) => ({ default: module.CatalogSettingsPage })),
);
const DataSettingsPage = lazy(() =>
  import('./SettingsPages').then((module) => ({ default: module.DataSettingsPage })),
);
const StoresSettingsPage = lazy(() =>
  import('./SettingsPages').then((module) => ({ default: module.StoresSettingsPage })),
);

function routeElement(element: ReactElement, variant: LoadingStateVariant = 'detail') {
  return (
    <Suspense fallback={<LoadingState label="Carregando página" rows={4} variant={variant} />}>
      {element}
    </Suspense>
  );
}

function ProfileRoute() {
  const accountDeletionEligibility = useAccountDeletionEligibility();
  return <ProfilePage accountDeletionEligibility={accountDeletionEligibility} />;
}

function PendingInvitationsRoute() {
  const navigate = useNavigate();
  return <PendingInvitationsPage onAccepted={(listId) => void navigate(`/app/lists/${listId}`)} />;
}

function InvitationLinkRoute() {
  const navigate = useNavigate();
  return (
    <InvitationLinkPage
      onAccepted={(listId) => void navigate(`/app/lists/${listId}`, { replace: true })}
      onCancelled={() => void navigate('/app/lists', { replace: true })}
    />
  );
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route index element={<Navigate replace to="/auth/login" />} />
        <Route element={<PublicOnlyRoute />} path="auth">
          <Route path="login" element={routeElement(<LoginPage />)} />
          <Route path="register" element={routeElement(<RegisterPage />)} />
          <Route path="forgot-password" element={routeElement(<ForgotPasswordPage />)} />
          <Route index element={<Navigate replace to="login" />} />
        </Route>
        <Route element={<ProtectedRoute />}>
          <Route path="app" element={<AppShell />}>
            <Route index element={<Navigate replace to="lists" />} />
            <Route path="lists" element={routeElement(<ListsPage />, 'cards')} />
            <Route path="lists/new" element={routeElement(<CreateListPage />)} />
            <Route path="lists/:listId" element={routeElement(<ListDetailsRoute />)} />
            <Route path="lists/:listId/members" element={routeElement(<ListMembersRoute />)} />
            <Route path="catalog" element={routeElement(<CatalogPage />, 'cards')} />
            <Route path="invitations" element={routeElement(<PendingInvitationsRoute />)} />
            <Route path="search" element={routeElement(<SearchPage />)} />
            <Route path="history" element={routeElement(<HistoryPage />)} />
            <Route path="trash" element={routeElement(<TrashPage />)} />
            <Route path="settings" element={routeElement(<ProfileRoute />)} />
            <Route path="settings/appearance" element={routeElement(<AppearancePage />)} />
            <Route path="settings/lists" element={routeElement(<ListPreferencesPage />)} />
            <Route
              path="settings/list-categories"
              element={routeElement(<ListCategoryManager />)}
            />
            <Route path="settings/catalog" element={routeElement(<CatalogSettingsPage />)} />
            <Route path="settings/stores" element={routeElement(<StoresSettingsPage />)} />
            <Route path="settings/data" element={routeElement(<DataSettingsPage />)} />
            <Route path="settings/sync" element={routeElement(<SyncSettingsPage />)} />
            <Route path="settings/about" element={routeElement(<AboutPage />)} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>
        <Route path="invite/:token" element={<ProtectedRoute />}>
          <Route index element={routeElement(<InvitationLinkRoute />)} />
        </Route>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </BrowserRouter>
  );
}
