import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const EXPECTED_COLLECTION_COUNTS = Object.freeze({
  globalCatalog: 28,
  globalCategories: 16,
  globalTemplates: 6,
});

function requireEmulatorHost(): string {
  const host = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  if (host === undefined || host.length === 0) {
    throw new Error('A verificação do seed só pode ser executada no Firestore Emulator.');
  }
  return host;
}

async function main(): Promise<void> {
  const emulatorHost = requireEmulatorHost();
  const projectId = process.env.GCLOUD_PROJECT?.trim() || 'shoplist-local';
  if (getApps().length === 0) initializeApp({ projectId });

  const firestore = getFirestore();
  let total = 0;
  for (const [collectionName, expectedCount] of Object.entries(EXPECTED_COLLECTION_COUNTS)) {
    const snapshot = await firestore.collection(collectionName).get();
    if (snapshot.size !== expectedCount) {
      throw new Error(
        `${collectionName}: esperados ${expectedCount} documentos, encontrados ${snapshot.size}.`,
      );
    }
    total += snapshot.size;
  }

  const rice = await firestore.doc('globalCatalog/arroz').get();
  const monthlyTemplate = await firestore.doc('globalTemplates/monthly-shopping').get();
  if (rice.get('normalizedName') !== 'arroz' || monthlyTemplate.get('listType') !== 'shopping') {
    throw new Error('O seed contém documentos obrigatórios com conteúdo inesperado.');
  }

  process.stdout.write(
    `Seed verificado no Emulator ${emulatorHost}: ${total} documentos únicos e conteúdo canônico válido.\n`,
  );
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Erro desconhecido.';
  process.stderr.write(`Falha ao verificar o seed: ${message}\n`);
  process.exitCode = 1;
});
