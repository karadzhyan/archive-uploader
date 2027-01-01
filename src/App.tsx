import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AppRoute,
  DriveConnection,
  LedgerEntry,
  PolicyConfig,
  StagedArchive,
} from './types/archive';
import { hashFileWithPieces } from './lib/crypto';
import {
  ensureDestinationFolder,
  fetchDriveAbout,
  findRemoteFile,
  remoteMatchesExpected,
  requestDriveAccessToken,
  revokeDriveAccessToken,
  uploadPieceResumable,
} from './lib/drive';
import { formatIsoTimestamp } from './lib/format';
import {
  DEFAULT_PIECE_SIZE_BYTES,
  DEFAULT_WHOLE_MAX_BYTES,
  planPieces,
} from './lib/planner';
import {
  DEFAULT_EXCLUSION_PREFIXES,
  evaluateClearance,
  normalizeRelativePath,
  parseClearanceList,
  parseManifestText,
} from './lib/policy';
import { getRouteHref, getRouteTitle, resolveRouteFromLocation } from './lib/routing';
import { createSampleBatch } from './lib/sample';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { LedgerView } from './components/LedgerView';
import { PrivacyView } from './components/PrivacyView';
import { WorkspaceView } from './components/WorkspaceView';

interface AppProps {
  initialRoute?: AppRoute;
}

const DEFAULT_POLICY: PolicyConfig = {
  requireClearanceList: false,
  clearedNames: [],
  exclusionPrefixes: [...DEFAULT_EXCLUSION_PREFIXES],
  wholeMaxBytes: DEFAULT_WHOLE_MAX_BYTES,
  pieceSizeBytes: DEFAULT_PIECE_SIZE_BYTES,
  holdActive: false,
};

const DEFAULT_DRIVE: DriveConnection = {
  clientId: '',
  accessToken: null,
  expiresAt: null,
  email: null,
  quotaUsedBytes: null,
  quotaLimitBytes: null,
  destinationFolderName: 'Archive Uploader',
  destinationFolderId: null,
};

function getFileRelativePath(file: File): string {
  const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath;
  return normalizeRelativePath(rel && rel.length > 0 ? rel : file.name);
}

export function App({ initialRoute }: AppProps) {
  const [route, setRoute] = useState<AppRoute>(() => {
    if (initialRoute) return initialRoute;
    if (typeof window !== 'undefined') {
      return resolveRouteFromLocation(window.location.pathname, window.location.search);
    }
    return 'workspace';
  });

  const [policy, setPolicy] = useState<PolicyConfig>(DEFAULT_POLICY);
  const [manifestMap, setManifestMap] = useState<Record<string, string>>({});
  const [archives, setArchives] = useState<StagedArchive[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [drive, setDrive] = useState<DriveConnection>(DEFAULT_DRIVE);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [activeJobLabel, setActiveJobLabel] = useState<string | null>(null);
  const [liveStatus, setLiveStatus] = useState('');

  const abortRef = useRef<AbortController | null>(null);
  const policyRef = useRef(policy);
  policyRef.current = policy;

  const announce = useCallback((message: string) => {
    setLiveStatus(message);
  }, []);

  useEffect(() => {
    document.title = getRouteTitle(route);
  }, [route]);

  useEffect(() => {
    function handlePopState() {
      setRoute(resolveRouteFromLocation(window.location.pathname, window.location.search));
    }
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  const navigate = useCallback((nextRoute: AppRoute) => {
    setRoute(nextRoute);
    if (typeof window !== 'undefined') {
      const targetHref = getRouteHref(nextRoute);
      try {
        window.history.pushState({ route: nextRoute }, '', targetHref);
      } catch {
        // Ignore history push errors in constrained environments
      }
      window.scrollTo({ top: 0 });
    }
  }, []);

  const applyPolicyAndManifest = useCallback(
    (
      list: StagedArchive[],
      nextPolicy: PolicyConfig,
      nextManifest: Record<string, string>,
    ): StagedArchive[] => {
      return list.map((item) => {
        const evalResult = evaluateClearance(item.relativePath, nextPolicy);
        const leaf = item.relativePath.split('/').pop() ?? item.relativePath;
        const expectedSha256 = nextManifest[item.relativePath] ?? nextManifest[leaf];
        const replanned = planPieces(
          item.relativePath,
          item.size,
          nextPolicy.wholeMaxBytes,
          nextPolicy.pieceSizeBytes,
        );
        const sameLayout =
          replanned.length === item.pieces.length &&
          replanned.every(
            (p, idx) =>
              p.remoteName === item.pieces[idx]?.remoteName &&
              p.size === item.pieces[idx]?.size,
          );
        const pieces = sameLayout ? item.pieces : replanned;
        let verification = item.verification;
        if (item.wholeSha256) {
          if (expectedSha256) {
            verification =
              item.wholeSha256.toLowerCase() === expectedSha256.toLowerCase()
                ? 'verified_manifest'
                : 'mismatch';
          } else {
            verification = 'verified_local';
          }
        }
        return {
          ...item,
          clearance: evalResult.status,
          clearanceReason: evalResult.reason,
          expectedSha256,
          pieces,
          verification,
        };
      });
    },
    [],
  );

  const handleUpdatePolicy = useCallback(
    (patch: Partial<PolicyConfig>) => {
      setPolicy((prev) => {
        const next = { ...prev, ...patch };
        setArchives((curr) => applyPolicyAndManifest(curr, next, manifestMap));
        return next;
      });
    },
    [applyPolicyAndManifest, manifestMap],
  );

  const handleImportClearanceText = useCallback(
    (text: string) => {
      const names = parseClearanceList(text);
      handleUpdatePolicy({ clearedNames: names });
    },
    [handleUpdatePolicy],
  );

  const handleImportManifestText = useCallback(
    (text: string) => {
      const parsed = parseManifestText(text);
      setManifestMap(parsed);
      setArchives((curr) => applyPolicyAndManifest(curr, policyRef.current, parsed));
    },
    [applyPolicyAndManifest],
  );

  const handleStageFiles = useCallback(
    (fileInput: FileList | File[]) => {
      const files = Array.from(fileInput);
      if (files.length === 0) return;

      const currentPolicy = policyRef.current;
      const added: StagedArchive[] = files.map((file, idx) => {
        const relativePath = getFileRelativePath(file);
        const evalResult = evaluateClearance(relativePath, currentPolicy);
        const leaf = relativePath.split('/').pop() ?? relativePath;
        const expectedSha256 = manifestMap[relativePath] ?? manifestMap[leaf];
        return {
          id: `${relativePath}-${file.size}-${file.lastModified}-${idx}-${Math.random().toString(36).slice(2, 7)}`,
          file,
          relativePath,
          size: file.size,
          lastModified: file.lastModified,
          clearance: evalResult.status,
          clearanceReason: evalResult.reason,
          expectedSha256,
          verification: 'idle',
          verificationProgress: 0,
          uploadStatus: 'idle',
          pieces: planPieces(
            relativePath,
            file.size,
            currentPolicy.wholeMaxBytes,
            currentPolicy.pieceSizeBytes,
          ),
        };
      });

      setArchives((prev) => {
        const existingByPath = new Map(prev.map((a) => [a.relativePath, a]));
        for (const item of added) {
          existingByPath.set(item.relativePath, item);
        }
        return Array.from(existingByPath.values()).sort((a, b) =>
          a.relativePath.localeCompare(b.relativePath),
        );
      });
      setSelectedId((prev) => prev ?? added[0]?.id ?? null);
      announce(`Staged ${files.length} ${files.length === 1 ? 'archive' : 'archives'}.`);
    },
    [announce, manifestMap],
  );

  const handleLoadSampleBatch = useCallback(() => {
    const sample = createSampleBatch();
    const clearedNames = parseClearanceList(sample.clearanceText);
    const parsedManifest = parseManifestText(sample.manifestText);
    const nextPolicy: PolicyConfig = {
      ...policyRef.current,
      requireClearanceList: true,
      clearedNames,
      wholeMaxBytes: 1_000_000,
      pieceSizeBytes: 512_000,
    };

    setPolicy(nextPolicy);
    setManifestMap(parsedManifest);

    const staged: StagedArchive[] = sample.files.map((file, idx) => {
      const relativePath = getFileRelativePath(file);
      const evalResult = evaluateClearance(relativePath, nextPolicy);
      return {
        id: `sample-${idx}-${relativePath}`,
        file,
        relativePath,
        size: file.size,
        lastModified: file.lastModified,
        clearance: evalResult.status,
        clearanceReason: evalResult.reason,
        expectedSha256: parsedManifest[relativePath],
        verification: 'idle',
        verificationProgress: 0,
        uploadStatus: 'idle',
        pieces: planPieces(
          relativePath,
          file.size,
          nextPolicy.wholeMaxBytes,
          nextPolicy.pieceSizeBytes,
        ),
      };
    });

    setArchives(staged);
    setSelectedId(staged[0]?.id ?? null);
    announce(
      'Loaded sample batch with clearance allowlist, expected SHA-256 manifest, and hard-refused exclusion test cases.',
    );
  }, [announce]);

  const verifySingleArchive = useCallback(
    async (archive: StagedArchive, signal: AbortSignal): Promise<StagedArchive | null> => {
      setArchives((prev) =>
        prev.map((item) =>
          item.id === archive.id
            ? {
                ...item,
                verification: 'hashing',
                verificationProgress: 0,
                verificationError: undefined,
              }
            : item,
        ),
      );

      try {
        const result = await hashFileWithPieces(archive.file, archive.pieces, {
          signal,
          onProgress: (done, total) => {
            const ratio = total > 0 ? done / total : 1;
            setArchives((prev) =>
              prev.map((item) =>
                item.id === archive.id ? { ...item, verificationProgress: ratio } : item,
              ),
            );
          },
        });

        const updatedPieces = archive.pieces.map((piece) => {
          const match = result.pieces.find((p) => p.index === piece.index);
          return {
            ...piece,
            md5: match?.md5,
            sha256: match?.sha256,
          };
        });

        const nextVerification = archive.expectedSha256
          ? result.wholeSha256.toLowerCase() === archive.expectedSha256.toLowerCase()
            ? 'verified_manifest'
            : 'mismatch'
          : 'verified_local';

        const updated: StagedArchive = {
          ...archive,
          wholeSha256: result.wholeSha256,
          wholeMd5: result.wholeMd5,
          pieces: updatedPieces,
          verification: nextVerification,
          verificationProgress: 1,
          verificationError:
            nextVerification === 'mismatch'
              ? 'Computed SHA-256 does not match manifest digest.'
              : undefined,
        };

        setArchives((prev) => prev.map((item) => (item.id === archive.id ? updated : item)));
        return updated;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          setArchives((prev) =>
            prev.map((item) =>
              item.id === archive.id
                ? { ...item, verification: 'idle', verificationProgress: 0 }
                : item,
            ),
          );
          return null;
        }
        const message = err instanceof Error ? err.message : 'Unable to hash archive.';
        setArchives((prev) =>
          prev.map((item) =>
            item.id === archive.id
              ? { ...item, verification: 'error', verificationError: message }
              : item,
          ),
        );
        return null;
      }
    },
    [],
  );

  const handleVerifyOne = useCallback(
    async (id: string) => {
      const target = archives.find((a) => a.id === id);
      if (!target || target.clearance !== 'cleared') return;
      const controller = new AbortController();
      abortRef.current = controller;
      setIsBusy(true);
      setActiveJobLabel('verification');
      try {
        const res = await verifySingleArchive(target, controller.signal);
        if (res) {
          announce(`Verified ${res.relativePath} (${res.verification}).`);
        }
      } finally {
        setIsBusy(false);
        setActiveJobLabel(null);
        abortRef.current = null;
      }
    },
    [announce, archives, verifySingleArchive],
  );

  const handleVerifyAll = useCallback(async () => {
    const targets = archives.filter((a) => a.clearance === 'cleared');
    if (targets.length === 0) return;
    const controller = new AbortController();
    abortRef.current = controller;
    setIsBusy(true);
    setActiveJobLabel('verification');
    let okCount = 0;
    try {
      for (const item of targets) {
        if (controller.signal.aborted) break;
        const verified = await verifySingleArchive(item, controller.signal);
        if (
          verified &&
          (verified.verification === 'verified_manifest' ||
            verified.verification === 'verified_local')
        ) {
          okCount++;
        }
      }
      announce(`Checksum verification completed for ${okCount} of ${targets.length} cleared archives.`);
    } finally {
      setIsBusy(false);
      setActiveJobLabel(null);
      abortRef.current = null;
    }
  }, [announce, archives, verifySingleArchive]);

  const handleRunTransfers = useCallback(async () => {
    if (policyRef.current.holdActive) {
      announce('Transfers are on hold. Uncheck the hold switch to continue.');
      return;
    }

    const targets = archives.filter((a) => a.clearance === 'cleared');
    if (targets.length === 0) return;

    const controller = new AbortController();
    abortRef.current = controller;
    setIsBusy(true);
    const liveDrive = Boolean(
      drive.accessToken && drive.expiresAt && drive.expiresAt > Date.now(),
    );
    setActiveJobLabel(liveDrive ? 'upload' : 'dry-run');

    try {
      let folderId = drive.destinationFolderId;
      if (liveDrive && drive.accessToken && !folderId) {
        folderId = await ensureDestinationFolder(drive.accessToken, drive.destinationFolderName);
        setDrive((prev) => ({ ...prev, destinationFolderId: folderId }));
      }

      let completedFiles = 0;
      const newLedgerEntries: LedgerEntry[] = [];

      for (const rawItem of targets) {
        if (controller.signal.aborted) break;

        let item = rawItem;
        if (!item.wholeSha256 || item.pieces.some((p) => !p.md5 || !p.sha256)) {
          const hashed = await verifySingleArchive(item, controller.signal);
          if (!hashed) continue;
          item = hashed;
        }

        if (item.verification === 'mismatch') {
          setArchives((prev) =>
            prev.map((a) =>
              a.id === item.id
                ? {
                    ...a,
                    uploadStatus: 'error',
                    uploadError: 'Blocked: SHA-256 mismatch against manifest.',
                  }
                : a,
            ),
          );
          continue;
        }

        let fileFailed = false;
        let allSkipped = true;

        for (const piece of item.pieces) {
          if (controller.signal.aborted) {
            fileFailed = true;
            break;
          }
          if (policyRef.current.holdActive) {
            setArchives((prev) =>
              prev.map((a) => (a.id === item.id ? { ...a, uploadStatus: 'held' } : a)),
            );
            fileFailed = true;
            break;
          }

          // Re-check clearance immediately before every piece
          const recheck = evaluateClearance(item.relativePath, policyRef.current);
          if (recheck.status !== 'cleared') {
            setArchives((prev) =>
              prev.map((a) =>
                a.id === item.id
                  ? {
                      ...a,
                      clearance: recheck.status,
                      clearanceReason: recheck.reason,
                      uploadStatus: 'error',
                      uploadError: 'Blocked during pre-piece recheck.',
                    }
                  : a,
              ),
            );
            fileFailed = true;
            break;
          }

          const startedAt = performance.now();
          const pieceMd5 = piece.md5 ?? '';
          const pieceSha = piece.sha256 ?? '';

          if (liveDrive && drive.accessToken && folderId) {
            setArchives((prev) =>
              prev.map((a) => (a.id === item.id ? { ...a, uploadStatus: 'uploading' } : a)),
            );
            try {
              const existing = await findRemoteFile(drive.accessToken, folderId, piece.remoteName);
              let remoteMeta = existing;
              let wasSent = false;

              if (!remoteMatchesExpected(existing, piece.size, pieceMd5, pieceSha)) {
                allSkipped = false;
                const slice = item.file.slice(piece.offset, piece.offset + piece.size);
                remoteMeta = await uploadPieceResumable({
                  accessToken: drive.accessToken,
                  folderId,
                  remoteName: piece.remoteName,
                  blob: slice,
                  signal: controller.signal,
                });
                wasSent = true;
              }

              setArchives((prev) =>
                prev.map((a) =>
                  a.id === item.id ? { ...a, uploadStatus: 'verifying_remote' } : a,
                ),
              );

              if (!remoteMatchesExpected(remoteMeta, piece.size, pieceMd5, pieceSha)) {
                throw new Error(`Remote checksum mismatch on ${piece.remoteName}.`);
              }

              const sec = Number(((performance.now() - startedAt) / 1000).toFixed(2));
              newLedgerEntries.push({
                remote: piece.remoteName,
                file: item.relativePath,
                of: item.size,
                offset: piece.offset,
                size: piece.size,
                md5: pieceMd5,
                sha256: pieceSha,
                whole_sha256: item.wholeSha256 ?? pieceSha,
                original_matched: item.verification === 'verified_manifest',
                google_sha256: remoteMeta?.sha256Checksum ?? null,
                mtime: item.lastModified,
                at: formatIsoTimestamp(),
                sec,
                sent: wasSent,
                mode: 'google_drive',
                remote_id: remoteMeta?.id,
              });
            } catch (err) {
              const message = err instanceof Error ? err.message : 'Google Drive transfer failed.';
              setArchives((prev) =>
                prev.map((a) =>
                  a.id === item.id
                    ? { ...a, uploadStatus: 'error', uploadError: message }
                    : a,
                ),
              );
              fileFailed = true;
              break;
            }
          } else {
            allSkipped = false;
            const sec = Number(((performance.now() - startedAt) / 1000).toFixed(2));
            newLedgerEntries.push({
              remote: piece.remoteName,
              file: item.relativePath,
              of: item.size,
              offset: piece.offset,
              size: piece.size,
              md5: pieceMd5,
              sha256: pieceSha,
              whole_sha256: item.wholeSha256 ?? pieceSha,
              original_matched: item.verification === 'verified_manifest',
              google_sha256: null,
              mtime: item.lastModified,
              at: formatIsoTimestamp(),
              sec,
              sent: false,
              mode: 'dry_run',
            });
          }
        }

        if (!fileFailed) {
          completedFiles++;
          setArchives((prev) =>
            prev.map((a) =>
              a.id === item.id
                ? {
                    ...a,
                    uploadStatus: liveDrive
                      ? allSkipped
                        ? 'skipped_existing'
                        : 'uploaded'
                      : 'dry_run_complete',
                    uploadError: undefined,
                  }
                : a,
            ),
          );
        }
      }

      if (newLedgerEntries.length > 0) {
        setLedger((prev) => [...newLedgerEntries, ...prev]);
      }

      announce(
        liveDrive
          ? `Uploaded and verified ${completedFiles} archive(s) to Google Drive.`
          : `Completed local dry-run for ${completedFiles} archive(s) and recorded ${newLedgerEntries.length} ledger receipt(s).`,
      );
    } finally {
      setIsBusy(false);
      setActiveJobLabel(null);
      abortRef.current = null;
    }
  }, [announce, archives, drive, verifySingleArchive]);

  const handleConnectDrive = useCallback(async () => {
    setDriveBusy(true);
    setDriveError(null);
    try {
      const { accessToken, expiresAt } = await requestDriveAccessToken(drive.clientId);
      const about = await fetchDriveAbout(accessToken);
      setDrive((prev) => ({
        ...prev,
        accessToken,
        expiresAt,
        email: about.email,
        quotaUsedBytes: about.usageBytes,
        quotaLimitBytes: about.limitBytes,
        destinationFolderId: null,
      }));
      announce(`Connected to Google Drive as ${about.email} with drive.file scope.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to connect to Google Drive.';
      setDriveError(msg);
      announce(msg);
    } finally {
      setDriveBusy(false);
    }
  }, [announce, drive.clientId]);

  const handleDisconnectDrive = useCallback(() => {
    if (drive.accessToken) {
      revokeDriveAccessToken(drive.accessToken);
    }
    setDrive((prev) => ({
      ...prev,
      accessToken: null,
      expiresAt: null,
      email: null,
      quotaUsedBytes: null,
      quotaLimitBytes: null,
      destinationFolderId: null,
    }));
    announce('Disconnected Google Drive session.');
  }, [announce, drive.accessToken]);

  return (
    <div className="flex min-h-dvh flex-col">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <Header
        route={route}
        onNavigate={navigate}
        ledgerCount={ledger.length}
        holdActive={policy.holdActive}
        drive={drive}
      />

      <div role="status" aria-live="polite" className="sr-only">
        {liveStatus}
      </div>

      <main id="main-content" className="flex-1">
        {route === 'workspace' ? (
          <WorkspaceView
            archives={archives}
            selectedId={selectedId}
            onSelectArchive={setSelectedId}
            onStageFiles={handleStageFiles}
            onLoadSampleBatch={handleLoadSampleBatch}
            onRemoveArchive={(id) =>
              setArchives((prev) => prev.filter((item) => item.id !== id))
            }
            onClearArchives={() => {
              setArchives([]);
              setSelectedId(null);
              announce('Cleared archive staging queue.');
            }}
            onVerifyAll={() => void handleVerifyAll()}
            onVerifyOne={(id) => void handleVerifyOne(id)}
            onRunTransfers={() => void handleRunTransfers()}
            onCancelActiveJob={() => abortRef.current?.abort()}
            isBusy={isBusy}
            activeJobLabel={activeJobLabel}
            policy={policy}
            manifestCount={Object.keys(manifestMap).length}
            onUpdatePolicy={handleUpdatePolicy}
            onImportClearanceText={handleImportClearanceText}
            onImportManifestText={handleImportManifestText}
            drive={drive}
            driveBusy={driveBusy}
            driveError={driveError}
            onUpdateDriveField={(patch) => setDrive((prev) => ({ ...prev, ...patch }))}
            onConnectDrive={() => void handleConnectDrive()}
            onDisconnectDrive={handleDisconnectDrive}
            onNavigate={navigate}
            onAnnounce={announce}
          />
        ) : null}

        {route === 'ledger' ? (
          <LedgerView
            entries={ledger}
            onImportEntries={(imported) => setLedger((prev) => [...imported, ...prev])}
            onClearEntries={() => setLedger([])}
            onAnnounce={announce}
          />
        ) : null}

        {route === 'privacy' ? <PrivacyView onNavigate={navigate} /> : null}
      </main>

      <Footer onNavigate={navigate} />
    </div>
  );
}
