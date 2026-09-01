import type { ListRole } from '../../../shared/types';

export const LIST_PERMISSIONS = [
  'list:read',
  'list:update',
  'list:archive',
  'list:delete',
  'item:create',
  'item:update',
  'item:complete',
  'item:delete',
  'purchase:participate',
  'purchase:start',
  'purchase:complete',
  'sharing:manage',
  'members:manage',
] as const;

export type ListPermission = (typeof LIST_PERMISSIONS)[number];

const viewerPermissions = Object.freeze<readonly ListPermission[]>(['list:read']);

const editorPermissions = Object.freeze<readonly ListPermission[]>([
  'list:read',
  'item:create',
  'item:update',
  'item:complete',
  'item:delete',
  'purchase:participate',
]);

const ownerPermissions = Object.freeze<readonly ListPermission[]>([...LIST_PERMISSIONS]);

/** UI convenience only; Firestore Security Rules must enforce the same policy. */
export const permissionsByListRole = Object.freeze({
  owner: ownerPermissions,
  editor: editorPermissions,
  viewer: viewerPermissions,
} satisfies Record<ListRole, readonly ListPermission[]>);

export function hasListPermission(role: ListRole, permission: ListPermission): boolean {
  return permissionsByListRole[role].includes(permission);
}
