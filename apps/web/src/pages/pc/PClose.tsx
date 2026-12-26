import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { closePeriod, fetchCloseStatus, reopenPeriod, type CloseStatus } from '../../lib/booksApi';
import { formatYen } from '../../lib/format';

export function PClose() {
  const [status, setStatus] = useState<CloseStatus | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = async () => {
    setStatus(await fetchCloseStatus());
  };

  useEffect(() => {
    void reload().catch(() => setError('締め状態を読めませんでした。'));
  }, []);

  return (
    <>
      <h2 className="page-title">締め</h2>
      <p className="muted" style={{ marginBottom: 16 }}>
        <Link to="/pc/statements">決算資料</Link>
      </p>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {status && (
        <>
          <p>{status.isClosed ? 'この期間は締めています。' : 'この期間は開いています。'}</p>
          <table className="data-table">
            <tbody>
              <tr>
                <td>確認待ち</td>
                <td>{status.needsReviewCount}件</td>
              </tr>
              <tr>
                <td>未照合</td>
                <td>
                  {status.unmatchedCount}件　{formatYen(status.unmatchedYen)}
                </td>
              </tr>
              <tr>
                <td>未承認の役員報酬</td>
                <td>{status.unapprovedOfficers}件</td>
              </tr>
              <tr>
                <td>未承認の償却</td>
                <td>{status.unapprovedDepreciation}件</td>
              </tr>
              <tr>
                <td>試算表</td>
                <td>{status.trialBalanced ? '貸借一致' : '貸借不一致'}</td>
              </tr>
              <tr>
                <td>未割当科目</td>
                <td>{status.unmappedCount}件</td>
              </tr>
            </tbody>
          </table>
          {!status.isClosed && (
            <div style={{ marginTop: 16 }}>
              <Button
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
              {!status.canClose && <p className="muted">未処理が残っているため締められません。</p>}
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
