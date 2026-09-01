import { describe, expect, it } from 'vitest';

import { LIST_PERMISSIONS, hasListPermission } from './listPermissions';

describe('list role permissions', () => {
  it('grants every declared permission to the owner', () => {
    for (const permission of LIST_PERMISSIONS) {
      expect(hasListPermission('owner', permission)).toBe(true);
    }
  });

  it('allows editors to work on items but not administer the list', () => {
    expect(hasListPermission('editor', 'item:create')).toBe(true);
    expect(hasListPermission('editor', 'item:complete')).toBe(true);
    expect(hasListPermission('editor', 'purchase:participate')).toBe(true);
    expect(hasListPermission('editor', 'list:delete')).toBe(false);
    expect(hasListPermission('editor', 'members:manage')).toBe(false);
    expect(hasListPermission('editor', 'purchase:complete')).toBe(false);
  });

  it('keeps viewers read-only', () => {
    expect(hasListPermission('viewer', 'list:read')).toBe(true);
    expect(hasListPermission('viewer', 'item:update')).toBe(false);
  });
});
