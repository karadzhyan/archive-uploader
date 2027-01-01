import type { PiecePlan } from '../types/archive';

export const DEFAULT_WHOLE_MAX_BYTES = 8 * 1_000_000_000; // 8 GB
export const DEFAULT_PIECE_SIZE_BYTES = 4 * 1_000_000_000; // 4 GB

export function planPieces(
  relativePath: string,
  totalBytes: number,
  wholeMaxBytes = DEFAULT_WHOLE_MAX_BYTES,
  pieceSizeBytes = DEFAULT_PIECE_SIZE_BYTES,
): PiecePlan[] {
  const safeWhole = Math.max(1, wholeMaxBytes);
  const safePiece = Math.max(1, pieceSizeBytes);

  if (totalBytes <= safeWhole) {
    return [
      {
        index: 1,
        total: 1,
        remoteName: relativePath,
        offset: 0,
        size: totalBytes,
        uploadStatus: 'idle',
        bytesUploaded: 0,
      },
    ];
  }

  const totalPieces = Math.ceil(totalBytes / safePiece);
  const width = Math.max(3, String(totalPieces).length);
  const plans: PiecePlan[] = [];

  for (let i = 0; i < totalPieces; i++) {
    const offset = i * safePiece;
    const size = Math.min(safePiece, totalBytes - offset);
    const num = String(i + 1).padStart(width, '0');
    const denom = String(totalPieces).padStart(width, '0');
    plans.push({
      index: i + 1,
      total: totalPieces,
      remoteName: `${relativePath}.piece-${num}-of-${denom}`,
      offset,
      size,
      uploadStatus: 'idle',
      bytesUploaded: 0,
    });
  }

  return plans;
}
