import { describe, expect, it } from 'vitest';
import {
  evaluateClearance,
  parseClearanceList,
  parseLedgerJsonl,
  parseManifestText,
  serializeLedgerJsonl,
} from './policy';
import { remoteMatchesExpected } from './drive';

describe('Policy & manifest rules', () => {
  it('hard-refuses exclusion prefixes even when explicitly listed in clearance allowlist', () => {
    const policy = {
      requireClearanceList: true,
      clearedNames: [
        'archive-01.tar.zst',
        'KEEP OFF GOOGLE - sensitive.tar.zst',
      ],
      exclusionPrefixes: ['KEEP OFF GOOGLE'],
    };

    expect(evaluateClearance('archive-01.tar.zst', policy).status).toBe('cleared');
    expect(evaluateClearance('KEEP OFF GOOGLE - sensitive.tar.zst', policy).status).toBe(
      'blocked_excluded',
    );
    expect(evaluateClearance('nested/keep off google/file.tar.zst', policy).status).toBe(
      'blocked_excluded',
    );
    expect(evaluateClearance('unlisted.tar.zst', policy).status).toBe('held_unlisted');
    expect(evaluateClearance('.DS_Store', policy).status).toBe('blocked_system');
    expect(evaluateClearance('._bundle.tar.zst', policy).status).toBe('blocked_system');
    expect(evaluateClearance('bundle.tar.zst.part', policy).status).toBe('blocked_system');
  });

  it('parses clearance lists, JSONL manifests, and SHA256SUMS files', () => {
    const cleared = parseClearanceList('\uFEFF# comment\nfoo.tar.zst\nfoo.tar.zst\nbar/baz.zip\n');
    expect(cleared).toEqual(['foo.tar.zst', 'bar/baz.zip']);

    const shaA = 'a'.repeat(64);
    const shaB = 'b'.repeat(64);
    const manifest = parseManifestText(
      `${JSON.stringify({ file: 'foo.tar.zst', sha: shaA })}\n${shaB}  bar/baz.zip\n{truncated`,
    );
    expect(manifest['foo.tar.zst']).toBe(shaA);
    expect(manifest['bar/baz.zip']).toBe(shaB);
  });

  it('round-trips JSONL ledger receipts and verifies remote Drive checksum parity', () => {
    const jsonl = serializeLedgerJsonl([
      {
        remote: 'bundle.tar.zst',
        file: 'bundle.tar.zst',
        of: 1024,
        offset: 0,
        size: 1024,
        md5: '0'.repeat(32),
        sha256: '1'.repeat(64),
        whole_sha256: '1'.repeat(64),
        original_matched: true,
        google_sha256: '1'.repeat(64),
        mtime: 123456,
        at: '2027-01-01 07:00:00',
        sec: 0.4,
        sent: true,
        mode: 'google_drive',
      },
    ]);
    const parsed = parseLedgerJsonl(jsonl);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.remote).toBe('bundle.tar.zst');

    expect(
      remoteMatchesExpected(
        {
          id: 'id-1',
          name: 'bundle.tar.zst',
          size: 1024,
          md5Checksum: '0'.repeat(32),
          sha256Checksum: '1'.repeat(64),
        },
        1024,
        '0'.repeat(32),
        '1'.repeat(64),
      ),
    ).toBe(true);

    expect(
      remoteMatchesExpected(
        {
          id: 'id-1',
          name: 'bundle.tar.zst',
          size: 1024,
          md5Checksum: 'f'.repeat(32),
          sha256Checksum: '1'.repeat(64),
        },
        1024,
        '0'.repeat(32),
        '1'.repeat(64),
      ),
    ).toBe(false);
  });
});
