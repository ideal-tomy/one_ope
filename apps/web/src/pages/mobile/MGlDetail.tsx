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
      <p>
        {gl.account.name}　期末 {formatYen(gl.closingBalanceYen)}
      </p>
      <p className="muted">
        期首 {formatYen(gl.openingDebitYen - gl.openingCreditYen)}　当期{' '}
        {formatYen(gl.periodDebitYen - gl.periodCreditYen)}
      </p>
      {gl.lines.map((line) => (
        <div key={`${line.entryId}-${line.debitYen}-${line.creditYen}`} className="tx-row">
          <span>{formatShortDate(line.entryDate)}</span>
          <span>
            {line.description || line.memo || '仕訳'}
            {line.documentId ? (
              <div className="tx-row-meta">
                <a href={`/api/documents/${line.documentId}/file`}>原本</a>
              </div>
            ) : null}
          </span>
          <span className="amount-inline">{formatYen(line.debitYen || line.creditYen)}</span>
        </div>
      ))}
    </>
  );
}
