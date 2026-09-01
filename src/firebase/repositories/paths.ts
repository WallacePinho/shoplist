function assertPathSegment(value: string, label: string): string {
  const segment = value.trim();
  if (segment.length === 0 || segment.length > 1_500 || segment.includes('/')) {
    throw new Error(`${label} não é um identificador Firestore válido.`);
  }
  return segment;
}

export const firestorePaths = Object.freeze({
  users: 'users',
  globalCatalog: 'globalCatalog',
  globalCategories: 'globalCategories',
  globalTemplates: 'globalTemplates',
  lists: 'lists',
  invitations: 'invitations',
  accountDeletionLocks: 'accountDeletionLocks',

  accountDeletionLock(uid: string): string {
    return `accountDeletionLocks/${assertPathSegment(uid, 'uid')}`;
  },

  user(uid: string): string {
    return `users/${assertPathSegment(uid, 'uid')}`;
  },
  personalCatalog(uid: string): string {
    return `${this.user(uid)}/personalCatalog`;
  },
  categories(uid: string): string {
    return `${this.user(uid)}/categories`;
  },
  units(uid: string): string {
    return `${this.user(uid)}/units`;
  },
  stores(uid: string): string {
    return `${this.user(uid)}/stores`;
  },
  tags(uid: string): string {
    return `${this.user(uid)}/tags`;
  },
  listDuplications(uid: string): string {
    return `${this.user(uid)}/listDuplications`;
  },
  list(listId: string): string {
    return `lists/${assertPathSegment(listId, 'listId')}`;
  },
  listMembers(listId: string): string {
    return `${this.list(listId)}/members`;
  },
  listItems(listId: string): string {
    return `${this.list(listId)}/items`;
  },
  purchaseSessions(listId: string): string {
    return `${this.list(listId)}/purchaseSessions`;
  },
  purchaseSession(listId: string, sessionId: string): string {
    return `${this.purchaseSessions(listId)}/${assertPathSegment(sessionId, 'sessionId')}`;
  },
  purchaseSessionRecords(listId: string, sessionId: string): string {
    return `${this.purchaseSession(listId, sessionId)}/records`;
  },
  activity(listId: string): string {
    return `${this.list(listId)}/activity`;
  },
  priceRecords(listId: string): string {
    return `${this.list(listId)}/priceRecords`;
  },
  invitation(invitationId: string): string {
    return `invitations/${assertPathSegment(invitationId, 'invitationId')}`;
  },
});
