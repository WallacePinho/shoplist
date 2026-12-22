# Junto Lista

Aplicativo mobile-first de listas pessoais e compartilhadas para compras,
wishlists, presentes, casa e listas genéricas. O mesmo frontend React é
distribuído na web, como PWA e dentro do wrapper Android do Capacitor.

O produto completo está definido em
[`docs/SPECIFICATION.md`](docs/SPECIFICATION.md). O andamento requisito a
requisito fica em
[`docs/IMPLEMENTATION_STATUS.md`](docs/IMPLEMENTATION_STATUS.md).

## Stack

- React, TypeScript strict e Vite 6;
- Chakra UI v3 e React Router;
- Firebase Authentication e Cloud Firestore;
- Vitest, React Testing Library, ESLint e Prettier;
- PWA e Capacitor Android.

Vite 6 está fixado porque o ambiente de referência usa Node 20.12.2. Uma versão
mais recente do Vite exige Node 20.19+.

## Requisitos

- Node.js 20.9 ou superior (Node 20.12.2 é a referência atual);
- npm 10 ou superior;
- Firebase CLI (instalado como dependência de desenvolvimento);
- para Android: Android Studio 2024.2.1+, Android SDK API 23+ e o JDK fornecido
  pelo Android Studio para Capacitor 7.

## Instalação

```bash
npm install
cp .env.example .env.local
```

Preencha as variáveis Firebase do seu projeto em `.env.local`. Chaves de config
web identificam o projeto, mas não substituem Security Rules; nunca coloque
credenciais administrativas no frontend.

## Desenvolvimento e qualidade

```bash
npm run dev
npm run lint
npm run typecheck
npm run test
npm run build
npm run preview
```

`npm run test:watch` mantém o Vitest observando alterações. Os quatro comandos
de qualidade (`lint`, `typecheck`, `test`, `build`) devem passar ao fim de cada
fase.

Para auditar dependências de produção, execute `npm audit --omit=dev`. A cadeia
atual do aplicativo não possui findings; os findings moderados remanescentes no
audit completo pertencem ao Firebase CLI 14 e a decisão de migração para CLI
15/Java 21 está registrada em `docs/SECURITY.md`.

## Firebase Emulator

Authentication, Firestore, Rules e os índices locais estão configurados em
`firebase.json`, `firestore.rules` e `firestore.indexes.json`:

```bash
npm run firebase:emulators
```

Use `VITE_USE_FIREBASE_EMULATORS=true` em `.env.local`. As portas padrão do
projeto são configuráveis pelas variáveis documentadas em `.env.example`. Os
emuladores nunca são conectados implicitamente em produção.

Os testes de Rules são executados dentro do ciclo dos emuladores:

```bash
npm run firebase:emulators:exec
```

Esse comando sobe Authentication e Firestore no projeto isolado
`shoplist-local`, executa a suíte de segurança e encerra os processos ao final.
O launcher remove uma variável `DEBUG` herdada de editores antes de iniciar o
Firebase CLI; isso evita que o buffer de traces do Emulator cresça até o limite
gRPC sem alterar o nível de log da aplicação.

## Seed

Com o Firestore Emulator em execução, carregue as categorias, os produtos e os
templates globais idempotentes com:

```bash
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 npm run seed
```

O seed grava 50 documentos e pode ser repetido sem duplicá-los. Fora do
Emulator ele exige credenciais administrativas, `FIREBASE_PROJECT_ID`,
`SHOPLIST_ALLOW_PRODUCTION_SEED=true` e
`SHOPLIST_SEED_CONFIRM_PROJECT=<project-id>`. As duas confirmações são
intencionais: nenhum seed roda durante instalação/build nem escolhe um projeto
de produção implicitamente.

Para um gate automatizado local, `npm run seed:verify` exige o Emulator e
confere as contagens das três coleções globais, além de documentos canônicos.
O gate de release executa `seed` duas vezes antes dessa verificação para provar
que a segunda passagem não cria duplicatas.

## PWA

O service worker armazena somente o shell e assets. Dados offline pertencem ao
cache persistente oficial do Firestore; as duas estratégias não se interceptam.

Gere os ícones determinísticos e sirva um build de produção:

```bash
npm run icons:generate
npm run build
npm run pwa:verify
npm run preview
```

Em Chrome/Edge, abra a URL exibida pelo preview em `localhost`, confira
**Application > Manifest** e **Service Workers** no DevTools e use a ação
**Instalar Junto Lista** do navegador. A janela instalada deve abrir em modo
standalone. Para validar o shell offline, visite a aplicação uma vez, marque
**Offline** em **Network**, recarregue e confirme que a rota abre. Dados de
domínio só estarão disponíveis se o Firestore já os tiver colocado no cache.

O registro usa atualização automática: ao publicar um novo build, o service
worker remove caches antigos e assume as novas abas. Para inspecionar um ciclo
limpo, use **Application > Storage > Clear site data**; isso também remove o
cache local do Firestore e não deve ser feito com escritas pendentes importantes.

## Android

O wrapper Capacitor fica em `android/`, usa o application ID
`br.com.juntolista.app`, `minSdk 23`, `compileSdk/targetSdk 35` e empacota o
mesmo `dist/` da PWA. Instale Android Studio 2024.2.1 ou superior, Android SDK
Platform 35/Build Tools e JDK 17 (o runtime incluído no Android Studio é
adequado). Ao abrir o projeto pela primeira vez, confirme o SDK; o Android
Studio cria `android/local.properties` com `sdk.dir`, arquivo local que não deve
ser versionado.

Para sincronizar, abrir e gerar um APK debug:

```bash
npm run android:sync
npm run android:open
npm run android:apk
```

O último comando gera um APK debug em
`android/app/build/outputs/apk/debug/app-debug.apk`. A pasta `android/` é apenas
wrapper: regras de negócio permanecem em TypeScript.

Se o Gradle informar `SDK location not found`, abra `android/` no Android Studio
ou configure o caminho local do SDK. Se informar que não encontra Java, selecione
o JDK 17 em **Settings > Build Tools > Gradle**. O projeto baixa Gradle 8.11.1 e
dependências Maven na primeira compilação, portanto esse primeiro build exige
rede. Autenticação Google no app nativo também exige cadastrar no Firebase o
package ID e os fingerprints do certificado; nenhum `google-services.json` ou
secret deve ser versionado sem uma decisão explícita de ambiente.

## Arquitetura e segurança

- código organizado por feature em `src/features`;
- UI não faz chamadas Firestore diretamente; repositories vivem em
  `src/firebase/repositories`;
- membership em `lists/{listId}/members/{uid}` é a única fonte de autorização;
- itens e históricos são documentos separados e preservam snapshots;
- Security Rules negam por padrão e são testadas no Emulator;
- operações cotidianas usam persistência offline; transactions sensíveis exigem
  conexão.
- exclusão de conta exige reautenticação recente, congela corridas de
  membership, limpa dados de forma paginada/retomável e só então remove a
  credencial Auth.

Leia também:

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- [`docs/FIRESTORE_MODEL.md`](docs/FIRESTORE_MODEL.md)
- [`docs/SECURITY.md`](docs/SECURITY.md)
- [`docs/OFFLINE_STRATEGY.md`](docs/OFFLINE_STRATEGY.md)
- [`docs/SHARING.md`](docs/SHARING.md)
- [`docs/IMPLEMENTATION_PLAN.md`](docs/IMPLEMENTATION_PLAN.md)
- [`docs/MANUAL_VALIDATION.md`](docs/MANUAL_VALIDATION.md)
- [`docs/HARDENING_AUDIT.md`](docs/HARDENING_AUDIT.md)

## Licença

Este projeto está licenciado sob a licença MIT.
Consulte o arquivo [LICENSE](LICENSE) para mais detalhes.