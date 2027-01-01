import type { MouseEvent } from 'react';
import { HardDrive, Lock, PauseCircle, ShieldCheck } from 'lucide-react';
import type { AppRoute, DriveConnection } from '../types/archive';
import { getRouteHref } from '../lib/routing';

interface HeaderProps {
  route: AppRoute;
  onNavigate: (route: AppRoute) => void;
  ledgerCount: number;
  holdActive: boolean;
  drive: DriveConnection;
}

const NAV_ITEMS: ReadonlyArray<{ route: AppRoute; label: string }> = [
  { route: 'workspace', label: 'Workspace' },
  { route: 'ledger', label: 'Transfer ledger' },
  { route: 'privacy', label: 'Privacy' },
];

export function Header({
  route,
  onNavigate,
  ledgerCount,
  holdActive,
  drive,
}: HeaderProps) {
  function handleNavClick(event: MouseEvent<HTMLAnchorElement>, target: AppRoute) {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }
    event.preventDefault();
    onNavigate(target);
  }

  const isConnected = Boolean(drive.accessToken && drive.expiresAt && drive.expiresAt > Date.now());

  return (
    <header
      className="sticky top-0 border-b backdrop-blur-md"
      style={{
        zIndex: 'var(--z-sticky)',
        backgroundColor: 'oklch(0.105 0.004 260 / 0.88)',
        borderColor: 'var(--border)',
      }}
    >
      <div className="mx-auto flex min-h-14 max-w-[1320px] flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2 sm:flex-nowrap sm:px-6 sm:py-0">
        <div className="flex min-w-0 items-center gap-3 sm:gap-6">
          <a
            href={getRouteHref('workspace')}
            onClick={(e) => handleNavClick(e, 'workspace')}
            className="flex shrink-0 items-center gap-2.5 text-sm font-semibold no-underline"
            style={{ color: 'var(--ink)' }}
          >
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border"
              style={{
                backgroundColor: 'var(--surface)',
                borderColor: 'var(--border-strong)',
                color: 'var(--ink)',
              }}
              aria-hidden="true"
            >
              <HardDrive className="h-3.5 w-3.5" strokeWidth={2} />
            </span>
            <span className="hidden tracking-tight sm:inline">Archive Uploader</span>
          </a>

          <nav aria-label="Primary navigation" className="flex items-center gap-1">
            {NAV_ITEMS.map((item) => {
              const active = route === item.route;
              return (
                <a
                  key={item.route}
                  href={getRouteHref(item.route)}
                  onClick={(e) => handleNavClick(e, item.route)}
                  aria-current={active ? 'page' : undefined}
                  className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md px-2 text-xs font-medium no-underline transition-colors sm:px-2.5 sm:text-[13px]"
                  style={{
                    backgroundColor: active ? 'var(--surface-active)' : 'transparent',
                    color: active ? 'var(--ink)' : 'var(--muted)',
                    border: active ? '1px solid var(--border-strong)' : '1px solid transparent',
                  }}
                >
                  <span>{item.label}</span>
                  {item.route === 'ledger' && ledgerCount > 0 ? (
                    <span
                      className="rounded-full px-1.5 py-0.5 text-[11px] font-mono-tabular"
                      style={{
                        backgroundColor: 'var(--bg)',
                        border: '1px solid var(--border)',
                        color: 'var(--ink-secondary)',
                      }}
                    >
                      {ledgerCount}
                    </span>
                  ) : null}
                </a>
              );
            })}
          </nav>
        </div>

        <div className="hidden items-center gap-2 sm:flex">
          {holdActive ? (
            <span className="status-pill status-pill-warn">
              <PauseCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Hold active</span>
            </span>
          ) : null}

          {isConnected ? (
            <span className="status-pill status-pill-ok">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="max-w-[200px] truncate">{drive.email ?? 'Google Drive connected'}</span>
            </span>
          ) : (
            <span className="status-pill status-pill-accent">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>drive.file scope</span>
            </span>
          )}
        </div>
      </div>
    </header>
  );
}
