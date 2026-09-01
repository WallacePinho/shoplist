# AGENTS.md

Estas instruções valem para todo o repositório. `docs/SPECIFICATION.md` é a fonte de verdade do produto: leia-a integralmente antes de implementar ou revisar funcionalidades. Não reduza requisitos a um MVP, não substitua integrações possíveis por mocks permanentes e não declare como concluído algo parcial ou apenas simulado.

## Stack e limites

- Use React, TypeScript strict, Vite, Chakra UI, React Router, Firebase Authentication, Cloud Firestore, Firebase Emulator Suite, PWA/Vite e Capacitor Android.
- Use Vitest, React Testing Library, ESLint e Prettier. React Hook Form, Zod, date-fns e typed converters são preferíveis quando agregarem valor claro.
- Chakra UI é a abordagem visual obrigatória: componha a interface com componentes Chakra, theme central e semantic tokens.
- Não use Tailwind. Não use CSS próprio como abordagem principal e evite arquivos `.css`; aceite CSS adicional somente para uma necessidade técnica que Chakra não resolva razoavelmente.
- O frontend React é único para Web, PWA e Android. Não duplique regras de negócio em `android/` e não introduza React Native ou backend tradicional próprio.
- Não adicione fotos/Storage, push/FCM, scanner de código de barras, busca paga, exportação ou i18n completa como parte da versão inicial, salvo mudança explícita da especificação.

## Convenções de código e domínio

- Código, nomes de tipos e identificadores em inglês; textos da interface em português brasileiro. Mantenha strings de UI separadas das regras de domínio.
- Mantenha `strict` habilitado. Não use `any`; modele dados com tipos explícitos, unions discriminadas e validação Zod nas fronteiras apropriadas.
- Prefira regras de negócio puras e testáveis. Centralize capacidades de tipos de lista; não espalhe condicionais baseadas em `list.type` pela aplicação.
- Represente dinheiro em centavos inteiros, nunca em ponto flutuante. Centralize parsing, formatação e cálculos monetários.
- Use Firestore `Timestamp`/server timestamps quando apropriado. Preserve autoria e atualização (`createdBy`, `updatedBy`, `completedBy`) onde o domínio exigir.
- Use soft delete nas entidades previstas e exija confirmação para destruição permanente. Arquivamento, conclusão e exclusão são estados distintos.
- Valide e normalize e-mail, URL, quantidade, preço, orçamento, nomes e termos de busca de forma centralizada.
- Considere acessibilidade, mobile first e os estados loading, empty, error e offline em cada fluxo. Ações por gesto nunca podem ser o único caminho disponível.

## Arquitetura

- Organize prioritariamente por feature/domínio em `src/features/`; reserve `src/app/` para composição, router, providers, theme e config, e `src/shared/` apenas para código realmente transversal.
- Mantenha integração Firebase em `src/firebase/`, separando config, converters e repositories. Evite diretórios globais gigantes de components, hooks, services ou pages.
- Componentes não acessam Firestore diretamente. Toda persistência e consulta passa por repositories/services tipados, por exemplo `ListRepository`, `ListItemRepository`, `CatalogRepository`, `InvitationRepository`, `PurchaseRepository` e `PriceHistoryRepository`.
- Componentes não devem conhecer paths ou detalhes de serialização do Firestore. Use typed converters e valide dados persistidos nas fronteiras relevantes.
- Cada item, membro, sessão e atividade deve ser documento independente conforme o modelo documentado; nunca armazene todos os itens de uma lista em um único documento.
- Use listeners realtime apenas para dados ativos que precisam deles; históricos devem ser paginados e carregados sob demanda. Cancele subscriptions corretamente.
- Prefira updates pequenos e idempotentes. Use transactions ou batched writes em invariantes e operações sensíveis, como sessão ativa única, aceite de convite e mudanças coordenadas.
- Evite abstrações prematuras, mas preserve interfaces substituíveis onde a especificação as requer, como `SearchService` e `PlatformService`.

## Firestore, segurança e privacidade

- Firestore Security Rules são parte da funcionalidade, não um complemento. Toda autorização exibida na UI deve ser aplicada também nas Rules; nunca confie apenas no cliente.
- Usuários acessam somente seus dados próprios ou listas das quais são membros. Catálogo, categorias, unidades, tags e estabelecimentos pessoais são privados ao owner.
- Catálogo e categorias globais são legíveis apenas por usuários autenticados e não são graváveis por usuários comuns.
- Modele membership em `lists/{listId}/members/{uid}` e aplique `owner`, `editor` e `viewer` conforme a especificação. Viewer nunca escreve; editor não executa ações exclusivas do owner.
- Convites não podem permitir enumeração de contas ou acesso arbitrário. Normalize e-mail; verifique destinatário; use tokens criptograficamente seguros, expiráveis, revogáveis, de uso único e preferencialmente persistidos como hash.
- Não exponha catálogo pessoal nem dados pessoais desnecessários em listas compartilhadas. Um link de convite nunca concede leitura sem autenticação e aceite autorizado.
- Não versione secrets. Mantenha somente chaves esperadas e flags públicas em `.env.example`; seeds nunca rodam automaticamente em produção.
- Versione `firestore.rules`, `firestore.indexes.json` e testes das Rules. Valide no Emulator, no mínimo, isolamento entre usuários, papéis, catálogos, convites e revogação de acesso.

## Offline, snapshots e consistência

- Use a persistência offline oficial do Firestore; não crie banco paralelo. O service worker da PWA faz cache de assets e não substitui a persistência do Firestore.
- Operações essenciais sobre dados previamente carregados devem continuar offline e sincronizar automaticamente ao reconectar. A UI deve distinguir `Sincronizado`, `Sincronizando...` e `Offline`.
- Minimize conflitos com documentos separados, writes pequenos e campos independentes. Não sobrescreva documentos completos sem necessidade.
- Itens de lista persistem snapshot suficiente do catálogo. Categorias compartilhadas preservam nome; históricos preservam nome do item, unidade, categoria, estabelecimento, preço, data, lista e usuário relevantes.
- Alterar ou excluir catálogo, categoria ou estabelecimento atual nunca pode tornar listas e históricos antigos semanticamente incorretos.
- Documente a estratégia de conflitos e qualquer limitação de limpeza oportunística de soft deletes; Cloud Functions não podem ser requisito obrigatório nesta versão.

## Testes e gates obrigatórios

- Adicione testes proporcionais a cada alteração. Priorize regras de moeda e preço, recorrência, duplicação seletiva, permissões, busca, filtros, ordenação, comparação de preços e validações.
- Cubra fluxos críticos com testes de componentes e valide Security Rules com Firebase Emulator. Não use mocks para provar uma integração que deve ser validada no Emulator.
- Ao final de cada fase e antes de entregar, execute e corrija integralmente:

  ```bash
  npm run lint
  npm run typecheck
  npm run test
  npm run build
  ```

- Quando houver mudança em Firebase, Rules, PWA ou Android, valide também o Emulator e os testes de segurança, a instalação PWA e/ou o sync/build do Capacitor conforme o escopo.
- Não avance deixando falhas conhecidas nos gates. Se uma validação não puder ser executada, registre a limitação e o próximo passo em `docs/IMPLEMENTATION_STATUS.md`.
- Feature flag só conta como implementada quando controla a integração real e os estados ligado/desligado possuem teste; não mantenha flags mortas.
- Audite dependências de produção com `npm audit --omit=dev`. Não use `npm audit fix --force` nem faça upgrade de major/toolchain sem documentar compatibilidade e repetir os gates correspondentes.

## Comandos do projeto

O projeto deve manter scripts equivalentes a:

```bash
npm run dev
npm run build
npm run preview
npm run lint
npm run typecheck
npm run test
npm run test:watch
npm run firebase:emulators
npm run seed
npm run android:sync
npm run android:open
```

Consulte o `README.md` para ambiente, Emulator, seed, Rules, PWA e Android. Não altere silenciosamente a semântica desses comandos; atualize o README ao fazê-lo.

## Documentação e rastreabilidade

- Mantenha `docs/IMPLEMENTATION_STATUS.md` atualizado na mesma mudança de código. Use estados rastreáveis e nunca marque `Implemented` para mocks, stubs, UI sem persistência/segurança ou implementação parcial.
- Registre decisões importantes e desvios justificados em `docs/ARCHITECTURE.md`, `docs/FIRESTORE_MODEL.md`, `docs/SECURITY.md`, `docs/OFFLINE_STRATEGY.md` e `docs/SHARING.md`, consolidando somente quando isso aumentar a clareza.
- Atualize o `README.md` quando mudar setup, variáveis, scripts, Emulator, seed, testes, PWA, Rules ou Android.
- Antes de declarar o produto concluído, faça a auditoria requisito a requisito de `docs/SPECIFICATION.md`, classifique pendências explicitamente e execute toda a validação final exigida nela.
- Não descreva arquivos como versionados antes de eles entrarem no Git. Quando o usuário autorizar commits, agrupe-os por dependência/área, não altere datas para simular uma cronologia e nunca faça push sem solicitação explícita.
