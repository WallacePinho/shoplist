const quantityFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 3,
  useGrouping: false,
});

/** Parses decimal quantities using pt-BR comma notation (and a dot fallback). */
export function parseQuantity(input: string): number | null {
  const compact = input.trim().replace(/\s|\u00a0/g, '');

  if (compact.length === 0 || !/^[+-]?[0-9.,]+$/.test(compact)) {
    return null;
  }

  let normalized: string;

  if (compact.includes(',')) {
    if ((compact.match(/,/g) ?? []).length !== 1) {
      return null;
    }

    const signless = compact.replace(/^[+-]/, '');
    const [integerPart = '', decimalPart = ''] = signless.split(',');
    if (
      !(/^\d{1,3}(?:\.\d{3})*$/.test(integerPart) || /^\d+$/.test(integerPart)) ||
      !/^\d+$/.test(decimalPart)
    ) {
      return null;
    }

    const sign = compact.startsWith('-') ? '-' : compact.startsWith('+') ? '+' : '';
    normalized = `${sign}${integerPart.replaceAll('.', '')}.${decimalPart}`;
  } else {
    if ((compact.match(/\./g) ?? []).length > 1) {
      return null;
    }

    normalized = compact;
  }

  const quantity = Number(normalized);
  return Number.isFinite(quantity) ? quantity : null;
}

export interface QuantityFormatOptions {
  maximumFractionDigits?: number;
}

export function formatQuantity(quantity: number, options: QuantityFormatOptions = {}): string {
  if (!Number.isFinite(quantity)) {
    throw new RangeError('Quantity must be a finite number.');
  }

  if (options.maximumFractionDigits === undefined) {
    return quantityFormatter.format(quantity);
  }

  if (
    !Number.isInteger(options.maximumFractionDigits) ||
    options.maximumFractionDigits < 0 ||
    options.maximumFractionDigits > 20
  ) {
    throw new RangeError('maximumFractionDigits must be between 0 and 20.');
  }

  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: options.maximumFractionDigits,
    useGrouping: false,
  }).format(quantity);
}
