import type { MouseEvent } from 'react';
import { ArrowLeft, CheckCircle2, Lock, ServerOff, ShieldCheck } from 'lucide-react';
import type { AppRoute } from '../types/archive';
import { getRouteHref } from '../lib/routing';
import { DRIVE_FILE_SCOPE } from '../lib/drive';

interface PrivacyViewProps {
  onNavigate: (route: AppRoute) => void;
}

const DATA_FLOW_ROWS = [
  {
    surface: 'Checksum verification (SHA-256 and MD5)',
    where: 'Local browser memory (4 MiB slices)',
    retained: 'Discarded when the tab closes unless you export ledger.jsonl.',
  },
  {
    surface: 'Clearance allowlist and exclusion rules',
    where: 'Local browser memory only',
    retained: 'Never transmitted to any third-party service.',
  },
  {
    surface: 'Google OAuth access token',
    where: 'In-memory browser session only',
    retained: 'Cleared on reload or disconnect; never written to external servers.',
  },
  {
    surface: 'Archive files and verified pieces',
    where: 'Direct browser to Google Drive API',
    retained: 'Stored exclusively in the owner’s own Google Drive under drive.file.',
  },
  {
    surface: 'Analytics, cookies, and visitor telemetry',
    where: 'None',
    retained: 'Zero cookies, zero trackers, zero server logs, and zero data sharing.',
  },
] as const;

export function PrivacyView({ onNavigate }: PrivacyViewProps) {
  function handleBack(event: MouseEvent<HTMLAnchorElement>) {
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
    onNavigate('workspace');
  }

  return (
    <div className="mx-auto max-w-[820px] px-4 py-10 sm:px-6">
      <div className="mb-6">
        <a
          href={getRouteHref('workspace')}
          onClick={handleBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium no-underline"
          style={{ color: 'var(--muted)' }}
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to workspace</span>
        </a>
      </div>

      <article className="space-y-8">
        <header className="space-y-3 border-b pb-6" style={{ borderColor: 'var(--border)' }}>
          <h1 className="m-0 text-2xl font-semibold tracking-tight sm:text-[1.75rem]">
            Archive Uploader: Privacy
          </h1>
          <p className="m-0 max-w-[65ch] text-base leading-relaxed" style={{ color: 'var(--ink)' }}>
            This is a private tool its owner uses to back up their own files to their own Google Drive. It is not offered to the public. It can see and change only the files it places there, and it does not collect, share, or sell any information.
          </p>
        </header>

        <section aria-labelledby="scope-heading" className="space-y-4">
          <h2 id="scope-heading" className="m-0 text-lg font-semibold">
            Google API scope limitation
          </h2>
          <div className="panel-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                <Lock className="h-4 w-4" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                <span>Restricted per-file access</span>
              </div>
              <code
                className="rounded px-2 py-0.5 text-xs font-mono-tabular"
                style={{
                  backgroundColor: 'var(--bg)',
                  border: '1px solid var(--border)',
                  color: 'var(--ink)',
                }}
              >
                {DRIVE_FILE_SCOPE}
              </code>
            </div>
            <p className="mt-3 mb-0 max-w-[65ch] text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
              Archive Uploader requests only the narrow Google Drive file scope. It cannot list, read, modify, or delete existing files in Google Drive that were created outside this tool.
            </p>
          </div>
        </section>

        <section aria-labelledby="handling-heading" className="space-y-4">
          <h2 id="handling-heading" className="m-0 text-lg font-semibold">
            How files and credentials are handled
          </h2>
          <div className="panel overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr
                  className="border-b text-xs font-semibold"
                  style={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--border)',
                    color: 'var(--muted)',
                  }}
                >
                  <th className="px-4 py-2.5">Component</th>
                  <th className="px-4 py-2.5">Execution location</th>
                  <th className="px-4 py-2.5">Retention</th>
                </tr>
              </thead>
              <tbody>
                {DATA_FLOW_ROWS.map((row) => (
                  <tr key={row.surface} className="border-b last:border-b-0" style={{ borderColor: 'var(--border)' }}>
                    <td className="px-4 py-3 font-medium" style={{ color: 'var(--ink)' }}>
                      {row.surface}
                    </td>
                    <td className="px-4 py-3" style={{ color: 'var(--muted)' }}>
                      {row.where}
                    </td>
                    <td className="px-4 py-3" style={{ color: 'var(--muted)' }}>
                      {row.retained}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section aria-labelledby="guarantees-heading" className="space-y-3">
          <h2 id="guarantees-heading" className="m-0 text-lg font-semibold">
            Operational guarantees
          </h2>
          <ul className="m-0 list-none space-y-2.5 p-0 text-sm" style={{ color: 'var(--ink)' }}>
            <li className="flex items-start gap-2.5">
              <ServerOff className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
              <span>
                Static client architecture: this interface is served as static assets with no application server, database, or intermediary proxy.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--ok)' }} aria-hidden="true" />
              <span>
                Integrity verification: archive digests are computed locally before transfer and compared against Google Drive’s stored checksum after upload.
              </span>
            </li>
            <li className="flex items-start gap-2.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" style={{ color: 'var(--ink-secondary)' }} aria-hidden="true" />
              <span>
                Zero collection or sharing: visitor activity is not logged, profiled, shared with third parties, or sold.
              </span>
            </li>
          </ul>
        </section>
      </article>
    </div>
  );
}
