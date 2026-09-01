export function getSafeAuthReturnPath(state: unknown): string {
  if (typeof state !== 'object' || state === null || !('from' in state)) {
    return '/app/lists';
  }

  const from = state.from;
  if (typeof from !== 'object' || from === null || !('pathname' in from)) {
    return '/app/lists';
  }

  const pathname = from.pathname;
  if (typeof pathname !== 'string' || !pathname.startsWith('/') || pathname.startsWith('//')) {
    return '/app/lists';
  }

  const search = 'search' in from && typeof from.search === 'string' ? from.search : '';
  const hash = 'hash' in from && typeof from.hash === 'string' ? from.hash : '';
  return `${pathname}${search}${hash}`;
}
