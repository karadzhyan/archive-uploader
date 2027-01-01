import type { ClearanceStatus, LedgerEntry, PolicyConfig } from '../types/archive';

export const DEFAULT_EXCLUSION_PREFIXES = ['KEEP OFF GOOGLE'] as const;

export interface ClearanceEvaluation {
  status: ClearanceStatus;
  reason: string;
}

export function normalizeRelativePath(rawPath: string): string {
  return rawPath
    .replaceAll('\\', '/')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/');
}

export function isSystemJunkFile(relativePath: string): boolean {
  const segments = normalizeRelativePath(relativePath).split('/');
  const leaf = segments[segments.length - 1] ?? '';
  return leaf === '.DS_Store' || leaf.startsWith('._') || leaf.endsWith('.part');
}

export function matchesExclusionRule(
  relativePath: string,
  exclusionPrefixes: ReadonlyArray<string>,
): string | null {
  const segments = normalizeRelativePath(relativePath)
    .split('/')
    .map((part) => part.trim().toLowerCase());

  for (const rawRule of exclusionPrefixes) {
    const rule = rawRule.trim().toLowerCase();
    if (!rule) continue;
    for (const seg of segments) {
      if (seg.startsWith(rule) || seg.includes(rule)) {
        return rawRule.trim();
      }
    }
  }
  return null;
}

export function evaluateClearance(
  relativePath: string,
  policy: Pick<PolicyConfig, 'requireClearanceList' | 'clearedNames' | 'exclusionPrefixes'>,
): ClearanceEvaluation {
  const normalized = normalizeRelativePath(relativePath);

  if (isSystemJunkFile(normalized)) {
    return {
      status: 'blocked_system',
      reason: 'System metadata or partial transfer file ignored automatically.',
    };
  }

  const matchedRule = matchesExclusionRule(normalized, policy.exclusionPrefixes);
  if (matchedRule) {
    return {
      status: 'blocked_excluded',
      reason: `Hard-refused by exclusion rule (${matchedRule}). Overrides allowlists.`,
    };
  }

  if (policy.requireClearanceList) {
    const clearedSet = new Set(policy.clearedNames.map(normalizeRelativePath));
    const leaf = normalized.split('/').pop() ?? normalized;
    if (!clearedSet.has(normalized) && !clearedSet.has(leaf)) {
      return {
        status: 'held_unlisted',
        reason: 'Not present in the active clearance allowlist.',
      };
    }
    return {
      status: 'cleared',
      reason: 'Matched exact clearance allowlist entry and passed exclusion guards.',
    };
  }

  return {
    status: 'cleared',
    reason: 'Passed exclusion and system-file guards.',
  };
}

export function parseClearanceList(text: string): string[] {
  const cleaned = text.replace(/^\uFEFF/, '');
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of cleaned.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const norm = normalizeRelativePath(trimmed);
    if (!seen.has(norm)) {
      seen.add(norm);
      out.push(norm);
    }
  }
  return out;
}

export function parseManifestText(text: string): Record<string, string> {
  const cleaned = text.replace(/^\uFEFF/, '');
  const map: Record<string, string> = {};

  for (const rawLine of cleaned.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    if (line.startsWith('{')) {
      try {
        const parsed = JSON.parse(line) as Record<string, unknown>;
        const file = typeof parsed.file === 'string' ? normalizeRelativePath(parsed.file) : null;
        const sha =
          typeof parsed.sha === 'string'
            ? parsed.sha
            : typeof parsed.sha256 === 'string'
              ? parsed.sha256
              : typeof parsed.whole_sha256 === 'string'
                ? parsed.whole_sha256
                : null;
        if (file && sha && /^[0-9a-f]{64}$/i.test(sha.trim())) {
          map[file] = sha.trim().toLowerCase();
        }
      } catch {
        // Ignore truncated JSONL lines safely
      }
      continue;
    }

    // Standard SHA256SUMS format: "<64-hex>  <filename>" or "<64-hex> *<filename>"
    const match = /^([0-9a-f]{64})\s+\*?(.+)$/i.exec(line);
    if (match?.[1] && match[2]) {
      const file = normalizeRelativePath(match[2].trim());
      map[file] = match[1].toLowerCase();
    }
  }

  return map;
}

export function parseLedgerJsonl(text: string): LedgerEntry[] {
  const entries: LedgerEntry[] = [];
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    try {
      const obj = JSON.parse(line) as Partial<LedgerEntry>;
      if (typeof obj.remote === 'string' && typeof obj.md5 === 'string' && typeof obj.sha256 === 'string') {
        entries.push({
          remote: obj.remote,
          file: obj.file ?? obj.remote,
          of: typeof obj.of === 'number' ? obj.of : obj.size ?? 0,
          offset: typeof obj.offset === 'number' ? obj.offset : 0,
          size: typeof obj.size === 'number' ? obj.size : 0,
          md5: obj.md5,
          sha256: obj.sha256,
          whole_sha256: obj.whole_sha256 ?? obj.sha256,
          original_matched: Boolean(obj.original_matched),
          google_sha256: obj.google_sha256 ?? null,
          mtime: typeof obj.mtime === 'number' ? obj.mtime : 0,
          at: typeof obj.at === 'string' ? obj.at : '',
          sec: typeof obj.sec === 'number' ? obj.sec : 0,
          sent: Boolean(obj.sent),
          mode: obj.mode === 'dry_run' ? 'dry_run' : 'google_drive',
          remote_id: obj.remote_id,
        });
      }
    } catch {
      // Skip malformed/truncated lines safely
    }
  }
  return entries;
}

export function serializeLedgerJsonl(entries: ReadonlyArray<LedgerEntry>): string {
  return entries.map((entry) => JSON.stringify(entry)).join('\n') + (entries.length ? '\n' : '');
}
