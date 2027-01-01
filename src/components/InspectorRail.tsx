import { useRef, useState } from 'react';
import {
  Check,
  Cloud,
  CloudOff,
  Copy,
  FileText,
  Layers,
  Lock,
  Plus,
  Shield,
  X,
} from 'lucide-react';
import type { DriveConnection, PolicyConfig, StagedArchive } from '../types/archive';
import { formatBinaryBytes, formatBytes, shortDigest } from '../lib/format';
import { DRIVE_FILE_SCOPE } from '../lib/drive';

export type RailTab = 'inspector' | 'policy' | 'drive';

interface InspectorRailProps {
  activeTab: RailTab;
  onTabChange: (tab: RailTab) => void;
  selectedArchive: StagedArchive | null;
  policy: PolicyConfig;
  manifestCount: number;
  onUpdatePolicy: (patch: Partial<PolicyConfig>) => void;
  onImportClearanceText: (text: string) => void;
  onImportManifestText: (text: string) => void;
  drive: DriveConnection;
  driveBusy: boolean;
  driveError: string | null;
  onUpdateDriveField: (patch: Partial<DriveConnection>) => void;
  onConnectDrive: () => void;
  onDisconnectDrive: () => void;
  onAnnounce: (message: string) => void;
}

const PIECE_PRESETS = [
  { label: '8 GB / 4 GB (Production)', wholeMax: 8 * 1_000_000_000, pieceSize: 4 * 1_000_000_000 },
  { label: '2 GB / 1 GB', wholeMax: 2 * 1_000_000_000, pieceSize: 1 * 1_000_000_000 },
  { label: '1 MB / 512 KB (Demo split)', wholeMax: 1_000_000, pieceSize: 512_000 },
] as const;

export function InspectorRail({
  activeTab,
  onTabChange,
  selectedArchive,
  policy,
  manifestCount,
  onUpdatePolicy,
  onImportClearanceText,
  onImportManifestText,
  drive,
  driveBusy,
  driveError,
  onUpdateDriveField,
  onConnectDrive,
  onDisconnectDrive,
  onAnnounce,
}: InspectorRailProps) {
  const [newRule, setNewRule] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const clearanceFileRef = useRef<HTMLInputElement>(null);
  const manifestFileRef = useRef<HTMLInputElement>(null);

  const isConnected = Boolean(drive.accessToken && drive.expiresAt && drive.expiresAt > Date.now());

  async function copyValue(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(key);
      onAnnounce('Copied value to clipboard.');
      setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 1400);
    } catch {
      onAnnounce('Clipboard access unavailable.');
    }
  }

  function handleAddExclusion() {
    const trimmed = newRule.trim();
    if (!trimmed) return;
    if (policy.exclusionPrefixes.some((p) => p.toLowerCase() === trimmed.toLowerCase())) {
      setNewRule('');
      return;
    }
    onUpdatePolicy({ exclusionPrefixes: [...policy.exclusionPrefixes, trimmed] });
    setNewRule('');
    onAnnounce(`Added exclusion rule: ${trimmed}.`);
  }

  function handleRemoveExclusion(rule: string) {
    onUpdatePolicy({
      exclusionPrefixes: policy.exclusionPrefixes.filter((item) => item !== rule),
    });
    onAnnounce(`Removed exclusion rule: ${rule}.`);
  }

  return (
    <aside
      aria-label="Archive inspector and controls"
      className="panel-surface flex flex-col overflow-hidden"
    >
      <div
        className="grid grid-cols-3 border-b p-1.5"
        role="tablist"
        aria-label="Inspector panels"
        style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
      >
        {(
          [
            { id: 'inspector', label: 'Inspect', icon: Layers },
            { id: 'policy', label: 'Policy', icon: Shield },
            { id: 'drive', label: 'Drive', icon: Cloud },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onTabChange(tab.id)}
              className="flex h-8 items-center justify-center gap-1.5 rounded-md text-xs font-medium transition-colors"
              style={{
                backgroundColor: active ? 'var(--surface-active)' : 'transparent',
                color: active ? 'var(--ink)' : 'var(--muted)',
                border: active ? '1px solid var(--border-strong)' : '1px solid transparent',
              }}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div className="space-y-5 p-4 text-xs">
        {activeTab === 'inspector' ? (
          selectedArchive ? (
            <div className="space-y-4">
              <div className="space-y-1">
                <div className="break-all text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                  {selectedArchive.relativePath}
                </div>
                <div className="font-mono-tabular" style={{ color: 'var(--muted)' }}>
                  {formatBytes(selectedArchive.size)} ({formatBinaryBytes(selectedArchive.size)}) ·{' '}
                  {selectedArchive.pieces.length}{' '}
                  {selectedArchive.pieces.length === 1 ? 'piece' : 'pieces'}
                </div>
              </div>

              <div
                className="rounded-lg border p-3"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
              >
                <div className="mb-1 font-semibold" style={{ color: 'var(--ink)' }}>
                  Clearance evaluation
                </div>
                <p className="m-0 leading-relaxed" style={{ color: 'var(--muted)' }}>
                  {selectedArchive.clearanceReason}
                </p>
              </div>

              <div
                className="space-y-2.5 rounded-lg border p-3"
                style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
              >
                <div className="font-semibold" style={{ color: 'var(--ink)' }}>
                  Cryptographic digests
                </div>

                <div className="space-y-1">
                  <div className="flex items-center justify-between" style={{ color: 'var(--muted)' }}>
                    <span>Whole SHA-256</span>
                    {selectedArchive.wholeSha256 ? (
                      <button
                        type="button"
                        className="btn-ghost h-6 px-1.5 text-[11px]"
                        onClick={() => void copyValue('whole-sha', selectedArchive.wholeSha256!)}
                      >
                        {copiedId === 'whole-sha' ? (
                          <Check className="h-3 w-3" style={{ color: 'var(--ok)' }} aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>Copy</span>
                      </button>
                    ) : null}
                  </div>
                  <div
                    className="break-all rounded px-2 py-1.5 font-mono-tabular text-[11px]"
                    style={{ backgroundColor: 'var(--surface)', color: 'var(--ink)' }}
                  >
                    {selectedArchive.wholeSha256 ?? 'Run verification to compute SHA-256.'}
                  </div>
                </div>

                {selectedArchive.expectedSha256 ? (
                  <div className="space-y-1">
                    <div style={{ color: 'var(--muted)' }}>Manifest expected SHA-256</div>
                    <div
                      className="break-all rounded px-2 py-1.5 font-mono-tabular text-[11px]"
                      style={{ backgroundColor: 'var(--surface)', color: 'var(--ink)' }}
                    >
                      {selectedArchive.expectedSha256}
                    </div>
                  </div>
                ) : null}

                <div className="space-y-1">
                  <div className="flex items-center justify-between" style={{ color: 'var(--muted)' }}>
                    <span>Whole MD5 (Google Drive parity)</span>
                    {selectedArchive.wholeMd5 ? (
                      <button
                        type="button"
                        className="btn-ghost h-6 px-1.5 text-[11px]"
                        onClick={() => void copyValue('whole-md5', selectedArchive.wholeMd5!)}
                      >
                        {copiedId === 'whole-md5' ? (
                          <Check className="h-3 w-3" style={{ color: 'var(--ok)' }} aria-hidden="true" />
                        ) : (
                          <Copy className="h-3 w-3" aria-hidden="true" />
                        )}
                        <span>Copy</span>
                      </button>
                    ) : null}
                  </div>
                  <div
                    className="break-all rounded px-2 py-1.5 font-mono-tabular text-[11px]"
                    style={{ backgroundColor: 'var(--surface)', color: 'var(--ink)' }}
                  >
                    {selectedArchive.wholeMd5 ?? 'Computed alongside SHA-256.'}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                <div className="font-semibold" style={{ color: 'var(--ink)' }}>
                  Deterministic piece plan ({selectedArchive.pieces.length})
                </div>
                <div className="max-h-64 space-y-1.5 overflow-y-auto pr-0.5">
                  {selectedArchive.pieces.map((piece) => (
                    <div
                      key={piece.remoteName}
                      className="rounded-md border px-2.5 py-2"
                      style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate font-medium" style={{ color: 'var(--ink)' }} title={piece.remoteName}>
                          {piece.remoteName}
                        </span>
                        <span className="shrink-0 font-mono-tabular" style={{ color: 'var(--muted)' }}>
                          {formatBytes(piece.size)}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between font-mono-tabular text-[11px]" style={{ color: 'var(--muted)' }}>
                        <span>offset {formatBytes(piece.offset)}</span>
                        <span>{piece.md5 ? `md5 ${shortDigest(piece.md5, 6, 4)}` : piece.uploadStatus}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="py-8 text-center">
              <p className="m-0 text-sm font-medium" style={{ color: 'var(--ink)' }}>
                Select an archive row
              </p>
              <p className="mt-1 mb-0 leading-relaxed" style={{ color: 'var(--muted)' }}>
                Inspect its clearance rule result, computed SHA-256 and MD5 checksums, and deterministic piece layout.
              </p>
            </div>
          )
        ) : null}

        {activeTab === 'policy' ? (
          <div className="space-y-5">
            <div className="space-y-2">
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={policy.holdActive}
                  onChange={(e) => onUpdatePolicy({ holdActive: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--accent)]"
                />
                <span>
                  <span className="block font-semibold" style={{ color: 'var(--ink)' }}>
                    Hold all outbound transfers
                  </span>
                  <span className="block" style={{ color: 'var(--muted)' }}>
                    Checked before every piece. Verification still runs locally while held.
                  </span>
                </span>
              </label>
            </div>

            <div className="space-y-2 border-t pt-4" style={{ borderColor: 'var(--border)' }}>
              <label className="flex cursor-pointer items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={policy.requireClearanceList}
                  onChange={(e) => onUpdatePolicy({ requireClearanceList: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--accent)]"
                />
                <span>
                  <span className="block font-semibold" style={{ color: 'var(--ink)' }}>
                    Require clearance allowlist
                  </span>
                  <span className="block" style={{ color: 'var(--muted)' }}>
                    Only exact names listed below may leave the machine.
                  </span>
                </span>
              </label>

              <div className="flex items-center justify-between pt-1">
                <label htmlFor="clearance-list" className="font-medium" style={{ color: 'var(--ink)' }}>
                  Allowlist entries ({policy.clearedNames.length})
                </label>
                <input
                  ref={clearanceFileRef}
                  type="file"
                  accept=".txt,.list"
                  className="sr-only"
                  aria-label="Load clearance allowlist file"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      onImportClearanceText(await file.text());
                      onAnnounce(`Loaded clearance allowlist from ${file.name}.`);
                    }
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  className="btn-ghost h-7 px-2 text-xs"
                  onClick={() => clearanceFileRef.current?.click()}
                >
                  <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Load file</span>
                </button>
              </div>
              <textarea
                id="clearance-list"
                name="clearance-list"
                rows={4}
                spellCheck={false}
                value={policy.clearedNames.join('\n')}
                onChange={(e) => onImportClearanceText(e.target.value)}
                placeholder="One archive filename per line…"
                className="field-textarea"
              />
            </div>

            <div className="space-y-2 border-t pt-4" style={{ borderColor: 'var(--border)' }}>
              <div className="font-semibold" style={{ color: 'var(--ink)' }}>
                Hard-refused exclusion rules
              </div>
              <p className="m-0" style={{ color: 'var(--muted)' }}>
                Matching paths are permanently refused even if listed in the clearance allowlist.
              </p>

              <div className="flex flex-wrap gap-1.5">
                {policy.exclusionPrefixes.map((rule) => (
                  <span
                    key={rule}
                    className="status-pill status-pill-danger inline-flex items-center gap-1"
                  >
                    <span className="font-mono-tabular">{rule}</span>
                    <button
                      type="button"
                      aria-label={`Remove exclusion rule ${rule}`}
                      onClick={() => handleRemoveExclusion(rule)}
                      className="inline-flex h-4 w-4 items-center justify-center rounded-full hover:bg-white/10"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>

              <div className="flex gap-1.5">
                <input
                  type="text"
                  name="new-exclusion-rule"
                  autoComplete="off"
                  spellCheck={false}
                  value={newRule}
                  onChange={(e) => setNewRule(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddExclusion();
                    }
                  }}
                  placeholder="Add blocked prefix…"
                  aria-label="New exclusion prefix"
                  className="field-input h-8 text-xs"
                />
                <button
                  type="button"
                  className="btn-secondary h-8 shrink-0 px-2.5 text-xs"
                  onClick={handleAddExclusion}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Add</span>
                </button>
              </div>
            </div>

            <div className="space-y-2 border-t pt-4" style={{ borderColor: 'var(--border)' }}>
              <div className="flex items-center justify-between">
                <span className="font-semibold" style={{ color: 'var(--ink)' }}>
                  Expected SHA-256 manifest
                </span>
                <span className="font-mono-tabular" style={{ color: 'var(--muted)' }}>
                  {manifestCount} {manifestCount === 1 ? 'hash' : 'hashes'}
                </span>
              </div>
              <input
                ref={manifestFileRef}
                type="file"
                accept=".jsonl,.txt,.sha256,.sums"
                className="sr-only"
                aria-label="Import SHA-256 manifest file"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onImportManifestText(await file.text());
                    onAnnounce(`Loaded expected SHA-256 manifest from ${file.name}.`);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                className="btn-secondary w-full"
                onClick={() => manifestFileRef.current?.click()}
              >
                <FileText className="h-4 w-4" aria-hidden="true" />
                <span>Load SHA256SUMS or pieces.jsonl</span>
              </button>
            </div>

            <div className="space-y-2 border-t pt-4" style={{ borderColor: 'var(--border)' }}>
              <label htmlFor="piece-preset" className="block font-semibold" style={{ color: 'var(--ink)' }}>
                Piece splitting threshold
              </label>
              <select
                id="piece-preset"
                name="piece-preset"
                className="field-input h-8 text-xs"
                value={`${policy.wholeMaxBytes}:${policy.pieceSizeBytes}`}
                onChange={(e) => {
                  const [wholeStr, pieceStr] = e.target.value.split(':');
                  const wholeMaxBytes = Number(wholeStr);
                  const pieceSizeBytes = Number(pieceStr);
                  if (wholeMaxBytes > 0 && pieceSizeBytes > 0) {
                    onUpdatePolicy({ wholeMaxBytes, pieceSizeBytes });
                  }
                }}
              >
                {PIECE_PRESETS.map((preset) => (
                  <option key={preset.label} value={`${preset.wholeMax}:${preset.pieceSize}`}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        ) : null}

        {activeTab === 'drive' ? (
          <div className="space-y-4">
            <div
              className="rounded-lg border p-3"
              style={{ borderColor: 'var(--border)', backgroundColor: 'var(--bg)' }}
            >
              <div className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--ink)' }}>
                <Lock className="h-3.5 w-3.5" style={{ color: 'var(--accent)' }} aria-hidden="true" />
                <span>Fixed minimal OAuth scope</span>
              </div>
              <code
                className="mt-1.5 block overflow-x-auto whitespace-nowrap rounded px-2 py-1 font-mono-tabular text-[10.5px]"
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border)',
                  color: 'var(--ink-secondary)',
                }}
              >
                {DRIVE_FILE_SCOPE}
              </code>
              <p className="mt-1.5 mb-0 leading-relaxed" style={{ color: 'var(--muted)' }}>
                The browser connects directly to Google APIs. Your Client ID and access token stay in local memory only.
              </p>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="oauth-client-id" className="block font-medium" style={{ color: 'var(--ink)' }}>
                Google OAuth Web Client ID
              </label>
              <input
                id="oauth-client-id"
                name="oauth-client-id"
                type="text"
                autoComplete="off"
                spellCheck={false}
                value={drive.clientId}
                onChange={(e) => onUpdateDriveField({ clientId: e.target.value })}
                placeholder="1234567890-abc.apps.googleusercontent.com…"
                className="field-input font-mono-tabular text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="drive-folder" className="block font-medium" style={{ color: 'var(--ink)' }}>
                Destination folder name
              </label>
              <input
                id="drive-folder"
                name="drive-folder"
                type="text"
                autoComplete="off"
                value={drive.destinationFolderName}
                onChange={(e) => onUpdateDriveField({ destinationFolderName: e.target.value })}
                placeholder="Archive Uploader…"
                className="field-input text-xs"
              />
            </div>

            {driveError ? (
              <div
                role="alert"
                className="rounded-md border px-3 py-2 text-xs"
                style={{
                  backgroundColor: 'var(--danger-soft)',
                  borderColor: 'var(--danger-border)',
                  color: 'var(--ink)',
                }}
              >
                {driveError}
              </div>
            ) : null}

            {isConnected ? (
              <div
                className="space-y-2 rounded-lg border p-3"
                style={{
                  backgroundColor: 'var(--ok-soft)',
                  borderColor: 'var(--ok-border)',
                }}
              >
                <div className="font-semibold" style={{ color: 'var(--ink)' }}>
                  Connected as {drive.email}
                </div>
                {drive.quotaLimitBytes && drive.quotaLimitBytes > 0 ? (
                  <div className="font-mono-tabular text-[11px]" style={{ color: 'var(--muted)' }}>
                    Storage: {formatBytes(drive.quotaUsedBytes ?? 0)} used of{' '}
                    {formatBytes(drive.quotaLimitBytes)}
                  </div>
                ) : null}
                <button
                  type="button"
                  className="btn-secondary mt-1 w-full"
                  onClick={onDisconnectDrive}
                >
                  <CloudOff className="h-4 w-4" aria-hidden="true" />
                  <span>Disconnect Google Drive</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn-primary w-full"
                disabled={driveBusy || !drive.clientId.trim()}
                onClick={onConnectDrive}
              >
                <Cloud className="h-4 w-4" aria-hidden="true" />
                <span>{driveBusy ? 'Connecting…' : 'Connect Google Drive'}</span>
              </button>
            )}

            <p className="m-0 leading-relaxed" style={{ color: 'var(--muted)' }}>
              Without a Google OAuth Client ID, the uploader runs in local dry-run mode: full SHA-256 and MD5 verification, piece planning, exclusion checks, and exportable ledger.jsonl receipts.
            </p>
          </div>
        ) : null}
      </div>
    </aside>
  );
}
