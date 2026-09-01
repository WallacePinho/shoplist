export const DEFAULT_CURRENCY = 'BRL' as const;

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: DEFAULT_CURRENCY,
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function isSafeCents(value: number): boolean {
  return Number.isSafeInteger(value);
}

/** Formats an integer amount of cents without introducing floating-point state. */
export function formatCurrency(cents: number): string {
  if (!isSafeCents(cents)) {
    throw new RangeError('Currency value must be a safe integer number of cents.');
  }

  return currencyFormatter.format(cents / 100);
}

/**
 * Parses a BRL amount typed in reais and returns integer cents.
 *
 * Accepted examples include `31,90`, `R$ 31,90`, `2199`, `2.199` and
 * `2.199,00`. Invalid or over-precise values return `null`.
 */
export function parseCurrency(input: string): number | null {
  const compact = input
    .trim()
    .replace(/\s|\u00a0/g, '')
    .replace(/^BRL/i, '')
    .replace(/^R\$/i, '');

  if (compact.length === 0) {
    return null;
  }

  const sign = compact.startsWith('-') ? -1 : 1;
  const unsigned = compact.replace(/^[+-]/, '');

  if (unsigned.length === 0 || !/^[0-9.,]+$/.test(unsigned)) {
    return null;
  }

  let integerPart: string;
  let decimalPart = '';

  if (unsigned.includes(',')) {
    if ((unsigned.match(/,/g) ?? []).length !== 1) {
      return null;
    }

    const parts = unsigned.split(',');
    integerPart = parts[0] ?? '';
    decimalPart = parts[1] ?? '';

    if (!/^\d{1,3}(?:\.\d{3})*$|^\d+$/.test(integerPart)) {
      return null;
    }

    integerPart = integerPart.replaceAll('.', '');
  } else if (unsigned.includes('.')) {
    const dotCount = (unsigned.match(/\./g) ?? []).length;
    const looksLikeGroupedInteger = /^\d{1,3}(?:\.\d{3})+$/.test(unsigned);

    if (looksLikeGroupedInteger) {
      integerPart = unsigned.replaceAll('.', '');
    } else if (dotCount === 1) {
      const parts = unsigned.split('.');
      integerPart = parts[0] ?? '';
      decimalPart = parts[1] ?? '';
    } else {
      return null;
    }
  } else {
    integerPart = unsigned;
  }

  if (!/^\d+$/.test(integerPart) || !/^\d{0,2}$/.test(decimalPart)) {
    return null;
  }

  const paddedDecimals = decimalPart.padEnd(2, '0');
  const reais = Number(integerPart);
  const centavos = Number(paddedDecimals || '0');
  const cents = sign * (reais * 100 + centavos);

  return isSafeCents(cents) ? cents : null;
}

export function addCurrencyAmounts(amountsInCents: readonly number[]): number {
  return amountsInCents.reduce((total, amount) => {
    if (!isSafeCents(amount)) {
      throw new RangeError('Every currency amount must be a safe integer number of cents.');
    }

    const nextTotal = total + amount;
    if (!isSafeCents(nextTotal)) {
      throw new RangeError('Currency total exceeds the safe integer range.');
    }

    return nextTotal;
  }, 0);
}

/** Calculates a line total and rounds only at the final cent boundary. */
export function calculateTotalPriceCents(unitPriceCents: number, quantity: number): number {
  if (!isSafeCents(unitPriceCents)) {
    throw new RangeError('Unit price must be a safe integer number of cents.');
  }

  if (!Number.isFinite(quantity) || quantity < 0) {
    throw new RangeError('Quantity must be a finite non-negative number.');
  }

  const total = Math.round(unitPriceCents * quantity);
  if (!isSafeCents(total)) {
    throw new RangeError('Calculated total exceeds the safe integer range.');
  }

  return total;
}
