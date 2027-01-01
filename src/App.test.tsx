import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('Archive Uploader UI', () => {
  it('renders workspace overview, stages sample batch, verifies checksums, and records dry-run ledger', async () => {
    const user = userEvent.setup();
    render(<App initialRoute="workspace" />);

    expect(screen.getByRole('heading', { name: 'Archive Uploader' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /read privacy policy/i })).toHaveAttribute(
      'href',
      './privacy.html',
    );

    await user.click(screen.getByRole('button', { name: /load sample batch/i }));

    expect(screen.getAllByText('archive-2026-q4-part-01.tar.zst').length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText('KEEP OFF GOOGLE - local-vault-only.tar.zst')).toBeInTheDocument();
    expect(screen.getByText('Refused')).toBeInTheDocument();
    expect(screen.getByText('Unlisted')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /run dry-run/i }));

    await waitFor(
      () => {
        expect(screen.getAllByText('Manifest OK')).toHaveLength(2);
        expect(screen.getAllByText('Ledger recorded')).toHaveLength(2);
      },
      { timeout: 10_000 },
    );

    await user.click(screen.getByRole('link', { name: /transfer ledger/i }));
    expect(screen.getByRole('heading', { name: /transfer ledger/i })).toBeInTheDocument();
    expect(screen.getByText('archive-2026-q4-part-01.tar.zst')).toBeInTheDocument();
    expect(screen.getByText('archive-2026-q4-part-02.tar.zst.piece-001-of-003')).toBeInTheDocument();
  });

  it('renders the dedicated OAuth privacy policy route', () => {
    render(<App initialRoute="privacy" />);

    expect(screen.getByRole('heading', { name: 'Archive Uploader: Privacy' })).toBeInTheDocument();
    expect(
      screen.getByText(/private tool its owner uses to back up their own files to their own Google Drive/i),
    ).toBeInTheDocument();
    expect(screen.getByText('https://www.googleapis.com/auth/drive.file')).toBeInTheDocument();
  });
});
