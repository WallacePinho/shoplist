# Plano de implementação

Este documento transforma a especificação em uma sequência de entrega completa. Ele não define um MVP: nenhuma fase posterior é opcional e nenhum requisito pode ser considerado concluído enquanto depender de mock permanente. A rastreabilidade fina de cada requisito fica em `docs/IMPLEMENTATION_STATUS.md`.

## Regras de execução

- A implementação segue arquitetura por domínio, com acesso ao Firebase encapsulado em repositories/services.
- Ao final de **cada fase**, o repositório deve continuar executável e devem passar `npm run lint`, `npm run typecheck`, `npm run test` e `npm run build`.
- Fases que alterem Firestore Rules também exigem testes contra os emuladores de Authentication e Firestore.
- Uma fase só termina quando seus critérios de saída estão implementados de verdade, documentados e refletidos em `docs/IMPLEMENTATION_STATUS.md`.
- Falhas descobertas em uma fase anterior têm prioridade sobre iniciar a próxima.
- Dados de demonstração são permitidos somente em seed explicitamente executado em desenvolvimento; não substituem integrações reais.
- Mudanças relevantes de arquitetura devem atualizar `docs/ARCHITECTURE.md`, `docs/FIRESTORE_MODEL.md` e, conforme o assunto, os demais documentos em `docs/`.

## Dependências principais

```text
Documentação e contratos
        |
        v
Foundation -> Auth -> Firestore/Rules/Emulator
                         |
                         v
               Lists/Categories -> Catalog -> Items
                         |             |          |
                         +-------------+----------+
                                       |
                                       v
                                   Sharing
                                       |
                         +-------------+-------------+
                         v                           v
                     Shopping                 Recurrence/Duplication
                         |
                         v
                      History
                         |
                         v
                  Global Search

Items + Sharing + Shopping -> Offline hardening -> PWA -> Android
Todas as fases -------------------------------------> Hardening final
```

Autenticação precede dados porque todas as leituras de produto exigem usuário autenticado. Listas, catálogo e itens precedem compartilhamento porque roles protegem entidades reais. Histórico depende da fronteira transacional da sessão de compra. Offline é considerado desde o modelo inicial, mas recebe uma fase própria de validação depois que os fluxos essenciais existem.

## Matriz resumida de cobertura

| Domínio da especificação                                              | Fase principal | Dependências |
| --------------------------------------------------------------------- | -------------- | ------------ |
| Stack, tema, shell, responsividade                                    | 1              | —            |
| Conta, login, perfil e preferências                                   | 2              | 1            |
| Firestore, Rules, Emulator, indexes e seed                            | 3              | 1–2          |
| Listas, tipos, capabilities, categorias, templates, arquivo e lixeira | 4              | 3            |
| Catálogo global/pessoal e favoritos                                   | 5              | 3–4          |
| Itens, adição rápida, detalhes, filtros, unidades, tags e ordenação   | 6              | 4–5          |
| Membros, convites, roles, realtime e activity                         | 7              | 3–6          |
| Orçamento, estabelecimentos e sessão de compra                        | 8              | 6–7          |
| Histórico de compras e preços                                         | 9              | 8            |
| Recorrência, frequentes e duplicação seletiva                         | 10             | 4–9          |
| Pesquisa global                                                       | 11             | 4–10         |
| Persistência e conflitos offline                                      | 12             | 2–11         |
| PWA                                                                   | 13             | 1–12         |
| Capacitor e Android                                                   | 14             | 13           |
| Acessibilidade, desempenho, segurança e auditoria final               | 15             | todas        |

## Fase 0 — Contratos e governança

**Objetivo:** registrar decisões antes de criar código e estabelecer rastreabilidade.

Entregas:

- `AGENTS.md` com stack, convenções, comandos e políticas permanentes;
- `docs/IMPLEMENTATION_STATUS.md` cobrindo integralmente as seções da especificação;
- este plano, `docs/ARCHITECTURE.md` e `docs/FIRESTORE_MODEL.md`;
- registro das tensões conhecidas: convites client-only, consulta de memberships, autorização por role, concorrência/offline, histórico imutável e limpeza sem Cloud Functions;
- definição inicial dos limites de domínio e dos invariantes de dados.

Critério de saída: documentação suficiente para que a Fase 1 não precise improvisar modelo de segurança ou paths Firestore.

## Fase 1 — Foundation

**Objetivo:** criar a aplicação base, compilável, testável e responsiva.

Entregas:

- React + TypeScript strict + Vite 6, fixado para compatibilidade reproduzível com Node 20.12.2 disponível no ambiente (Vite mais novo requer Node 20.19+);
- Chakra UI v3 como sistema visual principal, usando `createSystem`, semantic tokens e `next-themes` para claro/escuro/sistema;
- React Router, providers globais, error boundary e rotas públicas/protegidas vazias de domínio;
- estrutura por feature, aliases TypeScript e fronteiras `app/`, `features/`, `shared/` e `firebase/`;
- AppShell mobile-first, bottom navigation e sidebar desktop, com breakpoints previstos na especificação;
- Vitest + React Testing Library, ESLint, Prettier e scripts obrigatórios;
- configuração Firebase tipada por variáveis de ambiente e `.env.example`, sem secrets;
- helpers fundamentais de moeda BRL, datas pt-BR, normalização de texto e erros, já acompanhados de testes;
- feature flags simples, incluindo autenticação por telefone desativada;
- estados base de loading, empty, erro, confirmação e toast;
- README inicial com instalação e comandos disponíveis nesta fase.

Critérios de saída:

- aplicação abre em 360 px e 1440 px sem quebra estrutural;
- tema claro/escuro/sistema funciona e persiste localmente para o boot;
- lint, typecheck, testes e build passam sem configuração manual além de `.env`.

## Fase 2 — Autenticação e perfil

**Objetivo:** tornar toda a área de produto autenticada e criar o perfil interno mínimo.

Entregas:

- cadastro e login com e-mail/senha;
- login Google, logout e recuperação de senha;
- alteração de senha somente quando o provedor permitir, com reautenticação quando exigida;
- observer central do Firebase Auth, protected routes e redirecionamento pós-login;
- criação idempotente de `users/{uid}` sem sobrescrever preferências existentes;
- perfil e preferências de tema, concluídos e ordenação padrão;
- mapeamento de erros do Firebase para mensagens em português;
- loading states sem flashes de rota privada;
- contrato/feature flag para OTP oficial por telefone, sem implementar telefone + senha;
- preparação do fluxo de exclusão de conta, bloqueando-o quando ainda houver listas compartilhadas sob propriedade do usuário.

Testes principais:

- componentes e fluxos de cadastro, login, recuperação, Google e logout;
- restauração de sessão e proteção de rotas;
- criação/merge idempotente de perfil;
- erros de credencial, rede e provedor.

## Fase 3 — Fundação Firestore

**Objetivo:** estabelecer acesso tipado, segurança executável e dados globais reais.

Entregas:

- Firebase typed converters e schemas Zod nas fronteiras não confiáveis;
- repositories/services sem chamadas Firestore espalhadas em componentes;
- Authentication Emulator e Firestore Emulator configurados;
- `firestore.rules` deny-by-default, helpers de owner/member/role e validação de campos;
- testes iniciais de Rules para isolamento de perfil, dados pessoais, catálogo global e lista privada;
- `firestore.indexes.json` versionado;
- seed idempotente para categorias globais, catálogo global e templates globais;
- scripts `firebase:emulators` e `seed`, com proteção explícita contra seed acidental em produção;
- factories de timestamps/server timestamps e normalização persistida;
- convenções para listeners, paginação, transactions e batched writes;
- documentação de configuração e uso dos emuladores.

Critério de saída: uma conta autenticada lê seed global e seus próprios dados, mas não os de outro usuário; usuário comum não escreve coleção global.

## Fase 4 — Listas, categorias e ciclo de vida

**Objetivo:** implementar o agregado de lista completo, ainda sem depender de catálogo avançado.

Entregas:

- CRUD e validação de lista, com `shopping`, `wishlist`, `gift`, `home` e `generic`;
- registry central de capabilities e terminologia por tipo;
- nome, descrição, categoria opcional, orçamento, sort mode e preferências de concluídos;
- categorias pessoais de tipo `list`, com snapshot legível em listas compartilháveis;
- templates como configuração inicial, nunca como novo tipo;
- home com filtros Todas/Minhas/Compartilhadas, estados vazios e paginação apropriada;
- detalhe/edição, arquivamento e acesso a arquivadas;
- soft delete, restauração, undo e lixeira;
- exclusão permanente confirmada e pipeline de purge resumível, sem deixar subcoleções órfãs;
- status `active`, `completed` e `archived` sem confundi-los com `deletedAt`;
- shell e navegação mobile/desktop conectados às rotas reais;
- regras: somente owner altera metadados, arquiva ou exclui a lista.

Testes principais:

- criação de todos os tipos e avaliação de capabilities;
- categorias e snapshots;
- transições de status, soft delete, restauração e purge;
- acesso privado e tentativas de update por não owner.

## Fase 5 — Catálogo

**Objetivo:** oferecer catálogo reutilizável global e pessoal com privacidade correta.

Entregas:

- busca paginada no catálogo global seedado;
- catálogo pessoal owner-only;
- criação do zero e criação baseada em global com cópia, nunca vínculo mutável;
- edição, favoritos, arquivamento e exclusão aplicável;
- aliases, unidade padrão, categoria, tags e dados normalizados de busca;
- abas Todos/Favoritos/Meus itens e filtro por categoria;
- itens frequentes derivados de uso real, inicialmente com pontuação simples e explicável;
- Rules garantindo que catálogo pessoal e tags privadas nunca sejam consultáveis por outros membros.

Critério de saída: editar o catálogo depois não muda snapshots já presentes em listas.

## Fase 6 — Itens de lista e experiência por tipo

**Objetivo:** completar o uso normal de listas e a adição rápida.

Entregas:

- documentos individuais em `lists/{listId}/items/{itemId}`;
- adição rápida por catálogo global, pessoal, favoritos e criação inline;
- snapshot de nome, categoria e unidade, além de identidade estável do produto;
- quantidade decimal, unidades padrão/pessoais, tags explícitas, notas, prioridade, links validados, estabelecimento, pessoa alvo e status de wishlist;
- preços estimado/pago unitário e total em centavos, com origem calculada/manual preservada;
- marcar/desmarcar com `completedAt` e `completedBy` coerentes;
- comportamento de concluídos (`move_to_bottom`, `keep_position`, `collapse`);
- agrupamento por categoria, filtros contextuais e modos de ordenação;
- drag and drop touch para modo manual e alternativa acessível por teclado;
- drawer/bottom sheet mobile e drawer/modal desktop para detalhes;
- exclusão, undo, restauração e lixeira de itens;
- UX específica de shopping, wishlist, gift, home e generic dirigida por capabilities;
- links externos por abstração de plataforma;
- auto-save com debounce somente nos campos contínuos.

Testes principais:

- adição imediata e criação inline;
- cálculos de quantidade/preço e precedência de total manual;
- filtros, ordenações e agrupamentos;
- campos condicionais por capability;
- conclusão, exclusão e restauração.

## Fase 7 — Compartilhamento, convites e atividade

**Objetivo:** colaboração segura, sem diretório público de contas e sem backend obrigatório.

Entregas:

- membership autoritativa em subcoleção e descoberta por `collectionGroup('members')` com filtro obrigatório pelo próprio `uid`;
- roles owner/editor/viewer com a mesma política na UI e nas Rules;
- tela de membros, alteração editor/viewer, remoção e saída voluntária de não owner;
- convite direcionado a e-mail normalizado, descoberto somente pelo usuário autenticado correspondente;
- convite por link com token Web Crypto de alta entropia, hash como identificador não enumerável, expiração, revogação e uso único;
- aceite/recusa/revogação atômicos, criando o member e consumindo o convite no mesmo batch/transaction;
- consulta de convites pendentes inclusive quando o e-mail não possuía conta no momento da criação;
- indicação discreta de membros por foto/iniciais;
- listeners realtime na lista ativa e activity estruturada/paginada;
- duplicação futura continua privada por padrão; membros só são copiados mediante opção explícita;
- conjunto completo de testes de Rules da seção 103.

Limite deliberado desta fase: “convite por e-mail” é um convite **direcionado pelo endereço e visível dentro do app**. O envio de uma mensagem de e-mail externa não pode ser feito com segredo seguro somente no cliente; fica como extensão futura por Cloud Functions/Extension/provedor, sem ser requisito para aceitar o convite.

## Fase 8 — Compras e estabelecimentos

**Objetivo:** implementar a sessão de compra persistente e colaborativa.

Entregas:

- CRUD/arquivo de estabelecimentos pessoais;
- orçamento e indicadores estimado/comprado/restante, sempre em centavos;
- início online transacional de uma única sessão ativa por lista shopping;
- estabelecimento padrão e override por item;
- tela mobile otimizada para checkbox, quantidade, preço, total e restantes;
- sessão sobrevive a navegação, reload e perda de rede;
- owner controla início/finalização/cancelamento; editores participam alterando itens e preços;
- snapshots provisórios por item durante a sessão;
- confirmação de finalização e tratamento explícito dos pendentes: manter, concluir assim mesmo ou criar nova lista;
- resumo final com estimado, pago e diferença;
- status active/completed/cancelled e commit marker de histórico;
- Rules e testes para impedir duas sessões ativas e mutação de sessão concluída.

Critério de saída: depois de carregada, uma sessão ativa continua útil offline; iniciar e finalizar exigem conexão por envolverem invariantes transacionais.

## Fase 9 — Histórico e preços

**Objetivo:** preservar fatos de compra independentemente da evolução do catálogo/lista.

Entregas:

- histórico paginado de sessões concluídas e tela de detalhe;
- records com snapshots de item, quantidade, unidade, categoria, preço, estabelecimento, data, lista, usuário e referência de catálogo;
- histórico de item por identidade estável, nunca apenas pelo nome atual;
- último, anterior, mínimo, máximo, média e diferença percentual;
- indicação explícita de preços desconhecidos em vez de assumir zero;
- buscas por nome normalizado nos records;
- store/name snapshots imutáveis após conclusão;
- consultas sob demanda, sem listener de histórico infinito;
- testes de cálculos e garantia de que editar catálogo/lista não altera história.

## Fase 10 — Recorrência, frequência e duplicação

**Objetivo:** suportar uso mensal/recorrente sem reutilizar indevidamente a mesma lista.

Entregas:

- recorrência semanal/mensal com intervalo X e validações;
- duplicação seletiva com selecionar todos, somente recorrentes e limpar seleção;
- cópia dos campos permitidos e reset obrigatório de conclusão, preço pago e sessão;
- sugestão segura/editável do próximo mês em português;
- nova lista de usuário que duplicou, privada por padrão;
- opção explícita de copiar editor/viewer, mantendo duplicador como owner;
- sugestões de frequentes baseadas em aparições, recência e última compra, sem algoritmo opaco;
- testes unitários e de componente para todos os resets/cópias.

## Fase 11 — Pesquisa global

**Objetivo:** unir resultados autorizados de listas, catálogo e histórico sem serviço pago.

Entregas:

- interface `SearchService` e adaptador Firestore;
- normalização de caixa, espaços e acentos;
- prefixos limitados de tokens/aliases para busca razoável sem full-text artificial;
- resultados agrupados em Listas, Catálogo e Histórico;
- consultas particionadas pelas memberships autorizadas e merge/ranking no cliente;
- filtros locais adicionais para consultas com vários termos;
- paginação, limites por fonte, empty/error/loading states;
- testes para acentos, aliases, múltiplos termos, autorização e ranking estável.

## Fase 12 — Offline e sincronização

**Objetivo:** validar de ponta a ponta o cenário do supermercado sem sinal.

Entregas:

- cache persistente oficial do Firestore, multiaba quando suportado, com fallback explícito;
- separação entre estado remoto, cache local e metadata de pending writes;
- indicador Sincronizado/Sincronizando/Offline e tentativa secundária de reconexão;
- operações offline essenciais: ler dado já carregado, concluir, quantidade, preço, adicionar item disponível localmente e notas;
- writes pequenos e por campo; nenhuma lista armazena todos os itens no mesmo documento;
- resolução documentada de conflitos por campo/documento e last-write-wins do servidor;
- bloqueio claro de operações transacionais online-only, especialmente início/finalização, aceite de convite e purge;
- testes automatizados onde possível e roteiro manual reproduzível de perda/retorno da rede.

## Fase 13 — PWA

**Objetivo:** gerar web app instalável sem interferir no cache do Firestore.

Entregas:

- manifest, nome, short name, cores, display standalone e ícones definitivos;
- service worker para app shell/assets estáticos e estratégia segura de atualização;
- página/offline shell apropriado;
- exclusão das chamadas/dados Firestore de estratégias próprias de cache;
- teste de instalação, navegação e atualização da PWA;
- documentação de cache de assets versus persistência Firestore.

## Fase 14 — Capacitor e Android

**Objetivo:** distribuir o mesmo frontend como wrapper Android.

Entregas:

- Capacitor inicializado e projeto `android/` versionado;
- `webDir` ligado ao build Vite e scripts `android:sync`, `android:open` e APK debug;
- `PlatformService` para links externos e outras diferenças estritamente de plataforma;
- nenhuma regra de negócio duplicada em Kotlin/Java;
- ícones/splash e configuração de rede compatível com emulador/desenvolvimento;
- README com Node, Java, Android Studio, sync, execução e APK debug;
- smoke test em emulador/dispositivo e validação de persistência offline.

## Fase 15 — Hardening e auditoria final

**Objetivo:** fechar lacunas e provar a entrega integral.

Entregas:

- releitura integral da especificação e auditoria requisito a requisito;
- atualização final de `docs/IMPLEMENTATION_STATUS.md`, sem promover itens parciais;
- suíte unitária para moeda, preço, recorrência, duplicação, roles, busca, filtros, ordenação e comparações;
- suíte de componentes para todos os fluxos exigidos;
- testes de Security Rules cobrindo todos os ataques enumerados;
- smoke E2E com Playwright para login, criar lista, adicionar e concluir item (ou decisão justificada caso a ferramenta se prove inviável);
- responsividade validada em 360, 390, 768, 1024 e 1440 px;
- navegação por teclado, foco, contraste, leitores de tela e touch targets;
- revisão de paginação, listeners, custo e cancelamento de subscriptions;
- fluxos de erros, loading, skeleton, empty state e confirmação;
- validação PWA e Android;
- README e documentação arquitetural completos;
- execução final de lint, typecheck, testes, build, emuladores, Rules tests e fluxos manuais.

Critério de saída: todo requisito está como Implemented ou possui limitação técnica concreta registrada com o que existe e o próximo passo. “Falta de tempo” ou “fora do MVP” não são classificações aceitas.

## Decisões que precisam permanecer visíveis durante a execução

1. **Segurança não pode depender da UI.** Toda role e transição sensível será duplicada nas Rules e testada no Emulator.
2. **Membership tem uma única representação.** `lists/{listId}/members/{uid}` é autoritativa e também é descoberta por collection-group query estritamente limitada a `uid == request.auth.uid`; não existe array `memberUids` nem espelho pessoal para divergir.
3. **Convite client-only não envia e-mail externo.** O alvo é comparado ao e-mail verificado no token; link é capability não enumerável e continua exigindo autenticação.
4. **Sessão concluída é o commit marker do histórico.** Records podem ser preparados enquanto a sessão está ativa, mas somente uma sessão `completed` participa das telas/estatísticas.
5. **Histórico guarda snapshots e não é reescrito.** Renomear catálogo, categoria ou estabelecimento não altera compras antigas.
6. **Offline essencial evita transactions.** Transições globais que exigem invariantes ficam online-only, com feedback claro; edição cotidiana usa writes pequenos e enfileiráveis.
7. **Purge client-side é resumível.** O documento pai só é removido depois das subcoleções, e nenhum cleanup automático ultrapassa dados que o usuário autenticado pode legitimamente excluir.
8. **Dados derivados não autorizam nada.** Contadores e tokens de pesquisa podem ser reparados; documentos de origem e membership autoritativa prevalecem.
