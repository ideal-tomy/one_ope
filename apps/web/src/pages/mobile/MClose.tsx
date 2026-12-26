import { useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { closePeriod, fetchCloseStatus, reopenPeriod, type CloseStatus } from '../../lib/booksApi';
import { formatYen } from '../../lib/format';

export function MClose() {
  const [status, setStatus] = useState<CloseStatus | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = async () => setStatus(await fetchCloseStatus());

  useEffect(() => {
    void reload().catch(() => setError('締め状態を読めませんでした。'));
  }, []);

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {status && (
        <>
          <p>{status.isClosed ? '締め済み' : '未締め'}</p>
          <p>確認待ち {status.needsReviewCount}件</p>
          <p>
            未照合 {status.unmatchedCount}件 {formatYen(status.unmatchedYen)}
          </p>
          <p>未承認報酬 {status.unapprovedOfficers}件</p>
          <p>未承認償却 {status.unapprovedDepreciation}件</p>
          <p>{status.trialBalanced ? '貸借一致' : '貸借不一致'}</p>
          {!status.isClosed && (
            <div style={{ marginTop: 16 }}>
              <Button
                fullWidth
                disabled={busy || !status.canClose}
                onClick={() => {
                  void (async () => {
                    setBusy(true);
                    setError(null);
                    try {
                      await closePeriod();
                      await reload();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : '締められませんでした。');
                    } finally {
                      setBusy(false);
                    }
                  })();
                }}
              >
                締める
              </Button>
            </div>
          )}
          {status.isClosed && (
            <div className="stack-8" style={{ marginTop: 16 }}>
              <input
                className="field-input"
                placeholder="再開の理由"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <Button
                variant="secondary"
                fullWidth
                disabled={busy}
                onClick={() => {
                  void (async () => {
                    setBusy(true);
                    setError(null);
                    try {
                      await reopenPeriod(reason);
                      setReason('');
                      await reload();
                    } catch (err) {
                      setError(err instanceof Error ? err.message : '再開できませんでした。');
                    } finally {
                      setBusy(false);
                    }
                  })();
                }}
              >
                再開する
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );
}
