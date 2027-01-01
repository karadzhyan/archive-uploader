import { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FileUp,
  Search,
  Trash2,
} from 'lucide-react';
import type { LedgerEntry } from '../types/archive';
import { formatBytes, formatDuration, formatRate, shortDigest } from '../lib/format';
import { parseLedgerJsonl, serializeLedgerJsonl } from '../lib/policy';

interface LedgerViewProps {
  entries: LedgerEntry[];
  onImportEntries: (entries: LedgerEntry[]) => void;
  onClearEntries: () => void;
  onAnnounce: (message: string) => void;
}

type ModeFilter = 'all' | 'google_drive' | 'dry_run';

export function LedgerView({
  entries,
  onImportEntries,
  onClearEntries,
  onAnnounce,
}: LedgerViewProps) {
  const [query, setQuery] = useState('');
  const [modeFilter, setModeFilter] = useState<ModeFilter>('all');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (modeFilter !== 'all' && entry.mode !== modeFilter) return false;
      if (!q) return true;
      return (
        entry.remote.toLowerCase().includes(q) ||
        entry.file.toLowerCase().includes(q) ||
        entry.sha256.toLowerCase().includes(q) ||
        entry.md5.toLowerCase().includes(q)
      );
    });
  }, [entries, modeFilter, query]);

  const totalBytes = useMemo(
    () => filtered.reduce((acc, item) => acc + item.size, 0),
    [filtered],
  );

  async function handleCopy(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      onAnnounce('Digest copied to clipboard.');
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1500);
    } catch {
      onAnnounce('Clipboard access unavailable in this browser context.');
    }
  }

  function handleExport() {
    const content = serializeLedgerJsonl(entries);
    const blob = new Blob([content], { type: 'application/x-ndjson' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ledger.jsonl';
    a.click();
    URL.revokeObjectURL(url);
    onAnnounce(`Exported ${entries.length} ledger entries to ledger.jsonl.`);
  }

  async function handleImportFile(file: File | undefined) {
    if (!file) return;
    const text = await file.text();
    const parsed = parseLedgerJsonl(text);
    onImportEntries(parsed);
    onAnnounce(`Imported ${parsed.length} verified entries from ${file.name}.`);
  }

  return (
    <div className="mx-auto max-w-[1320px] px-4 py-6 sm:px-6">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4 border-b pb-5" style={{ borderColor: 'var(--border)' }}>
        <div className="space-y-1">
          <h1 className="m-0 text-xl font-semibold tracking-tight">Transfer ledger</h1>
          <p className="m-0 text-sm" style={{ color: 'var(--muted)' }}>
            Append-only JSONL receipts recorded only after piece checksums are verified.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".jsonl,.ndjson,.txt,application/json"
            className="sr-only"
            aria-label="Import ledger.jsonl file"
            onChange={(e) => {
              void handleImportFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            className="btn-secondary"
            onClick={() => fileInputRef.current?.click()}
          >
            <FileUp className="h-4 w-4" aria-hidden="true" />
            <span>Import ledger</span>
          </button>

          <button
            type="button"
            className="btn-primary"
            disabled={entries.length === 0}
            onClick={handleExport}
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export ledger.jsonl</span>
          </button>

          {entries.length > 0 ? (
            confirmClear ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  className="btn-secondary"
                  style={{ borderColor: 'var(--danger-border)', color: 'var(--danger)' }}
                  onClick={() => {
                    onClearEntries();
                    setConfirmClear(false);
                    onAnnounce('Cleared session ledger entries.');
                  }}
                >
                  Confirm clear
                </button>
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => setConfirmClear(false)}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => setConfirmClear(true)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
                <span>Clear session</span>
              </button>
            )
          ) : null}
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1" role="tablist" aria-label="Ledger mode filter">
          {(
            [
              { id: 'all', label: 'All entries' },
              { id: 'google_drive', label: 'Google Drive' },
              { id: 'dry_run', label: 'Dry-run' },
            ] as const
          ).map((tab) => {
            const selected = modeFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setModeFilter(tab.id)}
                className="h-8 rounded-md px-3 text-xs font-medium transition-colors"
                style={{
                  backgroundColor: selected ? 'var(--surface-active)' : 'transparent',
                  color: selected ? 'var(--ink)' : 'var(--muted)',
                  border: selected ? '1px solid var(--border-strong)' : '1px solid transparent',
                }}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-mono-tabular" style={{ color: 'var(--muted)' }}>
            {filtered.length} {filtered.length === 1 ? 'piece' : 'pieces'} · {formatBytes(totalBytes)}
          </span>
          <div className="relative w-64">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2"
              style={{ color: 'var(--muted)' }}
              aria-hidden="true"
            />
            <input
              type="search"
              name="ledger-search"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter filename or digest…"
              aria-label="Filter ledger entries"
              className="field-input pl-8 text-xs"
            />
          </div>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="panel-surface px-6 py-12 text-center">
          <p className="m-0 text-sm font-medium" style={{ color: 'var(--ink)' }}>
            {entries.length === 0
              ? 'No transfer receipts recorded in this session yet.'
              : 'No ledger entries match the current filter.'}
          </p>
          <p className="mt-1.5 mb-0 text-xs" style={{ color: 'var(--muted)' }}>
            {entries.length === 0
              ? 'Verify and run a transfer from the Workspace, or import an existing ledger.jsonl file to audit checksums.'
              : 'Clear the search box or switch the mode filter to view all entries.'}
          </p>
        </div>
      ) : (
        <div className="panel overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr
                className="border-b font-semibold"
                style={{
                  backgroundColor: 'var(--surface)',
                  borderColor: 'var(--border)',
                  color: 'var(--muted)',
                }}
              >
                <th className="px-3.5 py-2.5">Remote piece</th>
                <th className="px-3.5 py-2.5 text-right">Size</th>
                <th className="px-3.5 py-2.5">MD5</th>
                <th className="px-3.5 py-2.5">SHA-256</th>
                <th className="px-3.5 py-2.5">Manifest</th>
                <th className="px-3.5 py-2.5">Mode</th>
                <th className="px-3.5 py-2.5 text-right">Recorded</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((entry, idx) => {
                const rowKey = `${entry.remote}-${entry.offset}-${idx}`;
                const rate = entry.sec > 0 ? entry.size / entry.sec : 0;
                return (
                  <tr
                    key={rowKey}
                    className="border-b last:border-b-0"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <td className="max-w-[280px] px-3.5 py-2.5">
                      <div className="truncate font-medium" style={{ color: 'var(--ink)' }} title={entry.remote}>
                        {entry.remote}
                      </div>
                      <div className="font-mono-tabular text-[11px]" style={{ color: 'var(--muted)' }}>
                        offset {formatBytes(entry.offset)} of {formatBytes(entry.of)}
                      </div>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono-tabular" style={{ color: 'var(--ink)' }}>
                      {formatBytes(entry.size)}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <button
                        type="button"
                        className="btn-ghost h-6 px-1.5 font-mono-tabular text-[11px]"
                        onClick={() => void handleCopy(`${rowKey}-md5`, entry.md5)}
                        title={`Copy full MD5: ${entry.md5}`}
                      >
                        <span>{shortDigest(entry.md5, 8, 6)}</span>
                        {copiedKey === `${rowKey}-md5` ? (
                          <Check className="h-3 w-3" style={{ color: 'var(--ok)' }} aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                      </button>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <button
                        type="button"
                        className="btn-ghost h-6 px-1.5 font-mono-tabular text-[11px]"
                        onClick={() => void handleCopy(`${rowKey}-sha`, entry.sha256)}
                        title={`Copy full SHA-256: ${entry.sha256}`}
                      >
                        <span>{shortDigest(entry.sha256, 10, 6)}</span>
                        {copiedKey === `${rowKey}-sha` ? (
                          <Check className="h-3 w-3" style={{ color: 'var(--ok)' }} aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                      </button>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`status-pill ${entry.original_matched ? 'status-pill-ok' : 'status-pill-neutral'}`}
                      >
                        {entry.original_matched ? 'Matched' : 'Local hash'}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5">
                      <span
                        className={`status-pill ${entry.mode === 'google_drive' ? 'status-pill-ok' : 'status-pill-neutral'}`}
                      >
                        {entry.mode === 'google_drive' ? 'Google Drive' : 'Dry-run'}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-mono-tabular whitespace-nowrap" style={{ color: 'var(--muted)' }}>
                      <div>{entry.at || 'Imported'}</div>
                      <div className="text-[11px]">
                        {entry.mode === 'dry_run'
                          ? 'Verified locally'
                          : `${formatDuration(entry.sec)} (${formatRate(rate)})`}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
