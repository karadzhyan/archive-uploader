import { useMemo, useRef, useState } from 'react';
import type { DragEvent, MouseEvent } from 'react';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  FolderOpen,
  PauseCircle,
  Play,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AppRoute,
  DriveConnection,
  PolicyConfig,
  StagedArchive,
} from '../types/archive';
import { formatBytes } from '../lib/format';
import { getRouteHref } from '../lib/routing';
import { InspectorRail, type RailTab } from './InspectorRail';

interface WorkspaceViewProps {
  archives: StagedArchive[];
  selectedId: string | null;
  onSelectArchive: (id: string) => void;
  onStageFiles: (files: FileList | File[]) => void;
  onLoadSampleBatch: () => void;
  onRemoveArchive: (id: string) => void;
  onClearArchives: () => void;
  onVerifyAll: () => void;
  onVerifyOne: (id: string) => void;
  onRunTransfers: () => void;
  onCancelActiveJob: () => void;
  isBusy: boolean;
  activeJobLabel: string | null;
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
  onNavigate: (route: AppRoute) => void;
  onAnnounce: (message: string) => void;
}

type QueueFilter = 'all' | 'cleared' | 'blocked' | 'verified';

export function WorkspaceView({
  archives,
  selectedId,
  onSelectArchive,
  onStageFiles,
  onLoadSampleBatch,
  onRemoveArchive,
  onClearArchives,
  onVerifyAll,
  onVerifyOne,
  onRunTransfers,
  onCancelActiveJob,
  isBusy,
  activeJobLabel,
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
  onNavigate,
  onAnnounce,
}: WorkspaceViewProps) {
  const [filter, setFilter] = useState<QueueFilter>('all');
  const [search, setSearch] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const [railTab, setRailTab] = useState<RailTab>('inspector');
  const filePickerRef = useRef<HTMLInputElement>(null);
  const folderPickerRef = useRef<HTMLInputElement>(null);

  const isConnected = Boolean(drive.accessToken && drive.expiresAt && drive.expiresAt > Date.now());

  const stats = useMemo(() => {
    let clearedCount = 0;
    let blockedCount = 0;
    let verifiedCount = 0;
    let clearedBytes = 0;
    let pieceCount = 0;

    for (const item of archives) {
      if (item.clearance === 'cleared') {
        clearedCount++;
        clearedBytes += item.size;
        pieceCount += item.pieces.length;
      } else {
        blockedCount++;
      }
      if (item.verification === 'verified_manifest' || item.verification === 'verified_local') {
        verifiedCount++;
      }
    }

    return { clearedCount, blockedCount, verifiedCount, clearedBytes, pieceCount };
  }, [archives]);

  const filteredArchives = useMemo(() => {
    const q = search.trim().toLowerCase();
    return archives.filter((item) => {
      if (filter === 'cleared' && item.clearance !== 'cleared') return false;
      if (filter === 'blocked' && item.clearance === 'cleared') return false;
      if (
        filter === 'verified' &&
        item.verification !== 'verified_manifest' &&
        item.verification !== 'verified_local'
      ) {
        return false;
      }
      if (q && !item.relativePath.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [archives, filter, search]);

  const selectedArchive = useMemo(
    () => archives.find((item) => item.id === selectedId) ?? archives[0] ?? null,
    [archives, selectedId],
  );

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragOver(false);
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      onStageFiles(event.dataTransfer.files);
    }
  }

  function handlePrivacyLink(event: MouseEvent<HTMLAnchorElement>) {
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
    onNavigate('privacy');
  }

  function renderClearanceBadge(item: StagedArchive) {
    switch (item.clearance) {
      case 'cleared':
        return (
          <span className="status-pill status-pill-ok">
            <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
            <span>Cleared</span>
          </span>
        );
      case 'blocked_excluded':
        return (
          <span className="status-pill status-pill-danger">
            <Ban className="h-3 w-3" aria-hidden="true" />
            <span>Refused</span>
          </span>
        );
      case 'blocked_system':
        return (
          <span className="status-pill status-pill-neutral">
            <span>Ignored</span>
          </span>
        );
      case 'held_unlisted':
        return (
          <span className="status-pill status-pill-warn">
            <PauseCircle className="h-3 w-3" aria-hidden="true" />
            <span>Unlisted</span>
          </span>
        );
    }
  }

  function renderVerificationCell(item: StagedArchive) {
    if (item.verification === 'hashing') {
      return (
        <div className="min-w-[110px] space-y-1">
          <div className="flex justify-between font-mono-tabular text-[11px]" style={{ color: 'var(--muted)' }}>
            <span>Hashing…</span>
            <span>{Math.round(item.verificationProgress * 100)}%</span>
          </div>
          <div className="progress-track">
            <div
              className="progress-fill"
              style={{ transform: `scaleX(${Math.max(0.04, item.verificationProgress)})` }}
            />
          </div>
        </div>
      );
    }
    if (item.verification === 'verified_manifest') {
      return (
        <span className="status-pill status-pill-ok">
          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          <span>Manifest OK</span>
        </span>
      );
    }
    if (item.verification === 'verified_local') {
      return (
        <span className="status-pill status-pill-neutral">
          <span>Hashed</span>
        </span>
      );
    }
    if (item.verification === 'mismatch') {
      return (
        <span className="status-pill status-pill-danger">
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
          <span>Mismatch</span>
        </span>
      );
    }
    if (item.verification === 'error') {
      return <span className="status-pill status-pill-danger">Error</span>;
    }
    return (
      <span className="text-xs" style={{ color: 'var(--muted)' }}>
        Pending
      </span>
    );
  }

  function renderTransferCell(item: StagedArchive) {
    switch (item.uploadStatus) {
      case 'uploaded':
        return <span className="status-pill status-pill-ok">Verified on Drive</span>;
      case 'skipped_existing':
        return <span className="status-pill status-pill-ok">Already on Drive</span>;
      case 'dry_run_complete':
        return <span className="status-pill status-pill-ok">Ledger recorded</span>;
      case 'uploading':
        return <span className="status-pill status-pill-warn">Uploading…</span>;
      case 'verifying_remote':
        return <span className="status-pill status-pill-warn">Checking remote…</span>;
      case 'held':
        return <span className="status-pill status-pill-warn">Held</span>;
      case 'error':
        return <span className="status-pill status-pill-danger">Failed</span>;
      default:
        return (
          <span className="text-xs" style={{ color: 'var(--muted)' }}>
            {item.clearance === 'cleared' ? 'Ready' : 'Blocked'}
          </span>
        );
    }
  }

  return (
    <div className="mx-auto max-w-[1320px] px-4 py-6 sm:px-6">
      <section
        aria-label="Application overview"
        className="mb-6 flex flex-wrap items-start justify-between gap-4 border-b pb-5"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="max-w-[68ch] space-y-1.5">
          <h1 className="m-0 text-xl font-semibold tracking-tight sm:text-2xl">
            Archive Uploader
          </h1>
          <p className="m-0 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
            Private single-owner utility for verifying local archive bundles and backing them up to the owner’s own Google Drive under{' '}
            <code className="font-mono-tabular text-xs" style={{ color: 'var(--ink)' }}>
              drive.file
            </code>{' '}
            scope. Not offered to the public.{' '}
            <a
              href={getRouteHref('privacy')}
              onClick={handlePrivacyLink}
              className="font-medium underline underline-offset-4"
              style={{ color: 'var(--ink)' }}
            >
              Read privacy policy
            </a>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={filePickerRef}
            type="file"
            multiple
            className="sr-only"
            aria-label="Stage local archive files"
            onChange={(e) => {
              if (e.target.files?.length) onStageFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={folderPickerRef}
            type="file"
            multiple
            webkitdirectory=""
            className="sr-only"
            aria-label="Stage local archive folder"
            onChange={(e) => {
              if (e.target.files?.length) onStageFiles(e.target.files);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            className="btn-secondary"
            onClick={() => filePickerRef.current?.click()}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Stage archives</span>
          </button>

          <button
            type="button"
            className="btn-secondary"
            onClick={() => folderPickerRef.current?.click()}
          >
            <FolderOpen className="h-4 w-4" aria-hidden="true" />
            <span>Stage folder</span>
          </button>

          <button
            type="button"
            className="btn-secondary"
            disabled={isBusy || stats.clearedCount === 0}
            onClick={onVerifyAll}
          >
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            <span>Verify checksums</span>
          </button>

          {isBusy ? (
            <button
              type="button"
              className="btn-secondary"
              style={{ borderColor: 'var(--danger-border)', color: 'var(--danger)' }}
              onClick={onCancelActiveJob}
            >
              <span>Cancel {activeJobLabel ?? 'task'}</span>
            </button>
          ) : (
            <button
              type="button"
              className="btn-primary"
              disabled={stats.clearedCount === 0 || policy.holdActive}
              onClick={onRunTransfers}
            >
              {isConnected ? (
                <Upload className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Play className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{isConnected ? 'Upload to Drive' : 'Run dry-run'}</span>
            </button>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_336px]">
        <div className="min-w-0 space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={handleDrop}
            className="rounded-lg border border-dashed px-5 transition-colors"
            style={{
              paddingBlock: archives.length === 0 ? '2.75rem' : '0.875rem',
              borderColor: dragOver ? 'var(--accent)' : 'var(--border-strong)',
              backgroundColor: dragOver ? 'var(--accent-soft)' : 'var(--bg-elevated)',
            }}
          >
            {archives.length === 0 ? (
              <div className="mx-auto max-w-md text-center">
                <div
                  className="mx-auto mb-3 flex h-10 w-10 items-center justify-center rounded-lg border"
                  style={{
                    backgroundColor: 'var(--surface)',
                    borderColor: 'var(--border-strong)',
                    color: 'var(--ink)',
                  }}
                >
                  <Upload className="h-4 w-4" aria-hidden="true" />
                </div>
                <h2 className="m-0 text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                  Drop local archive bundles here
                </h2>
                <p className="mt-1.5 mb-4 text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
                  Files stay on your machine. Compute streaming SHA-256 and MD5 checksums, enforce clearance and exclusion guards, and split large bundles into 4&nbsp;GB pieces before upload.
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => filePickerRef.current?.click()}
                  >
                    <Plus className="h-4 w-4" aria-hidden="true" />
                    <span>Choose archive files</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={onLoadSampleBatch}
                  >
                    <Sparkles className="h-4 w-4" aria-hidden="true" />
                    <span>Load sample batch</span>
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span style={{ color: 'var(--muted)' }}>
                  Drop more files anywhere in this strip to add them to the staging queue.
                </span>
                <div className="flex items-center gap-3 font-mono-tabular" style={{ color: 'var(--ink)' }}>
                  <span>{stats.clearedCount} cleared</span>
                  <span>{stats.blockedCount} blocked</span>
                  <span>
                    {stats.pieceCount} {stats.pieceCount === 1 ? 'piece' : 'pieces'}
                  </span>
                  <span>{formatBytes(stats.clearedBytes)}</span>
                </div>
              </div>
            )}
          </div>

          {archives.length > 0 ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1" role="tablist" aria-label="Archive queue filter">
                  {(
                    [
                      { id: 'all', label: `All (${archives.length})` },
                      { id: 'cleared', label: `Cleared (${stats.clearedCount})` },
                      { id: 'blocked', label: `Blocked (${stats.blockedCount})` },
                      { id: 'verified', label: `Verified (${stats.verifiedCount})` },
                    ] as const
                  ).map((tab) => {
                    const selected = filter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => setFilter(tab.id)}
                        className="h-8 rounded-md px-2.5 text-xs font-medium transition-colors"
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

                <div className="flex items-center gap-2">
                  <div className="relative w-52">
                    <Search
                      className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2"
                      style={{ color: 'var(--muted)' }}
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      name="queue-search"
                      autoComplete="off"
                      spellCheck={false}
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Filter staged files…"
                      aria-label="Filter staged files"
                      className="field-input h-8 pl-8 text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    className="btn-ghost h-8 text-xs"
                    disabled={isBusy}
                    onClick={onClearArchives}
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Clear queue</span>
                  </button>
                </div>
              </div>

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
                      <th className="px-3 py-2.5">Archive</th>
                      <th className="px-2.5 py-2.5 text-right whitespace-nowrap">Size</th>
                      <th className="px-2 py-2.5 text-right whitespace-nowrap">Pieces</th>
                      <th className="px-2.5 py-2.5 whitespace-nowrap">Clearance</th>
                      <th className="px-2.5 py-2.5 whitespace-nowrap">Integrity</th>
                      <th className="px-2.5 py-2.5 whitespace-nowrap">Transfer</th>
                      <th className="px-3 py-2.5 text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredArchives.map((item) => {
                      const isSelected = selectedArchive?.id === item.id;
                      return (
                        <tr
                          key={item.id}
                          onClick={() => {
                            onSelectArchive(item.id);
                            setRailTab('inspector');
                          }}
                          className="cursor-pointer border-b last:border-b-0 transition-colors"
                          style={{
                            borderColor: 'var(--border)',
                            backgroundColor: isSelected ? 'var(--surface-active)' : 'transparent',
                          }}
                        >
                          <td className="max-w-[180px] xl:max-w-[230px] px-3 py-2.5">
                            <div
                              className="truncate font-medium"
                              style={{ color: 'var(--ink)' }}
                              title={item.relativePath}
                            >
                              {item.relativePath}
                            </div>
                            {item.uploadError || item.verificationError ? (
                              <div className="truncate text-[11px]" style={{ color: 'var(--danger)' }}>
                                {item.uploadError || item.verificationError}
                              </div>
                            ) : null}
                          </td>
                          <td className="px-2.5 py-2.5 text-right font-mono-tabular whitespace-nowrap" style={{ color: 'var(--ink)' }}>
                            {formatBytes(item.size)}
                          </td>
                          <td className="px-2 py-2.5 text-right font-mono-tabular whitespace-nowrap" style={{ color: 'var(--muted)' }}>
                            {item.pieces.length}
                          </td>
                          <td className="px-2.5 py-2.5 whitespace-nowrap">{renderClearanceBadge(item)}</td>
                          <td className="px-2.5 py-2.5 whitespace-nowrap">{renderVerificationCell(item)}</td>
                          <td className="px-2.5 py-2.5 whitespace-nowrap">{renderTransferCell(item)}</td>
                          <td className="px-3 py-2.5 text-right whitespace-nowrap">
                            <div
                              className="inline-flex items-center gap-1"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {item.clearance === 'cleared' ? (
                                <button
                                  type="button"
                                  className="btn-ghost h-7 px-2 text-xs"
                                  disabled={isBusy}
                                  onClick={() => onVerifyOne(item.id)}
                                >
                                  Verify
                                </button>
                              ) : null}
                              <button
                                type="button"
                                aria-label={`Remove ${item.relativePath} from queue`}
                                className="btn-ghost h-7 w-7 p-0"
                                disabled={isBusy}
                                onClick={() => onRemoveArchive(item.id)}
                              >
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>

        <InspectorRail
          activeTab={railTab}
          onTabChange={setRailTab}
          selectedArchive={selectedArchive}
          policy={policy}
          manifestCount={manifestCount}
          onUpdatePolicy={onUpdatePolicy}
          onImportClearanceText={onImportClearanceText}
          onImportManifestText={onImportManifestText}
          drive={drive}
          driveBusy={driveBusy}
          driveError={driveError}
          onUpdateDriveField={onUpdateDriveField}
          onConnectDrive={onConnectDrive}
          onDisconnectDrive={onDisconnectDrive}
          onAnnounce={onAnnounce}
        />
      </div>
    </div>
  );
}
