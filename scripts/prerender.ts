import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const rootDir = path.resolve(import.meta.dirname, '..');
const distDir = path.join(rootDir, 'dist');
const ssrEntryPath = path.join(rootDir, 'dist-ssr', 'entry-server.js');

async function main() {
  const templatePath = path.join(distDir, 'index.html');
  const template = fs.readFileSync(templatePath, 'utf-8');

  const ssrModule = (await import(pathToFileURL(ssrEntryPath).href)) as {
    renderRoute: (route: 'workspace' | 'privacy') => { html: string; title: string };
  };

  const routes: Array<{ route: 'workspace' | 'privacy'; fileName: string }> = [
    { route: 'workspace', fileName: 'index.html' },
    { route: 'privacy', fileName: 'privacy.html' },
  ];

  for (const { route, fileName } of routes) {
    const { html, title } = ssrModule.renderRoute(route);
    const rendered = template
      .replace(/<title>.*?<\/title>/, `<title>${title}</title>`)
      .replace('<!--app-html-->', html);

    const outPath = path.join(distDir, fileName);
    fs.writeFileSync(outPath, rendered, 'utf-8');
    console.log(`Pre-rendered ${fileName} (${rendered.length} bytes)`);
  }

  // Fallback 404 page and .nojekyll marker for GitHub Pages
  fs.copyFileSync(path.join(distDir, 'index.html'), path.join(distDir, '404.html'));
  fs.writeFileSync(path.join(distDir, '.nojekyll'), '', 'utf-8');
}

await main();
