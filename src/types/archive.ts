export type AppRoute = 'workspace' | 'ledger' | 'privacy';

export type ClearanceStatus =
  | 'cleared'
  | 'blocked_excluded'
  | 'blocked_system'
  | 'held_unlisted';

export type VerificationStatus =
  | 'idle'
  | 'hashing'
  | 'verified_manifest'
  | 'verified_local'
  | 'mismatch'
  | 'error';

export type UploadStatus =
  | 'idle'
  | 'queued'
  | 'uploading'
  | 'verifying_remote'
  | 'uploaded'
  | 'skipped_existing'
  | 'dry_run_complete'
  | 'held'
  | 'error';

export interface PiecePlan {
  index: number;
  total: number;
  remoteName: string;
  offset: number;
  size: number;
  md5?: string;
  sha256?: string;
  uploadStatus: UploadStatus;
  bytesUploaded: number;
  remoteId?: string;
  remoteMd5?: string;
  remoteSha256?: string | null;
  error?: string;
}

export interface StagedArchive {
  id: string;
  file: File;
  relativePath: string;
  size: number;
  lastModified: number;
  clearance: ClearanceStatus;
  clearanceReason: string;
  expectedSha256?: string;
  wholeSha256?: string;
  wholeMd5?: string;
  verification: VerificationStatus;
  verificationProgress: number;
  verificationError?: string;
  uploadStatus: UploadStatus;
  uploadError?: string;
  pieces: PiecePlan[];
}

export interface PolicyConfig {
  requireClearanceList: boolean;
  clearedNames: string[];
  exclusionPrefixes: string[];
  wholeMaxBytes: number;
  pieceSizeBytes: number;
  holdActive: boolean;
}

export interface LedgerEntry {
  remote: string;
  file: string;
  of: number;
  offset: number;
  size: number;
  md5: string;
  sha256: string;
  whole_sha256: string;
  original_matched: boolean;
  google_sha256: string | null;
  mtime: number;
  at: string;
  sec: number;
  sent: boolean;
  mode: 'google_drive' | 'dry_run';
  remote_id?: string;
}

export interface DriveConnection {
  clientId: string;
  accessToken: string | null;
  expiresAt: number | null;
  email: string | null;
  quotaUsedBytes: number | null;
  quotaLimitBytes: number | null;
  destinationFolderName: string;
  destinationFolderId: string | null;
}
