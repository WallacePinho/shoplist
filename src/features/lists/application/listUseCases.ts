import type { AppList, Category, ListStatus, ListTemplate } from '@/shared/types';
import {
  categoryInputSchema,
  createListInputSchema,
  updateListInputSchema,
  type CreateListInput,
  type UpdateListInput,
} from '@/shared/validation';
import { entityIdSchema, nameSchema } from '@/shared/validation/primitives';

import {
  assertListStatusTransition,
  getListTypeCapabilities,
  isSortModeAvailable,
} from '../domain';
import type {
  DuplicateListCommand,
  CategoryReferenceMigrationProgress,
  CreateListCommand,
  ListMutationCommand,
  ListRepository,
  PurgeProgress,
} from './listRepository';

export class UnsupportedListSortModeError extends Error {
  constructor() {
    super('A ordenação escolhida não está disponível para este tipo de lista.');
    this.name = 'UnsupportedListSortModeError';
  }
}

export class TemplateListTypeMismatchError extends Error {
  constructor() {
    super('O tipo escolhido não corresponde à configuração deste template.');
    this.name = 'TemplateListTypeMismatchError';
  }
}

export class ActivePurchaseSessionListError extends Error {
  constructor() {
    super('Finalize ou cancele a compra em andamento antes de alterar o ciclo de vida da lista.');
    this.name = 'ActivePurchaseSessionListError';
  }
}

function assertNoActivePurchaseSession(list: AppList): void {
  if (list.activePurchaseSessionId != null) throw new ActivePurchaseSessionListError();
}

function parseActorUid(actorUid: string): string {
  return entityIdSchema.parse(actorUid);
}

function prepareCreateListCommand(actorUid: string, input: CreateListInput): CreateListCommand {
  const parsedActorUid = parseActorUid(actorUid);
  const values = createListInputSchema.parse(input);
  const capabilities = getListTypeCapabilities(values.type);
  const sortMode = values.sortMode ?? capabilities.defaultSortMode;

  if (!isSortModeAvailable(values.type, sortMode)) {
    throw new UnsupportedListSortModeError();
  }

  return {
    ...values,
    actorUid: parsedActorUid,
    sortMode,
    completedItemsBehavior:
      values.completedItemsBehavior ?? capabilities.defaultCompletedItemsBehavior,
  };
}

export async function createList(
  repository: ListRepository,
  actorUid: string,
  input: CreateListInput,
): Promise<AppList> {
  return repository.createList(prepareCreateListCommand(actorUid, input));
}

export async function createListFromTemplate(
  repository: ListRepository,
  actorUid: string,
  template: Pick<ListTemplate, 'id' | 'listType'>,
  input: CreateListInput,
): Promise<AppList> {
  const command = prepareCreateListCommand(actorUid, input);
  if (command.type !== template.listType) throw new TemplateListTypeMismatchError();
  return repository.createListFromTemplate({
    ...command,
    templateId: entityIdSchema.parse(template.id),
  });
}

export async function updateList(
  repository: ListRepository,
  actorUid: string,
  currentList: AppList,
  input: UpdateListInput,
): Promise<void> {
  assertNoActivePurchaseSession(currentList);
  const parsedActorUid = parseActorUid(actorUid);
  const changes = updateListInputSchema.parse(input);

  if (changes.sortMode !== undefined && !isSortModeAvailable(currentList.type, changes.sortMode)) {
    throw new UnsupportedListSortModeError();
  }

  await repository.updateList({ listId: currentList.id, actorUid: parsedActorUid, changes });
}

export async function changeListStatus(
  repository: ListRepository,
  actorUid: string,
  currentList: AppList,
  status: ListStatus,
): Promise<void> {
  assertNoActivePurchaseSession(currentList);
  assertListStatusTransition(currentList, status);
  await repository.changeListStatus({
    listId: currentList.id,
    actorUid: parseActorUid(actorUid),
    status,
  });
}

function createMutationCommand(actorUid: string, listId: string): ListMutationCommand {
  return {
    actorUid: parseActorUid(actorUid),
    listId: entityIdSchema.parse(listId),
  };
}

export function softDeleteList(
  repository: ListRepository,
  actorUid: string,
  currentList: AppList,
): Promise<void> {
  assertNoActivePurchaseSession(currentList);
  return repository.softDeleteList(createMutationCommand(actorUid, currentList.id));
}

export function restoreList(
  repository: ListRepository,
  actorUid: string,
  listId: string,
): Promise<void> {
  return repository.restoreList(createMutationCommand(actorUid, listId));
}

export function purgeList(
  repository: ListRepository,
  actorUid: string,
  listId: string,
  onProgress?: (progress: PurgeProgress) => void,
): Promise<void> {
  return repository.purgeList(createMutationCommand(actorUid, listId), onProgress);
}

export async function createListCategory(
  repository: ListRepository,
  actorUid: string,
  name: string,
): Promise<Category> {
  const parsed = categoryInputSchema.parse({ kind: 'list', name });
  return repository.createListCategory({
    actorUid: parseActorUid(actorUid),
    name: parsed.name,
  });
}

export async function updateListCategory(
  repository: ListRepository,
  actorUid: string,
  categoryId: string,
  input: { readonly name: string; readonly archived?: boolean; readonly sortOrder?: number },
): Promise<void> {
  const name = nameSchema.parse(input.name);
  await repository.updateListCategory({
    actorUid: parseActorUid(actorUid),
    categoryId: entityIdSchema.parse(categoryId),
    name,
    archived: input.archived,
    sortOrder: input.sortOrder,
  });
}

export async function reorderListCategories(
  repository: ListRepository,
  actorUid: string,
  orderedCategoryIds: readonly string[],
): Promise<void> {
  const uniqueIds = [...new Set(orderedCategoryIds.map((id) => entityIdSchema.parse(id)))];
  if (uniqueIds.length !== orderedCategoryIds.length) {
    throw new Error('A ordem das categorias contém identificadores repetidos.');
  }
  await repository.reorderListCategories({
    actorUid: parseActorUid(actorUid),
    orderedCategoryIds: uniqueIds,
  });
}

export async function removePersonalCategory(
  repository: ListRepository,
  actorUid: string,
  categoryId: string,
  replacementCategoryId: string | null,
  onProgress?: (progress: CategoryReferenceMigrationProgress) => void,
): Promise<void> {
  const sourceId = entityIdSchema.parse(categoryId);
  const replacementId =
    replacementCategoryId === null ? null : entityIdSchema.parse(replacementCategoryId);
  if (sourceId === replacementId) {
    throw new Error('A categoria de destino deve ser diferente da categoria removida.');
  }
  await repository.removePersonalCategory(
    {
      actorUid: parseActorUid(actorUid),
      categoryId: sourceId,
      replacementCategoryId: replacementId,
    },
    onProgress,
  );
}

export async function duplicateList(
  repository: ListRepository,
  command: DuplicateListCommand,
): Promise<AppList> {
  const selectedItemIds = [
    ...new Set(command.selectedItemIds.map((id) => entityIdSchema.parse(id))),
  ];

  return repository.duplicateList({
    actorUid: parseActorUid(command.actorUid),
    operationId: entityIdSchema.parse(command.operationId),
    sourceListId: entityIdSchema.parse(command.sourceListId),
    newName: nameSchema.parse(command.newName),
    selectedItemIds,
    copyMembers: command.copyMembers,
  });
}
