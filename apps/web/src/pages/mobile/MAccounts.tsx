import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchAccounts, type AccountRow } from '../../lib/booksApi';

export function MAccounts() {
  const [rows, setRows] = useState<AccountRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchAccounts()
      .then((data) => setRows(data.accounts))
      .catch(() => setError('科目を読めませんでした。'));
  }, []);

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {rows.map((row) => (
        <Link key={row.id} to={`/m/gl/${row.id}`} className="tx-row">
          <span>{row.code}</span>
          <span className="tx-row-main">{row.name}</span>
          <span className="list-row-chevron" aria-hidden>
            ›
          </span>
        </Link>
      ))}
    </>
  );
}
