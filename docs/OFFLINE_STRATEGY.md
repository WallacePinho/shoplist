# Estratégia offline

O cenário prioritário é continuar uma compra com perda temporária de conexão.
Não há banco paralelo: dados de domínio usam a persistência oficial do Cloud
Firestore; o service worker da PWA armazena somente o shell e assets estáticos.

## Persistência

- A aplicação inicializa o Firestore com cache persistente e coordenação entre
  abas quando suportados pelo navegador.
- Se a persistência não estiver disponível, faz fallback controlado para cache
  em memória e comunica a limitação sem impedir o uso online.
- Auth usa persistência local oficial.
- O service worker não intercepta nem tenta armazenar respostas do Firestore,
  Authentication ou outros endpoints do Firebase.
- Em logout/troca de conta, a aplicação primeiro verifica writes pendentes. Se
  estiver online, aguarda confirmação; se estiver offline, pede decisão clara
  antes de sair. Em seguida encerra a instância e limpa a persistência local
  antes de permitir outra identidade, evitando dados cruzados em dispositivo
  compartilhado.

## Operações suportadas sem rede

Quando a lista e os dados auxiliares já foram carregados, o usuário pode:

- ler a lista;
- marcar e reabrir itens;
- alterar quantidade, preço e observações;
- adicionar itens presentes no cache ou criar um item textual;
- continuar uma sessão já iniciada.

Operações que dependem de uma verificação global imediata — convite, exclusão
permanente, exclusão de conta e finalização composta muito grande — pedem
conexão. A UI explica o motivo.

Excluir conta não começa offline e nunca descarta silenciosamente a fila local.
O coordenador aguarda os writes existentes, executa o cleanup Firestore ainda
autenticado, aguarda novamente qualquer write do próprio cleanup, encerra a
instância, limpa o IndexedDB e só então chama `deleteUser`. Se terminar/limpar o
cache falhar, a credencial permanece e o app recarrega para obter uma instância
Firestore nova; o lock/preflight permite retomar sem apresentar uma conta
parcial como concluída. Se `deleteUser` falhar depois da limpeza, o tombstone
impede recriar o perfil no próximo observer e uma nova reautenticação conclui a
credencial.

## Estado de sincronização

O indicador modela separadamente conectividade, origem/staleness do snapshot e
fila de escrita. `fromCache` sozinho não significa que o aparelho está offline:
um snapshot inicial pode vir do cache enquanto o servidor é consultado.

- **Sincronizado**: houve confirmação recente do servidor e não há escrita local
  pendente;
- **Sincronizando...**: há escrita local ou revalidação aguardando confirmação;
- **Offline**: ausência de rede informada pelo navegador/SDK ou erro confirmado;
  alterações compatíveis continuarão na fila automática.

A UI pode indicar separadamente "dados do cache" quando ainda não recebeu
confirmação atual do servidor, sem chamar isso automaticamente de offline.

"Tentar sincronizar agora" apenas revalida conectividade/reativa a rede do SDK;
salvar nunca depende dessa ação manual.

## Conflitos

- Cada item, sessão, membro e atividade é um documento separado.
- Updates enviam somente campos alterados; formulários contínuos usam debounce.
- Campos de auditoria recebem `updatedAt` e `updatedBy`.
- Marcar item é idempotente e registra autor/data da última transição.
- Contadores/totais da Home usam incrementos concorrentes no mesmo batch do
  item, portanto entram na mesma fila offline; `summaryMutationItemId` permite
  identificar e reparar a contribuição sem transformar o summary em autoridade.
- Início de sessão e outras invariantes usam transactions e exigem conexão;
  transactions do Firestore não rodam offline nem sobrevivem ao fechamento. Um
  protocolo explicitamente idempotente pode ser retomado pela aplicação quando
  documentado, como na finalização em blocos e na duplicação seletiva. A
  duplicação exige conexão para iniciar/retomar, conserva uma chave estável no
  mesmo submit e mostra qualquer destino `copying` como incompleto em vez de
  prometer conclusão local.
- Ordenação manual atualiza apenas os itens afetados em batch.
- Em edição concorrente do mesmo campo, prevalece o último write aceito pelo
  Firestore. Não há merge textual enganoso; a tela realtime mostra o valor
  confirmado mais recente.
- Snapshots de histórico nunca são derivados novamente do item atual.

Se uma alteração feita offline for rejeitada pelas Rules ao reconectar (por
exemplo, porque o membro foi removido), listeners retomam o valor confirmado e
o SyncStatus apresenta erro acionável. Quando houver conteúdo textual/preço
digitado recuperável, a aplicação mantém uma cópia local temporária para copiar
ou reaplicar em local autorizado; nunca afirma que a alteração foi sincronizada.

## Cache e volume

Listeners realtime ficam limitados à lista ativa, seus itens e à sessão ativa.
Histórico, preços e activity antiga são paginados e carregados sob demanda. Toda
subscription é cancelada ao trocar de rota ou lista.

## Limitações deliberadas

O primeiro acesso a uma lista, catálogo ou rota ainda exige rede se o conteúdo
nunca esteve no cache. A PWA consegue abrir o shell offline, mas não inventa
dados ausentes. Limpeza de soft delete e exclusões permanentes não são
executadas offline.
