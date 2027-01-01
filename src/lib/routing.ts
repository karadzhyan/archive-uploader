import type { AppRoute } from '../types/archive';

export function resolveRouteFromLocation(pathname: string, search: string): AppRoute {
  const lowerPath = pathname.toLowerCase();
  if (lowerPath.endsWith('/privacy.html') || lowerPath.endsWith('/privacy')) {
    return 'privacy';
  }
  const params = new URLSearchParams(search);
  const view = params.get('view');
  if (view === 'privacy') return 'privacy';
  if (view === 'ledger') return 'ledger';
  return 'workspace';
}

export function getRouteHref(route: AppRoute): string {
  switch (route) {
    case 'privacy':
      return './privacy.html';
    case 'ledger':
      return './?view=ledger';
    case 'workspace':
    default:
      return './';
  }
}

export function getRouteTitle(route: AppRoute): string {
  switch (route) {
    case 'privacy':
      return 'Archive Uploader: Privacy';
    case 'ledger':
      return 'Archive Uploader: Transfer Ledger';
    case 'workspace':
    default:
      return 'Archive Uploader';
  }
}
