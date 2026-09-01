import type { Unit, UnitReference } from '@/shared/types';

import { STANDARD_CATALOG_UNITS } from '@/features/catalog/domain';

export interface SelectableUnit {
  readonly key: string;
  readonly source: 'standard' | 'personal';
  readonly reference: UnitReference;
}

export function getSelectableUnits(personalUnits: readonly Unit[]): readonly SelectableUnit[] {
  const standard: SelectableUnit[] = STANDARD_CATALOG_UNITS.map((unit) => ({
    key: `standard:${unit.abbreviation}`,
    source: 'standard',
    reference: { id: null, ...unit },
  }));
  const personal: SelectableUnit[] = personalUnits
    .filter((unit) => !unit.archived && unit.deletedAt == null)
    .map((unit) => ({
      key: `personal:${unit.id}`,
      source: 'personal',
      reference: { id: unit.id, name: unit.name, abbreviation: unit.abbreviation },
    }));
  return [...standard, ...personal];
}
