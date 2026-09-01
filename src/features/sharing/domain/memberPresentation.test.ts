import type { ListActivity } from '@/shared/types';

import { sharingTestActivity } from '../testing/sharingTestUtils';
import { describeActivity, initialsForName } from './memberPresentation';

describe('sharing presentation rules', () => {
  it('builds compact initials for avatars', () => {
    expect(initialsForName('Wallace Pinho')).toBe('WP');
    expect(initialsForName(' Bel ')).toBe('B');
    expect(initialsForName('')).toBe('?');
  });

  it.each<[Partial<ListActivity>, string]>([
    [{ type: 'item_added' }, 'Wallace Silva adicionou Arroz'],
    [{ type: 'item_completed' }, 'Wallace Silva marcou Arroz como concluído'],
    [{ type: 'item_restored' }, 'Wallace Silva restaurou Arroz'],
    [{ type: 'member_removed', memberUid: 'owner-a' }, 'Wallace Silva saiu da lista'],
    [
      { type: 'member_removed', memberUid: 'bel', memberNameSnapshot: 'Bel' },
      'Wallace Silva removeu Bel',
    ],
  ])('describes structured activity in pt-BR', (overrides, expected) => {
    expect(describeActivity(sharingTestActivity(overrides))).toBe(expected);
  });
});
