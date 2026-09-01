import {
  History,
  LibraryBig,
  ListChecks,
  Plus,
  Search,
  Settings,
  Trash2,
  UserPlus,
  UserRound,
  UsersRound,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

export type AppNavigationItem = {
  label: string;
  shortLabel?: string;
  to: string;
  icon: LucideIcon;
  match?: 'path' | 'shared-lists';
  emphasized?: boolean;
};

export const desktopNavigation: readonly AppNavigationItem[] = [
  {
    label: 'Minhas listas',
    to: '/app/lists',
    icon: ListChecks,
    match: 'path',
  },
  {
    label: 'Compartilhadas',
    to: '/app/lists?scope=shared',
    icon: UsersRound,
    match: 'shared-lists',
  },
  { label: 'Catálogo', to: '/app/catalog', icon: LibraryBig },
  { label: 'Buscar', to: '/app/search', icon: Search },
  { label: 'Histórico', to: '/app/history', icon: History },
  { label: 'Lixeira', to: '/app/trash', icon: Trash2 },
  { label: 'Convites', to: '/app/invitations', icon: UserPlus },
  { label: 'Configurações', to: '/app/settings', icon: Settings },
];

export const mobileNavigation: readonly AppNavigationItem[] = [
  {
    label: 'Listas',
    to: '/app/lists',
    icon: ListChecks,
    match: 'path',
  },
  {
    label: 'Catálogo',
    shortLabel: 'Catálogo',
    to: '/app/catalog',
    icon: LibraryBig,
  },
  {
    label: 'Criar nova lista',
    shortLabel: 'Nova',
    to: '/app/lists/new',
    icon: Plus,
    emphasized: true,
  },
  { label: 'Buscar', to: '/app/search', icon: Search },
  {
    label: 'Perfil e configurações',
    shortLabel: 'Perfil',
    to: '/app/settings',
    icon: UserRound,
  },
];
