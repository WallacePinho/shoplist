import type { ListType } from '@/shared/types';

export interface ListTypeDefinition {
  readonly type: ListType;
  readonly label: string;
  readonly shortLabel: string;
  readonly description: string;
  readonly suggestedName: string;
}

function defineListType(definition: ListTypeDefinition): Readonly<ListTypeDefinition> {
  return Object.freeze(definition);
}

/**
 * Presentation metadata for list types. Behavioural flags live alongside this
 * registry in `listTypeCapabilities`; screens never branch on raw type values.
 */
export const listTypeDefinitions = Object.freeze({
  shopping: defineListType({
    type: 'shopping',
    label: 'Compras',
    shortLabel: 'Compras',
    description: 'Para supermercado e compras do dia a dia',
    suggestedName: 'Compras do mês',
  }),
  wishlist: defineListType({
    type: 'wishlist',
    label: 'Wishlist',
    shortLabel: 'Wishlist',
    description: 'Coisas que você pretende comprar',
    suggestedName: 'Minha wishlist',
  }),
  gift: defineListType({
    type: 'gift',
    label: 'Presentes',
    shortLabel: 'Presentes',
    description: 'Presentes para outras pessoas',
    suggestedName: 'Presentes',
  }),
  home: defineListType({
    type: 'home',
    label: 'Casa',
    shortLabel: 'Casa',
    description: 'Itens relacionados à casa',
    suggestedName: 'Coisas para casa',
  }),
  generic: defineListType({
    type: 'generic',
    label: 'Genérica',
    shortLabel: 'Genérica',
    description: 'Qualquer outro tipo de lista',
    suggestedName: 'Nova lista',
  }),
} satisfies Record<ListType, Readonly<ListTypeDefinition>>);

export function getListTypeDefinition(type: ListType): Readonly<ListTypeDefinition> {
  return listTypeDefinitions[type];
}
