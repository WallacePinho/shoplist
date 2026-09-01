# Roteiro de validação manual

Este roteiro complementa testes unitários, de componentes e do Firebase
Emulator. Ele não converte uma verificação não executada em concluída: resultados
devem ser registrados em `docs/IMPLEMENTATION_STATUS.md` com data, ambiente e
evidência.

## Preparação

1. Use as versões de Node/JDK/Android documentadas no README.
2. Copie `.env.example` para `.env.local` e habilite os emuladores.
3. Execute `npm run firebase:emulators` e, em outro terminal, `npm run seed`.
4. Execute `npm run dev` para fluxos de desenvolvimento e `npm run preview`
   após `npm run build` para PWA.
5. Crie duas contas verificadas, uma owner e outra editor/viewer.

Nunca use dados pessoais reais no projeto local.

## Fluxos funcionais

- Autenticação: cadastro, verificação, login, Google quando configurado, reset,
  alteração de senha, logout sem writes e logout com fila offline.
- Listas: criar os cinco tipos, editar, categorizar, arquivar, excluir,
  restaurar, purge e criar por cada template.
- Itens: adição rápida global/pessoal/textual, todos os campos opcionais,
  conclusão/reabertura, filtros, agrupamentos, drag/touch e alternativa por
  teclado, soft delete/restauração/purge.
- Compartilhamento: convite por e-mail verificado e por link, expiração,
  revogação, aceite único, editor/viewer, saída e remoção com atividade.
- Compra: iniciar como owner, impedir segunda sessão, editar preços/quantidade e
  lojas, continuar após sair da tela, finalizar com e sem pendentes, cancelar e
  retomar finalização interrompida.
- Histórico: abrir snapshot, conferir item/loja/lista/ator/data, paginação,
  pesquisa de preço, mínimo/máximo/média/variação e unidades incompatíveis.
- Duplicação: seleção vazia/parcial/todos/recorrentes, nome mensal editável,
  reset dos campos de compra e cópia de membros somente por opt-in.
- Busca: acentos, aliases, múltiplos termos e grupos de listas, catálogo e
  histórico, incluindo continuidade/paginação.

### Exclusão de conta

1. Com uma lista própria compartilhada, tente excluir: confirme blocker, lista
   intacta e uso normal ainda possível.
2. Remova o compartilhamento, deixe também uma membership em lista alheia e
   crie catálogo, referências, convite e lista particular com sessão/histórico.
3. Em conta por senha, confirme que senha errada não cria lock; em conta Google,
   cancele e repita o popup de reautenticação.
4. Digite `EXCLUIR`, acompanhe o progresso e confirme que a sessão Auth termina,
   a credencial não entra novamente e dados particulares não permanecem no
   Emulator. Na lista alheia, confirme remoção da membership e retenção dos
   snapshots históricos.
5. Repita offline e confirme zero mutação. Repita com outra aba aberta para
   exercitar falha de limpeza do IndexedDB; feche a aba, recarregue e retome.
6. Interrompa o processo após uma lista entrar em `purging`; reabra, reautentique
   e confirme conclusão idempotente sem subcoleções órfãs.

## Offline e reconexão

1. Abra uma lista shopping e seus itens online; inicie a sessão online.
2. No DevTools, desconecte a rede sem desabilitar IndexedDB.
3. Confirme que o shell e os dados já carregados continuam visíveis.
4. Marque/reabra item, altere quantidade, preço e observação e adicione um item
   já disponível no cache.
5. Confirme estado **Offline** e writes pendentes, sem alegação de sincronizado.
6. Recarregue/feche e abra a PWA; confirme preservação da sessão ativa e fila.
7. Reconecte e aguarde envio automático; valide dados em uma segunda sessão e
   retorno a **Sincronizado** somente após snapshot de servidor.
8. Repita removendo o membro enquanto ele está offline; ao reconectar, confirme
   rollback/erro acionável e ausência de falso sucesso.
9. Com write pendente offline, tente logout: cancelar preserva a fila; confirmar
   descarte limpa o cache antes de outra identidade.

## Responsividade e acessibilidade

Executar em 360, 390, 768, 1024 e 1440 px:

- ausência de overflow horizontal e conteúdo/ações não cortados;
- navegação mobile/desktop, dialogs, drawers e teclado virtual;
- foco visível e ordem lógica; Enter/Espaço/Escape; foco devolvido ao fechar;
- labels acessíveis para ícones, inputs e checkboxes;
- ações de swipe/drag também disponíveis por botão/teclado;
- estados loading/empty/error/offline não dependem somente de cor;
- contraste dos temas claro, escuro e sistema e zoom a 200%.

## PWA

- DevTools confirma manifest válido, ícones any/maskable e service worker ativo;
- instalação abre em modo standalone e mantém rotas/deep links;
- atualização não perde formulário ou write pendente;
- cache do worker contém somente shell/assets, nunca endpoints Firebase;
- limpar dados do site é apresentado como ação destrutiva quando houver writes.

## Android

1. Execute `npm run android:sync` e `npm run android:apk`.
2. Instale o APK debug em emulador/dispositivo API 23 e API 35.
3. Valide login e Google após configurar package name/SHA no Firebase.
4. Repita o roteiro offline, background/retorno e encerramento do processo.
5. Confirme abertura de links pelo Capacitor Browser e botão Voltar.
6. Registre caminho/hash do APK, APIs testadas e versão do dispositivo.

## Registro

Para cada matriz, registrar: data/hora, commit/árvore, navegador ou dispositivo,
largura/API, resultado e link/caminho de captura ou log. Falhas viram uma linha
de lacuna/bloqueio antes de qualquer requisito ser marcado `Implemented`.
