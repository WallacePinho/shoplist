import type { SearchIndexFields } from '../types';

const DIACRITIC_MARKS = /[\u0300-\u036f]/g;
const NON_SEARCH_CHARACTERS = /[^a-z0-9]+/g;

export function normalizeWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, ' ');
}

/**
 * Normalizes searchable text while leaving the original display value intact.
 */
export function normalizeSearchText(value: string): string {
  return normalizeWhitespace(
    value
      .normalize('NFKD')
      .replace(DIACRITIC_MARKS, '')
      .toLocaleLowerCase('pt-BR')
      .replace(NON_SEARCH_CHARACTERS, ' '),
  );
}

export function normalizeEmail(value: string): string {
  return value.trim().toLocaleLowerCase('en-US');
}

export function tokenizeSearchText(value: string): string[] {
  const normalized = normalizeSearchText(value);
  if (normalized.length === 0) {
    return [];
  }

  return [...new Set(normalized.split(' '))];
}

export interface SearchPrefixOptions {
  minimumLength?: number;
  maximumLength?: number;
}

export function generateSearchPrefixes(
  tokens: readonly string[],
  options: SearchPrefixOptions = {},
): string[] {
  const minimumLength = options.minimumLength ?? 1;
  const maximumLength = options.maximumLength ?? 30;

  if (!Number.isInteger(minimumLength) || minimumLength < 1) {
    throw new RangeError('minimumLength must be a positive integer.');
  }

  if (!Number.isInteger(maximumLength) || maximumLength < minimumLength) {
    throw new RangeError('maximumLength must be at least minimumLength.');
  }

  const prefixes = new Set<string>();

  for (const rawToken of tokens) {
    for (const token of tokenizeSearchText(rawToken)) {
      const lastLength = Math.min(token.length, maximumLength);
      for (let length = minimumLength; length <= lastLength; length += 1) {
        prefixes.add(token.slice(0, length));
      }
    }
  }

  return [...prefixes];
}

export function buildSearchIndex(
  primaryText: string,
  aliases: readonly string[] = [],
): SearchIndexFields {
  const normalizedText = normalizeSearchText(primaryText);
  const tokens = [
    ...new Set([...tokenizeSearchText(primaryText), ...aliases.flatMap(tokenizeSearchText)]),
  ];

  return {
    normalizedText,
    tokens,
    prefixes: generateSearchPrefixes(tokens),
  };
}
