import { useEffect, useMemo, useState } from 'react';
import { fetchJournalEntries, type JournalEntry, type JournalLine } from '../../lib/booksApi';
import { formatListDate, formatYen, journalTitle } from '../../lib/format';

export function MJournal() {
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [lines, setLines] = useState<JournalLine[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void fetchJournalEntries()
      .then((data) => {
        setEntries(data.entries);
        setLines(data.lines);
      })
      .catch(() => setError('仕訳帳を読めませんでした。'));
  }, []);

  const byEntry = useMemo(() => {
    const map = new Map<string, JournalLine[]>();
    for (const line of lines) {
      const list = map.get(line.entry_id) ?? [];
      list.push(line);
      map.set(line.entry_id, list);
    }
    return map;
  }, [lines]);

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      {entries.map((entry) => {
        const entryLines = byEntry.get(entry.id) ?? [];
        const amount = entryLines.reduce((sum, line) => sum + line.debit_yen, 0);
        const documentId = entryLines.find((line) => line.document_id)?.document_id;
        return (
          <div key={entry.id} className="tx-row tx-row-2">
            <span>{formatListDate(entry.entry_date)}</span>
            <span className="tx-row-main">
              {journalTitle(entry.memo, entryLines.find((line) => line.debit_yen)?.description || entryLines[0]?.name || '仕訳')}
              <span className="tx-row-meta">
                {entryLines.map((line) => line.name).join(' / ')}
                {documentId ? (
                  <>
                    {' '}
                    <a href={`/api/documents/${documentId}/file`}>原本</a>
                  </>
                ) : null}
              </span>
            </span>
            <span className="amount-inline">{formatYen(amount)}</span>
          </div>
        );
      })}
      {entries.length === 0 && !error && <p>仕訳はありません。</p>}
    </>
  );
}
