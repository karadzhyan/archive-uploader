/**
 * Client-side Google Drive (drive.file) OAuth2 and resumable upload client.
 * Never requests broad Drive read access; hardcoded strictly to drive.file.
 * All requests go directly from the user's browser to Google APIs.
 */

export const DRIVE_FILE_SCOPE = 'https://www.googleapis.com/auth/drive.file' as const;

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';
const UPLOAD_CHUNK_BYTES = 16 * 1024 * 1024; // 16 MiB (multiple of 256 KiB as required by Google)

export interface DriveAboutInfo {
  email: string;
  usageBytes: number;
  limitBytes: number;
}

export interface RemoteFileCheck {
  id: string;
  name: string;
  size: number;
  md5Checksum: string | null;
  sha256Checksum: string | null;
}

export interface GoogleTokenResponse {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface GoogleIdentityOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    prompt?: string;
    callback: (response: GoogleTokenResponse) => void;
    error_callback?: (error: { type: string; message?: string }) => void;
  }) => {
    requestAccessToken: (override?: { prompt?: string }) => void;
  };
  revoke: (token: string, done?: () => void) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleIdentityOAuth2;
      };
    };
  }
}

let gisScriptPromise: Promise<void> | null = null;

export function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Google Identity Services requires a browser environment.'));
  }
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (!gisScriptPromise) {
    gisScriptPromise = new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.onload = () => resolve();
      script.onerror = () => {
        gisScriptPromise = null;
        reject(new Error('Failed to load Google Identity Services script.'));
      };
      document.head.appendChild(script);
    });
  }
  return gisScriptPromise;
}

export async function requestDriveAccessToken(
  clientId: string,
): Promise<{ accessToken: string; expiresAt: number }> {
  const trimmed = clientId.trim();
  if (!trimmed) {
    throw new Error('Enter a Google OAuth 2.0 Web Client ID before connecting.');
  }
  await loadGoogleIdentityScript();
  const oauth2 = window.google?.accounts?.oauth2;
  if (!oauth2) {
    throw new Error('Google OAuth client did not initialize.');
  }

  return new Promise((resolve, reject) => {
    const client = oauth2.initTokenClient({
      client_id: trimmed,
      scope: DRIVE_FILE_SCOPE,
      prompt: 'consent',
      callback: (resp) => {
        if (resp.error || !resp.access_token) {
          reject(new Error(resp.error_description || resp.error || 'Google sign-in was not completed.'));
          return;
        }
        const ttlSec = Math.max(60, (resp.expires_in ?? 3600) - 60);
        resolve({
          accessToken: resp.access_token,
          expiresAt: Date.now() + ttlSec * 1000,
        });
      },
      error_callback: (err) => {
        reject(new Error(err.message || `Google OAuth popup failed (${err.type}).`));
      },
    });
    client.requestAccessToken();
  });
}

export function revokeDriveAccessToken(accessToken: string): void {
  window.google?.accounts?.oauth2?.revoke(accessToken);
}

export async function fetchDriveAbout(accessToken: string): Promise<DriveAboutInfo> {
  const res = await fetch(`${DRIVE_API}/about?fields=user(emailAddress),storageQuota`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error(`Google Drive profile check failed (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as {
    user?: { emailAddress?: string };
    storageQuota?: { usage?: string; limit?: string };
  };
  return {
    email: data.user?.emailAddress ?? 'Connected account',
    usageBytes: Number(data.storageQuota?.usage ?? 0),
    limitBytes: Number(data.storageQuota?.limit ?? 0),
  };
}

export async function ensureDestinationFolder(
  accessToken: string,
  folderName: string,
): Promise<string> {
  const safeName = folderName.trim() || 'Archive Uploader';
  const escaped = safeName.replaceAll("'", "\\'");
  const q = encodeURIComponent(
    `mimeType='application/vnd.google-apps.folder' and name='${escaped}' and trashed=false`,
  );
  const searchRes = await fetch(`${DRIVE_API}/files?q=${q}&fields=files(id,name)&pageSize=5`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!searchRes.ok) {
    throw new Error(`Unable to inspect destination folder (HTTP ${searchRes.status}).`);
  }
  const found = (await searchRes.json()) as { files?: Array<{ id: string; name: string }> };
  if (found.files?.[0]?.id) {
    return found.files[0].id;
  }

  const createRes = await fetch(`${DRIVE_API}/files?fields=id,name`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: safeName,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createRes.ok) {
    throw new Error(`Unable to create destination folder (HTTP ${createRes.status}).`);
  }
  const created = (await createRes.json()) as { id: string };
  return created.id;
}

export async function findRemoteFile(
  accessToken: string,
  folderId: string,
  fileName: string,
): Promise<RemoteFileCheck | null> {
  const escaped = fileName.replaceAll("'", "\\'");
  const q = encodeURIComponent(
    `'${folderId}' in parents and name='${escaped}' and trashed=false`,
  );
  const res = await fetch(
    `${DRIVE_API}/files?q=${q}&fields=files(id,name,size,md5Checksum,sha256Checksum)&pageSize=2`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!res.ok) {
    throw new Error(`Remote checksum query failed (HTTP ${res.status}).`);
  }
  const data = (await res.json()) as {
    files?: Array<{
      id: string;
      name: string;
      size?: string;
      md5Checksum?: string;
      sha256Checksum?: string;
    }>;
  };
  const first = data.files?.[0];
  if (!first) return null;
  return {
    id: first.id,
    name: first.name,
    size: Number(first.size ?? 0),
    md5Checksum: first.md5Checksum ?? null,
    sha256Checksum: first.sha256Checksum ?? null,
  };
}

export function remoteMatchesExpected(
  remote: RemoteFileCheck | null,
  expectedSize: number,
  expectedMd5: string,
  expectedSha256: string,
): boolean {
  if (!remote) return false;
  if (remote.size !== expectedSize) return false;
  if (!remote.md5Checksum || remote.md5Checksum.toLowerCase() !== expectedMd5.toLowerCase()) {
    return false;
  }
  if (remote.sha256Checksum && remote.sha256Checksum.toLowerCase() !== expectedSha256.toLowerCase()) {
    return false;
  }
  return true;
}

export async function uploadPieceResumable(params: {
  accessToken: string;
  folderId: string;
  remoteName: string;
  blob: Blob;
  signal?: AbortSignal;
  onProgress?: (bytesSent: number, totalBytes: number) => void;
}): Promise<RemoteFileCheck> {
  const { accessToken, folderId, remoteName, blob, signal, onProgress } = params;
  const totalBytes = blob.size;

  const initRes = await fetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=resumable&fields=id,name,size,md5Checksum,sha256Checksum`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': 'application/octet-stream',
        'X-Upload-Content-Length': String(totalBytes),
      },
      body: JSON.stringify({
        name: remoteName,
        parents: [folderId],
      }),
      signal,
    },
  );

  if (!initRes.ok) {
    throw new Error(`Could not initiate resumable Drive upload (HTTP ${initRes.status}).`);
  }

  const uploadUrl = initRes.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Google Drive did not return a resumable upload session URI.');
  }

  if (totalBytes === 0) {
    const emptyRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Length': '0',
      },
      signal,
    });
    if (!emptyRes.ok) {
      throw new Error(`Empty file upload failed (HTTP ${emptyRes.status}).`);
    }
    const done = (await emptyRes.json()) as {
      id: string;
      name: string;
      size?: string;
      md5Checksum?: string;
      sha256Checksum?: string;
    };
    return {
      id: done.id,
      name: done.name,
      size: Number(done.size ?? 0),
      md5Checksum: done.md5Checksum ?? null,
      sha256Checksum: done.sha256Checksum ?? null,
    };
  }

  let offset = 0;
  let finalMeta: RemoteFileCheck | null = null;

  while (offset < totalBytes) {
    if (signal?.aborted) {
      throw new DOMException('Upload cancelled', 'AbortError');
    }
    const end = Math.min(offset + UPLOAD_CHUNK_BYTES, totalBytes);
    const slice = blob.slice(offset, end);
    const putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/octet-stream',
        'Content-Range': `bytes ${offset}-${end - 1}/${totalBytes}`,
      },
      body: slice,
      signal,
    });

    if (putRes.status === 308) {
      const rangeHeader = putRes.headers.get('Range');
      if (rangeHeader) {
        const m = /bytes=0-(\d+)/.exec(rangeHeader);
        offset = m?.[1] ? Number(m[1]) + 1 : end;
      } else {
        offset = end;
      }
      onProgress?.(offset, totalBytes);
      continue;
    }

    if (putRes.ok) {
      const done = (await putRes.json()) as {
        id: string;
        name: string;
        size?: string;
        md5Checksum?: string;
        sha256Checksum?: string;
      };
      offset = totalBytes;
      onProgress?.(totalBytes, totalBytes);
      finalMeta = {
        id: done.id,
        name: done.name,
        size: Number(done.size ?? totalBytes),
        md5Checksum: done.md5Checksum ?? null,
        sha256Checksum: done.sha256Checksum ?? null,
      };
      break;
    }

    throw new Error(`Resumable chunk upload failed (HTTP ${putRes.status}).`);
  }

  if (!finalMeta) {
    throw new Error('Upload completed without Google Drive metadata response.');
  }
  return finalMeta;
}
