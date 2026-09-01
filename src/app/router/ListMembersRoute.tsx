import { useNavigate, useParams } from 'react-router-dom';

import { useList } from '@/features/lists/ui/useListRepository';
import { MembersPage } from '@/features/sharing/ui/MembersPage';
import { ErrorState, LoadingState } from '@/shared/components';

/** Resolves list membership before exposing role-sensitive member actions. */
export function ListMembersRoute() {
  const { listId = '' } = useParams();
  const navigate = useNavigate();
  const list = useList(listId);

  if (list.loading) return <LoadingState label="Carregando lista" rows={4} variant="detail" />;
  if (list.error !== null || list.value === null) {
    return <ErrorState onRetry={list.retry} title="Não foi possível abrir os membros" />;
  }

  return (
    <MembersPage
      currentUserRole={list.value.currentUserRole}
      listId={list.value.id}
      listName={list.value.name}
      onLeftList={() => void navigate('/app/lists', { replace: true })}
    />
  );
}
