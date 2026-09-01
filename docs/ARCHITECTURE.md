# Arquitetura

## Objetivo e princípios

O produto é uma aplicação React única distribuída como web, PWA e wrapper Android. Firebase Authentication e Cloud Firestore são o backend da versão inicial; não há API própria nem Cloud Functions obrigatórias.

As decisões seguem a prioridade da especificação: integridade, segurança, offline, arquitetura, UX, testes e então conveniências. Em particular:

- Firestore Rules são parte da aplicação, não uma camada posterior;
- documentos são pequenos e independentes; itens nunca ficam embutidos na lista;
- snapshots preservam significado histórico e privacidade entre membros;
- UI não acessa paths Firestore diretamente;
- dados derivados ajudam consultas, mas nunca concedem acesso;
- operações essenciais funcionam sobre o cache oficial do Firestore;
- operações que mantêm invariantes globais são explicitamente online-only.

## Contexto de execução

```text
                         +----------------------+
                         | Firebase Auth        |
                         +----------+-----------+
                                    |
+-------------+      +--------------v---------------+      +-------------------+
| Web / PWA   +----->+ React + Router + Chakra UI   +----->+ Cloud Firestore   |
+-------------+      | features + repositories      |      | Rules + indexes   |
                     +--------------^---------------+      +-------------------+
+-------------+                     |
| Capacitor   +---------------------+
| Android     |       mesmo build e mesma lógica
+-------------+
```

O service worker armazena o app shell e assets versionados. O SDK Firestore controla seus próprios dados offline em IndexedDB; o service worker não intercepta nem inventa cache para consultas Firebase.

## Stack e compatibilidade

- React e TypeScript em modo strict;
- Vite **6 fixado**: o ambiente de desenvolvimento possui Node 20.12.2 e versões atuais posteriores do Vite exigem Node 20.19+;
- Chakra UI v3 com `createSystem`, semantic tokens e integração `next-themes` para claro/escuro/sistema;
- React Router;
- Firebase modular SDK, Authentication, Firestore e Emulator Suite;
- React Hook Form + Zod nos formulários com regras relevantes;
- Vitest + React Testing Library; Playwright somente para smoke E2E se validado na fase de hardening;
- PWA via plugin Vite maduro e Capacitor para Android.

Dependências são fixadas pelo lockfile. Atualizar Vite ou o requisito de Node exige validar local, CI, PWA e Capacitor em conjunto.

## Organização do frontend

```text
src/
  app/                 # bootstrap, router, providers, shell, theme e flags
  features/
    auth/
    profiles/
    lists/
    list-items/
    catalog/
    categories/
    sharing/
    invitations/
    shopping/
    history/
    recurrence/
    search/
    settings/
    trash/
  firebase/
    config/            # inicialização e emulators
    converters/        # codecs Firestore <-> domínio
    repositories/      # implementação concreta de portas de dados
    rules-tests/       # testes contra Emulator
  shared/
    components/
    platform/
    types/
    utils/
    validation/
```

Cada feature pode conter `domain`, `data`, `ui` e testes quando isso melhorar a coesão. Não haverá pastas globais gigantes de páginas ou serviços. Dependências apontam de UI para casos de uso/ports e destes para domínio; somente o adaptador Firebase conhece paths e APIs do SDK.

Repositories expõem operações explícitas e subscriptions canceláveis. Services coordenam mais de um repository, por exemplo `AcceptInvitation`, `FinalizePurchaseSession`, `DuplicateList` e `PurgeList`. Componentes não constroem queries nem transactions.

### Roteamento e entrega do bundle

As superfícies funcionais são carregadas por rota com `React.lazy` e um
`Suspense` que anuncia skeleton estrutural. Os wrappers de detalhe e membros da
lista também são módulos de rota próprios; assim, editor de itens, compra e
activity não entram no carregamento inicial apenas porque o router conhece seus
paths. Imports de providers são diretos para não fazer barrels de UI participarem
do grafo estático.

Dependências estáveis são divididas em chunks de React, Chakra UI, Zod e SDKs
Firebase. Auth, Firestore e o núcleo Firebase ficam separados porque têm pesos e
responsabilidades distintos. A configuração não aumenta artificialmente o
limite de warning: o build deve continuar evidenciando uma regressão de chunk.
Essa divisão afeta somente entrega; domínio, contexts e repositories permanecem
únicos e preservam estado entre rotas.

## Modelo de domínio

### Listas e capabilities

`AppList` é a entidade comum. O `ListType` é obrigatório e imutável depois da criação; alterar comportamento de uma lista já usada poderia invalidar campos e histórico. A interface sugere duplicar/criar outra lista quando for necessária mudança de tipo.

Um registry central declara capabilities, defaults, campos e terminologia de cada tipo. Componentes consultam o registry em vez de espalhar `if (type === ...)`. Templates apenas preenchem valores iniciais.

O status da lista (`active`, `completed`, `archived`) é ortogonal a `deletedAt`. Uma lista arquivada continua no histórico; uma lista soft-deleted vai para a lixeira.

### Itens e identidade de produto

Cada item é documento independente e mantém snapshot suficiente para renderização sem consultar catálogo/categoria privada. Além de `catalogSource` e `catalogItemId`, o item recebe `productKey` imutável:

- `global:<globalItemId>` para catálogo global;
- `personal:<ownerUid>:<personalItemId>` para catálogo pessoal;
- `lineage:<uuid>` para item criado diretamente.

A duplicação preserva `productKey`. Isso permite histórico de preço coerente sem agrupar produtos diferentes apenas porque compartilham um nome. IDs pessoais são opacos; nenhum membro ganha permissão para ler o catálogo privado que originou o snapshot.

A duplicação seletiva usa um protocolo retomável, não um cleanup compensatório.
O diálogo conserva um `operationId` enquanto o mesmo submit é repetido; um hash
SHA-256 vincula essa chave ao ator, origem, nome, seleção e opção de membros. Um
ledger privado em `users/{uid}/listDuplications` coordena `initializing`,
`copying` e `ready`. Itens/membros determinísticos e cursores transacionais
impedem reaplicação de páginas. Somente cópias incompletas carregam metadata de
progresso e aparecem explicitamente como tal; o commit final a remove, deixando
uma lista comum e o ledger como marcador idempotente.

Dinheiro usa centavos inteiros. Quantidade decimal é normalizada pela camada de domínio. Preços calculados e sobrescritos manualmente guardam sua origem para que uma edição de quantidade não destrua uma correção intencional.

### Categorias, unidades, tags e estabelecimentos

Entidades globais são read-only para usuários comuns. Entidades pessoais são owner-only. Uma referência pessoal dentro de lista compartilhada sempre acompanha snapshot público deliberado (`categoryNameSnapshot`, unidade e nome do estabelecimento quando aplicável).

Tags pessoais do catálogo não são copiadas automaticamente. Somente tags explicitamente aplicadas ao `ListItem` passam a integrar a lista compartilhada.

Excluir categoria não exclui itens. Uma operação paginada e retomável arquiva
a origem, migra primeiro o catálogo pessoal e os itens de listas ainda editáveis,
e somente então grava o tombstone. O cursor por ID impede que um rename que
altera apenas `categoryNameSnapshot` reprocesse indefinidamente a mesma página.
Histórico e documentos que o usuário já não pode editar preservam o snapshot
anterior, sem depender da categoria privada para renderização.

## Autenticação e perfil

Não existe sessão anônima. Firebase Auth é a fonte da identidade; `users/{uid}` contém somente perfil e preferências da aplicação. E-mail/senha e Google são implementados. Telefone usa somente OTP oficial quando a feature flag for ativada.

Aceitar convite direcionado por e-mail exige `request.auth.token.email_verified == true`. Isso evita que uma conta de e-mail/senha ainda não comprovada tome posse de um convite. A UI pode permitir uso normal antes da verificação, mas explica e inicia o fluxo de verificação quando o usuário tenta aceitar esse convite.

Exclusão de conta é uma operação coordenada e online. A UI exige confirmação
textual e reautenticação por senha ou Google; o adapter força a renovação do ID
token para que as Rules também comprovem `auth_time` recente. A credencial nunca
é apagada antes dos dados que ainda exigem autorização.

## Descoberta de listas e membership

A única autoridade de membership é:

```text
lists/{listId}/members/{uid}
```

Não haverá `memberUids` no documento da lista nem espelho em `users/{uid}`. Esses atalhos poderiam divergir e acabariam participando indevidamente da autorização.

A home executa uma collection-group query de `members` com `where('uid', '==', auth.uid)`. Rules v2 permitem listar somente documentos cujo `resource.data.uid` e ID sejam o próprio UID. Dos `DocumentReference`s retornados, a aplicação extrai `listId` e faz leituras diretas dos documentos de lista, com concorrência limitada e aproveitamento do cache local. Esse custo é previsível (uma membership e uma lista por lista visível) e elimina fan-out em toda alteração de nome/status.

Firestore Rules não são filtros. Portanto, nenhuma query ampla em `lists` depende de um `exists(member)` para eliminar resultados proibidos. Consultas por lista, items, sessões e histórico começam sempre de IDs de lista já descobertos e ainda são revalidadas pelas Rules.

## Papéis e limites de escrita

| Ação                                           | Owner |               Editor |               Viewer |
| ---------------------------------------------- | ----: | -------------------: | -------------------: |
| Ler lista, itens, membros e histórico          |   sim |                  sim |                  sim |
| Alterar metadados/status da lista              |   sim |                  não |                  não |
| Criar/editar/soft-delete/restaurar item        |   sim |                  sim |                  não |
| Alterar checkbox, quantidade e preço           |   sim |                  sim |                  não |
| Iniciar/finalizar/cancelar sessão              |   sim |                  não |                  não |
| Participar de sessão ativa                     |   sim |                  sim |                  não |
| Convidar e alterar roles                       |   sim |                  não |                  não |
| Remover membro                                 |   sim | somente a si próprio | somente a si próprio |
| Purge permanente de lista/itens compartilhados |   sim |                  não |                  não |

`ownerUid` e o member de role `owner` são criados juntos e não podem divergir. Transferência de propriedade não faz parte do fluxo inicial; por isso exclusão de conta é bloqueada até o owner remover/encerrar listas compartilhadas. Se transferência for adicionada, será uma operação atômica dedicada.

Activity é colaboração, não auditoria jurídica. Eventos são estruturados,
imutáveis, atribuem `actorUid` ao usuário autenticado e são paginados. Textos
são montados pela UI. Eventos relevantes de item são escritos no mesmo batch
da mutação e as Rules usam `getAfter` para vinculá-los ao item/transição;
reordenação e purge posterior ao soft delete não geram ruído. Um editor pode
registrar somente atividade das próprias ações, nunca forjar outro ator.

## Convites seguros sem backend pago

### Convite direcionado por e-mail

O owner cria `invitations/{randomId}` com e-mail em formato `trim + lowercase`, role, expiração e um snapshot mínimo do nome da lista. A coleção não constitui diretório: o destinatário somente consulta com os filtros exatos de seu próprio e-mail autenticado/verificado; o owner consulta por `invitedBy`/`listId`; todas as demais list queries são negadas.

O aceite é uma transaction/batch online que simultaneamente:

1. verifica convite pendente, não revogado e `request.time < expiresAt`;
2. muda o convite para `accepted` e grava o aceitante;
3. cria `lists/{listId}/members/{uid}` com a role imutavelmente derivada do convite.

Rules usam `getAfter` para exigir o conjunto completo. Recusa e revogação só alteram status e campos de decisão permitidos. Convites expirados são tratados como expirados mesmo antes de uma limpeza gravar o status.

Sem código confiável de servidor não é seguro embutir credenciais de provedor de e-mail. Assim, esta versão entrega o convite **por endereço dentro do app**, inclusive se a conta for criada depois. Envio de mensagem externa poderá ser acoplado por Firebase Extension/Cloud Function no futuro, sem mudar o modelo de aceite.

### Convite por link

O cliente gera 256 bits por Web Crypto, codifica o token na URL e persiste somente `SHA-256(token)` como ID/hash do documento. O destinatário autenticado calcula o hash localmente e faz `get` direto; listagem de convites link por terceiros é negada. O hash de alta entropia funciona como identificador de capability não enumerável, mas nunca libera a lista sem autenticação e aceite.

O documento tem expiração de sete dias, pode ser revogado e passa de `pending` para `accepted` uma única vez. A transaction de aceite decide corridas concorrentes. Rules validam formato/tamanho e transições; a qualidade aleatória é responsabilidade do gerador Web Crypto, testado na aplicação.

## Sessão de compra e histórico

`activePurchaseSessionId` no documento da lista e a sessão correspondente são alterados juntos. Iniciar/finalizar é online-only porque transactions Firestore não são enfileiradas offline e a lista não pode ter duas sessões ativas. Já a participação em sessão carregada usa writes pequenos e continua offline.

Para suportar listas maiores que o limite de 500 writes sem Cloud Functions, finalização é um protocolo retomável:

1. aguardar pending writes locais chegarem ao servidor;
2. transaction muda `finalizationState` de `none` para `freezing`; Rules bloqueiam alterações de compra conflitantes;
3. o owner materializa/valida records em páginas e grava progresso no documento da sessão;
4. transaction final muda `status` para `completed`, define totais/`completedAt` e limpa o ponteiro ativo da lista.

Se o app fechar entre 2 e 4, a tela oferece “Continuar finalização”; nada parcialmente materializado aparece como histórico concluído. O estado `completed` da sessão é o **commit marker**. Cancelamento usa estado próprio e seus records provisórios nunca entram em estatísticas.

Price records ficam sob a lista e contêm snapshots. Enquanto a sessão está ativa/finalizando, podem ser completados; depois do commit são imutáveis. Consultas por produto são feitas por lista autorizada e confirmam que a sessão referenciada está concluída. Isso evita copiar uma ACL para cada registro ou manter `accessUids` desatualizado após remoção de membro.

Preço é opcional durante a compra. Record comprado sem valor usa `totalPriceCents: null` e `priceKnown: false`; zero significa preço realmente zero. Estatísticas ignoram desconhecidos e comparam unitários apenas quando identidade/unidade são compatíveis.

## Estratégia offline e conflitos

O Firestore usa persistent local cache e multiple-tab manager onde suportado; falha de IndexedDB tem fallback conhecido e sinalizado. O estado de sincronização combina `navigator.onLine`, metadata `fromCache` e `hasPendingWrites`, sem prometer que `navigator.onLine` sozinho prova conectividade.

Operações offline essenciais usam `setDoc`/`updateDoc` ou batches enfileiráveis. Transactions ficam reservadas a início/finalização, convites, mudanças críticas de members e purge.

Estratégia de conflito:

- atualizar somente campos alterados, nunca regravar o documento inteiro;
- campos distintos no mesmo item se mesclam por update masks;
- concorrência no mesmo campo adota last committed write wins, visível por `updatedAt/updatedBy`;
- checkbox grava juntos `completed`, `completedAt` e `completedBy`;
- soft delete é um campo: edição paralela não ressuscita item; restaurar exige ação explícita;
- preço total manual não é recalculado silenciosamente por mudança concorrente de quantidade;
- ordem manual usa números espaçados e midpoint; rebalanceamento raro é online e em batch;
- transições de estado usam transaction/precondition e falham de modo recuperável;
- listeners são cancelados ao sair da tela e histórico antigo é carregado sob demanda.

Firestore não oferece merge semântico de texto. Duas edições simultâneas da mesma nota terão última gravação; `updatedBy/updatedAt` fornece contexto, sem criar CRDT desnecessário.

## Exclusão, retenção e cleanup sem Cloud Functions

Soft delete grava `deletedAt` e, nas entidades agregadas que exigem cleanup,
`deletedBy`/`purgeAfter` (sete dias). A UI exclui esses documentos das consultas
normais, oferece undo e uma lixeira central para listas, itens de lista e itens
pessoais do catálogo. Restauração respeita o papel atual e toda exclusão
permanente exige confirmação; snapshots históricos nunca são apagados junto de
um item atual isolado.

Excluir um documento Firestore não apaga subcoleções. O `CleanupService` client-side usa um fluxo owner-only e retomável:

1. marca a lista `purgeState: 'purging'`, tornando-a somente leitura;
2. apaga subcoleções em páginas/batches limitados; em sessões, remove primeiro
   `purchaseSessions/{sessionId}/records` e somente depois o documento pai;
3. remove members por último;
4. apaga o documento da lista somente quando não restar filho conhecido.

Purge manual pode começar após confirmação. Cleanup oportunístico processa poucos documentos expirados quando o owner abre o app online. Se ninguém autorizado voltar ao app, dados expirados permanecem armazenados: esta é a limitação inevitável sem backend agendado, documentada e não mascarada. Uma futura Cloud Function TTL/recursiva pode assumir o mesmo protocolo.

Histórico é snapshot separado e não é alterado quando catálogo/categoria/store é renomeado. Purge permanente da **lista** remove também seu histórico; excluir apenas um item atual não remove records históricos.

Convites vencidos e activity antiga usam expiração lógica primeiro e remoção oportunística depois. Nenhum cliente pode limpar dados de outro owner só por estarem antigos.

### Exclusão de conta

O fluxo client-only usa `accountDeletionLocks/{uid}` como máquina de estados:

1. cria `preflight` com autenticação recente; enquanto ele existe, writes normais
   da conta são negados, convites não podem acrescentar membros às listas desse
   owner e outros owners não podem criar uma membership para o UID em exclusão;
2. consulta novamente memberships e contagens diretamente no servidor;
3. se houver lista própria com outro membro, remove o `preflight` sem alterar
   dado de domínio e informa o blocker;
4. caso contrário, promove o lock para `deleting`, estado irreversível para
   clientes, e inicia a limpeza paginada;
5. sai de listas alheias, purga listas particulares e filhos, remove convites
   enviados/respondidos/endereçados ao e-mail verificado, catálogo e referências
   pessoais, checkpoints de duplicação e, por último, `users/{uid}`;
6. aguarda writes, encerra o Firestore, limpa seu IndexedDB, apaga o usuário do
   Firebase Authentication e recarrega o runtime.

O pipeline volta sempre à primeira página ainda existente e aceita listas já em
`purging`, portanto uma queda pode ser retomada sem depender de cursor local. Se
a exclusão da credencial ou a limpeza do cache falhar depois dos dados, o lock
impede recriação; o reload preserva Auth e uma nova reautenticação retoma o
fluxo. O tombstone `deleting` permanece com UID, estado e timestamp: esse mínimo
técnico é necessário no desenho sem backend para bloquear tokens/abas ainda
válidos. Removê-lo com garantia exigiria uma operação administrativa confiável.

Dados controlados por outro owner não são apagados: memberships são removidas,
mas activity e histórico compartilhados conservam os snapshots mínimos já
registrados. Convites recebidos por e-mail só podem ser enumerados/limpos quando
o claim do endereço está verificado; o fluxo não amplia leitura para descobrir
convites por identidades não comprovadas.

## Pesquisa sem serviço externo

`SearchService` consulta fontes autorizadas por adapters. Escritas armazenam nome normalizado e conjunto limitado de prefixos de cada token/alias (limites de tamanho e quantidade evitam crescimento descontrolado). A primeira palavra seletiva alimenta `array-contains`; termos adicionais e ranking são aplicados localmente aos candidatos limitados.

Listas são pesquisadas após descoberta de memberships. Histórico é consultado por listas autorizadas e paginado; não existe collection-group query ampla cuja segurança dependa de Rules “filtrarem” documentos. Algolia/Elasticsearch não são simulados: não há fuzzy search sofisticada nesta versão.

## Contadores e valores derivados

Progresso e totais são calculados a partir dos items carregados na tela ativa. Os cards da home usam um summary derivado, atualizado por `increment` no mesmo batch da mutação do item. `summaryMutationItemId` identifica a última contribuição e facilita auditoria/reparo. Esse summary:

- não participa de permissão ou história;
- pode ser reconciliado pelo owner a partir dos items;
- mostra estado “atualizando” quando há pending writes;
- não substitui os records de compra.

Rules limitam o editor exclusivamente aos quatro agregados, ao identificador da
mutação e à auditoria, exigindo inteiros não negativos; esses campos nunca
participam de autorização. A igualdade matemática contra o snapshot completo do
item não cabe no limite de 1.000 expressões das Rules quando ambos são validados
no mesmo batch. Por isso, o repository tipado é o único writer normal, usa
incrementos concorrentes e atômicos, e os items permanecem a fonte reparável. O
Emulator cobre o batch real e rejeita viewer, campos extras e valores negativos.

## PWA, Android e abstração de plataforma

PWA armazena somente assets/app shell. Atualização de service worker pede reload controlado para não trocar código no meio de uma sessão. Firebase e endpoints Auth/Firestore permanecem fora do runtime cache.

Capacitor 7 empacota o mesmo `dist/` sob o application ID
`br.com.juntolista.app`; o wrapper versionado usa `minSdk 23` e
`compileSdk/targetSdk 35`. A pasta Android contém configuração e plugins, não
domínio. `PlatformService` concentra abrir links externos e futuras capacidades
nativas; na web usa nova aba com `noopener,noreferrer` e, no Android, usa o
plugin oficial `@capacitor/browser`.

## Qualidade e observabilidade local

- funções puras cobrem moeda, cálculos, recorrência, duplicação, normalização, filtros, roles e comparação de preços;
- componentes cobrem os fluxos de aceitação da especificação;
- Rules tests usam usuários distintos e tentativas maliciosas, não apenas happy paths;
- logs técnicos de desenvolvimento não são exibidos como mensagens ao usuário;
- erros Firebase passam por um mapper central com contexto e ação possível;
- lint, typecheck, unit/component tests e build são gates de toda fase.

### Estratégia E2E proporcional

Playwright não faz parte do grafo inicial. Os fluxos determinísticos são cobertos
por React Testing Library com repositories injetáveis, enquanto autorização,
queries e writes coordenados são exercitados contra o Firebase Emulator — um
mock de navegador não substitui essa prova. O runner atual também não possui um
navegador instalado. Antes de uma publicação pública, o roteiro versionado em
`docs/MANUAL_VALIDATION.md` deve ser executado em navegador real; Playwright
passa a ser recomendado quando houver um ambiente de CI com browser e projeto
Firebase/Emulator persistente, sem trocar os Rules tests por stubs.

### Custo e volume

- listeners ficam restritos à lista/sessão ativa e são cancelados ao desmontar;
- home descobre memberships e lê somente as listas autorizadas, com paginação;
- catálogo e busca aplicam termos normalizados e limites, sem listener de
  histórico infinito;
- histórico e activity são carregados sob demanda, por páginas;
- itens, sessões, membros e records são documentos separados, evitando regravar
  agregados inteiros;
- summaries reduzem leituras repetidas, mas os documentos de item continuam a
  fonte de verdade e podem reparar contadores;
- não há Cloud Functions, Storage, serviço pago de busca ou backend obrigatório.

Esse desenho privilegia custo previsível em uso pessoal/familiar sem enfraquecer
Rules ou copiar ACL para documentos históricos. Contas com quantidade
excepcional de listas pagam o fan-out das consultas autorizadas; essa é uma
limitação conhecida e mensurável, não uma consulta global insegura.

## Tensões da especificação e resolução adotada

| Tensão/inconsistência                                                                       | Resolução executável                                                                                                                         |
| ------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Convite por e-mail sem backend/segredo                                                      | Convite direcionado ao e-mail verificado e exibido no app; envio externo fica integração futura.                                             |
| Link seguro com token hash, mas Rules não calculam SHA-256                                  | Cliente gera token Web Crypto, doc ID é o hash; Rules permitem somente `get`, nunca listagem pública, e aceite continua autenticado/atômico. |
| Listar compartilhadas sem join Firestore                                                    | Collection-group query em `members` limitada ao próprio `uid`, seguida de reads diretos; sem `memberUids`/espelho.                           |
| “Rules são filtros” seria uma premissa falsa                                                | Toda query carrega condições que provam autorização; históricos/search particionam por IDs autorizados.                                      |
| Editor “participa” da sessão, mas owner explicitamente inicia/finaliza                      | Editor altera item/preço durante sessão; somente owner controla lifecycle. Princípio de menor privilégio.                                    |
| Sessão só enumera active/completed/cancelled, mas finalização pode exceder 500 writes       | Mantém status público e acrescenta `finalizationState` interno retomável; `completed` é commit marker.                                       |
| `PriceRecord.totalPriceCents` conceitual é obrigatório, porém preço não é obrigatório na UX | Campo persistido aceita `null` acompanhado de `priceKnown`; nunca converter desconhecido em zero.                                            |
| Histórico global versus ACL em subcoleção                                                   | Consultas por listas descobertas, sem copiar ACL para records; sessão pai confirma validade.                                                 |
| Offline completo versus transactions                                                        | Edição essencial é offline; lifecycle global/invite/purge exige conexão e informa isso claramente.                                           |
| LWW pode perder edição simultânea de texto                                                  | Updates por campo minimizam colisões; mesma nota usa LWW documentado, sem CRDT prematuro.                                                    |
| Retenção de sete dias sem job agendado                                                      | `purgeAfter` + cleanup client-side owner-only, oportunístico e retomável; sem garantia de relógio se owner nunca voltar.                     |
| Delete de lista não remove subcoleções                                                      | Pipeline apaga filhos antes do pai e guarda `purgeState` para retomar.                                                                       |
| Categoria pessoal em lista compartilhada                                                    | Referência opcional + snapshot público; membros nunca recebem acesso à categoria/catálogo pessoal.                                           |
| Progresso na home versus writes/corridas                                                    | Summary usa incrementos no batch do item e é reparável; Rules confinam os campos, e items continuam a fonte de verdade.                      |
| Node 20.12.2 versus Vite atual                                                              | Fixar Vite 6; upgrade somente junto com aumento documentado do requisito de Node.                                                            |
