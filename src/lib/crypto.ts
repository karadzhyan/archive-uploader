/**
 * Pure TypeScript streaming SHA-256 (FIPS 180-4) and MD5 (RFC 1321) hashers.
 * Processes multi-gigabyte archive blobs in 4 MiB slices without loading
 * entire files into browser memory.
 */

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

export class StreamingSha256 {
  private h0 = 0x6a09e667;
  private h1 = 0xbb67ae85;
  private h2 = 0x3c6ef372;
  private h3 = 0xa54ff53a;
  private h4 = 0x510e527f;
  private h5 = 0x9b05688c;
  private h6 = 0x1f83d9ab;
  private h7 = 0x5be0cd19;
  private readonly buffer = new Uint8Array(64);
  private readonly w = new Uint32Array(64);
  private bufferLen = 0;
  private totalBytes = 0;
  private finalized = false;

  update(chunk: Uint8Array): this {
    if (this.finalized) throw new Error('SHA-256 hasher already finalized');
    let offset = 0;
    const len = chunk.length;
    this.totalBytes += len;

    if (this.bufferLen > 0) {
      const need = 64 - this.bufferLen;
      if (len < need) {
        this.buffer.set(chunk, this.bufferLen);
        this.bufferLen += len;
        return this;
      }
      this.buffer.set(chunk.subarray(0, need), this.bufferLen);
      this.compress(this.buffer, 0);
      this.bufferLen = 0;
      offset = need;
    }

    while (offset + 64 <= len) {
      this.compress(chunk, offset);
      offset += 64;
    }

    if (offset < len) {
      const rem = len - offset;
      this.buffer.set(chunk.subarray(offset), 0);
      this.bufferLen = rem;
    }
    return this;
  }

  digestHex(): string {
    if (!this.finalized) {
      this.finalized = true;
      const totalBits = this.totalBytes * 8;
      this.buffer[this.bufferLen++] = 0x80;
      if (this.bufferLen > 56) {
        this.buffer.fill(0, this.bufferLen, 64);
        this.compress(this.buffer, 0);
        this.bufferLen = 0;
      }
      this.buffer.fill(0, this.bufferLen, 56);
      const high = Math.floor(totalBits / 0x100000000);
      const low = totalBits >>> 0;
      const view = new DataView(this.buffer.buffer);
      view.setUint32(56, high, false);
      view.setUint32(60, low, false);
      this.compress(this.buffer, 0);
    }

    const words = [this.h0, this.h1, this.h2, this.h3, this.h4, this.h5, this.h6, this.h7];
    return words.map((n) => (n >>> 0).toString(16).padStart(8, '0')).join('');
  }

  private compress(block: Uint8Array, offset: number): void {
    const w = this.w;
    for (let i = 0; i < 16; i++) {
      const j = offset + i * 4;
      w[i] =
        ((block[j]! << 24) | (block[j + 1]! << 16) | (block[j + 2]! << 8) | block[j + 3]!) >>> 0;
    }
    for (let i = 16; i < 64; i++) {
      const w15 = w[i - 15]!;
      const w2 = w[i - 2]!;
      const s0 = ((w15 >>> 7) | (w15 << 25)) ^ ((w15 >>> 18) | (w15 << 14)) ^ (w15 >>> 3);
      const s1 = ((w2 >>> 17) | (w2 << 15)) ^ ((w2 >>> 19) | (w2 << 13)) ^ (w2 >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }

    let a = this.h0;
    let b = this.h1;
    let c = this.h2;
    let d = this.h3;
    let e = this.h4;
    let f = this.h5;
    let g = this.h6;
    let h = this.h7;

    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    this.h0 = (this.h0 + a) >>> 0;
    this.h1 = (this.h1 + b) >>> 0;
    this.h2 = (this.h2 + c) >>> 0;
    this.h3 = (this.h3 + d) >>> 0;
    this.h4 = (this.h4 + e) >>> 0;
    this.h5 = (this.h5 + f) >>> 0;
    this.h6 = (this.h6 + g) >>> 0;
    this.h7 = (this.h7 + h) >>> 0;
  }
}

const MD5_S = new Uint8Array([
  7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
  5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
  4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
  6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21,
]);

const MD5_K = new Uint32Array([
  0xd76aa478, 0xe8c7b756, 0x242070db, 0xc1bdceee, 0xf57c0faf, 0x4787c62a, 0xa8304613, 0xfd469501,
  0x698098d8, 0x8b44f7af, 0xffff5bb1, 0x895cd7be, 0x6b901122, 0xfd987193, 0xa679438e, 0x49b40821,
  0xf61e2562, 0xc040b340, 0x265e5a51, 0xe9b6c7aa, 0xd62f105d, 0x02441453, 0xd8a1e681, 0xe7d3fbc8,
  0x21e1cde6, 0xc33707d6, 0xf4d50d87, 0x455a14ed, 0xa9e3e905, 0xfcefa3f8, 0x676f02d9, 0x8d2a4c8a,
  0xfffa3942, 0x8771f681, 0x6d9d6122, 0xfde5380c, 0xa4beea44, 0x4bdecfa9, 0xf6bb4b60, 0xbebfbc70,
  0x289b7ec6, 0xeaa127fa, 0xd4ef3085, 0x04881d05, 0xd9d4d039, 0xe6db99e5, 0x1fa27cf8, 0xc4ac5665,
  0xf4292244, 0x432aff97, 0xab9423a7, 0xfc93a039, 0x655b59c3, 0x8f0ccc92, 0xffeff47d, 0x85845dd1,
  0x6fa87e4f, 0xfe2ce6e0, 0xa3014314, 0x4e0811a1, 0xf7537e82, 0xbd3af235, 0x2ad7d2bb, 0xeb86d391,
]);

export class StreamingMd5 {
  private a0 = 0x67452301;
  private b0 = 0xefcdab89;
  private c0 = 0x98badcfe;
  private d0 = 0x10325476;
  private readonly buffer = new Uint8Array(64);
  private readonly m = new Uint32Array(16);
  private bufferLen = 0;
  private totalBytes = 0;
  private finalized = false;

  update(chunk: Uint8Array): this {
    if (this.finalized) throw new Error('MD5 hasher already finalized');
    let offset = 0;
    const len = chunk.length;
    this.totalBytes += len;

    if (this.bufferLen > 0) {
      const need = 64 - this.bufferLen;
      if (len < need) {
        this.buffer.set(chunk, this.bufferLen);
        this.bufferLen += len;
        return this;
      }
      this.buffer.set(chunk.subarray(0, need), this.bufferLen);
      this.compress(this.buffer, 0);
      this.bufferLen = 0;
      offset = need;
    }

    while (offset + 64 <= len) {
      this.compress(chunk, offset);
      offset += 64;
    }

    if (offset < len) {
      const rem = len - offset;
      this.buffer.set(chunk.subarray(offset), 0);
      this.bufferLen = rem;
    }
    return this;
  }

  digestHex(): string {
    if (!this.finalized) {
      this.finalized = true;
      const totalBits = this.totalBytes * 8;
      this.buffer[this.bufferLen++] = 0x80;
      if (this.bufferLen > 56) {
        this.buffer.fill(0, this.bufferLen, 64);
        this.compress(this.buffer, 0);
        this.bufferLen = 0;
      }
      this.buffer.fill(0, this.bufferLen, 56);
      const low = totalBits >>> 0;
      const high = Math.floor(totalBits / 0x100000000);
      const view = new DataView(this.buffer.buffer);
      view.setUint32(56, low, true);
      view.setUint32(60, high, true);
      this.compress(this.buffer, 0);
    }

    const out = new Uint8Array(16);
    const view = new DataView(out.buffer);
    view.setUint32(0, this.a0, true);
    view.setUint32(4, this.b0, true);
    view.setUint32(8, this.c0, true);
    view.setUint32(12, this.d0, true);
    let hex = '';
    for (let i = 0; i < 16; i++) {
      hex += out[i]!.toString(16).padStart(2, '0');
    }
    return hex;
  }

  private compress(block: Uint8Array, offset: number): void {
    const m = this.m;
    for (let i = 0; i < 16; i++) {
      const j = offset + i * 4;
      m[i] =
        (block[j]! | (block[j + 1]! << 8) | (block[j + 2]! << 16) | (block[j + 3]! << 24)) >>> 0;
    }

    let A = this.a0;
    let B = this.b0;
    let C = this.c0;
    let D = this.d0;

    for (let i = 0; i < 64; i++) {
      let F: number;
      let g: number;
      if (i < 16) {
        F = (B & C) | (~B & D);
        g = i;
      } else if (i < 32) {
        F = (D & B) | (~D & C);
        g = (5 * i + 1) & 15;
      } else if (i < 48) {
        F = B ^ C ^ D;
        g = (3 * i + 5) & 15;
      } else {
        F = C ^ (B | ~D);
        g = (7 * i) & 15;
      }
      F = (F + A + MD5_K[i]! + m[g]!) >>> 0;
      const shift = MD5_S[i]!;
      A = D;
      D = C;
      C = B;
      B = (B + (((F << shift) | (F >>> (32 - shift))) >>> 0)) >>> 0;
    }

    this.a0 = (this.a0 + A) >>> 0;
    this.b0 = (this.b0 + B) >>> 0;
    this.c0 = (this.c0 + C) >>> 0;
    this.d0 = (this.d0 + D) >>> 0;
  }
}

export function sha256Bytes(data: Uint8Array): string {
  return new StreamingSha256().update(data).digestHex();
}

export function md5Bytes(data: Uint8Array): string {
  return new StreamingMd5().update(data).digestHex();
}

export interface PieceHashResult {
  index: number;
  md5: string;
  sha256: string;
}

export interface FileHashResult {
  wholeSha256: string;
  wholeMd5: string;
  pieces: PieceHashResult[];
}

const HASH_SLICE_BYTES = 4 * 1024 * 1024; // 4 MiB chunks for smooth UI responsiveness

async function readBlobAsArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise<ArrayBuffer>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) {
        resolve(reader.result);
      } else {
        reject(new Error('Unable to read binary slice from archive.'));
      }
    };
    reader.onerror = () => reject(reader.error ?? new Error('File read error.'));
    reader.readAsArrayBuffer(blob);
  });
}

export async function hashFileWithPieces(
  file: Blob,
  pieces: ReadonlyArray<{ index: number; offset: number; size: number }>,
  options?: {
    signal?: AbortSignal;
    onProgress?: (bytesProcessed: number, totalBytes: number) => void;
  },
): Promise<FileHashResult> {
  const wholeSha = new StreamingSha256();
  const wholeMd5 = new StreamingMd5();
  const pieceResults: PieceHashResult[] = [];
  const totalBytes = file.size;
  let processed = 0;

  for (const piece of pieces) {
    const pieceSha = new StreamingSha256();
    const pieceMd5 = new StreamingMd5();
    let cursor = piece.offset;
    const end = piece.offset + piece.size;

    while (cursor < end) {
      if (options?.signal?.aborted) {
        throw new DOMException('Hashing cancelled', 'AbortError');
      }
      const next = Math.min(cursor + HASH_SLICE_BYTES, end);
      const buf = await readBlobAsArrayBuffer(file.slice(cursor, next));
      const view = new Uint8Array(buf);
      wholeSha.update(view);
      wholeMd5.update(view);
      pieceSha.update(view);
      pieceMd5.update(view);
      cursor = next;
      processed += view.byteLength;
      options?.onProgress?.(processed, totalBytes);
      // Yield to event loop so progress bars remain responsive
      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    pieceResults.push({
      index: piece.index,
      md5: pieceMd5.digestHex(),
      sha256: pieceSha.digestHex(),
    });
  }

  return {
    wholeSha256: wholeSha.digestHex(),
    wholeMd5: wholeMd5.digestHex(),
    pieces: pieceResults,
  };
}
