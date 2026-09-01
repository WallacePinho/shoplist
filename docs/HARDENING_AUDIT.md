# Auditoria de hardening

Auditoria estática e automatizada concluída em 2026-09-01 sobre a árvore local.
Este documento registra o que pode ser comprovado no repositório e separa as
validações que ainda exigem navegador ou dispositivo real. Os resultados dos
comandos ficam na matriz `IMPLEMENTATION_STATUS.md`.

## Estados assíncronos e feedback

- `LoadingState` oferece skeletons estruturais de lista, grade de cards e
  formulário/detalhe, todos com `role=status` e `aria-busy`. As telas escolhem a
  forma compatível com o conteúdo; ações demoradas usam `loading`/`loadingText`
  e bloqueiam novo submit.
- `EmptyState` é usado em listas, catálogo, itens, busca, histórico, convites,
  membros, activity, shopping, stores e lixeiras. O texto explica a ausência e
  a ação aparece somente quando existe um próximo passo autorizado.
- `ErrorState`, `mapError` e os mappers de domínio convertem erros Firebase,
  rede, validação, permissão e conflitos em mensagens pt-BR seguras. A busca
  estática não encontrou exposição direta de `error.message` na UI. Mensagens
  verbatim são aceitas somente de classes de erro locais explicitamente
  confiáveis.
- Toasts ficam por feature e são reservados a resultado importante ou undo.
  Marcar/desmarcar item de compra não gera ruído de sucesso. Remover/restaurar
  item só anuncia sucesso depois que a Promise do repository resolve; teste de
  componente prova que uma rejeição não combina sucesso com erro e não revela
  detalhes técnicos.
- Confirmações cobrem purge, remoção de membro/saída, exclusão de lista/store,
  finalização inconsistente, descarte de writes no logout e exclusão de conta.
  Ações reversíveis cotidianas não abrem modal sem necessidade.

## Validação de fronteiras

- Schemas Zod cobrem e-mail, URL HTTP(S), nomes, descrição/notas, quantidade,
  centavos inteiros, orçamento, recorrência, unidades, tags, stores, convites e
  documentos persistidos.
- Mensagens de campos editáveis são localizadas em pt-BR; `mapError` preserva o
  primeiro issue validado sem repassar a representação interna do Zod.
- Converters tipados rejeitam documentos Firestore malformados e repositories
  validam IDs/commands antes da gravação.
- Dinheiro permanece em centavos inteiros e parsing/formatting ficam
  centralizados; links externos aceitam apenas HTTP(S).

## Listeners, paginação e writes

- A inspeção encontrou 25 pontos `onSnapshot`, todos nos repositories. Eles
  cobrem perfil, memberships/listas acessíveis, lista/itens/membros ativos,
  catálogo/referências pessoais, sessão ativa, convites recentes e activity
  limitada; hooks e repositories devolvem/cancelam unsubscribe ao desmontar ou
  trocar a origem observada.
- Um teste dedicado troca a origem observada e desmonta o hook, comprovando que
  cada listener recebe exatamente um unsubscribe. A reconexão não cria um novo
  listener da aplicação: o `onSnapshot` permanece registrado e o próprio SDK
  retoma a stream.
- Histórico e comparação de preços usam `getDocs`, `limit` e cursores
  `startAfter`; busca consulta somente fontes autorizadas e candidatos
  limitados. Activity antiga usa paginação sob demanda.
- Foram encontrados 37 limites explícitos em queries/cleanup e 11 cursores
  `startAfter`. Purges e migrações usam páginas/batches; nenhum histórico
  cresce em um listener ilimitado.
- Busca global usa debounce de 300 ms, catálogo/quick add usam debounce e o
  autosave de detalhes usa 800 ms. Checkbox, quick add e ações discretas gravam
  imediatamente; nenhum campo contínuo grava a cada tecla.
- As superfícies funcionais usam lazy loading por rota; detalhe/membros de lista
  isolam também itens, compra e activity. Imports diretos impedem barrels de UI
  de recolocar essas telas no grafo inicial.
- O build separa React, Chakra, Zod e os SDKs Firebase em chunks estáveis. Depois
  da auditoria, o `index` caiu de 521,28 kB para 296,93 kB minificados; o maior
  chunk é Firestore com 479,08 kB. O build não emite warning de tamanho. O
  profiling em navegador permanece no roteiro manual para observar execução e
  rede reais, não como substituto desta inspeção estrutural.

## Segurança e privacidade

- Rules negam por padrão e vinculam leitura/escrita à conta própria ou à
  membership da lista. Viewer não escreve e operações owner-only permanecem
  também nas Rules.
- Catálogo pessoal, categorias, unidades, tags e stores não são copiados para
  outro usuário; listas/históricos compartilham somente snapshots necessários.
- Convites por e-mail exigem claim verificado e normalizado. Link usa token
  aleatório cujo hash é o ID, nunca permite listagem e só concede acesso após
  autenticação e aceite atômico autorizado.
- Exclusão de conta exige reautenticação recente e lock `preflight → deleting`,
  congela corridas de membership e faz cleanup retomável.
- O ciclo integrado de Auth + Firestore Emulator passou 69 cenários, incluindo
  isolamento entre contas, papéis, catálogos, convites, revogação, histórico,
  busca, duplicação, shopping e exclusão de conta maliciosa/interrompida.
- `.env.example` contém somente configuração pública esperada; nenhum secret,
  `google-services.json` ou credencial é versionado.
- `npm audit --omit=dev` encontra zero vulnerabilidades de produção e não há
  finding alto/crítico na árvore completa. Restam 11 findings moderados de
  `uuid` exclusivamente na cadeia do Firebase CLI 14; a correção automática
  exige a major 15 e Java 21. O CLI fica restrito a seed/Emulator local e sua
  atualização será feita junto da migração explícita de runtime, sem `--force`.

## Escopo e placeholders

- Não existem telas centrais placeholder, TODO/FIXME/HACK de produto, mocks
  permanentes ou arquivos CSS em `src`. Fixtures/stubs ficam somente em testes.
- Não há Tailwind, React Native, Storage/fotos, FCM/push, barcode, backend
  próprio, analytics complexo, busca paga, exportação ou i18n completa.
- O frontend React/Vite é único para Web, PWA e Capacitor Android.

## Evidência de plataforma

- PWA: build e verificador local confirmam manifest standalone, ícones
  192/512/maskable, 62 URLs únicas no precache, fallback de deep link e ausência
  de endpoints Firebase no worker. Preview respondeu shell, deep link, manifest,
  worker e PNG com HTTP 200 e MIME correto.
- Android: `npm run android:sync` recompilou e copiou o mesmo `dist/`, atualizou
  o plugin Browser e encerrou com código 0. `assembleDebug` chegou à resolução
  das tasks, mas o runner não possui Android SDK/`ANDROID_HOME`/`sdk.dir`; APK e
  testes em API 23/35 continuam externos.

## Validações necessariamente manuais pendentes

- fluxos completos com credenciais Firebase reais, inclusive Google;
- matriz visual/responsiva em 360, 390, 768, 1024 e 1440 px;
- contraste, leitor de tela, teclado completo, zoom e touch targets reais;
- PWA instalada em modo standalone, IndexedDB e ciclo offline/reconexão entre
  dois clientes;
- profiling de listeners/render/bundle em browser;
- APK, API 23/35, background/retorno, link externo e Google no Android.

O roteiro reproduzível está em `MANUAL_VALIDATION.md`. Nenhum item que depende
dessas provas deve ser promovido a `Implemented` somente por esta auditoria.
