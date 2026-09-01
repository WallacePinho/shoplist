# Compartilhamento e convites

## Descoberta e autorização

A descoberta usa `collectionGroup('members')` com a restrição
`uid == request.auth.uid`. Security Rules v2 repetem a mesma condição para a
collection-group query. O cliente obtém os IDs das listas pelos paths dos
memberships e então lê/escuta cada documento de lista diretamente; essas
leituras também exigem `lists/{listId}/members/{uid}` nas Rules.

Essa escolha evita tanto um map gigante quanto um array paralelo de UIDs no
documento principal. É importante porque Rules não são filtros: um array usado
para consultar listas precisaria participar da própria condição de leitura e se
tornaria uma segunda fonte de autorização. O pequeno custo de leituras diretas
é preferível à inconsistência e é limitado/paginado na home.

## Membership

Cada membership registra `uid`, `role`, datas, remetente e, quando aplicável,
`invitationId`. O owner também possui um documento de membership. O
`ownerUid` duplicado na lista facilita invariantes administrativas, mas não
substitui o membership para leitura.

Perfis públicos não são criados. Para avatares de membros, o membership guarda
snapshot mínimo (`displayName`, `photoURL`) autorizado no momento do aceite; a
foto pode ficar ausente e a UI usa iniciais. O cabeçalho da lista observa esses
memberships e mostra o grupo apenas quando há mais de uma pessoa, mantendo a
indicação discreta sem consultar perfis ou catálogos privados.

Categorias pessoais usadas em uma lista preservam `categoryNameSnapshot`, e o
histórico preserva snapshots do item e estabelecimento. Tags privadas do
catálogo pessoal nunca são copiadas automaticamente: somente tags adicionadas
explicitamente ao item da lista são compartilhadas.

## Fluxo por e-mail

1. Owner informa e-mail e papel editor/viewer.
2. O cliente normaliza o e-mail e cria convite pendente, sem procurar conta.
3. Após login, o destinatário consulta convites com igualdade pelo próprio
   e-mail autenticado.
4. Aceitar cria membership e consome o convite atomicamente; recusar muda apenas
   o estado.
5. Owner pode revogar enquanto pendente. Convite vencido é apresentado como
   expirado e não pode ser consumido.

## Fluxo por link

1. Owner escolhe o papel.
2. Web Crypto gera token aleatório; SHA-256(token) vira o ID do convite.
3. O link contém o token bruto e o Firestore guarda somente seu hash/ID.
4. Após autenticação, o cliente calcula o hash, busca diretamente esse documento
   e exibe os snapshots mínimos.
5. Aceitar cria membership e marca o convite como aceito. Nova tentativa falha.

## Colaboração realtime

A lista aberta escuta documento, itens, membros e sessão ativa. Activity é
registrada apenas para adicionar/alterar/concluir/reabrir/remover item, mudanças
de membro e início/fim de compra. O feed é paginado, possui retenção limitada e
não pretende ser auditoria jurídica. Writes usam updates
granulares, batches ou transactions conforme a invariância; viewers recebem UI
somente leitura e também são bloqueados pelas Rules.

## Duplicação compartilhada

A cópia pertence sempre a quem duplicou. Por padrão só ele é membro. Se escolher
copiar participantes, editor/viewer são recriados na nova lista; o owner antigo
não mantém papel de owner automaticamente. Convites pendentes e activity nunca
são copiados.

A cópia de participantes integra o mesmo protocolo retomável da lista: cada UID
é determinístico e o cursor de membros avança em transaction. Participantes só
são materializados depois dos itens; enquanto o ledger ainda está `copying`, a
UI do destino não oferece edição ou gestão de membros como se a cópia estivesse
pronta.

## Exclusão de conta e dados compartilhados

Uma conta não pode entrar em exclusão irreversível enquanto for owner de lista
com outro membro. O `preflight` congela o conjunto durante a segunda verificação:
aceites de convites na lista do owner e novas memberships para o UID em exclusão
são negados pelas Rules. Se ainda houver participante, o preflight é removido e
nenhum dado da lista é alterado.

Quando elegível, a conta sai das listas de terceiros e perde imediatamente o
acesso, mas não apaga activity, compras ou preços controlados pelo outro owner.
Esses documentos preservam somente os snapshots já compartilhados. Convites
enviados e convites em que a conta respondeu são removidos; convites recebidos
por e-mail são removidos apenas quando o claim desse e-mail está verificado.
