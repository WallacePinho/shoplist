# Aplicativo de Listas, Compras e Wishlists

## 1. Objetivo do produto

Construir um aplicativo completo para gerenciamento de listas pessoais e compartilhadas.

O produto não deve ser tratado apenas como uma "lista de supermercado".

O conceito central é:

> Um aplicativo de listas pessoais e compartilháveis, com diferentes tipos de lista, catálogo reutilizável de itens, organização por categorias, acompanhamento de compras, histórico de preços e suporte a uso recorrente.

Os principais casos de uso iniciais são:

* listas mensais de supermercado;
* listas de coisas que estão faltando em casa;
* listas de eletrodomésticos ou objetos que o usuário pretende comprar futuramente;
* listas de presentes;
* wishlists;
* listas genéricas;
* listas compartilhadas com outras pessoas.

O projeto inicialmente será de uso pessoal, mas sua arquitetura deve permitir que futuramente possa ser utilizado por pessoas próximas ou até disponibilizado publicamente.

O resultado final deve ser uma aplicação realmente utilizável, e não apenas um protótipo visual.

---

# 2. Princípios gerais de implementação

Toda esta especificação representa o produto desejado.

Não reduzir o projeto a um MVP removendo funcionalidades aqui descritas.

Entretanto, a implementação deve ser incremental.

Antes de iniciar:

1. Ler integralmente esta especificação.
2. Definir o modelo de domínio.
3. Definir o modelo de dados do Firestore.
4. Identificar dependências entre funcionalidades.
5. Planejar a implementação em fases.
6. Manter o projeto executável, testável e compilável ao final de cada fase.

Durante o desenvolvimento:

* executar lint;
* executar typecheck;
* executar testes;
* executar build;
* corrigir erros antes de avançar;
* manter documentação atualizada;
* evitar mocks permanentes para funcionalidades que já poderiam utilizar Firebase Emulator ou Firebase real;
* manter o código extensível sem criar abstrações prematuras.

O objetivo é entregar toda a funcionalidade desta especificação progressivamente.

---

# 3. Stack tecnológica

Utilizar obrigatoriamente:

* React;
* TypeScript;
* Vite;
* Chakra UI;
* React Router;
* Firebase Authentication;
* Cloud Firestore;
* Firebase Emulator Suite;
* PWA;
* Capacitor;
* Android;
* Vitest;
* React Testing Library;
* ESLint;
* Prettier.

Utilizar quando apropriado:

* React Hook Form;
* Zod;
* date-fns;
* Firebase typed converters;
* bibliotecas auxiliares maduras e justificáveis.

Não adicionar bibliotecas sem necessidade clara.

---

# 4. Restrições de frontend

## 4.1 Chakra UI

Chakra UI deve ser o framework visual principal do projeto.

Utilizar:

* componentes Chakra;
* Chakra Theme;
* semantic tokens;
* componentes reutilizáveis.

## 4.2 CSS

Não utilizar Tailwind.

Não desenvolver a interface utilizando CSS próprio como abordagem principal.

Evitar arquivos `.css`.

CSS adicional só deve existir quando tecnicamente necessário para alguma integração ou comportamento que não seja razoavelmente atendido pelo Chakra UI.

## 4.3 TypeScript

Utilizar TypeScript em modo strict.

Evitar `any`.

Preferir:

* tipos explícitos;
* discriminated unions quando apropriado;
* enums ou unions semânticos;
* validação com Zod;
* funções puras para regras de negócio.

---

# 5. Plataformas

A mesma aplicação React deve atender três formas de distribuição.

## 5.1 Web

Aplicação web responsiva normal.

## 5.2 PWA

A aplicação deve ser instalável como Progressive Web App.

Deve possuir:

* manifest;
* ícones;
* nome;
* short name;
* theme color;
* background color;
* display standalone;
* service worker;
* cache apropriado;
* funcionamento offline.

## 5.3 Android

Utilizar Capacitor.

Não utilizar React Native.

A aplicação React deve continuar sendo o único frontend.

Estrutura conceitual:

```text
React / Vite
    |
    +-- Web
    |
    +-- PWA
    |
    +-- Capacitor
            |
            +-- Android
```

A pasta Android deve funcionar como wrapper da aplicação web.

Não duplicar lógica de negócio dentro do projeto Android.

---

# 6. Scripts esperados

Disponibilizar scripts equivalentes a:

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

Quando razoável, disponibilizar também um script ou instrução simples para gerar APK debug.

---

# 7. Mobile first

A interface deve ser projetada prioritariamente para celular.

Porém a versão desktop deve possuir experiência própria adequada, e não simplesmente uma tela mobile esticada.

## Mobile

Preferir:

* bottom navigation;
* ações principais fáceis de alcançar;
* floating action button quando apropriado;
* drawers;
* bottom sheets;
* touch targets confortáveis;
* checkboxes grandes.

## Desktop

Preferir:

* sidebar;
* conteúdo central;
* melhor aproveitamento horizontal;
* drawers ou modals adequados;
* navegação persistente.

---

# 8. Direção visual

A interface deve ser:

* simples;
* moderna;
* limpa;
* amigável;
* rápida;
* intuitiva;
* com baixa carga cognitiva.

A sensação desejada é algo conceitualmente entre:

* Todoist;
* Google Keep;
* um bom aplicativo de compras.

Não copiar diretamente nenhuma aplicação.

Evitar aparência de sistema corporativo.

Evitar excesso de cards.

Usar cards somente quando ajudarem na organização visual.

Informações secundárias devem ficar escondidas até serem necessárias.

---

# 9. Tema

Suportar:

* claro;
* escuro;
* automático de acordo com o sistema operacional.

A preferência deve ser configurável pelo usuário.

Utilizar semantic tokens do Chakra para garantir funcionamento correto em todos os temas.

---

# 10. Autenticação

Não existe acesso anônimo.

É obrigatório criar conta ou entrar para utilizar o aplicativo.

Implementar inicialmente:

* e-mail + senha;
* Google.

Preparar arquitetura para autenticação via telefone utilizando o mecanismo oficial de OTP/SMS.

Não criar autenticação improvisada de telefone + senha.

A autenticação por telefone deve poder permanecer desativada via feature flag.

Fluxos necessários:

* criar conta;
* login;
* logout;
* login Google;
* recuperação de senha;
* alteração de senha quando aplicável;
* tratamento apropriado de erros;
* loading states;
* protected routes.

---

# 11. Perfil do usuário

Cada usuário deve possuir perfil interno.

Modelo conceitual:

```ts
type UserProfile = {
  uid: string;
  displayName: string;
  email: string | null;
  phoneNumber?: string | null;
  photoURL?: string | null;

  preferences: {
    theme: 'light' | 'dark' | 'system';
    completedItemsBehavior: CompletedItemsBehavior;
    defaultSortMode?: SortMode;
  };

  createdAt: Timestamp;
  updatedAt: Timestamp;
};
```

Evitar armazenar informações pessoais desnecessárias.

---

# 12. Conceito de lista

O usuário pode criar quantas listas quiser.

Toda lista possui obrigatoriamente um tipo.

O tipo da lista influencia:

* funcionalidades;
* campos sugeridos;
* comportamento;
* UX;
* terminologia.

Todos os tipos devem compartilhar uma entidade base comum.

---

# 13. Tipos iniciais de lista

```ts
type ListType =
  | 'shopping'
  | 'wishlist'
  | 'gift'
  | 'home'
  | 'generic';
```

## 13.1 Shopping

Voltada principalmente para supermercado ou compras recorrentes.

Priorizar:

* checkbox comprado;
* quantidade;
* unidade;
* categoria;
* preços;
* orçamento;
* sessão de compra;
* histórico;
* recorrência;
* agrupamento por categoria.

## 13.2 Wishlist

Voltada para itens que o usuário pretende adquirir.

Priorizar:

* prioridade;
* preço;
* links;
* observações;
* estabelecimento;
* status.

## 13.3 Gift

Lista de presentes.

Pode utilizar:

```ts
targetPerson?: string;
```

para indicar a pessoa que receberá o presente.

## 13.4 Home

Itens relacionados à casa.

Pode incluir:

* coisas faltando;
* compras futuras;
* manutenção;
* objetos desejados.

## 13.5 Generic

Lista genérica sem comportamento específico obrigatório.

---

# 14. Capabilities por tipo

Não espalhar verificações como:

```ts
if (list.type === 'gift') {
}
```

por toda a aplicação.

Criar configuração centralizada de capacidades.

Exemplo:

```ts
const listTypeCapabilities = {
  shopping: {
    supportsPurchaseSessions: true,
    supportsBudget: true,
    supportsTargetPerson: false,
  },

  wishlist: {
    supportsPurchaseSessions: false,
    supportsBudget: true,
    supportsTargetPerson: false,
  },

  gift: {
    supportsPurchaseSessions: false,
    supportsBudget: true,
    supportsTargetPerson: true,
  },
};
```

Isso deve facilitar a criação futura de novos tipos.

---

# 15. Tipo versus categoria de lista

`type` e `category` possuem responsabilidades diferentes.

O tipo muda comportamento.

A categoria serve apenas para organização.

Exemplo:

```text
Nome: Eletrodomésticos
Tipo: Wishlist
Categoria: Apartamento
```

Outro exemplo:

```text
Nome: Compras Agosto 2026
Tipo: Shopping
Categoria: Casa
```

Usuários devem poder criar categorias pessoais de lista.

---

# 16. Categorias

Existem dois grupos independentes:

```ts
type CategoryKind = 'list' | 'item';
```

Podem existir:

* categorias globais;
* categorias pessoais.

Categorias globais são mantidas pela aplicação.

Usuários comuns não podem modificá-las.

Categorias pessoais pertencem ao usuário.

---

# 17. Categorias iniciais de produtos

Criar seed com categorias razoavelmente abrangentes.

Exemplos:

* Alimentos;
* Frios e laticínios;
* Hortifruti;
* Carnes;
* Congelados;
* Bebidas;
* Limpeza;
* Higiene pessoal;
* Papelaria;
* Casa;
* Eletrônicos;
* Outros.

---

# 18. Catálogo global

Existe um catálogo global padrão.

Exemplos:

```text
Arroz
Feijão
Macarrão
Leite
Queijo
Ovos
Detergente
Sabonete
Papel higiênico
```

Esse catálogo representa produtos genéricos.

Não cadastrar todas as marcas existentes.

Itens globais:

* podem ser pesquisados por todos os usuários autenticados;
* não podem ser modificados por usuários comuns;
* podem possuir categoria;
* podem possuir unidade padrão;
* podem possuir aliases para pesquisa.

---

# 19. Catálogo pessoal

Cada usuário possui catálogo próprio.

Exemplo:

```text
Arroz Tio João 5kg
Café Pilão 500g
Sabonete Dove
```

O usuário pode:

* criar item pessoal do zero;
* criar item pessoal baseado em item global;
* editar item pessoal;
* favoritar;
* arquivar;
* excluir quando aplicável.

Exemplo:

```text
Catálogo global:
Arroz

        ↓

Meu catálogo:
Arroz Tio João 5kg
```

O item global nunca deve ser modificado.

---

# 20. Item pessoal baseado em global

Guardar referência:

```ts
basedOnGlobalItemId?: string | null;
```

Essa relação serve como informação semântica.

Alterações futuras no item global não devem sobrescrever customizações pessoais.

---

# 21. Estrutura de item de catálogo

Modelo conceitual:

```ts
type CatalogItem = {
  id: string;

  source: 'global' | 'personal';

  name: string;
  normalizedName: string;

  categoryId?: string | null;

  defaultUnit?: UnitReference | null;

  tags?: string[];

  basedOnGlobalItemId?: string | null;

  aliases?: string[];

  favorite?: boolean;

  archived: boolean;

  createdAt?: Timestamp;
  updatedAt?: Timestamp;
};
```

---

# 22. Adição rápida de item

Adicionar item deve ser uma das interações mais rápidas do aplicativo.

Dentro da lista deve existir um campo semelhante a:

```text
Adicionar item...
```

Ao digitar:

```text
arr
```

mostrar resultados como:

```text
Arroz
Catálogo global

Arroz integral
Catálogo global

Arroz Tio João 5kg
Meu catálogo
```

Tocar no resultado deve inserir imediatamente o item na lista.

Não abrir formulário extenso obrigatoriamente.

Caso não exista item correspondente:

```text
Criar "Arroz japonês"
```

---

# 23. Snapshot de item na lista

Itens adicionados à lista não devem depender exclusivamente do catálogo para serem renderizados futuramente.

Persistir snapshot suficiente.

Modelo conceitual:

```ts
type ListItem = {
  id: string;
  listId: string;

  catalogSource?: 'global' | 'personal' | null;
  catalogItemId?: string | null;

  name: string;

  categoryId?: string | null;
  categoryNameSnapshot?: string | null;

  quantity?: number | null;

  unit?: UnitReference | null;

  notes?: string | null;

  priority?: Priority | null;

  tags?: string[];

  estimatedUnitPriceCents?: number | null;
  estimatedTotalPriceCents?: number | null;

  paidUnitPriceCents?: number | null;
  paidTotalPriceCents?: number | null;

  storeOverrideId?: string | null;

  targetPerson?: string | null;

  links?: ItemLink[];

  recurring?: RecurrenceConfig | null;

  completed: boolean;
  completedAt?: Timestamp | null;
  completedBy?: string | null;

  sortOrder?: number;

  deletedAt?: Timestamp | null;

  createdBy: string;
  createdAt: Timestamp;

  updatedBy: string;
  updatedAt: Timestamp;
};
```

Se um item de catálogo for alterado futuramente, listas antigas devem continuar semanticamente corretas.

---

# 24. Campos dos itens

Suportar, opcionalmente:

* nome;
* quantidade;
* unidade;
* categoria;
* tags;
* observações;
* prioridade;
* preço estimado;
* preço pago;
* links;
* estabelecimento;
* recorrência;
* estado comprado/concluído;
* pessoa alvo.

A visualização simples não deve mostrar todos esses dados simultaneamente.

---

# 25. Visualização simples do item

Exemplo:

```text
[ ] Arroz
    2 pacotes · Alimentos
                       ~ R$ 31,90
```

Comprado:

```text
[x] Arroz
    2 pacotes · Alimentos
                         R$ 30,49
```

Ao concluir:

* checkbox marcada;
* visual suavemente riscado ou reduzido;
* mover para baixo por padrão.

---

# 26. Itens concluídos

Configuração:

```ts
type CompletedItemsBehavior =
  | 'move_to_bottom'
  | 'keep_position'
  | 'collapse';
```

Default:

```text
move_to_bottom
```

Itens comprados permanecem visualmente acessíveis.

---

# 27. Detalhes do item

Ao clicar ou tocar em um item, abrir seus detalhes.

Mobile:

* drawer ou bottom sheet.

Desktop:

* drawer ou modal.

Permitir editar:

* quantidade;
* unidade;
* categoria;
* preço;
* observação;
* prioridade;
* links;
* tags;
* recorrência;
* estabelecimento;
* pessoa alvo quando aplicável.

Também permitir:

* excluir;
* restaurar quando aplicável.

---

# 28. Quantidade

Suportar valores decimais.

Exemplos:

```text
1
2
1,5
0,3
```

---

# 29. Unidades

Unidades padrão:

```text
unidade
pacote
caixa
kg
g
L
ml
garrafa
lata
pote
saco
bandeja
dúzia
```

Permitir unidades personalizadas.

Modelo conceitual:

```ts
type Unit = {
  id: string;
  name: string;
  abbreviation: string;
};
```

Unidades personalizadas pertencem ao usuário.

---

# 30. Tags

Implementar tags pessoais.

Exemplos:

```text
café da manhã
favorito
urgente
marca preferida
```

Tags devem ser secundárias visualmente.

Permitir:

* criar;
* atribuir;
* remover;
* pesquisar;
* filtrar.

Tags pessoais do catálogo não devem ser expostas automaticamente ao compartilhar uma lista.

Tags adicionadas explicitamente ao item compartilhado passam a fazer parte da lista.

---

# 31. Prioridade

```ts
type Priority =
  | 'low'
  | 'medium'
  | 'high';
```

Prioridade é opcional.

Deve ser especialmente útil em wishlists.

---

# 32. Links

Um item pode possuir vários links.

Modelo:

```ts
type ItemLink = {
  id: string;
  label?: string;
  url: string;
};
```

Exemplo:

```text
Lava-louças Midea

Mercado Livre
Amazon
Loja oficial
```

Validar URLs.

Na web, abrir adequadamente em nova aba.

No Android, utilizar comportamento apropriado via Capacitor ou navegador externo.

---

# 33. Imagens

Não implementar upload de imagens nesta versão.

Não depender de Firebase Storage.

A arquitetura não deve impedir inclusão futura.

---

# 34. Ordenação

```ts
type SortMode =
  | 'category'
  | 'alphabetical'
  | 'created_at'
  | 'priority'
  | 'manual';
```

Default para shopping:

```text
category
```

Permitir ao usuário alterar.

---

# 35. Agrupamento por categoria

Funcionalidade muito importante para shopping.

Exemplo:

```text
HORTIFRUTI

[ ] Banana
[ ] Cebola
[ ] Tomate


FRIOS

[ ] Queijo
[ ] Presunto


LIMPEZA

[ ] Detergente
[ ] Desinfetante
```

Itens sem categoria:

```text
OUTROS
```

---

# 36. Ordenação manual

Quando a ordenação for manual:

* permitir drag and drop;
* funcionar bem no touch;
* persistir `sortOrder`;
* fornecer alternativa acessível para teclado ou tecnologias assistivas.

---

# 37. Favoritos

Itens do catálogo podem ser favoritados.

Na adição rápida, mostrar seção:

```text
Favoritos
```

quando apropriado.

---

# 38. Itens frequentes

O aplicativo deve sugerir itens frequentemente utilizados.

Exemplo:

```text
Comprados frequentemente

Arroz
Feijão
Leite
Ovos
Papel higiênico
```

Pode considerar:

* quantidade de aparições em listas;
* frequência recente;
* última compra.

Não utilizar algoritmo excessivamente complexo.

---

# 39. Duplicação de listas

Compras mensais devem ser representadas por listas separadas.

Exemplo:

```text
Compras Agosto 2026
Compras Setembro 2026
Compras Outubro 2026
```

A principal maneira de criar a próxima é duplicar a anterior.

---

# 40. Duplicação seletiva

Duplicar não significa copiar todos os itens obrigatoriamente.

Fluxo esperado:

```text
Criar a partir de Compras Agosto

[x] Arroz
[x] Feijão
[ ] Azeite
[x] Papel higiênico
[ ] Detergente

Selecionar todos
Somente recorrentes
Limpar seleção

Nova lista:
Compras Setembro 2026
```

O usuário escolhe quais itens serão copiados.

---

# 41. Comportamento ao duplicar

Ao duplicar:

Copiar quando apropriado:

* nome como sugestão;
* item;
* categoria;
* quantidade;
* unidade;
* observação;
* recorrência;
* preço estimado como referência.

Não copiar:

* estado concluído;
* preço pago;
* sessão de compra;
* histórico;
* `completedAt`;
* `completedBy`.

Todos os itens da nova lista começam pendentes.

---

# 42. Sugestão de nome ao duplicar

Se detectar com segurança:

```text
Compras Agosto 2026
```

sugerir:

```text
Compras Setembro 2026
```

Não criar heurística excessivamente complexa.

O nome deve sempre ser editável.

---

# 43. Recorrência

Itens podem possuir recorrência.

Suportar inicialmente:

* semanal;
* mensal;
* a cada X semanas;
* a cada X meses.

Modelo conceitual:

```ts
type RecurrenceConfig =
  | {
      type: 'weekly';
      interval: number;
    }
  | {
      type: 'monthly';
      interval: number;
    };
```

Durante duplicação, recorrentes podem aparecer pré-selecionados.

Usuário sempre pode desmarcá-los.

---

# 44. Status da lista

```ts
type ListStatus =
  | 'active'
  | 'completed'
  | 'archived';
```

Não confundir:

* concluído;
* arquivado;
* excluído.

Excluir utiliza soft delete.

---

# 45. Orçamento

Uma lista pode possuir orçamento opcional.

Exemplo:

```text
Orçamento
R$ 700,00

Estimado
R$ 621,50
```

Durante compra:

```text
Comprado
R$ 482,30

Estimativa restante
R$ 141,90
```

Mostrar barra de progresso quando apropriado.

---

# 46. Valores monetários

Não armazenar valores monetários usando floating point.

Preferir centavos inteiros.

Exemplo:

```ts
estimatedUnitPriceCents: number;
```

R$ 31,90:

```text
3190
```

Criar helpers centralizados:

```ts
formatCurrency()
parseCurrency()
```

Moeda padrão:

```text
BRL
```

---

# 47. Preços

Suportar:

* preço unitário estimado;
* preço total estimado;
* preço unitário pago;
* preço total pago.

Exemplo:

```text
Quantidade: 3

Preço unitário:
R$ 8,00

Total:
R$ 24,00
```

Calcular automaticamente quando possível.

Permitir correção manual quando necessário.

---

# 48. Estabelecimentos

Usuário pode cadastrar estabelecimentos.

Exemplos:

```text
Carrefour Sulacap
Assaí
Mercado da esquina
Amazon
Mercado Livre
```

Modelo:

```ts
type Store = {
  id: string;
  name: string;
  notes?: string;
  archived: boolean;
};
```

Estabelecimentos pertencem ao usuário.

---

# 49. Sessão de compra

Listas `shopping` devem possuir conceito de sessão de compra.

Fluxo:

```text
Compras Agosto 2026

[Iniciar compra]
```

Depois:

```text
Onde você está comprando?

Carrefour Sulacap
Assaí
Outro
Sem estabelecimento
```

Após iniciar:

```text
Compra em andamento
Carrefour Sulacap
```

---

# 50. Sessão ativa

Uma lista não pode possuir duas sessões ativas simultaneamente.

Durante sessão ativa:

* marcar item deve ser rápido;
* informar preço deve ser simples;
* total acumulado deve ficar visível;
* orçamento deve ficar acessível;
* estabelecimento deve ficar visível;
* usuário pode sair da tela sem cancelar;
* sessão deve sobreviver ao fechamento do aplicativo.

---

# 51. Estabelecimento padrão da sessão

Ao iniciar compra em:

```text
Carrefour Sulacap
```

todos os itens comprados naquela sessão devem utilizar esse estabelecimento por padrão.

Não exigir que o usuário selecione Carrefour item por item.

---

# 52. Override de estabelecimento por item

Um item pode utilizar outro estabelecimento.

Exemplo:

```text
Sessão:
Carrefour

Arroz:
Carrefour

Café:
Assaí
```

Interface pode oferecer:

```text
Usar estabelecimento da sessão
```

ou:

```text
Outro estabelecimento
```

---

# 53. UX da sessão no mobile

Prioridades visuais:

* item;
* checkbox;
* quantidade;
* preço.

Exemplo:

```text
COMPRAS AGOSTO

Carrefour Sulacap
R$ 482 / R$ 700

HORTIFRUTI

[x] Banana
    1 kg             R$ 7,99

[ ] Cebola
    1 kg             —

FRIOS

[ ] Queijo
    300 g            —

12 restantes
```

Ações secundárias devem ficar escondidas.

---

# 54. Finalização da sessão

Ao finalizar:

```text
Compra finalizada

Carrefour Sulacap
15/08/2026

Itens comprados: 32
Itens não comprados: 4

Estimativa:
R$ 652,10

Pago:
R$ 687,42

Diferença:
+ R$ 35,32
```

Pedir confirmação antes de concluir definitivamente.

---

# 55. Itens pendentes ao finalizar

Se existirem itens não comprados:

```text
Existem 4 itens não comprados.

O que deseja fazer?
```

Oferecer opções:

* manter na lista;
* concluir lista mesmo assim;
* criar nova lista com itens pendentes.

Nunca apagar silenciosamente.

---

# 56. Modelo da sessão

Modelo conceitual:

```ts
type PurchaseSessionStatus =
  | 'active'
  | 'completed'
  | 'cancelled';

type PurchaseSession = {
  id: string;

  listId: string;

  status: PurchaseSessionStatus;

  defaultStoreId?: string | null;

  startedBy: string;
  startedAt: Timestamp;

  completedBy?: string;
  completedAt?: Timestamp;

  estimatedTotalCents?: number;
  paidTotalCents?: number;

  createdAt: Timestamp;
  updatedAt: Timestamp;
};
```

---

# 57. Histórico de compras

Sessões finalizadas devem gerar histórico consultável.

Guardar snapshot de:

* nome do item;
* quantidade;
* unidade;
* categoria;
* preço;
* estabelecimento;
* data;
* lista;
* usuário;
* referência de catálogo quando disponível.

Editar item atual não deve alterar histórico antigo.

---

# 58. Histórico de preços

Permitir consultar histórico por produto.

Exemplo:

```text
Arroz Tio João 5kg

15/08/2026
Carrefour
R$ 31,90

12/07/2026
Assaí
R$ 29,90

10/06/2026
Carrefour
R$ 30,49
```

Quando houver dados suficientes, exibir:

* último preço;
* menor preço;
* maior preço;
* média;
* diferença para compra anterior.

---

# 59. Registro de preço

Modelo conceitual:

```ts
type PriceRecord = {
  id: string;

  listId: string;
  listItemId: string;
  purchaseSessionId: string;

  catalogSource?: 'global' | 'personal';
  catalogItemId?: string;

  itemNameSnapshot: string;

  storeId?: string | null;
  storeNameSnapshot?: string | null;

  quantity?: number | null;

  unitSnapshot?: string | null;

  unitPriceCents?: number | null;
  totalPriceCents: number;

  purchasedAt: Timestamp;

  recordedBy: string;
};
```

A localização dessa entidade no Firestore deve considerar regras, custo e consultas.

Documentar a decisão.

---

# 60. Comparação de preços

Quando houver dados:

```text
Última compra
R$ 31,90

Compra anterior
R$ 29,90

+6,7%
```

Os cálculos devem possuir testes.

---

# 61. Compartilhamento

Uma lista pode ser:

* privada;
* compartilhada.

Utilizar papéis:

```ts
type ListRole =
  | 'owner'
  | 'editor'
  | 'viewer';
```

---

# 62. Permissões

## Owner

Pode:

* visualizar;
* editar lista;
* adicionar itens;
* editar itens;
* concluir itens;
* iniciar compra;
* finalizar compra;
* compartilhar;
* gerenciar membros;
* arquivar;
* excluir.

## Editor

Pode:

* visualizar;
* adicionar;
* editar itens;
* marcar itens;
* participar da sessão de compra.

Não pode:

* excluir lista;
* alterar owner;
* gerenciar permissões críticas.

## Viewer

Pode somente visualizar.

As mesmas restrições devem existir nas Firestore Security Rules.

---

# 63. Membership

Preferir subcoleção:

```text
lists/{listId}/members/{uid}
```

Modelo:

```ts
type ListMember = {
  uid: string;
  role: ListRole;
  joinedAt: Timestamp;
  invitedBy?: string;
};
```

Não armazenar toda a permissão apenas em um map gigante no documento da lista.

---

# 64. Convite por e-mail

Owner pode escolher:

```text
Convidar por e-mail
```

e definir:

```text
Pode editar
Somente visualizar
```

O convite deve permanecer pendente até ser:

* aceito;
* recusado;
* revogado;
* expirado.

---

# 65. Convites dentro do app

Caso o usuário possua conta com aquele e-mail:

```text
Convites

Wallace convidou você para
Compras Agosto

Permissão:
Pode editar

[Aceitar]
[Recusar]
```

Ao efetuar login, verificar convites pendentes para o e-mail autenticado.

---

# 66. E-mail sem conta existente

Se o destinatário ainda não possuir conta, o convite permanece pendente.

Quando criar conta usando aquele e-mail, deve conseguir visualizá-lo.

Não criar diretório público de usuários.

Não permitir enumeração de contas.

---

# 67. Normalização de e-mail

Utilizar:

```text
trim
lowercase
```

para comparações internas.

---

# 68. Convite por link

Permitir gerar link seguro.

Owner escolhe:

```text
Editor
Viewer
```

URL conceitual:

```text
/app/invite/<token>
```

Fluxo:

1. usuário abre o link;
2. autentica;
3. vê o convite;
4. aceita;
5. torna-se membro.

---

# 69. Segurança do link

Token deve ser:

* criptograficamente seguro;
* não previsível;
* revogável;
* expirar.

Validade padrão sugerida:

```text
7 dias
```

Evitar armazenar token puro quando for tecnicamente melhor armazenar hash.

Convite de uso único não deve ser reutilizável.

---

# 70. Modelo de convite

```ts
type Invitation = {
  id: string;

  listId: string;

  type: 'email' | 'link';

  role: 'editor' | 'viewer';

  invitedBy: string;

  inviteeEmailNormalized?: string;

  tokenHash?: string;

  status:
    | 'pending'
    | 'accepted'
    | 'declined'
    | 'revoked'
    | 'expired';

  expiresAt?: Timestamp;

  createdAt: Timestamp;
};
```

---

# 71. Tela de membros

Exemplo:

```text
Pessoas com acesso

Wallace
Owner

Bel
Pode editar

Fulano
Somente visualizar
```

Owner pode:

* alterar editor/viewer;
* remover membro.

---

# 72. Indicação de compartilhamento

Listas compartilhadas devem mostrar discretamente os membros.

Exemplo:

```text
Compras Agosto

W  B
```

Utilizar:

* avatar;
* foto se disponível;
* iniciais como fallback.

---

# 73. Atividade recente

Registrar ações relevantes.

Exemplos:

```text
Bel marcou Leite como comprado

Wallace adicionou Arroz

Bel alterou Ovos para 12 unidades
```

Tipos sugeridos:

```ts
type ActivityType =
  | 'item_added'
  | 'item_updated'
  | 'item_completed'
  | 'item_reopened'
  | 'item_deleted'
  | 'member_added'
  | 'member_removed'
  | 'purchase_started'
  | 'purchase_completed';
```

Não registrar cada interação trivial.

---

# 74. Colaboração realtime

Duas pessoas podem utilizar uma mesma lista simultaneamente.

Utilizar Firestore realtime listeners quando apropriado.

Evitar sobrescrever documentos inteiros desnecessariamente.

Preferir updates de campos específicos.

Utilizar transactions e batched writes para operações sensíveis.

Guardar quando aplicável:

```text
updatedAt
updatedBy
createdBy
completedBy
```

---

# 75. Offline

O aplicativo deve funcionar offline em operações essenciais.

Principal cenário:

> usuário está no supermercado, perde sinal e continua utilizando a lista.

Permitir offline quando os dados já estiverem disponíveis localmente:

* visualizar lista;
* marcar/desmarcar;
* alterar quantidade;
* inserir preço;
* adicionar itens disponíveis localmente;
* editar observações.

Ao recuperar conexão, sincronizar automaticamente.

---

# 76. Persistência offline

Utilizar suporte oficial de persistência do Firestore.

Não implementar banco paralelo desnecessário.

Não utilizar service worker para tentar substituir o mecanismo de persistência do Firestore.

---

# 77. Indicador de sincronização

Estados possíveis:

```text
Sincronizado
```

```text
Sincronizando...
```

```text
Offline
Alterações serão sincronizadas automaticamente.
```

Pode existir:

```text
Tentar sincronizar agora
```

como ação secundária.

Nunca exigir sincronização manual para salvar operações normais.

---

# 78. Conflitos offline

Projetar dados para minimizar conflito.

Evitar armazenar todos os itens de uma lista no mesmo documento.

Cada item deve ser documento separado.

Preferir alterações:

* pequenas;
* idempotentes;
* independentes.

Documentar estratégia de conflito.

---

# 79. Soft delete

Utilizar soft delete para listas e entidades relevantes.

Campo:

```ts
deletedAt: Timestamp | null;
```

Itens excluídos não aparecem normalmente.

Devem ir para lixeira.

Retenção inicial sugerida:

```text
7 dias
```

---

# 80. Lixeira

Criar tela:

```text
Lixeira
```

Mostrar:

* item ou lista;
* data de exclusão;
* prazo restante.

Ações:

```text
Restaurar
Excluir permanentemente
```

Ações destrutivas precisam de confirmação.

---

# 81. Undo

Após exclusão simples:

```text
Item removido

[Desfazer]
```

Utilizar toast.

---

# 82. Limpeza de soft delete

O projeto inicialmente deve tentar funcionar sem backend pago.

Não tornar Cloud Functions requisito obrigatório.

Pode utilizar:

* limpeza oportunística segura;
* exclusão manual permanente;
* estratégia client-side controlada.

Documentar limitações.

---

# 83. Pesquisa global

Implementar pesquisa global.

Exemplo:

```text
air fryer
```

Resultados:

```text
LISTAS

Eletrodomésticos


CATÁLOGO

Air Fryer Mondial


HISTÓRICO

Air Fryer
Comprada em 10/07/2026
```

---

# 84. Serviço de pesquisa

Criar abstração:

```ts
SearchService
```

A implementação inicial não deve depender de:

* Algolia;
* Elasticsearch;
* serviços pagos.

Pode utilizar:

* strings normalizadas;
* aliases;
* tokens;
* prefixos;
* consultas adequadas ao Firestore.

Não tentar implementar full-text search sofisticado de forma artificial.

---

# 85. Normalização

Centralizar funções para:

* lowercase;
* trim;
* remoção de acentos;
* normalização de whitespace;
* geração de tokens.

Exemplo:

```text
Pão de Açúcar
```

deve ser encontrável por:

```text
pao
```

quando razoável.

---

# 86. Home

Tela inicial após login.

Exemplo:

```text
Olá, Wallace

Minhas listas

Compras Agosto
22 de 31 itens
~ R$ 642

Apartamento
8 itens

Presentes
4 itens


+ Nova lista
```

Permitir filtros como:

```text
Todas
Minhas
Compartilhadas
```

Também oferecer acesso a:

* arquivadas;
* categorias;
* busca.

Não poluir a home com widgets desnecessários.

---

# 87. Criar lista

Campos:

```text
Nome
Tipo
Categoria opcional
Descrição opcional
Orçamento opcional
```

Ao escolher tipo, mostrar descrição clara.

Exemplo:

```text
Compras
Para supermercado e compras do dia a dia

Wishlist
Coisas que você pretende comprar

Presentes
Presentes para outras pessoas

Casa
Itens relacionados à casa

Genérica
Qualquer outro tipo de lista
```

---

# 88. Templates de lista

Templates não são tipos.

São apenas configurações iniciais.

Exemplos:

```text
Compras do mês
Compras rápidas
Eletrodomésticos
Presentes
Coisas para casa
Lista em branco
```

---

# 89. Tela da lista

Cabeçalho deve apresentar quando relevante:

* nome;
* tipo;
* categoria;
* compartilhamento;
* progresso;
* orçamento;
* menu.

Ações:

* adicionar item;
* editar;
* compartilhar;
* duplicar;
* iniciar compra;
* arquivar;
* excluir.

---

# 90. Wishlist

Status opcional:

```ts
type WishlistStatus =
  | 'wanted'
  | 'researching'
  | 'planned'
  | 'purchased'
  | 'abandoned';
```

Mostrar especialmente:

* nome;
* prioridade;
* preço;
* links;
* status.

---

# 91. Presentes

Exemplo:

```text
Para:
Bel

Presente:
Livro

Orçamento:
R$ 90

Link:
...
```

Permitir agrupamento por pessoa alvo.

`targetPerson` não é obrigatório.

---

# 92. Filtros

Dependendo do tipo:

* categoria;
* pendente/concluído;
* prioridade;
* tags;
* pessoa alvo;
* estabelecimento;
* faixa de preço quando útil.

Não apresentar dezenas de filtros desnecessariamente.

---

# 93. Catálogo UI

Tela de catálogo com:

```text
Todos
Favoritos
Meus itens
```

Busca no topo.

Filtro por categoria.

Ações:

```text
Criar item
Criar baseado em global
Editar item pessoal
Arquivar
```

---

# 94. Histórico UI

Tela de histórico com seções como:

```text
Compras
Preços
```

Exemplo:

```text
15 AGO

Compras Agosto
Carrefour Sulacap
R$ 687,42
32 itens
```

Ao abrir, mostrar detalhes completos.

---

# 95. Configurações

Criar tela de configurações.

## Aparência

* tema.

## Listas

* comportamento de concluídos;
* ordenação padrão.

## Perfil

* dados pessoais;
* conta;
* logout.

## Catálogo

* categorias;
* unidades;
* tags;
* estabelecimentos.

## Sincronização

* status;
* tentar sincronizar.

## Dados

* lixeira.

## Sobre

* versão;
* ambiente.

---

# 96. Navegação mobile

Sugestão inicial:

```text
Listas
Catálogo
Buscar
Perfil
```

Pode ser ajustada se houver solução melhor.

A criação de lista deve permanecer facilmente acessível.

---

# 97. Navegação desktop

Sidebar sugerida:

```text
Minhas listas
Compartilhadas
Catálogo
Buscar
Histórico
Lixeira
Configurações
```

Evitar criar páginas redundantes quando filtros resolverem a mesma necessidade.

---

# 98. Arquitetura React

Organizar principalmente por domínio/feature.

Evitar diretórios gigantes como:

```text
components/
hooks/
services/
pages/
```

contendo funcionalidades de toda a aplicação misturadas.

Estrutura sugerida:

```text
src/
  app/
    router/
    providers/
    theme/
    config/

  features/
    auth/
    lists/
    list-items/
    catalog/
    categories/
    shopping/
    prices/
    sharing/
    invitations/
    search/
    settings/
    trash/

  shared/
    components/
    hooks/
    utils/
    types/
    validation/

  firebase/
    config/
    converters/
    repositories/
```

A estrutura pode ser adaptada desde que mantenha coesão e separação de responsabilidades.

---

# 99. Camada de acesso a dados

Não realizar chamadas Firestore diretamente de componentes por toda a aplicação.

Criar repositories/services.

Exemplos:

```text
UserRepository
ListRepository
ListItemRepository
CatalogRepository
CategoryRepository
InvitationRepository
PurchaseRepository
PriceHistoryRepository
```

Componentes não devem conhecer detalhes excessivos de paths Firestore.

---

# 100. Modelo Firestore

Estrutura conceitual inicial:

```text
users/{uid}

users/{uid}/personalCatalog/{itemId}

users/{uid}/categories/{categoryId}

users/{uid}/units/{unitId}

users/{uid}/stores/{storeId}

users/{uid}/tags/{tagId}

globalCatalog/{itemId}

globalCategories/{categoryId}

lists/{listId}

lists/{listId}/members/{uid}

lists/{listId}/items/{itemId}

lists/{listId}/purchaseSessions/{sessionId}

lists/{listId}/activity/{activityId}

invitations/{invitationId}
```

Essa estrutura não precisa ser seguida cegamente.

O Codex deve avaliar:

* consultas;
* segurança;
* offline;
* custo;
* escalabilidade.

Qualquer mudança significativa deve ser documentada.

---

# 101. Documento de lista

Modelo conceitual:

```ts
type AppList = {
  id: string;

  name: string;
  description?: string | null;

  type: ListType;

  categoryId?: string | null;

  ownerUid: string;

  status: ListStatus;

  budgetCents?: number | null;

  sortMode: SortMode;

  completedItemsBehavior?: CompletedItemsBehavior;

  activePurchaseSessionId?: string | null;

  deletedAt?: Timestamp | null;

  createdAt: Timestamp;
  updatedAt: Timestamp;

  createdBy: string;
  updatedBy: string;
};
```

---

# 102. Firestore Security Rules

Security Rules são obrigatórias.

## Usuários

Usuário pode ler e modificar somente seu próprio perfil, dentro dos campos permitidos.

## Catálogo pessoal

Somente owner.

## Categorias pessoais

Somente owner.

## Unidades

Somente owner.

## Estabelecimentos

Somente owner.

## Catálogo global

Todos os usuários autenticados podem ler.

Usuários comuns não podem escrever.

## Listas

Somente membros podem ler.

Permissão de escrita depende do papel.

## Items

Viewer não pode escrever.

Editor e owner podem modificar conforme as regras.

## Members

Gerenciamento de membros é responsabilidade do owner, salvo fluxo seguro de aceite de convite.

## Invitations

Apenas usuários autorizados podem consultar ou modificar.

---

# 103. Testes de segurança

Testar explicitamente:

* usuário A tentando acessar lista privada de B;
* viewer tentando editar item;
* editor tentando excluir lista;
* usuário tentando alterar `globalCatalog`;
* usuário tentando editar catálogo pessoal alheio;
* usuário tentando aceitar convite destinado a outro e-mail;
* usuário tentando consultar convites arbitrários;
* usuário removido tentando continuar acessando lista.

Utilizar Firebase Emulator.

---

# 104. Firestore indexes

Criar e versionar:

```text
firestore.indexes.json
```

Adicionar índices necessários para as consultas principais.

Não depender de criação manual posterior para funcionalidades básicas.

---

# 105. Firebase Emulator

Configurar pelo menos:

* Authentication Emulator;
* Firestore Emulator.

README deve explicar uso.

Ideal:

```bash
npm run firebase:emulators
```

---

# 106. Seed

Criar seed idempotente para:

* catálogo global;
* categorias globais;
* templates quando aplicável.

Seeds de desenvolvimento podem criar dados de demonstração.

Nunca executar seed automaticamente em produção.

---

# 107. Dados de demonstração

Opcionalmente criar dados como:

```text
Compras Agosto
Eletrodomésticos
Presentes
```

Com itens suficientes para testar a interface.

Nunca inserir automaticamente em produção.

---

# 108. Variáveis de ambiente

Criar:

```text
.env.example
```

Exemplo:

```env
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=

VITE_PHONE_AUTH_ENABLED=false
```

Não commitar secrets.

---

# 109. Feature flags

Criar mecanismo simples.

Exemplo:

```ts
const featureFlags = {
  phoneAuthEnabled: false,
  activityFeedEnabled: true,
};
```

Não criar plataforma complexa de feature flags.

---

# 110. Datas

Salvar datas utilizando Firestore Timestamp/server timestamp quando apropriado.

Interface inicialmente em:

```text
pt-BR
```

Exemplo:

```text
15 ago. 2026
```

---

# 111. Idioma

Código:

```text
inglês
```

Interface:

```text
português brasileiro
```

Exemplo:

Código:

```ts
PurchaseSession
CatalogItem
ListItem
```

UI:

```text
Sessão de compra
Catálogo
Item
```

Não misturar strings de UI com regras de domínio.

---

# 112. Validação

Utilizar Zod onde fizer sentido.

Validar:

* formulários;
* e-mails;
* URLs;
* quantidade;
* preços;
* orçamento;
* nomes;
* entidades persistidas quando apropriado.

---

# 113. Loading states

Toda operação assíncrona deve ter feedback adequado.

Utilizar:

* skeletons;
* button loading;
* spinners quando realmente necessários;
* optimistic UI quando seguro.

Evitar spinner fullscreen frequente.

---

# 114. Empty states

Exemplo:

```text
Você ainda não tem nenhuma lista.

Crie uma para começar.

[Nova lista]
```

Outro:

```text
Nenhum item aqui ainda.

Digite acima para adicionar seu primeiro item.
```

---

# 115. Error states

Não exibir erros técnicos brutos ao usuário.

Evitar:

```text
FirebaseError: Missing or insufficient permissions
```

Preferir:

```text
Você não tem permissão para editar esta lista.
```

Criar mapeamento centralizado de erros.

---

# 116. Toasts

Utilizar feedback curto.

Exemplos:

```text
Item adicionado.
```

```text
Lista compartilhada.
```

```text
Item removido. Desfazer
```

Não exibir toast para cada checkbox durante uma compra.

---

# 117. Confirmações

Solicitar confirmação para:

* excluir lista;
* excluir permanentemente;
* remover membro;
* finalizar compra em situação inconsistente.

Não solicitar confirmação para marcar/desmarcar item.

---

# 118. Auto-save

Alterações normais devem ser salvas automaticamente.

Não criar botão global:

```text
Salvar lista
```

Formulários modais específicos podem possuir Salvar/Cancelar.

---

# 119. Debounce

Campos que recebem digitação contínua não devem gerar write no Firestore a cada tecla.

Exemplo:

* notas;
* descrição;
* campos de busca.

Aplicar debounce quando apropriado.

---

# 120. Acessibilidade

Considerar:

* contraste;
* navegação por teclado;
* foco;
* `aria-label`;
* dialogs acessíveis;
* touch targets;
* screen readers.

Não depender exclusivamente de cor para transmitir estado.

---

# 121. Responsividade

Testar pelo menos aproximadamente:

```text
360px
390px
768px
1024px
1440px
```

Nada deve quebrar nessas larguras.

---

# 122. Performance

Evitar:

* listeners desnecessários;
* carregar histórico infinito;
* carregar activity inteira;
* consultas repetidas;
* writes excessivos.

Usar paginação quando apropriado.

---

# 123. Realtime versus carregamento sob demanda

Dados ativos da lista podem utilizar realtime.

Históricos antigos devem preferir carregamento sob demanda.

Cancelar subscriptions corretamente.

---

# 124. Firestore e custos

Inicialmente o projeto deve funcionar tanto quanto possível dentro do plano gratuito.

Evitar:

* writes desnecessários;
* listeners gigantes;
* Cloud Functions obrigatórias;
* Firebase Storage obrigatório.

Não sacrificar segurança ou arquitetura correta apenas para economizar leituras mínimas.

---

# 125. Sem backend próprio

Não criar nesta versão:

* Express;
* NestJS;
* FastAPI;
* Laravel;
* outro backend tradicional.

Utilizar Firebase diretamente.

Se uma funcionalidade futura realmente exigir backend, documentar a necessidade.

---

# 126. PWA

Configurar PWA adequada ao Vite.

Deve ser instalável e possuir:

* manifest;
* ícones;
* service worker;
* cache de assets.

Cuidado para não interferir incorretamente na persistência Firestore.

---

# 127. Estratégia offline PWA

Separar claramente:

* cache de assets;
* persistência do Firestore;
* chamadas Firebase.

Documentar essa estratégia.

---

# 128. Capacitor

Inicializar Capacitor.

Configurar Android.

Evitar lógica específica de negócio dentro de `android/`.

Quando necessário criar abstração:

```ts
PlatformService
```

---

# 129. Android

README deve explicar:

* pré-requisitos;
* Java;
* Android Studio;
* sincronização;
* abertura do projeto;
* geração de APK debug.

Exemplo:

```bash
npm run build
npm run android:sync
npm run android:open
```

---

# 130. Links externos Android

Na web:

* nova aba.

No Android:

* navegador externo ou solução Capacitor apropriada.

---

# 131. Testes unitários

Cobrir especialmente:

* cálculos de preço;
* moeda;
* recorrência;
* duplicação seletiva;
* permissões derivadas;
* normalização de pesquisa;
* filtros;
* ordenação;
* comparação de preços;
* validações.

---

# 132. Testes de componentes

Testar fluxos importantes:

* criar lista;
* adicionar item;
* marcar comprado;
* editar item;
* duplicar;
* compartilhar;
* aceitar convite;
* iniciar sessão;
* finalizar sessão.

---

# 133. Testes end-to-end

Se razoável, utilizar Playwright.

Smoke tests sugeridos:

```text
login
criar lista
adicionar item
marcar comprado
```

Se não utilizar, documentar a decisão.

---

# 134. Design system

Criar theme central.

Definir:

* spacing;
* border radius;
* semantic colors;
* typography;
* shadows;
* tamanhos.

Evitar números arbitrários repetidos.

---

# 135. Componentes compartilhados

Criar componentes reutilizáveis quando realmente fizer sentido.

Exemplos:

```text
AppShell
MobileBottomNavigation
DesktopSidebar
PageHeader
ListCard
ListItemRow
CategorySection
PriceDisplay
CurrencyInput
QuantityInput
EmptyState
ConfirmDialog
MemberAvatarGroup
SyncStatus
SearchInput
PriorityBadge
StoreSelector
```

Não criar abstrações sem reutilização real.

---

# 136. Visualização de preço

Diferenciar semanticamente:

```text
~ R$ 30,00
```

de:

```text
R$ 31,90
```

O primeiro é estimado.

O segundo é pago.

Não depender exclusivamente de cor.

---

# 137. Categorias pessoais

Usuário pode:

* criar;
* renomear;
* ordenar;
* arquivar.

Ao excluir categoria utilizada:

oferecer:

```text
Mover itens para outra categoria
```

ou:

```text
Deixar sem categoria
```

Não excluir os itens.

---

# 138. Categorias em listas compartilhadas

Itens de listas compartilhadas não podem depender de uma categoria pessoal privada que os outros membros não conseguem acessar.

Guardar referência ou snapshot suficiente.

Exemplo:

```text
categoryNameSnapshot
```

---

# 139. Store snapshot

Histórico de compra deve preservar nome do estabelecimento usado naquela ocasião.

Caso estabelecimento seja renomeado posteriormente, histórico antigo deve continuar compreensível.

---

# 140. Arquivamento

Arquivar não apaga.

Listas arquivadas:

* não aparecem na home por padrão;
* continuam acessíveis;
* continuam no histórico.

---

# 141. Duplicação de lista compartilhada

Por padrão, a nova lista pertence a quem duplicou.

Opcionalmente perguntar:

```text
Compartilhar também com as mesmas pessoas?
```

Default:

```text
Não
```

Se optar por compartilhar:

* copiar editor/viewer;
* owner da nova lista continua sendo quem realizou a duplicação.

---

# 142. Pesquisa no histórico

Permitir pesquisar itens comprados anteriormente.

Exemplo:

```text
arroz
```

Resultado:

```text
Compras Agosto
R$ 31,90

Compras Julho
R$ 29,90
```

---

# 143. Activity e retenção

Activity é UX colaborativa, não sistema jurídico de auditoria.

Utilizar paginação e retenção razoáveis.

---

# 144. Privacidade

Mesmo sendo inicialmente projeto pessoal:

* usuário só visualiza seus dados ou dados compartilhados;
* não expor lista de e-mails cadastrados;
* não expor catálogo pessoal;
* não colocar secrets no frontend;
* não tornar link de convite suficiente para acessar dados sem autenticação.

---

# 145. Exclusão de conta

Criar fluxo preparado para exclusão de conta.

Se usuário ainda for owner de listas compartilhadas e a exclusão gerar dados órfãos:

* impedir;
* explicar;
* solicitar resolução.

Não destruir silenciosamente dados compartilhados.

---

# 146. Notificações

Não implementar push notifications nesta versão.

Não é necessário Firebase Cloud Messaging inicialmente.

Arquitetura deve permitir inclusão futura.

---

# 147. Scanner de código de barras

Não implementar nesta versão.

Pode ser recurso futuro.

---

# 148. Exportação

Não é requisito inicial.

Estruturar dados para permitir futuramente:

* CSV;
* JSON;
* exportação de histórico.

---

# 149. Internacionalização

Não é necessário instalar solução pesada de i18n agora.

Mas evitar arquitetura que torne tradução futura difícil.

---

# 150. Ações rápidas

Swipes e long press podem ser utilizados como conveniência.

Nunca devem ser a única forma de executar uma ação.

---

# 151. Skeletons

Utilizar skeletons semelhantes ao conteúdo real.

Evitar telas vazias piscando durante carregamento.

---

# 152. Preferências

Salvar pelo menos:

* tema;
* comportamento de itens concluídos;
* ordenação padrão.

Pode utilizar cache local para boot rápido, sincronizado com Firestore.

---

# 153. Documentação

Criar README realmente útil.

Deve explicar:

## Projeto

Objetivo e funcionalidades.

## Requisitos

* Node;
* npm;
* Firebase CLI;
* Java;
* Android Studio quando necessário.

## Instalação

```bash
npm install
```

## Ambiente

Como configurar `.env`.

## Desenvolvimento

Como rodar aplicação.

## Firebase Emulator

Como executar.

## Seed

Como popular dados iniciais.

## Testes

Como executar.

## Firestore Rules

Como testar e deployar.

## PWA

Como testar instalação.

## Android

Como sincronizar, abrir Android Studio e gerar APK.

## Arquitetura

Resumo das principais decisões.

---

# 154. Documentação arquitetural

Criar pasta:

```text
docs/
```

Além desta especificação, criar documentos como:

```text
ARCHITECTURE.md
FIRESTORE_MODEL.md
SECURITY.md
OFFLINE_STRATEGY.md
SHARING.md
IMPLEMENTATION_STATUS.md
```

Pode consolidar arquivos quando isso melhorar a documentação.

---

# 155. Implementation status

Criar:

```text
docs/IMPLEMENTATION_STATUS.md
```

Manter checklist rastreável das funcionalidades desta especificação.

Estados sugeridos:

```text
Not started
In progress
Implemented
Partially implemented
Blocked
```

Não marcar funcionalidade como implementada se estiver apenas mockada.

---

# 156. AGENTS.md

Criar `AGENTS.md` na raiz do repositório com instruções permanentes relevantes aos agentes que trabalharem no projeto.

Deve incluir resumidamente:

* stack;
* convenções;
* arquitetura;
* proibição de Tailwind;
* Chakra UI como UI principal;
* TypeScript strict;
* necessidade de executar testes;
* necessidade de respeitar esta especificação;
* localização da documentação;
* políticas de segurança e Firestore;
* comandos principais.

Não duplicar toda esta especificação dentro de `AGENTS.md`.

---

# 157. Git

Quando apropriado, utilizar commits lógicos e pequenos.

Exemplos:

```text
chore: bootstrap application
feat: implement authentication
feat: add list management
feat: implement catalog
feat: add shared list permissions
feat: add purchase sessions
feat: add price history
feat: configure pwa
feat: configure android capacitor
```

Evitar um único commit contendo todo o projeto.

---

# 158. Ordem recomendada de implementação

## Fase 1 — Foundation

* Vite;
* React;
* TypeScript;
* Chakra;
* ESLint;
* Prettier;
* Vitest;
* Router;
* Theme;
* AppShell;
* Firebase config;
* `.env.example`.

## Fase 2 — Authentication

* Auth;
* perfil;
* protected routes;
* e-mail/senha;
* Google;
* recuperação de senha.

## Fase 3 — Firestore foundation

* repositories;
* converters;
* Rules;
* Emulator;
* seed;
* catálogo global.

## Fase 4 — Lists

* CRUD;
* tipos;
* categorias;
* archive;
* soft delete;
* trash.

## Fase 5 — Catalog

* catálogo global;
* catálogo pessoal;
* criar baseado em global;
* pesquisa;
* favoritos.

## Fase 6 — Items

* adicionar;
* editar;
* concluir;
* categorias;
* agrupamento;
* ordenação;
* unidades;
* tags;
* links.

## Fase 7 — Sharing

* members;
* roles;
* convites por e-mail;
* convites por link;
* Security Rules;
* activity.

## Fase 8 — Shopping

* orçamento;
* estabelecimentos;
* sessão de compra;
* preço;
* finalização.

## Fase 9 — History

* compras;
* preços;
* comparações;
* busca.

## Fase 10 — Recurrence and duplication

* recorrência;
* duplicação seletiva;
* sugestões recorrentes.

## Fase 11 — Search

* SearchService;
* pesquisa global;
* UI de resultados.

## Fase 12 — Offline

* persistência;
* sync status;
* conflitos.

## Fase 13 — PWA

* manifest;
* service worker;
* installability.

## Fase 14 — Android

* Capacitor;
* projeto Android;
* scripts;
* documentação.

## Fase 15 — Hardening

* testes;
* Security Rules tests;
* responsividade;
* acessibilidade;
* erros;
* documentação.

A ordem pode mudar quando houver justificativa técnica.

---

# 159. Critérios de aceite — autenticação

Deve ser possível:

1. Criar conta.
2. Entrar.
3. Sair.
4. Recuperar senha.
5. Entrar com Google.
6. Acessar somente dados autorizados.

---

# 160. Critérios de aceite — listas

Deve ser possível:

1. Criar lista.
2. Escolher tipo.
3. Escolher categoria.
4. Editar.
5. Arquivar.
6. Excluir.
7. Restaurar.
8. Duplicar.

---

# 161. Critérios de aceite — itens

Deve ser possível:

1. Pesquisar catálogo.
2. Adicionar rapidamente.
3. Criar item pessoal.
4. Editar.
5. Categorizar.
6. Marcar comprado.
7. Alterar quantidade.
8. Alterar unidade.
9. Informar preço.
10. Definir prioridade.
11. Adicionar observação.
12. Utilizar tags.
13. Adicionar links.
14. Excluir.
15. Restaurar.

---

# 162. Critérios de aceite — catálogo

Deve ser possível:

1. Pesquisar global.
2. Pesquisar pessoal.
3. Criar pessoal.
4. Criar item baseado em global.
5. Editar pessoal.
6. Favoritar.

---

# 163. Critérios de aceite — shopping

Deve ser possível:

1. Abrir lista de compras.
2. Iniciar sessão.
3. Escolher estabelecimento.
4. Marcar itens.
5. Informar preços.
6. Utilizar estabelecimento padrão.
7. Sobrescrever estabelecimento de item.
8. Acompanhar total.
9. Finalizar sessão.
10. Consultar histórico.

---

# 164. Critérios de aceite — histórico de preços

Após várias compras do mesmo produto, deve ser possível consultar:

* data;
* estabelecimento;
* valor;
* preço anterior.

---

# 165. Critérios de aceite — compartilhamento

Cenário:

1. Usuário A cria lista.
2. Usuário A convida B como editor.
3. B recebe convite.
4. B aceita.
5. B visualiza lista.
6. B adiciona item.
7. A recebe atualização realtime.

Viewer:

8. Consegue visualizar.
9. Não consegue modificar.
10. Security Rules impedem escrita direta.

---

# 166. Critérios de aceite — offline

Cenário:

1. Abrir lista online.
2. Perder conexão.
3. Marcar itens.
4. Informar preços.
5. Continuar utilizando dados já carregados.
6. Recuperar conexão.
7. Sincronizar automaticamente.

UI deve indicar estado.

---

# 167. Critérios de aceite — PWA

O build deve gerar PWA válida e instalável.

---

# 168. Critérios de aceite — Android

Projeto Capacitor Android deve estar configurado.

README deve explicar como executar e gerar APK debug.

---

# 169. Critérios de aceite — desktop

Todas as funcionalidades principais devem funcionar também em desktop.

---

# 170. Experiência final desejada

O produto deve chegar ao ponto em que o usuário consiga abrir o aplicativo no celular e acessar:

```text
Compras Setembro
```

Digitar:

```text
arr
```

Selecionar:

```text
Arroz
```

e o item entrar imediatamente.

Depois adicionar:

```text
Feijão
Leite
Ovos
Papel higiênico
```

A lista deve aparecer agrupada:

```text
ALIMENTOS

Arroz
Feijão


FRIOS

Leite


CARNES

Ovos


HIGIENE

Papel higiênico
```

No mercado:

```text
Iniciar compra
```

Escolher:

```text
Carrefour Sulacap
```

E ir marcando:

```text
[x] Arroz
R$ 31,90

[x] Feijão
R$ 8,49
```

Isso deve continuar funcionando mesmo com perda temporária de conexão.

Ao terminar:

```text
Finalizar compra
```

Depois deve ser possível consultar:

```text
Compras Setembro

Carrefour Sulacap
R$ 687,42
```

Meses depois, pesquisar:

```text
arroz
```

e encontrar histórico semelhante a:

```text
Junho
R$ 28,90

Julho
R$ 30,49

Agosto
R$ 31,90

Setembro
R$ 29,99
```

Também deve ser possível manter uma wishlist:

```text
Eletrodomésticos
```

com itens como:

```text
Lava-louças

R$ 2.199
Prioridade alta

Links:
Mercado Livre
Amazon
```

E uma lista de presentes:

```text
Presentes
```

contendo:

```text
Para:
Bel

Livro X

R$ 70
```

Essa é a experiência que toda a arquitetura deve servir.

---

# 171. Itens explicitamente fora da versão inicial

Não implementar inicialmente:

* fotos;
* Firebase Storage;
* push notifications;
* Firebase Cloud Messaging;
* scanner de código de barras;
* backend tradicional próprio;
* React Native;
* Tailwind;
* analytics financeiro complexo;
* busca externa paga;
* internacionalização completa;
* exportação CSV/JSON.

A arquitetura não deve impedir essas funcionalidades futuramente.

---

# 172. O que evitar

Não:

* criar backend desnecessário;
* utilizar React Native;
* utilizar Tailwind;
* construir UI inteira em CSS manual;
* armazenar todos os itens da lista em um único documento;
* expor catálogo pessoal;
* confiar apenas no frontend para permissões;
* criar telefone + senha improvisado;
* exigir internet para uso normal da lista;
* destruir histórico ao alterar catálogo;
* utilizar `any` gratuitamente;
* espalhar chamadas Firestore em componentes;
* deixar TODOs centrais no lugar de funcionalidades especificadas;
* marcar mock como funcionalidade concluída;
* chamar requisitos deste documento de "fora do MVP" sem limitação técnica real.

---

# 173. Resultado esperado do repositório

Ao final deve existir:

* aplicação React funcional;
* TypeScript strict;
* Chakra UI;
* autenticação;
* Firestore;
* Security Rules;
* Firestore indexes;
* Firebase Emulator;
* seed;
* listas;
* tipos de lista;
* categorias;
* catálogo global;
* catálogo pessoal;
* itens;
* unidades;
* tags;
* favoritos;
* compartilhamento;
* roles;
* convites por e-mail;
* convites por link;
* activity;
* orçamento;
* estabelecimentos;
* sessões de compra;
* preços;
* histórico de compras;
* histórico de preços;
* recorrência;
* duplicação seletiva;
* pesquisa global;
* suporte offline;
* indicador de sincronização;
* lixeira;
* tema;
* PWA;
* Capacitor;
* Android;
* testes;
* documentação;
* `.env.example`;
* README;
* `AGENTS.md`;
* `docs/IMPLEMENTATION_STATUS.md`.

---

# 174. Auditoria antes de concluir

Antes de declarar o projeto concluído:

1. Releia integralmente esta especificação.
2. Compare requisito por requisito com o projeto.
3. Atualize `docs/IMPLEMENTATION_STATUS.md`.
4. Identifique itens incompletos.
5. Termine tudo que for razoavelmente implementável.
6. Execute toda a suíte de validação.

Classificar requisitos como:

```text
Implemented
Partially implemented
Not implemented
Blocked
```

Se algo não puder ser implementado por limitação técnica concreta, documentar:

1. qual requisito;
2. qual limitação;
3. o que foi implementado;
4. qual seria o próximo passo.

Não omitir silenciosamente requisitos.

---

# 175. Validação final obrigatória

Antes da conclusão, executar no mínimo:

```bash
npm run lint
npm run typecheck
npm run test
npm run build
```

Também validar:

* Firebase Emulator;
* Security Rules tests;
* principais fluxos manuais;
* responsividade;
* PWA;
* Capacitor Android.

Corrigir erros encontrados antes de concluir.

---

# 176. Prioridades em caso de conflito

Se houver conflito entre entregar muitas funcionalidades superficialmente e manter fundamentos corretos, priorizar nesta ordem:

1. integridade de dados;
2. segurança;
3. funcionamento offline;
4. arquitetura;
5. UX principal;
6. testes;
7. funcionalidades secundárias.

Isso não significa abandonar funcionalidades secundárias.

Significa construir a base corretamente e continuar progressivamente até entregar o máximo possível desta especificação.

---

# 177. Princípio final

O objetivo não é gerar boilerplate.

O objetivo não é gerar apenas telas bonitas.

O objetivo não é produzir um protótipo.

O objetivo é entregar um aplicativo funcional, seguro, utilizável, extensível e suficientemente bem documentado para que um desenvolvedor possa continuar evoluindo o projeto posteriormente.
