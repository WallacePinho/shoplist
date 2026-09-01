import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp, type DocumentData } from 'firebase-admin/firestore';

interface SeedDocument {
  readonly path: string;
  readonly data: DocumentData;
}

interface SeedCategory {
  readonly id: string;
  readonly name: string;
  readonly kind: 'item' | 'list';
}

interface SeedCatalogItem {
  readonly id: string;
  readonly name: string;
  readonly categoryId: string;
  readonly unitName: string;
  readonly unitAbbreviation: string;
  readonly aliases?: readonly string[];
}

const SEEDED_AT = Timestamp.fromDate(new Date('2026-01-01T00:00:00.000Z'));
const BATCH_SIZE = 400;

const itemCategories: readonly SeedCategory[] = [
  { id: 'alimentos', name: 'Alimentos', kind: 'item' },
  { id: 'frios-laticinios', name: 'Frios e laticínios', kind: 'item' },
  { id: 'hortifruti', name: 'Hortifruti', kind: 'item' },
  { id: 'carnes', name: 'Carnes', kind: 'item' },
  { id: 'congelados', name: 'Congelados', kind: 'item' },
  { id: 'bebidas', name: 'Bebidas', kind: 'item' },
  { id: 'limpeza', name: 'Limpeza', kind: 'item' },
  { id: 'higiene-pessoal', name: 'Higiene pessoal', kind: 'item' },
  { id: 'papelaria', name: 'Papelaria', kind: 'item' },
  { id: 'casa', name: 'Casa', kind: 'item' },
  { id: 'eletronicos', name: 'Eletrônicos', kind: 'item' },
  { id: 'outros', name: 'Outros', kind: 'item' },
];

const listCategories: readonly SeedCategory[] = [
  { id: 'lista-casa', name: 'Casa', kind: 'list' },
  { id: 'lista-pessoal', name: 'Pessoal', kind: 'list' },
  { id: 'lista-trabalho', name: 'Trabalho', kind: 'list' },
  { id: 'lista-presentes', name: 'Presentes', kind: 'list' },
];

const catalogItems: readonly SeedCatalogItem[] = [
  {
    id: 'arroz',
    name: 'Arroz',
    categoryId: 'alimentos',
    unitName: 'pacote',
    unitAbbreviation: 'pct',
    aliases: ['arroz branco'],
  },
  {
    id: 'feijao',
    name: 'Feijão',
    categoryId: 'alimentos',
    unitName: 'pacote',
    unitAbbreviation: 'pct',
    aliases: ['feijão carioca', 'feijão preto'],
  },
  {
    id: 'macarrao',
    name: 'Macarrão',
    categoryId: 'alimentos',
    unitName: 'pacote',
    unitAbbreviation: 'pct',
    aliases: ['massa', 'espaguete'],
  },
  {
    id: 'farinha-trigo',
    name: 'Farinha de trigo',
    categoryId: 'alimentos',
    unitName: 'pacote',
    unitAbbreviation: 'pct',
  },
  {
    id: 'acucar',
    name: 'Açúcar',
    categoryId: 'alimentos',
    unitName: 'pacote',
    unitAbbreviation: 'pct',
  },
  {
    id: 'cafe',
    name: 'Café',
    categoryId: 'alimentos',
    unitName: 'pacote',
    unitAbbreviation: 'pct',
  },
  {
    id: 'oleo',
    name: 'Óleo',
    categoryId: 'alimentos',
    unitName: 'garrafa',
    unitAbbreviation: 'gfa',
    aliases: ['óleo de soja'],
  },
  {
    id: 'leite',
    name: 'Leite',
    categoryId: 'frios-laticinios',
    unitName: 'litro',
    unitAbbreviation: 'L',
  },
  {
    id: 'queijo',
    name: 'Queijo',
    categoryId: 'frios-laticinios',
    unitName: 'grama',
    unitAbbreviation: 'g',
  },
  {
    id: 'iogurte',
    name: 'Iogurte',
    categoryId: 'frios-laticinios',
    unitName: 'pote',
    unitAbbreviation: 'pote',
  },
  {
    id: 'ovos',
    name: 'Ovos',
    categoryId: 'frios-laticinios',
    unitName: 'dúzia',
    unitAbbreviation: 'dz',
    aliases: ['ovo'],
  },
  {
    id: 'banana',
    name: 'Banana',
    categoryId: 'hortifruti',
    unitName: 'quilograma',
    unitAbbreviation: 'kg',
  },
  {
    id: 'cebola',
    name: 'Cebola',
    categoryId: 'hortifruti',
    unitName: 'quilograma',
    unitAbbreviation: 'kg',
  },
  {
    id: 'tomate',
    name: 'Tomate',
    categoryId: 'hortifruti',
    unitName: 'quilograma',
    unitAbbreviation: 'kg',
  },
  {
    id: 'batata',
    name: 'Batata',
    categoryId: 'hortifruti',
    unitName: 'quilograma',
    unitAbbreviation: 'kg',
  },
  {
    id: 'frango',
    name: 'Frango',
    categoryId: 'carnes',
    unitName: 'quilograma',
    unitAbbreviation: 'kg',
  },
  {
    id: 'carne-bovina',
    name: 'Carne bovina',
    categoryId: 'carnes',
    unitName: 'quilograma',
    unitAbbreviation: 'kg',
  },
  {
    id: 'agua',
    name: 'Água',
    categoryId: 'bebidas',
    unitName: 'garrafa',
    unitAbbreviation: 'gfa',
    aliases: ['água mineral'],
  },
  {
    id: 'suco',
    name: 'Suco',
    categoryId: 'bebidas',
    unitName: 'litro',
    unitAbbreviation: 'L',
  },
  {
    id: 'detergente',
    name: 'Detergente',
    categoryId: 'limpeza',
    unitName: 'garrafa',
    unitAbbreviation: 'gfa',
  },
  {
    id: 'desinfetante',
    name: 'Desinfetante',
    categoryId: 'limpeza',
    unitName: 'garrafa',
    unitAbbreviation: 'gfa',
  },
  {
    id: 'sabao-em-po',
    name: 'Sabão em pó',
    categoryId: 'limpeza',
    unitName: 'caixa',
    unitAbbreviation: 'cx',
    aliases: ['lava roupas'],
  },
  {
    id: 'sabonete',
    name: 'Sabonete',
    categoryId: 'higiene-pessoal',
    unitName: 'unidade',
    unitAbbreviation: 'un',
  },
  {
    id: 'shampoo',
    name: 'Shampoo',
    categoryId: 'higiene-pessoal',
    unitName: 'garrafa',
    unitAbbreviation: 'gfa',
  },
  {
    id: 'papel-higienico',
    name: 'Papel higiênico',
    categoryId: 'higiene-pessoal',
    unitName: 'pacote',
    unitAbbreviation: 'pct',
    aliases: ['papel de banheiro'],
  },
  {
    id: 'papel-toalha',
    name: 'Papel-toalha',
    categoryId: 'casa',
    unitName: 'pacote',
    unitAbbreviation: 'pct',
  },
  {
    id: 'pilhas',
    name: 'Pilhas',
    categoryId: 'eletronicos',
    unitName: 'pacote',
    unitAbbreviation: 'pct',
  },
  {
    id: 'caneta',
    name: 'Caneta',
    categoryId: 'papelaria',
    unitName: 'unidade',
    unitAbbreviation: 'un',
  },
];

const templates: readonly SeedDocument[] = [
  {
    path: 'globalTemplates/monthly-shopping',
    data: {
      name: 'Compras do mês',
      description: 'Uma lista de compras recorrentes organizada por categoria.',
      listType: 'shopping',
      suggestedSortMode: 'category',
      items: [
        { name: 'Arroz', categoryId: 'alimentos', categoryNameSnapshot: 'Alimentos' },
        { name: 'Feijão', categoryId: 'alimentos', categoryNameSnapshot: 'Alimentos' },
        {
          name: 'Leite',
          categoryId: 'frios-laticinios',
          categoryNameSnapshot: 'Frios e laticínios',
        },
        {
          name: 'Papel higiênico',
          categoryId: 'higiene-pessoal',
          categoryNameSnapshot: 'Higiene pessoal',
        },
      ],
    },
  },
  {
    path: 'globalTemplates/quick-shopping',
    data: {
      name: 'Compras rápidas',
      description: 'Uma lista curta para compras do dia a dia.',
      listType: 'shopping',
      suggestedSortMode: 'created_at',
      items: [],
    },
  },
  {
    path: 'globalTemplates/appliances',
    data: {
      name: 'Eletrodomésticos',
      description: 'Pesquise e priorize eletrodomésticos para comprar.',
      listType: 'wishlist',
      suggestedSortMode: 'priority',
      items: [],
    },
  },
  {
    path: 'globalTemplates/gifts',
    data: {
      name: 'Presentes',
      description: 'Organize ideias de presentes por pessoa.',
      listType: 'gift',
      suggestedSortMode: 'created_at',
      items: [],
    },
  },
  {
    path: 'globalTemplates/home',
    data: {
      name: 'Coisas para casa',
      description: 'Itens, manutenção e compras futuras para a casa.',
      listType: 'home',
      suggestedSortMode: 'category',
      items: [],
    },
  },
  {
    path: 'globalTemplates/blank',
    data: {
      name: 'Lista em branco',
      description: 'Comece uma lista sem itens sugeridos.',
      listType: 'generic',
      suggestedSortMode: 'created_at',
      items: [],
    },
  },
];

function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('pt-BR')
    .trim()
    .replace(/\s+/g, ' ');
}

function createSearchMetadata(
  name: string,
  aliases: readonly string[] = [],
): {
  readonly normalizedName: string;
  readonly searchTokens: readonly string[];
  readonly searchPrefixes: readonly string[];
} {
  const normalizedValues = [name, ...aliases].map(normalizeSearchText);
  const tokens = new Set<string>();

  for (const value of normalizedValues) {
    tokens.add(value);
    for (const token of value.split(' ')) {
      if (token.length > 0) tokens.add(token);
    }
  }

  const prefixes = new Set<string>();
  for (const token of tokens) {
    for (let length = 1; length <= Math.min(token.length, 32); length += 1) {
      prefixes.add(token.slice(0, length));
    }
  }

  return {
    normalizedName: normalizedValues[0] ?? '',
    searchTokens: [...tokens].slice(0, 80),
    searchPrefixes: [...prefixes].slice(0, 120),
  };
}

function categoryDocuments(): readonly SeedDocument[] {
  return [...itemCategories, ...listCategories].map((category, sortOrder) => ({
    path: `globalCategories/${category.id}`,
    data: {
      source: 'global',
      kind: category.kind,
      name: category.name,
      normalizedName: normalizeSearchText(category.name),
      sortOrder,
      archived: false,
      createdAt: SEEDED_AT,
      updatedAt: SEEDED_AT,
    },
  }));
}

function catalogDocuments(): readonly SeedDocument[] {
  return catalogItems.map((item) => ({
    path: `globalCatalog/${item.id}`,
    data: {
      source: 'global',
      name: item.name,
      ...createSearchMetadata(item.name, item.aliases),
      categoryId: item.categoryId,
      defaultUnit: {
        name: item.unitName,
        abbreviation: item.unitAbbreviation,
      },
      aliases: item.aliases ?? [],
      tags: [],
      archived: false,
      createdAt: SEEDED_AT,
      updatedAt: SEEDED_AT,
    },
  }));
}

function resolveProjectId(emulatorHost: string | undefined): string {
  const projectId = process.env.FIREBASE_PROJECT_ID ?? process.env.GCLOUD_PROJECT;
  if (projectId !== undefined && projectId.trim().length > 0) return projectId.trim();
  if (emulatorHost !== undefined) return 'shoplist-local';

  throw new Error(
    'Defina FIREBASE_PROJECT_ID. Fora do Emulator, a seleção implícita de projeto é bloqueada.',
  );
}

function assertSeedTarget(projectId: string, emulatorHost: string | undefined): void {
  if (emulatorHost !== undefined) return;

  if (process.env.SHOPLIST_ALLOW_PRODUCTION_SEED !== 'true') {
    throw new Error(
      'Seed fora do Emulator bloqueado. Use o Emulator ou defina SHOPLIST_ALLOW_PRODUCTION_SEED=true conscientemente.',
    );
  }

  if (process.env.SHOPLIST_SEED_CONFIRM_PROJECT !== projectId) {
    throw new Error(
      `Confirme o alvo definindo SHOPLIST_SEED_CONFIRM_PROJECT=${projectId}. Nenhum dado foi escrito.`,
    );
  }
}

async function writeSeed(documents: readonly SeedDocument[]): Promise<void> {
  const firestore = getFirestore();

  for (let offset = 0; offset < documents.length; offset += BATCH_SIZE) {
    const batch = firestore.batch();
    for (const seedDocument of documents.slice(offset, offset + BATCH_SIZE)) {
      batch.set(firestore.doc(seedDocument.path), seedDocument.data, { merge: true });
    }
    await batch.commit();
  }
}

async function main(): Promise<void> {
  const emulatorHost = process.env.FIRESTORE_EMULATOR_HOST?.trim() || undefined;
  const projectId = resolveProjectId(emulatorHost);
  assertSeedTarget(projectId, emulatorHost);

  if (getApps().length === 0) initializeApp({ projectId });

  const documents = [...categoryDocuments(), ...catalogDocuments(), ...templates];
  await writeSeed(documents);

  const target = emulatorHost === undefined ? `projeto ${projectId}` : `Emulator ${emulatorHost}`;
  process.stdout.write(
    `Seed idempotente concluído: ${documents.length} documentos em ${target}.\n`,
  );
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`Falha no seed: ${message}\n`);
  process.exitCode = 1;
});
