# Archive Uploader

Private single-owner client-side archive verification, deterministic piece planning, and Google Drive (`drive.file`) upload workbench built with React 19, TypeScript, Vite, and Tailwind CSS v4.

## Architecture

- **Zero backend:** runs entirely in the browser; static assets are pre-rendered at build time and deployed via GitHub Actions to GitHub Pages.
- **Streaming local hashing:** pure-TypeScript incremental SHA-256 (FIPS 180-4) and MD5 (RFC 1321) read files in 4 MiB slices to verify multi-gigabyte bundles and per-piece digests without loading full files into RAM.
- **Safety guards:** enforces configurable exclusion prefixes (`KEEP OFF GOOGLE`), ignores macOS metadata/partial artifacts (`.DS_Store`, `._*`, `*.part`), supports strict clearance allowlists (`CLEARED FOR GOOGLE.txt`), expected SHA-256 manifests (`SHA256SUMS` / `pieces.jsonl`), and an immediate `HOLD` switch checked before every piece.
- **Minimal Google Drive OAuth scope:** hardcoded strictly to `https://www.googleapis.com/auth/drive.file`, seeing and changing only the files it creates, with post-upload checksum verification before writing `ledger.jsonl`.

## Development

```bash
npm install
npm run dev
```

## Verification and build

```bash
npm run typecheck
npm test
npm run build
```

The production build pre-renders both `dist/index.html` and `dist/privacy.html` for instant static availability alongside full client-side React hydration.
