# Modelo do Cloud Firestore

Este documento fixa os paths, consultas e invariantes que orientam repositories,
Security Rules e índices. Os modelos TypeScript e schemas Zod são a definição
detalhada dos campos; este arquivo registra as decisões físicas.

## Estrutura

```text
users/{uid}
  personalCatalog/{itemId}
  categories/{categoryId}
  units/{unitId}
  stores/{storeId}
  tags/{tagId}
  listDuplications/{operationId}

globalCatalog/{itemId}
globalCategories/{categoryId}
globalTemplates/{templateId}

lists/{listId}
  members/{uid}
  items/{itemId}
  purchaseSessions/{sessionId}
    records/{listItemId}
  activity/{activityId}
  priceRecords/{recordId}

invitations/{invitationId}
accountDeletionLocks/{uid}
```

Catálogo/categorias/templates globais são legíveis por autenticados e gravados
somente pelo seed administrativo. Tudo abaixo de `users/{uid}` é privado ao
próprio usuário. Tudo abaixo de uma lista usa o membership da lista como
fronteira de leitura.

## Documentos principais

### `users/{uid}`

Contém `uid`, nome, e-mail, telefone/foto opcionais, preferências, `createdAt` e
`updatedAt`. Não é diretório público. E-mail normalizado de convites não é
consultado por meio desta coleção.

### Dados pessoais

- `personalCatalog`: modelo `CatalogItem`, sempre `source: 'personal'`, com
  `normalizedName`, `searchPrefixes`, aliases, categoria/unidade/tags privadas,
  favorito, arquivo e `basedOnGlobalItemId` opcional.
- `categories`: `kind: 'list' | 'item'`, nome normalizado, `sortOrder`, arquivo e
  timestamps.
- `units`: nome, abreviação, normalização, arquivo e timestamps.
- `stores`: nome, notas opcionais, normalização, arquivo e timestamps.
- `tags`: nome, normalização, arquivo e timestamps.
- `listDuplications`: ledger privado de idempotência da duplicação, com destino,
  origem, hash canônico da solicitação e estado `initializing | copying | ready`.

Essas referências nunca são necessárias para outro membro renderizar uma lista;
o documento compartilhado carrega snapshots deliberados.

### Dados globais

`globalCatalog` segue o mesmo núcleo de catálogo com `source: 'global'` e sem
campos pessoais. `globalCategories` inclui `kind`. `globalTemplates` contém
somente configurações iniciais editáveis e nunca cria novos `ListType`s.

### `lists/{listId}`

Além do modelo conceitual `AppList`, guarda:

- `categoryNameSnapshot` quando houver categoria;
- `purgeAfter` e `purgeState` para limpeza resumível;
- summary reparável (`itemCount`, `completedItemCount`, totais) e
  `summaryMutationItemId` para rastrear a última contribuição de item;
- `activePurchaseSessionId` como ponteiro de unicidade;
- `createdBy`, `updatedBy` e timestamps do servidor.

Enquanto uma duplicação está incompleta, a lista também guarda temporariamente
o ID/hash/origem da operação, totais esperados, cursores de itens/membros e
`duplicationState: 'copying'`. A UI identifica esse estado e não apresenta o
conteúdo parcial como pronto. O commit final remove todos esses campos; uma
cópia concluída volta a ter exatamente o modelo operacional de uma lista comum.

`ownerUid` é imutável nesta versão. Não há `memberUids`: uma segunda ACL
desnormalizada seria fonte de divergência.

### `lists/{listId}/members/{uid}`

Contém `uid`, `role`, `joinedAt`, `invitedBy`, `invitationId` e snapshots mínimos
de nome/foto. O ID e `uid` devem coincidir. Há exatamente um owner e seu UID
coincide com `lists.ownerUid`.

Membership é tanto a autoridade quanto o índice de descoberta. Uma
collection-group query limitada a `uid == auth.uid` retorna os paths das listas;
os documentos de lista são então lidos diretamente.

### `lists/{listId}/items/{itemId}`

Cada item é independente. O documento contém referências opcionais de catálogo,
snapshot de nome/categoria/unidade, campos editáveis, preço em centavos,
conclusão, ordenação, soft delete e autoria.

`productKey` fornece identidade histórica estável:

- `global:<id>`;
- `personal:<ownerUid>:<id>`;
- `lineage:<uuid>` para criação direta.

Duplicações preservam `productKey`; renomear catálogo não muda o snapshot. Tags
só aparecem aqui quando foram explicitamente adicionadas à lista.

### `users/{uid}/listDuplications/{operationId}`

O `operationId` criptograficamente aleatório também é o ID da lista de destino.
O ledger guarda owner, destino, origem, SHA-256 da solicitação canônica, estado e
timestamps. `initializing` reserva a chave; lista e owner são criados em
checkpoints recuperáveis antes da transição para `copying`; `ready` é o commit
marker idempotente.

Itens e membros usam os IDs determinísticos da origem. Cada página é escrita na
mesma transaction que avança seu cursor e seus aggregates. Uma resposta perdida
repete a mesma chave, lê o cursor confirmado e continua na próxima página. O
commit final valida ambos os totais, marca o ledger `ready` e remove o protocolo
temporário da lista. Exclusão permanente do destino remove também o ledger.

### `lists/{listId}/purchaseSessions/{sessionId}`

Contém status público `active | completed | cancelled`, store padrão e snapshot,
atores/datas, totais e o estado interno de finalização
`none | freezing | materializing | ready`. Progresso em páginas permite retomar
uma finalização maior que o limite de batch. Somente `completed` é commit marker
do histórico.

`purchaseSessions/{sessionId}/records/{listItemId}` guarda o snapshot temporário
e determinístico de cada item durante a compra/finalização. O purge percorre
esses documentos antes de remover a sessão; apagar apenas o documento da sessão
não removeria a subcoleção no Firestore.

### `lists/{listId}/priceRecords/{recordId}`

Fica sob a lista para reutilizar a ACL atual, evitar cópia de `accessUids` e
revogar acesso imediatamente ao remover um membro. O ID determinístico
`{sessionId}_{listItemId}` torna retries idempotentes.

Registra snapshots de item, categoria, unidade, store, lista, quantidade, preços,
`productKey`, sessão, data e autor. Como preço não é obrigatório na UX,
`totalPriceCents` pode ser `null` somente quando `priceKnown == false`; zero é um
preço conhecido real. Records de sessão ainda não concluída não aparecem em
histórico/estatísticas e tornam-se imutáveis após o commit.

### `lists/{listId}/activity/{activityId}`

Evento estruturado com tipo, ator, alvo/snapshots mínimos e timestamp. Textos são
montados na UI. Consultas são paginadas; `expiresAt` permite retenção lógica e
cleanup oportunístico.

### `invitations/{invitationId}`

Contém lista, papel, tipo, remetente, snapshots mínimos, estado, validade e dados
de decisão. Convite de e-mail usa ID aleatório e
`inviteeEmailNormalized`. Convite de link usa como ID o SHA-256 de um token de
256 bits; o token puro existe apenas na URL e é removido do histórico do
navegador depois do hash.

Aceite inclui `acceptedBy/acceptedAt`. O member referencia `invitationId`,
permitindo validação do batch com `getAfter`.

### `accountDeletionLocks/{uid}`

Tombstone técnico separado do perfil, com `uid`, `state` e `createdAt`. O estado
inicial `preflight` é removível e existe somente para congelar corridas de
membership enquanto a elegibilidade é revalidada no servidor. A promoção para
`deleting` permite o cleanup e nunca pode ser revertida ou apagada pelo cliente.

O documento não pode ser listado nem lido por outro usuário. Depois de remover
`users/{uid}`, sua permanência impede que um token Auth ainda válido, outra aba
ou uma falha posterior em `deleteUser` recrie dados pessoais. É uma retenção
técnica mínima do UID; uma política futura de remoção desse tombstone exige um
executor confiável depois de confirmar a ausência da identidade no Auth.

## Consultas principais

| Caso                 | Consulta                                                                  |
| -------------------- | ------------------------------------------------------------------------- |
| Descobrir listas     | `collectionGroup('members')`, `uid == auth.uid`, paginada                 |
| Abrir/home           | reads diretos dos `lists/{listId}` descobertos, com concorrência limitada |
| Itens ativos         | subcoleção `items`, `deletedAt == null`, ordenação adequada               |
| Lixeira de itens     | por lista autorizada, `deletedAt != null`, limitada                       |
| Catálogo global      | `searchPrefixes array-contains <prefix>` + arquivo/fonte                  |
| Catálogo pessoal     | subcoleção do usuário com o mesmo índice de pesquisa                      |
| Lixeira do catálogo  | subcoleção do usuário, `deletedAt != null`, data desc, paginada           |
| Convites recebidos   | e-mail autenticado/verificado + `status == pending`                       |
| Convites enviados    | `invitedBy == uid` + lista/status, limitada                               |
| Sessão ativa         | read direto pelo ponteiro da lista                                        |
| Histórico de compras | sessões da lista com `status == completed`, data desc                     |
| Histórico de produto | `priceRecords` de cada lista autorizada por `productKey`, data desc       |
| Activity             | subcoleção da lista por timestamp desc, com cursor                        |
| Exclusão de conta    | memberships por `uid`; dados pessoais e ledgers em páginas limitadas      |

Firestore Rules não filtram resultados. Toda query de collection/collection-group
repete condições que garantem a regra para qualquer resultado possível. Busca e
histórico globais fazem merge no `SearchService` depois de particionar por listas
autorizadas; não executam collection-group query ampla sobre dados compartilhados.

## Índices versionados

`firestore.indexes.json` deve cobrir, conforme as queries forem ativadas:

- collection group `members`: `uid`, `joinedAt`;
- `invitations`: e-mail/status/data e invitedBy/listId/status/data;
- listas/sessões: status e datas;
- items: deleted/status/categoria/prioridade/sortOrder/createdAt;
- catálogos: arquivo/favorito/searchPrefixes/normalizedName;
- price records: `productKey` + `purchasedAt`;
- activity: `createdAt`/`expiresAt`.

Índices de array/prefixos têm quantidade e tamanho limitados no domínio. Índice
novo necessário a fluxo básico é versionado, nunca deixado apenas em link de
erro do console.

## Operações atômicas e invariantes

- **Criar lista:** transaction/batch cria lista e member owner juntos.
- **Criar/editar item:** update granular; summary muda por incrementos no mesmo
  batch, registra `summaryMutationItemId` e cria activity vinculada por
  `getAfter`; nenhum desses derivados autoriza leitura/escrita.
- **Concluir item:** `completed`, `completedAt` e `completedBy` mudam juntos.
- **Remover categoria pessoal:** arquiva a origem, migra catálogo e itens
  acessíveis em páginas com cursor e grava o tombstone somente no fim; price
  records e snapshots inacessíveis permanecem imutáveis.
- **Iniciar compra:** transaction exige lista shopping sem ponteiro ativo, cria
  sessão e grava o ponteiro.
- **Finalizar:** protocolo online congelado e idempotente; records determinísticos
  em páginas, seguido do commit final que conclui sessão e limpa o ponteiro.
- **Aceitar convite:** batch consome convite e cria member com role/lista
  derivadas; operação parcial é rejeitada pelas Rules.
- **Remover membro:** owner remove member; o próprio não-owner pode sair. Owner
  não pode ser removido sem futura transferência explícita.
- **Duplicar:** IDs pré-alocados e chave de operação evitam retry criar duas
  cópias; items são gravados em páginas e a lista só fica visível ao concluir.
- **Purge:** marca pai `purging`, remove filhos em páginas e apaga member owner e
  lista por último.
- **Excluir conta:** cria `preflight`, revalida blockers, promove para
  `deleting`, remove relações/dados em páginas, apaga perfil e somente então a
  camada de Auth remove a credencial. O lock congela novos vínculos durante o
  percurso e torna retries idempotentes.

Transactions são online-only. Writes cotidianos sobre item usam operações
enfileiráveis pelo SDK offline.

## Regras de segurança

- deny-by-default e autenticação obrigatória;
- perfil/subcoleções pessoais somente para o UID do path;
- dados globais somente leitura por usuários comuns;
- read de lista/subcoleções exige membership existente;
- owner/editor escrevem items; viewer nunca escreve;
- somente owner altera metadados, members, convites e ciclo da sessão;
- editors só participam da sessão ativa por alterações de items permitidas;
- campos imutáveis, atores, valores monetários e transições sensíveis são
  validados; conteúdo não sensível também passa por Zod/converter tipado na
  fronteira, preservando o orçamento de 1.000 expressões das Rules;
- convite por e-mail exige claim de e-mail verificado e igual ao alvo;
- convite por link só admite `get` pelo ID não enumerável, autenticação e aceite;
- sessão/records concluídos e activity existente não são reescritos.

Detalhes e matriz de testes ficam em [SECURITY.md](./SECURITY.md).

## Offline, custo e limitações

Listeners realtime ficam na lista aberta, seus items/members e sessão ativa.
Home, histórico, preços e activity usam limites/cursors; subscriptions são
canceladas ao trocar de contexto. A primeira abertura offline não tem dados que
nunca entraram no cache.

Descoberta por membership custa uma leitura de membership e uma da lista por
lista visível, mas elimina fan-out e dupla ACL. Histórico por lista pode exigir
múltiplas queries; isso é preferível a records com ACL desatualizada. A UI limita
concorrência e pagina resultados.

Sem Cloud Functions, cleanup de soft delete não possui garantia cronológica. O
cliente owner executa limpeza manual/oportunística resumível. Se o owner nunca
retornar, o dado expirado pode permanecer armazenado, porém invisível na UI.
