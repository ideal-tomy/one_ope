import { useMemo, useState } from 'react';
import { Button } from '../../components/ui/Button';
import {
  downloadDocumentsCsv,
  fetchOriginalBlob,
  fetchOriginalText,
  lookupRegistration,
  searchDocuments,
  startExport,
  waitForExport,
  waitForJob,
  type LookupResponse,
  type SearchDocument,
} from '../../lib/collectApi';
import { formatLongDate, formatYen } from '../../lib/format';

const RESULT_LABEL: Record<string, string> = {
  registered: '登録あり',
  not_found: '該当なし',
  invalid: '形式不正',
  unconfirmed: '未確認',
};

const RELATION_LABEL: Record<string, string> = {
  on_or_after: '取引日は登録日以降',
  before: '取引日は登録日より前',
  unknown: '取引日との関係は未確定',
};

export function SearchPanel() {
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [amountMin, setAmountMin] = useState('');
  const [amountMax, setAmountMax] = useState('');
  const [vendor, setVendor] = useState('');
  const [rows, setRows] = useState<SearchDocument[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const [original, setOriginal] = useState<string | null>(null);
  const [originalImage, setOriginalImage] = useState<string | null>(null);
  const [lookup, setLookup] = useState<LookupResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  const selected = useMemo(
    () => rows.find((row) => row.id === selectedId) ?? null,
    [rows, selectedId],
  );

  const runSearch = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    setOriginal(null);
    setOriginalImage(null);
    setLookup(null);
    try {
      const data = await searchDocuments({ dateFrom, dateTo, amountMin, amountMax, vendor });
      setRows(data.documents);
      setSelectedId(data.documents[0]?.id ?? null);
      setChecked(data.documents.map((row) => row.id));
      setSearched(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : '検索できません');
    } finally {
      setBusy(false);
    }
  };

  const openOriginal = async (documentId: string) => {
    setBusy(true);
    setError(null);
    try {
      const file = await fetchOriginalBlob(documentId);
      if (originalImage) URL.revokeObjectURL(originalImage);
      if (file.mime.startsWith('image/')) {
        setOriginalImage(file.url);
        setOriginal(null);
      } else {
        URL.revokeObjectURL(file.url);
        setOriginalImage(null);
        setOriginal((await fetchOriginalText(documentId)) || '原本を開きました。');
      }
      setSelectedId(documentId);
    } catch (err) {
      setOriginal(null);
      setOriginalImage(null);
      setError(err instanceof Error ? err.message : '原本を開けません');
    } finally {
      setBusy(false);
    }
  };

  const runLookup = async (simulateFailure = false) => {
    if (!selected?.registration_number) {
      setError('この原本に登録番号がありません');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setLookup(
        await lookupRegistration({
          registrationNumber: selected.registration_number,
          transactionDate: selected.transaction_date,
          documentId: selected.id,
          simulateFailure,
        }),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : '照会できません');
    } finally {
      setBusy(false);
    }
  };

  const runCsv = async () => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await downloadDocumentsCsv();
      setMessage('一覧のCSVを出しました');
    } catch (err) {
      setError(err instanceof Error ? err.message : '一覧を出せません');
    } finally {
      setBusy(false);
    }
  };

  const runExport = async () => {
    if (checked.length === 0) {
      setError('出力する原本を選んでください');
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const started = await startExport(checked);
      await waitForJob(started.jobId);
      const done = await waitForExport(started.exportId);
      if (!done.ready || !done.downloadUrl) {
        throw new Error('ZIPを作れませんでした');
      }
      window.location.href = done.downloadUrl;
      setMessage('原本のZIPを作成しました');
    } catch (err) {
      setError(err instanceof Error ? err.message : '出力できません');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack-16">
      <div className="search-grid">
        <label>
          開始日
          <input className="field-input" type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
        </label>
        <label>
          終了日
          <input className="field-input" type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
        </label>
        <label>
          金額の下限
          <input
            className="field-input"
            inputMode="numeric"
            value={amountMin}
            onChange={(e) => setAmountMin(e.target.value)}
          />
        </label>
        <label>
          金額の上限
          <input
            className="field-input"
            inputMode="numeric"
            value={amountMax}
            onChange={(e) => setAmountMax(e.target.value)}
          />
        </label>
        <label className="search-vendor">
          取引先
          <input className="field-input" value={vendor} onChange={(e) => setVendor(e.target.value)} />
        </label>
      </div>
      <Button disabled={busy} onClick={() => void runSearch()}>
        検索する
      </Button>
      <Button variant="ghost" disabled={busy} onClick={() => void runCsv()}>
        一覧をCSVで出す
      </Button>

      {searched && rows.length === 0 && <p>条件に合う原本はありません。</p>}

      {rows.map((row) => (
        <div key={row.id} className={`search-row${selectedId === row.id ? ' selected' : ''}`}>
          <label className="search-check">
            <input
              type="checkbox"
              aria-label={`${row.vendor_name ?? '原本'}を出力対象にする`}
              checked={checked.includes(row.id)}
              onChange={(e) => {
                setChecked((prev) =>
                  e.target.checked ? [...prev, row.id] : prev.filter((id) => id !== row.id),
                );
              }}
            />
          </label>
          <button type="button" className="search-hit" onClick={() => void openOriginal(row.id)}>
            <span>
              {row.transaction_date ? formatLongDate(row.transaction_date) : '日付なし'}　
              {row.vendor_name ?? '取引先なし'}
              <div className="tx-row-meta">{row.item_summary ?? row.file_name ?? '原本'}</div>
            </span>
            <span className="amount-inline">
              {row.amount_yen != null ? formatYen(row.amount_yen) : '—'}
            </span>
          </button>
        </div>
      ))}

      {selected && (
        <section className="panel stack-8">
          <div className="muted">原本</div>
          {originalImage ? (
            <img src={originalImage} alt="原本" className="capture-preview-image compact" />
          ) : original ? (
            <pre className="original-text">{original}</pre>
          ) : (
            <p className="muted">行を押すと原本が開きます。</p>
          )}
          {selected.registration_number && (
            <>
              <p>登録番号 {selected.registration_number}</p>
              <p className="muted">照会結果は確認材料です。控除できるかはアプリが決めません。</p>
              <div className="stack-8">
                <Button variant="secondary" disabled={busy} onClick={() => void runLookup(false)}>
                  登録番号を照会
                </Button>
                <Button variant="ghost" disabled={busy} onClick={() => void runLookup(true)}>
                  通信失敗を試す
                </Button>
              </div>
            </>
          )}
          {lookup && (
            <div>
              <p>
                照会結果：{RESULT_LABEL[lookup.resultStatus] ?? lookup.resultStatus}
                {lookup.publishedName ? `　${lookup.publishedName}` : ''}
              </p>
              <p className="muted">照会日 {lookup.queriedAt}</p>
              {lookup.registeredOn && <p className="muted">登録日 {lookup.registeredOn}</p>}
              {lookup.dateRelation && (
                <p className="muted">{RELATION_LABEL[lookup.dateRelation] ?? lookup.dateRelation}</p>
              )}
              <p>{lookup.note}</p>
            </div>
          )}
        </section>
      )}

      {rows.length > 0 && (
        <Button variant="secondary" disabled={busy} onClick={() => void runExport()}>
          選んだ原本をZIPで出す
        </Button>
      )}

      {message && <p>{message}</p>}
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
