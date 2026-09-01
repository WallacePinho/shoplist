# Segurança

Este documento registra a fronteira de confiança do aplicativo. As regras do
Firestore, e não a interface, são a autoridade final para acesso aos dados.

## Princípios

- Todo acesso exige `request.auth != null`, exceto o que o Firebase
  Authentication precisa fazer fora do Firestore.
- Dados pessoais ficam abaixo de `users/{uid}` e só podem ser lidos e alterados
  pelo próprio usuário.
- O catálogo global e as categorias globais são somente leitura para usuários
  autenticados. A escrita é feita exclusivamente pelo seed com credenciais
  administrativas ou contra o Emulator.
- O acesso e o papel autoritativos de uma lista ficam em
  `lists/{listId}/members/{uid}`. A descoberta usa uma collection-group query
  de memberships limitada por `uid == request.auth.uid`; em seguida, cada lista
  é lida diretamente. Não existe um array paralelo capaz de conceder acesso.
- `ownerUid`, criação, autoria e campos de snapshot não podem ser forjados por
  viewers ou editors.
- Regras validam formato, campos mutáveis e transições sensíveis; validação Zod
  no cliente melhora a UX, mas não substitui as Rules.

## Papéis de lista

| Ação                                 | Owner | Editor | Viewer |
| ------------------------------------ | ----- | ------ | ------ |
| Ler lista e subcoleções              | Sim   | Sim    | Sim    |
| Alterar metadados da lista           | Sim   | Não    | Não    |
| Criar/editar/concluir itens          | Sim   | Sim    | Não    |
| Iniciar/participar de compra         | Sim   | Sim    | Não    |
| Gerenciar membros e convites         | Sim   | Não    | Não    |
| Arquivar, excluir ou restaurar lista | Sim   | Não    | Não    |
| Excluir permanentemente              | Sim   | Não    | Não    |

Editors podem alterar no documento da lista somente o ponteiro técnico da
sessão ou os summaries derivados (`itemCount`, `completedItemCount`, totais e
`summaryMutationItemId`), sempre junto de `updatedAt/updatedBy`. Rules limitam
campos e valores não negativos; summaries nunca concedem acesso e os items são
a fonte de verdade reparável. O restante continua reservado ao owner.

## Convites sem backend próprio

Convites são documentos em `invitations/{invitationId}` e nunca concedem acesso
à lista antes do aceite autenticado.

### Por e-mail

- O e-mail é normalizado com `trim().toLowerCase()`.
- A consulta do destinatário é sempre limitada ao e-mail presente no token do
  Firebase Authentication.
- Consulta e aceite exigem `email_verified == true`. O fluxo de criação por
  e-mail envia verificação; provedores que já atestam o endereço, como Google,
  usam o claim correspondente.
- Não existe consulta pública de usuários e a criação do convite não revela se
  o e-mail já possui conta.
- O aceite cria `lists/{listId}/members/{uid}` e altera o convite em um único
  batch. O membro registra `invitationId`, permitindo que Rules validem a
  relação e o destinatário com `getAfter`.

### Por link

- O cliente gera 256 bits aleatórios com Web Crypto e coloca apenas o token
  bruto na URL.
- O identificador do documento é o SHA-256 hexadecimal do token. O token puro
  não é persistido.
- Leitura por listagem de convites de link é negada. Um usuário autenticado só
  consegue fazer `get` pelo hash, que é impraticável de adivinhar sem possuir o
  link.
- O token é de uso único, revogável e expira por padrão em sete dias. Rules
  verificam estado e `request.time < expiresAt` no aceite.

Sem um componente servidor, o hash/ID encontrado pelo cliente continua sendo
uma credencial bearer suficiente para o `get` e o aceite. Ele deve ser tratado
como segredo: não é logado, a página usa política de referrer restritiva e
remove o token da URL/histórico imediatamente após calculá-lo. O hash protege o
token persistido contra leitura casual; não protege um ID já vazado.

Para mostrar a tela anterior ao aceite sem expor a lista, o convite contém
snapshots mínimos do nome da lista e do nome do remetente. O link não dá acesso
direto a qualquer documento da lista.

## Operações compostas

- Criação de lista: lista e membership do owner são gravados juntos.
- Início de compra: transaction verifica `activePurchaseSessionId == null`, cria
  a sessão e aponta a lista para ela.
- Aceite de convite: batch cria membership e consome o convite.
- Mutação relevante de item: item, summary reparável e activity são escritos
  no mesmo batch. Rules vinculam tipo, alvo, ator e estado final com `getAfter`;
  um evento solto ou referente a outra transição é negado.
- Remoção de categoria pessoal: somente o owner do path escreve; o cliente
  migra apenas catálogo próprio e listas nas quais ainda possui escrita, sem
  obter leitura de dados privados de terceiros.
- Alterações de papel e remoção de membro: somente owner; o próprio owner não
  pode ser removido sem um fluxo explícito de transferência futura.
- Finalização de compra: registros usam identificadores determinísticos para
  que retomadas sejam idempotentes. Listas maiores que o limite de batch são
  finalizadas em blocos e a sessão só vira `completed` após todos os snapshots.
- Duplicação: a chave fica em `users/{uid}/listDuplications`, legível somente
  pelo próprio usuário. Rules vinculam a criação do destino ao ledger privado,
  exigem que o destino ainda não exista e que a origem seja acessível,
  restringem progresso a contagens monotônicas e só aceitam o commit que remove
  a metadata temporária quando itens/membros chegaram aos totais esperados e o
  ledger ficou `ready`. IDs de itens/membros são determinísticos; purge do
  destino remove o ledger na mesma operação final.

## Exclusão e retenção

Soft delete é permitido conforme o papel e mantém os dados por sete dias.
Exclusão permanente exige confirmação, conexão online e autorização de owner.
Como apagar um documento não apaga subcoleções, a limpeza é resumível: mantém o
tombstone da lista, apaga itens/sessões/activity/preços em páginas idempotentes,
apaga memberships não-owner e só então remove o documento da lista e o
membership do owner. Uma interrupção pode retomar a partir do que ainda existe.
Sem Cloud Functions não há coleta garantida por relógio do servidor: a versão
inicial oferece limpeza manual e limpeza oportunística dos dados que o usuário
pode legalmente excluir. A interface nunca promete remoção automática exata no
sétimo dia.

Excluir conta é bloqueado enquanto o usuário for owner de lista compartilhada.
Ele deve remover o compartilhamento, excluir a lista ou, quando houver fluxo de
transferência de propriedade, transferi-la.

A operação exige confirmação textual, conexão e reautenticação por senha ou
Google. O gateway renova o ID token e as Rules aceitam a criação/promoção do lock
somente com `auth_time` recente. Isso não torna o cliente uma fronteira
confiável, mas impede que uma sessão antiga inicie o protocolo destrutivo sem
nova prova de identidade.

O lock possui duas fases:

- `preflight`: removível, bloqueia writes normais e congela novas memberships;
  convites não podem ser aceitos em lista cujo owner está nessa fase, e outro
  owner não pode adicionar o UID bloqueado;
- `deleting`: promoção irreversível, habilita apenas os updates/deletes estreitos
  do cleanup e impede recriar perfil/dados com tokens ainda válidos.

Depois do `preflight`, o repository consulta novamente o servidor. Um blocker
remove o lock antes de qualquer mutação. Sem blockers, dados próprios são
apagados em páginas antes de `deleteUser`: memberships alheias, listas privadas
e todas as subcoleções conhecidas, convites autorizados, dados pessoais,
checkpoints e perfil. Retomadas aceitam uma lista já `purging`.

Activity e histórico pertencentes a listas de outro owner permanecem como
snapshots mínimos; apagar esses dados violaria o controlador atual da lista.
Convites recebidos por e-mail não verificado também não são enumerados, pois
abrir essa leitura para o cleanup quebraria a proteção contra enumeração. O
tombstone final conserva somente UID/estado/data e não pode ser lido por
terceiros. Sem backend confiável ele precisa permanecer para impedir renascimento
de dados se `deleteUser` falhar ou outra aba conservar um token.

## Dependências e cadeia de ferramentas

O lockfile é a fonte reproduzível das dependências. Na auditoria de 2026-09-01,
`npm audit --omit=dev` retornou zero vulnerabilidades no aplicativo entregue e
o audit completo não encontrou severidade alta ou crítica. A atualização de
`tsx` para 4.23.13 removeu a cópia vulnerável de `esbuild` usada pelos scripts.

Persistem 11 findings moderados de `uuid` somente na árvore de
`firebase-tools@14.22.0`. O CLI não integra o bundle e é usado apenas para
seed/Emulator local. O npm só oferece correção pela major 15, que também migra
o requisito do Emulator para Java 21; por isso não usamos `npm audit fix
--force` silenciosamente. A atualização deve ser tratada como migração de
toolchain, seguida pelos 69 testes Auth/Rules e pelo seed idempotente.

## Testes obrigatórios no Emulator

Os testes de Rules cobrem, no mínimo:

- acesso de A à lista privada de B;
- escrita de viewer e ações administrativas de editor;
- escrita em catálogo global e dados pessoais alheios;
- aceite de convite por e-mail diferente;
- listagem arbitrária de convites e adivinhação de link;
- acesso de membro removido;
- membro removido enquanto offline tentando sincronizar uma edição;
- transições inválidas de sessão, convite e soft delete.
- e-mail não verificado; link expirado, revogado, reutilizado e dois aceites
  concorrentes;
- alteração de `ownerUid`, role, `createdBy` ou sessão ativa forjada;
- batch de aceite incompleto e remoção/criação indevida do owner.
- activity de item forjada/desvinculada e ciclo real create/update/complete/
  reopen/delete/restore no mesmo batch;
- CRUD/reordenação de categoria pessoal e migração de referências antes do
  tombstone.
- exclusão de conta paginada, retomada a partir de `purging`, subcoleção de
  records, convite alheio preservado e credencial removida no Auth Emulator;
- ledger forjado sem leitura da lista vítima, `auth_time` antigo, aceite de
  convite durante `preflight` e tentativa de adicionar um UID bloqueado.
