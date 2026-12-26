import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { fetchGeneralLedger, type GeneralLedgerResponse } from '../../lib/booksApi';
import { formatShortDate, formatYen } from '../../lib/format';

export function MGlDetail() {
  const { accountId } = useParams();
  const [gl, setGl] = useState<GeneralLedgerResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!accountId) return;
    void fetchGeneralLedger(accountId)
      .then(setGl)
      .catch(() => setError('元帳を読めませんでした。'));
  }, [accountId]);

  if (error) {
    return (
      <div className="error-banner" role="alert">
        {error}
      </div>
    );
  }
  if (!gl) return <p className="muted">読み込み中</p>;

  return (
    <>
      <div className="entry">
        <div className="entry-line">
          <span className="entry-title">{gl.account.name}</span>
          <span className="entry-title">期末 {formatYen(gl.closingBalanceYen)}</span>
        </div>
        <div className="entry-line entry-sub">
          <span>期首 {formatYen(gl.openingDebitYen - gl.openingCreditYen)}</span>
          <span>当期 {formatYen(gl.periodDebitYen - gl.periodCreditYen)}</span>
        </div>
      </div>
      {gl.lines.map((line) => (
        <div key={`${line.entryId}-${line.debitYen}-${line.creditYen}`} className="tx-row">
          <span>{formatShortDate(line.entryDate)}</span>
          <span className="tx-row-main">
            {line.description || line.memo || '仕訳'}
            {line.documentId ? (
              <>
                {' '}
                <a href={`/api/documents/${line.documentId}/file`}>原本</a>
              </>
            ) : null}
          </span>
          <span className="amount-inline">{formatYen(line.debitYen || line.creditYen)}</span>
        </div>
      ))}
      {gl.lines.length === 0 && <p className="muted">当期の仕訳はありません。</p>}
    </>
  );
}
