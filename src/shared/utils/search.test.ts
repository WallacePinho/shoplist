import { describe, expect, it } from 'vitest';

import {
  buildSearchIndex,
  generateSearchPrefixes,
  normalizeEmail,
  normalizeSearchText,
  normalizeWhitespace,
  tokenizeSearchText,
} from './search';

describe('search normalization', () => {
  it('normalizes case, accents, punctuation and whitespace', () => {
    expect(normalizeSearchText('  Pão   de Açúcar! ')).toBe('pao de acucar');
    expect(normalizeWhitespace('  café   da manhã ')).toBe('café da manhã');
  });

  it('normalizes email without exposing account lookup behavior', () => {
    expect(normalizeEmail('  Pessoa@Example.COM ')).toBe('pessoa@example.com');
  });

  it('creates unique normalized tokens', () => {
    expect(tokenizeSearchText('Arroz arroz integral')).toEqual(['arroz', 'integral']);
  });

  it('creates bounded token prefixes', () => {
    expect(
      generateSearchPrefixes(['pão'], {
        minimumLength: 2,
        maximumLength: 3,
      }),
    ).toEqual(['pa', 'pao']);
  });

  it('builds an index from a name and aliases', () => {
    const index = buildSearchIndex('Arroz integral', ['Arroz agulhinha']);

    expect({ normalizedText: index.normalizedText, tokens: index.tokens }).toEqual({
      normalizedText: 'arroz integral',
      tokens: ['arroz', 'integral', 'agulhinha'],
    });
    expect(index.prefixes).toEqual(expect.arrayContaining(['a', 'arr', 'integ', 'agulh']));
  });
});
