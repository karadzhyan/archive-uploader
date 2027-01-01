import { StrictMode } from 'react';
import { renderToString } from 'react-dom/server';
import { App } from './App';
import { getRouteTitle } from './lib/routing';
import type { AppRoute } from './types/archive';

export function renderRoute(route: AppRoute): { html: string; title: string } {
  const html = renderToString(
    <StrictMode>
      <App initialRoute={route} />
    </StrictMode>,
  );
  return {
    html,
    title: getRouteTitle(route),
  };
}
