import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  StreamingMd5,
  StreamingSha256,
  hashFileWithPieces,
  md5Bytes,
  sha256Bytes,
} from './crypto';
import { planPieces } from './planner';

function utf8(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

describe('StreamingSha256 & StreamingMd5', () => {
  it('matches NIST / RFC 1321 vectors for empty and short strings', () => {
    expect(sha256Bytes(utf8(''))).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
    expect(sha256Bytes(utf8('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(md5Bytes(utf8(''))).toBe('d41d8cd98f00b204e9800998ecf8427e');
    expect(md5Bytes(utf8('abc'))).toBe('900150983cd24fb0d6963f7d28e17f72');
    expect(md5Bytes(utf8('message digest'))).toBe('f96b697d7cb7938d525a2f31aaf161d0');
  });

  it('matches Node crypto across multi-chunk arbitrary byte streams', () => {
    const payload = new Uint8Array(131_077);
    for (let i = 0; i < payload.length; i++) {
      payload[i] = (i * 31 + 17) & 0xff;
    }

    const expectedSha = createHash('sha256').update(payload).digest('hex');
    const expectedMd5 = createHash('md5').update(payload).digest('hex');

    const sha = new StreamingSha256();
    const md5 = new StreamingMd5();
    for (let off = 0; off < payload.length; off += 7919) {
      const slice = payload.subarray(off, Math.min(off + 7919, payload.length));
      sha.update(slice);
      md5.update(slice);
    }

    expect(sha.digestHex()).toBe(expectedSha);
    expect(md5.digestHex()).toBe(expectedMd5);
  });

  it('computes whole-file and per-piece hashes in a single pass', async () => {
    const payload = new Uint8Array(250_000);
    for (let i = 0; i < payload.length; i++) {
      payload[i] = (i * 13 + 7) & 0xff;
    }
    const blob = new Blob([payload]);
    const pieces = planPieces('archive.tar.zst', payload.length, 150_000, 100_000);
    expect(pieces).toHaveLength(3);
    expect(pieces[0]?.remoteName).toBe('archive.tar.zst.piece-001-of-003');
    expect(pieces[2]?.size).toBe(50_000);

    const result = await hashFileWithPieces(blob, pieces);
    expect(result.wholeSha256).toBe(createHash('sha256').update(payload).digest('hex'));
    expect(result.wholeMd5).toBe(createHash('md5').update(payload).digest('hex'));
    expect(result.pieces).toHaveLength(3);
    expect(result.pieces[1]?.md5).toBe(
      createHash('md5').update(payload.subarray(100_000, 200_000)).digest('hex'),
    );
    expect(result.pieces[2]?.sha256).toBe(
      createHash('sha256').update(payload.subarray(200_000, 250_000)).digest('hex'),
    );
  });
});
