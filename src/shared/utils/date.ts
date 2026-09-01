import type { DomainTimestamp } from '../types';

export type DateValue = Date | DomainTimestamp | number;

function isDomainTimestamp(value: DateValue): value is DomainTimestamp {
  return typeof value === 'object' && !(value instanceof Date);
}

export function toDate(value: DateValue): Date {
  const date = isDomainTimestamp(value)
    ? value.toDate()
    : value instanceof Date
      ? new Date(value.getTime())
      : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new RangeError('Invalid date value.');
  }

  return date;
}

export interface DateFormatOptions {
  timeZone?: string;
}

/** Formats dates as `15 ago. 2026`, matching the initial pt-BR UI. */
export function formatDatePtBr(value: DateValue, options: DateFormatOptions = {}): string {
  const formatter = new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: options.timeZone,
  });
  const parts = formatter.formatToParts(toDate(value));
  const day = parts.find((part) => part.type === 'day')?.value;
  const month = parts.find((part) => part.type === 'month')?.value;
  const year = parts.find((part) => part.type === 'year')?.value;

  if (day === undefined || month === undefined || year === undefined) {
    throw new RangeError('Unable to format date.');
  }

  return `${day} ${month.toLocaleLowerCase('pt-BR')} ${year}`;
}

/** Formats dates as `15 ago. 2026, 14:30`. */
export function formatDateTimePtBr(value: DateValue, options: DateFormatOptions = {}): string {
  const date = toDate(value);
  const datePart = formatDatePtBr(date, options);
  const timePart = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: options.timeZone,
  }).format(date);

  return `${datePart}, ${timePart}`;
}

export function isExpired(expiresAt: DateValue, now: DateValue = Date.now()): boolean {
  return toDate(expiresAt).getTime() <= toDate(now).getTime();
}
