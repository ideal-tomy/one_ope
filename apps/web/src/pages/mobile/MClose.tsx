import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { closePeriod, fetchCloseStatus, reopenPeriod, type CloseStatus } from '../../lib/booksApi';
import { formatYen } from '../../lib/format';

function CheckRow({ label, value, attention }: { label: string; value: string; attention: boolean }) {
  return (
    <div className={`list-row${attention ? ' list-row-attention' : ''}`}>
      <span>{label}</span>
      <span className="list-row-value">{value}</span>
    </div>
  );
}

export function MClose() {
  const [status, setStatus] = useState<CloseStatus | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = async () => setStatus(await fetchCloseStatus());

  useEffect(() => {
    void reload().catch(() => setError('締め状態を読めませんでした。'));
  }, []);

  const run = async (action: () => Promise<unknown>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="home-stack">
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {status && (
        <>
          <section aria-label="締めの確認">
            <CheckRow label={status.label} value={status.isClosed ? '締め済み' : '未締め'} attention={false} />
            <CheckRow
              label="確認待ち"
              value={`${status.needsReviewCount}件`}
              attention={status.needsReviewCount > 0}
            />
            <CheckRow
              label="未照合"
              value={`${status.unmatchedCount}件 ${formatYen(status.unmatchedYen)}`}
              attention={status.unmatchedCount > 0}
            />
            <CheckRow
              label="未承認の報酬"
              value={`${status.unapprovedOfficers}件`}
              attention={status.unapprovedOfficers > 0}
            />
            <CheckRow
              label="未承認の償却"
              value={`${status.unapprovedDepreciation}件`}
              attention={status.unapprovedDepreciation > 0}
            />
            <CheckRow
              label="貸借"
              value={status.trialBalanced ? '一致' : '不一致'}
              attention={!status.trialBalanced}
            />
          </section>
          {!status.isClosed && (
            <Button
              fullWidth
              disabled={busy || !status.canClose}
              onClick={() => void run(closePeriod, '締められませんでした。')}
            >
              締める
            </Button>
          )}
          {status.isClosed && (
            <section aria-label="再開">
              <input
                className="field-input"
                placeholder="再開の理由"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <div className="sheet-actions">
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await reopenPeriod(reason);
                      setReason('');
                    }, '再開できませんでした。')
                  }
                >
                  再開する
                </Button>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
