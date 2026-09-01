import { Search } from 'lucide-react';

import { EmptyState, PageHeader } from '@/shared/components';

export function NotFoundPage() {
  return (
    <>
      <PageHeader
        description="O endereço pode ter mudado ou você pode não ter acesso a ele."
        title="Não encontramos essa página"
      />
      <EmptyState
        description="Volte às suas listas para continuar."
        icon={Search}
        title="Página não encontrada"
      />
    </>
  );
}
