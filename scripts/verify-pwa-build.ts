import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';

const distributionDirectory = path.resolve(process.cwd(), 'dist');

function asRecord(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error(`${label} não é um objeto válido.`);
  }
  return value as Record<string, unknown>;
}

function assertEqual(value: unknown, expected: string, label: string): void {
  if (value !== expected) throw new Error(`${label} deve ser “${expected}”.`);
}

async function assertNonEmpty(relativePath: string): Promise<void> {
  const metadata = await stat(path.join(distributionDirectory, relativePath));
  if (!metadata.isFile() || metadata.size === 0) {
    throw new Error(`${relativePath} não existe ou está vazio.`);
  }
}

async function main(): Promise<void> {
  const manifestText = await readFile(
    path.join(distributionDirectory, 'manifest.webmanifest'),
    'utf8',
  );
  const manifest = asRecord(JSON.parse(manifestText) as unknown, 'O manifest');
  assertEqual(manifest.name, 'Junto Lista', 'name');
  assertEqual(manifest.short_name, 'Junto', 'short_name');
  assertEqual(manifest.lang, 'pt-BR', 'lang');
  assertEqual(manifest.start_url, '/', 'start_url');
  assertEqual(manifest.scope, '/', 'scope');
  assertEqual(manifest.display, 'standalone', 'display');
  assertEqual(manifest.theme_color, '#176b54', 'theme_color');
  assertEqual(manifest.background_color, '#f5f7f6', 'background_color');

  if (!Array.isArray(manifest.icons)) throw new Error('O manifest não contém ícones.');
  const icons = manifest.icons.map((icon, index) => asRecord(icon, `icons[${index}]`));
  const requiredIcons = [
    ['/icons/icon-192.png', '192x192', 'any'],
    ['/icons/icon-512.png', '512x512', 'any'],
    ['/icons/maskable-512.png', '512x512', 'maskable'],
  ] as const;
  for (const [source, sizes, purpose] of requiredIcons) {
    const icon = icons.find(
      (candidate) =>
        candidate.src === source && candidate.sizes === sizes && candidate.purpose === purpose,
    );
    if (icon === undefined) throw new Error(`Ícone ${source} (${purpose}) ausente do manifest.`);
    await assertNonEmpty(source.slice(1));
  }

  await Promise.all([
    assertNonEmpty('index.html'),
    assertNonEmpty('registerSW.js'),
    assertNonEmpty('sw.js'),
  ]);
  const [indexHtml, serviceWorker] = await Promise.all([
    readFile(path.join(distributionDirectory, 'index.html'), 'utf8'),
    readFile(path.join(distributionDirectory, 'sw.js'), 'utf8'),
  ]);
  if (!indexHtml.includes('manifest.webmanifest') || !indexHtml.includes('registerSW.js')) {
    throw new Error('O shell não registra o manifest e o service worker gerados.');
  }
  if (!serviceWorker.includes('precacheAndRoute') || !serviceWorker.includes('index.html')) {
    throw new Error('O service worker não contém o precache/fallback do app shell.');
  }
  const forbiddenRuntimeEndpoints = [
    'firestore.googleapis.com',
    'identitytoolkit.googleapis.com',
    'securetoken.googleapis.com',
  ];
  const leakedEndpoint = forbiddenRuntimeEndpoints.find((endpoint) =>
    serviceWorker.includes(endpoint),
  );
  if (leakedEndpoint !== undefined) {
    throw new Error(`O service worker não pode cachear o endpoint ${leakedEndpoint}.`);
  }

  const precacheUrls = [...serviceWorker.matchAll(/\{url:"([^"]+)"/g)].map((match) => match[1]);
  const uniquePrecacheUrls = new Set(precacheUrls);
  if (precacheUrls.length !== uniquePrecacheUrls.size) {
    throw new Error('O precache contém URLs duplicadas.');
  }
  if (uniquePrecacheUrls.size < 10) throw new Error('O precache do app shell está incompleto.');
  process.stdout.write(
    `PWA verificada: manifest standalone, 3 ícones obrigatórios e ${uniquePrecacheUrls.size} URLs únicas no precache sem endpoints Firebase.\n`,
  );
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : 'Erro desconhecido.';
  process.stderr.write(`Falha ao verificar a PWA: ${message}\n`);
  process.exitCode = 1;
});
