import type { MouseEvent } from 'react';
import type { AppRoute } from '../types/archive';
import { getRouteHref } from '../lib/routing';

interface FooterProps {
  onNavigate: (route: AppRoute) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  function handleClick(event: MouseEvent<HTMLAnchorElement>, target: AppRoute) {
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

  return (
    <footer
      className="mt-auto border-t"
      style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
    >
      <div className="mx-auto flex max-w-[1320px] flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs sm:px-6">
        <p className="m-0" style={{ color: 'var(--muted)' }}>
          Private single-owner archive utility. Client-side verification only; no backend server or tracking.
        </p>
        <div className="flex items-center gap-4">
          <span className="font-mono-tabular" style={{ color: 'var(--muted)' }}>
            OAuth scope: drive.file
          </span>
          <a
            href={getRouteHref('privacy')}
            onClick={(e) => handleClick(e, 'privacy')}
            className="font-medium underline underline-offset-4"
            style={{ color: 'var(--ink)' }}
          >
            Privacy policy
          </a>
        </div>
      </div>
    </footer>
  );
}
