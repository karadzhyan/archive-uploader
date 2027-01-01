import { sha256Bytes } from './crypto';

export interface SampleBatchResult {
  files: File[];
  clearanceText: string;
  manifestText: string;
}

function deterministicBytes(seed: number, length: number): Uint8Array<ArrayBuffer> {
  const buf = new Uint8Array(new ArrayBuffer(length));
  let state = seed >>> 0;
  for (let i = 0; i < length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    buf[i] = (state >>> 24) & 0xff;
  }
  return buf;
}

export function createSampleBatch(): SampleBatchResult {
  const bundleA = deterministicBytes(20270101, 420_000);
  const bundleB = deterministicBytes(20270102, 1_350_000);
  const excludedBuf = deterministicBytes(20270103, 96_000);
  const unlistedBuf = deterministicBytes(20270104, 180_000);
  const dsStoreBuf = new Uint8Array([0x00, 0x00, 0x00, 0x01]);

  const shaA = sha256Bytes(bundleA);
  const shaB = sha256Bytes(bundleB);

  const now = Date.now();
  const files = [
    new File([bundleA], 'archive-2026-q4-part-01.tar.zst', {
      type: 'application/zstd',
      lastModified: now - 3_600_000,
    }),
    new File([bundleB], 'archive-2026-q4-part-02.tar.zst', {
      type: 'application/zstd',
      lastModified: now - 1_800_000,
    }),
    new File([excludedBuf], 'KEEP OFF GOOGLE - local-vault-only.tar.zst', {
      type: 'application/zstd',
      lastModified: now - 900_000,
    }),
    new File([unlistedBuf], 'unreviewed-scratch-bundle.tar.zst', {
      type: 'application/zstd',
      lastModified: now - 600_000,
    }),
    new File([dsStoreBuf], '.DS_Store', {
      type: 'application/octet-stream',
      lastModified: now - 300_000,
    }),
  ];

  const clearanceText = [
    '# Sample allowlist (CLEARED FOR GOOGLE.txt)',
    'archive-2026-q4-part-01.tar.zst',
    'archive-2026-q4-part-02.tar.zst',
    'KEEP OFF GOOGLE - local-vault-only.tar.zst',
  ].join('\n');

  const manifestText = [
    JSON.stringify({ file: 'archive-2026-q4-part-01.tar.zst', sha: shaA }),
    JSON.stringify({ file: 'archive-2026-q4-part-02.tar.zst', sha: shaB }),
  ].join('\n');

  return { files, clearanceText, manifestText };
}
