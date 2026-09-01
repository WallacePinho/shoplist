import {
  collection,
  collectionGroup,
  deleteDoc,
  doc,
  getDocFromServer,
  getDocsFromServer,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
  type DocumentData,
  type Firestore,
  type Query,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';

import {
  AccountDeletionBlockedError,
  type AccountDeletionPort,
  type AccountDeletionProgress,
  type DeleteAccountDataCommand,
} from '@/features/profile/services';
import { entityIdSchema, normalizedEmailSchema } from '@/shared/validation';

import {
  appListConverter,
  listDuplicationOperationConverter,
  listMemberConverter,
  type PersistedListDuplicationOperation,
  type PersistedListMember,
} from '../converters';
import { FirestoreListConsistencyError, FirestoreListRepository } from './firestoreListRepository';
import { firestorePaths } from './paths';

const ACCOUNT_DELETION_PAGE_SIZE = 100;
type AccountDeletionLockState = 'preflight' | 'deleting';

export class FirestoreAccountDeletionAuthorizationError extends Error {
  readonly code = 'permission-denied';

  constructor() {
    super('A conta autenticada não pode excluir os dados solicitados.');
    this.name = 'FirestoreAccountDeletionAuthorizationError';
  }
}

function listIdFromMembership(snapshot: QueryDocumentSnapshot<PersistedListMember>): string {
  const listDocument = snapshot.ref.parent.parent;
  if (listDocument === null || listDocument.parent.id !== firestorePaths.lists) {
    throw new FirestoreListConsistencyError('Membership encontrada fora de uma lista válida.');
  }
  return listDocument.id;
}

export class FirestoreAccountDeletionRepository implements AccountDeletionPort {
  private readonly listRepository: FirestoreListRepository;

  constructor(
    private readonly firestore: Firestore,
    private readonly authenticatedUid: string,
  ) {
    entityIdSchema.parse(authenticatedUid);
    this.listRepository = new FirestoreListRepository(firestore, authenticatedUid);
  }

  check(uid: string) {
    this.assertActor(uid);
    return this.listRepository.check(uid);
  }

  async deleteData(
    command: DeleteAccountDataCommand,
    onProgress?: (progress: AccountDeletionProgress) => void,
  ): Promise<void> {
    this.assertActor(command.uid);
    const verifiedEmail =
      command.verifiedEmailNormalized === null
        ? null
        : normalizedEmailSchema.parse(command.verifiedEmailNormalized);
    onProgress?.({ phase: 'checking', deletedDocuments: 0 });
    const lockState = await this.createAccountDeletionPreflight(command.uid);
    const eligibility = await this.check(command.uid);
    if (!eligibility.eligible) {
      if (lockState === 'preflight') await this.releaseAccountDeletionPreflight(command.uid);
      throw new AccountDeletionBlockedError(
        eligibility.blockers.reduce((total, blocker) => total + blocker.count, 0),
      );
    }
    if (lockState === 'preflight') await this.promoteAccountDeletionLock(command.uid);

    let deletedDocuments = await this.deleteMembershipsAndOwnedLists(command.uid, onProgress);
    deletedDocuments += await this.deleteInvitations(
      command.uid,
      verifiedEmail,
      deletedDocuments,
      onProgress,
    );
    deletedDocuments += await this.deletePersonalCollections(
      command.uid,
      deletedDocuments,
      onProgress,
    );
    deletedDocuments += await this.deleteDuplicationLedgers(
      command.uid,
      deletedDocuments,
      onProgress,
    );

    const profileReference = doc(this.firestore, firestorePaths.user(command.uid));
    if ((await getDocFromServer(profileReference)).exists()) {
      await deleteDoc(profileReference);
      deletedDocuments += 1;
    }
    onProgress?.({ phase: 'profile', deletedDocuments });
  }

  private async createAccountDeletionPreflight(uid: string): Promise<AccountDeletionLockState> {
    const lockReference = doc(this.firestore, firestorePaths.accountDeletionLock(uid));
    return runTransaction(this.firestore, async (transaction) => {
      const existing = await transaction.get(lockReference);
      if (existing.exists()) {
        const lock = existing.data();
        if (lock.uid !== uid || !['preflight', 'deleting'].includes(String(lock.state))) {
          throw new FirestoreListConsistencyError(
            'O bloqueio técnico da exclusão de conta está inconsistente.',
          );
        }
        return lock.state as AccountDeletionLockState;
      }
      transaction.set(lockReference, {
        uid,
        state: 'preflight',
        createdAt: serverTimestamp(),
      });
      return 'preflight';
    });
  }

  private async promoteAccountDeletionLock(uid: string): Promise<void> {
    const lockReference = doc(this.firestore, firestorePaths.accountDeletionLock(uid));
    await runTransaction(this.firestore, async (transaction) => {
      const existing = await transaction.get(lockReference);
      if (!existing.exists() || existing.data().uid !== uid) {
        throw new FirestoreListConsistencyError(
          'O preflight da exclusão de conta não foi encontrado.',
        );
      }
      if (existing.data().state === 'deleting') return;
      if (existing.data().state !== 'preflight') {
        throw new FirestoreListConsistencyError(
          'O preflight da exclusão de conta está inconsistente.',
        );
      }
      transaction.update(lockReference, { state: 'deleting' });
    });
  }

  private async releaseAccountDeletionPreflight(uid: string): Promise<void> {
    const lockReference = doc(this.firestore, firestorePaths.accountDeletionLock(uid));
    await runTransaction(this.firestore, async (transaction) => {
      const existing = await transaction.get(lockReference);
      if (!existing.exists() || existing.data().state === 'deleting') return;
      if (existing.data().uid !== uid || existing.data().state !== 'preflight') {
        throw new FirestoreListConsistencyError(
          'O preflight da exclusão de conta está inconsistente.',
        );
      }
      transaction.delete(lockReference);
    });
  }

  private async deleteMembershipsAndOwnedLists(
    uid: string,
    onProgress?: (progress: AccountDeletionProgress) => void,
  ): Promise<number> {
    let deletedDocuments = 0;
    while (true) {
      const page = await getDocsFromServer(
        query(
          collectionGroup(this.firestore, 'members').withConverter(listMemberConverter),
          where('uid', '==', uid),
          limit(ACCOUNT_DELETION_PAGE_SIZE),
        ),
      );
      if (page.empty) return deletedDocuments;

      for (const membership of page.docs) {
        const listId = listIdFromMembership(membership);
        const list = await getDocFromServer(
          doc(this.firestore, firestorePaths.list(listId)).withConverter(appListConverter),
        );
        if (!list.exists()) {
          await deleteDoc(membership.ref);
          deletedDocuments += 1;
          onProgress?.({ phase: 'memberships', deletedDocuments });
          continue;
        }

        if (membership.data().role !== 'owner') {
          if (list.data().ownerUid === uid) {
            throw new FirestoreListConsistencyError(
              'A lista pertence à conta, mas seu membership não está marcado como responsável.',
            );
          }
          await deleteDoc(membership.ref);
          deletedDocuments += 1;
          onProgress?.({ phase: 'memberships', deletedDocuments });
          continue;
        }
        if (list.data().ownerUid !== uid) {
          throw new FirestoreListConsistencyError(
            'Um membership de responsável aponta para uma lista de outra conta.',
          );
        }

        const members = await getDocsFromServer(
          query(collection(this.firestore, firestorePaths.listMembers(listId)), limit(2)),
        );
        if (members.size > 1) throw new AccountDeletionBlockedError(1);
        await this.listRepository.prepareOwnedListForPurge({ actorUid: uid, listId });

        let purgedDocuments = 0;
        await this.listRepository.purgeList({ actorUid: uid, listId }, (progress) => {
          if (progress.completed) purgedDocuments = progress.deletedDocuments;
          onProgress?.({
            phase: 'lists',
            deletedDocuments: deletedDocuments + progress.deletedDocuments,
          });
        });
        deletedDocuments += Math.max(purgedDocuments, 1);
      }
    }
  }

  private async deleteInvitations(
    uid: string,
    verifiedEmail: string | null,
    deletedBefore: number,
    onProgress?: (progress: AccountDeletionProgress) => void,
  ): Promise<number> {
    let deleted = await this.deleteInvitationQuery(
      query(
        collection(this.firestore, firestorePaths.invitations),
        where('invitedBy', '==', uid),
        limit(ACCOUNT_DELETION_PAGE_SIZE),
      ),
      deletedBefore,
      onProgress,
    );
    deleted += await this.deleteInvitationQuery(
      query(
        collection(this.firestore, firestorePaths.invitations),
        where('respondedBy', '==', uid),
        limit(ACCOUNT_DELETION_PAGE_SIZE),
      ),
      deletedBefore + deleted,
      onProgress,
    );
    if (verifiedEmail !== null) {
      deleted += await this.deleteInvitationQuery(
        query(
          collection(this.firestore, firestorePaths.invitations),
          where('type', '==', 'email'),
          where('inviteeEmailNormalized', '==', verifiedEmail),
          limit(ACCOUNT_DELETION_PAGE_SIZE),
        ),
        deletedBefore + deleted,
        onProgress,
      );
    }
    return deleted;
  }

  private async deleteInvitationQuery(
    invitationQuery: Query<DocumentData, DocumentData>,
    deletedBefore: number,
    onProgress?: (progress: AccountDeletionProgress) => void,
  ): Promise<number> {
    let deleted = 0;
    while (true) {
      const page = await getDocsFromServer(invitationQuery);
      if (page.empty) return deleted;
      // Invitation delete rules may inspect the related list. Keeping each
      // delete in its own request stays below Firestore's per-request Rules
      // document-access budget and leaves an exact retry checkpoint.
      for (const invitation of page.docs) {
        await deleteDoc(invitation.ref);
        deleted += 1;
        onProgress?.({ phase: 'invitations', deletedDocuments: deletedBefore + deleted });
      }
    }
  }

  private async deletePersonalCollections(
    uid: string,
    deletedBefore: number,
    onProgress?: (progress: AccountDeletionProgress) => void,
  ): Promise<number> {
    const collectionPaths = [
      firestorePaths.personalCatalog(uid),
      firestorePaths.categories(uid),
      firestorePaths.units(uid),
      firestorePaths.stores(uid),
      firestorePaths.tags(uid),
    ];
    let deleted = 0;
    for (const collectionPath of collectionPaths) {
      while (true) {
        const page = await getDocsFromServer(
          query(collection(this.firestore, collectionPath), limit(ACCOUNT_DELETION_PAGE_SIZE)),
        );
        if (page.empty) break;

        const tombstoneBatch = writeBatch(this.firestore);
        for (const entry of page.docs) {
          tombstoneBatch.update(entry.ref, {
            archived: true,
            deletedAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        await tombstoneBatch.commit();

        const deletionBatch = writeBatch(this.firestore);
        for (const entry of page.docs) deletionBatch.delete(entry.ref);
        await deletionBatch.commit();
        deleted += page.size;
        onProgress?.({ phase: 'personal_data', deletedDocuments: deletedBefore + deleted });
      }
    }
    return deleted;
  }

  private async deleteDuplicationLedgers(
    uid: string,
    deletedBefore: number,
    onProgress?: (progress: AccountDeletionProgress) => void,
  ): Promise<number> {
    let deleted = 0;
    while (true) {
      const page = await getDocsFromServer(
        query(
          collection(this.firestore, firestorePaths.listDuplications(uid)).withConverter(
            listDuplicationOperationConverter,
          ),
          // This constraint mirrors the ownership predicate in the list Rule;
          // a path scoped to the user alone is not enough for a secure query.
          where('ownerUid', '==', uid),
          limit(ACCOUNT_DELETION_PAGE_SIZE),
        ),
      );
      if (page.empty) return deleted;
      for (const operation of page.docs) {
        deleted += await this.deleteDuplicationCheckpoint(
          uid,
          operation.data(),
          deletedBefore + deleted,
          onProgress,
        );
        onProgress?.({ phase: 'personal_data', deletedDocuments: deletedBefore + deleted });
      }
    }
  }

  private async deleteDuplicationCheckpoint(
    uid: string,
    operation: PersistedListDuplicationOperation,
    deletedBefore: number,
    onProgress?: (progress: AccountDeletionProgress) => void,
  ): Promise<number> {
    if (
      operation.ownerUid !== uid ||
      operation.id !== operation.targetListId ||
      operation.targetListId.length === 0
    ) {
      throw new FirestoreListConsistencyError(
        'Um checkpoint de duplicação não pertence à conta em exclusão.',
      );
    }

    const targetReference = doc(
      this.firestore,
      firestorePaths.list(operation.targetListId),
    ).withConverter(appListConverter);
    const target = await getDocFromServer(targetReference);
    if (!target.exists()) {
      // The Rule requires the target to be absent. A single-document delete is
      // deliberate because every ledger delete consumes that existence check.
      await deleteDoc(doc(this.firestore, firestorePaths.listDuplications(uid), operation.id));
      return 1;
    }

    const list = target.data();
    if (
      list.ownerUid !== uid ||
      (list.duplicationOperationId !== undefined && list.duplicationOperationId !== operation.id)
    ) {
      throw new FirestoreListConsistencyError(
        'O destino de um checkpoint de duplicação possui outra identidade.',
      );
    }

    const ownerReference = doc(
      this.firestore,
      firestorePaths.listMembers(operation.targetListId),
      uid,
    ).withConverter(listMemberConverter);
    const owner = await getDocFromServer(ownerReference);
    if (!owner.exists()) {
      if (
        operation.state !== 'initializing' ||
        list.duplicationOperationId !== operation.id ||
        list.duplicationState !== 'copying'
      ) {
        throw new FirestoreListConsistencyError(
          'Uma duplicação sem membership do responsável não pode ser recuperada.',
        );
      }
      // The duplication protocol intentionally permits this exact recovery
      // while its ledger is still `initializing`.
      await setDoc(ownerReference, {
        uid,
        role: 'owner',
        joinedAt: serverTimestamp(),
        invitedBy: null,
        invitationId: null,
        displayNameSnapshot: null,
        photoURLSnapshot: null,
      });
    } else if (owner.data().role !== 'owner') {
      throw new FirestoreListConsistencyError(
        'O membership recuperado da duplicação não pertence ao responsável.',
      );
    }

    await this.listRepository.prepareOwnedListForPurge({
      actorUid: uid,
      listId: operation.targetListId,
    });
    let purgedDocuments = 0;
    await this.listRepository.purgeList(
      { actorUid: uid, listId: operation.targetListId },
      (progress) => {
        if (progress.completed) purgedDocuments = progress.deletedDocuments;
        onProgress?.({
          phase: 'lists',
          deletedDocuments: deletedBefore + progress.deletedDocuments,
        });
      },
    );
    return Math.max(purgedDocuments, 1);
  }

  private assertActor(uid: string): void {
    if (entityIdSchema.parse(uid) !== this.authenticatedUid) {
      throw new FirestoreAccountDeletionAuthorizationError();
    }
  }
}
