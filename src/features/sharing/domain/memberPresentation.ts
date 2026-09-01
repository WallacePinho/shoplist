import type { ListActivity, ListMember } from '@/shared/types';

export function memberDisplayName(member: ListMember): string {
  const snapshot = member.displayNameSnapshot?.trim();
  return snapshot === undefined || snapshot.length === 0 ? 'Pessoa convidada' : snapshot;
}

export function initialsForName(name: string): string {
  const parts = name.trim().split(/\s+/u).filter(Boolean);
  if (parts.length === 0) return '?';
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts.at(-1)?.[0] ?? '') : '';
  return `${first}${last}`.toLocaleUpperCase('pt-BR');
}

export const ROLE_LABELS = Object.freeze({
  owner: 'Owner',
  editor: 'Pode editar',
  viewer: 'Somente visualizar',
} as const);

function actorName(activity: ListActivity): string {
  return activity.actorNameSnapshot?.trim() || 'Alguém';
}

function itemName(activity: ListActivity): string {
  return activity.itemNameSnapshot?.trim() || 'um item';
}

function affectedMemberName(activity: ListActivity): string {
  return activity.memberNameSnapshot?.trim() || 'uma pessoa';
}

export function describeActivity(activity: ListActivity): string {
  const actor = actorName(activity);
  switch (activity.type) {
    case 'item_added':
      return `${actor} adicionou ${itemName(activity)}`;
    case 'item_updated':
      return `${actor} alterou ${itemName(activity)}`;
    case 'item_completed':
      return `${actor} marcou ${itemName(activity)} como concluído`;
    case 'item_reopened':
      return `${actor} reabriu ${itemName(activity)}`;
    case 'item_deleted':
      return `${actor} removeu ${itemName(activity)}`;
    case 'item_restored':
      return `${actor} restaurou ${itemName(activity)}`;
    case 'member_added':
      return `${affectedMemberName(activity)} entrou na lista`;
    case 'member_removed':
      return activity.actorUid === activity.memberUid
        ? `${actor} saiu da lista`
        : `${actor} removeu ${affectedMemberName(activity)}`;
    case 'purchase_started':
      return `${actor} iniciou uma compra`;
    case 'purchase_completed':
      return `${actor} finalizou uma compra`;
  }
}
