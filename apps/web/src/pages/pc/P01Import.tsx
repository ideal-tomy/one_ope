import { useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { ScenarioPanel } from '../../components/ScenarioPanel';
import { useDemo } from '../../lib/demoStore';
import { formatShortDate, formatYen } from '../../lib/format';
import { isBackendAvailable } from '../../lib/receiptApi';
import {
  confirmImport,
  previewImport,
  type ImportPreview,
} from '../../lib/statementApi';

const ACCOUNTS = [
  { id: 'bank-card-corp', label: '法人カード' },
  { id: 'bank-main', label: '普通預金' },
];

export function P01Import() {
  const navigate = useNavigate();
  const { state, syncStatementLinesFromApi } = useDemo();
  const inputId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const [bankAccountId, setBankAccountId] = useState('bank-card-corp');
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  const pickFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setResult(null);
    setBusy(true);
    try {
      if (!(await isBackendAvailable())) {
        setPreview(null);
        setError('APIに接続できません。`npm run dev` で起動してください。');
        return;
      }
      setPreview(await previewImport(file, bankAccountId));
    } catch {
      setError('ファイルを読み取れませんでした。文字コードまたは列名を確認してください。');
    } finally {
      setBusy(false);
    }
  };

  const runImport = async () => {
    if (!preview) return;
    setBusy(true);
    setError(null);
    try {
      const res = await confirmImport({
        idempotencyKey: `import-${preview.contentSha256}`,
        contentSha256: preview.contentSha256,
        fileName: preview.fileName,
        encoding: preview.encoding,
        bankAccountId: preview.bankAccountId,
        columnMap: preview.columnMap,
        rows: preview.previewRows,
        excluded: preview.excluded,
        allRows: preview.allRows,
      });
      setResult(`新規 ${res.importedCount} 件、スキップ ${res.skippedCount} 件（重複行は追加しません）`);
      await syncStatementLinesFromApi();
      navigate('/pc/reconcile');
    } catch {
      setError('取込に失敗しました');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2 className="page-title">明細を取り込む</h2>
      <p className="muted">CSVを読み込みます。この操作だけでは仕訳は確定しません。</p>

      <div className="panel stack-8">
        <label>
          口座
          <select
            value={bankAccountId}
            onChange={(e) => setBankAccountId(e.target.value)}
            style={{ display: 'block', width: '100%', minHeight: 48, marginTop: 8 }}
          >
            {ACCOUNTS.map((a) => (
              <option key={a.id} value={a.id}>
                {a.label}
              </option>
            ))}
          </select>
        </label>

        <input
          ref={fileRef}
          id={inputId}
          type="file"
          accept=".csv,text/csv"
          className="visually-hidden"
          onChange={(e) => void pickFile(e.target.files?.[0])}
        />
        <Button variant="secondary" disabled={busy} onClick={() => fileRef.current?.click()}>
          CSVファイルを選ぶ
        </Button>
        <p className="muted">
          サンプル: <code>fixtures/card-202612-utf8.csv</code>、
          <code>fixtures/bank-202612-utf8.csv</code>（UTF-8 / CP932 自動判定）
        </p>

        {preview && (
          <>
            <div>
              ファイル: {preview.fileName}（{preview.encoding}）
            </div>
            <ColumnMap map={preview.columnMap} />
            <div>
              プレビュー（先頭行）:
              <ul className="muted" style={{ margin: '8px 0', paddingLeft: 20 }}>
                {preview.previewRows.map((row) => (
                  <li key={row.rowNo}>
                    {formatShortDate(row.date)} {row.vendor} {formatYen(row.amountYen)}
                  </li>
                ))}
              </ul>
            </div>
            {preview.excluded.length > 0 && (
              <p className="muted">
                除外 {preview.excluded.length} 行:
                {preview.excluded.map((x) => `${x.rowNo}行目: ${x.reason}`).join('、')}
              </p>
            )}
            <p>
              取込予定 {preview.counts.new} 件、重複でスキップ {preview.counts.skippedDuplicate} 件
            </p>
            <Button disabled={busy || preview.counts.new === 0} onClick={() => void runImport()}>
              明細を取り込む
            </Button>
          </>
        )}

        {result && <p>{result}</p>}
        {error && (
          <div className="error-banner" role="alert">
            {error}
          </div>
        )}
      </div>

      <p className="muted" style={{ marginTop: 16 }}>
        {state.companyName}　デモ用データとAPI明細を併用できます
      </p>
      <ScenarioPanel />
    </>
  );
}

function ColumnMap({ map }: { map: Record<string, unknown> }) {
  const m = map as {
    dateColumn?: string;
    vendorColumn?: string;
    amountColumn?: string;
    debitColumn?: string;
    creditColumn?: string;
    amountMode?: string;
  };
  return (
    <ul className="muted" style={{ margin: 0, paddingLeft: 20 }}>
      <li>{m.dateColumn} → 日付</li>
      <li>{m.vendorColumn} → 取引先</li>
      {m.amountColumn && <li>{m.amountColumn} → 金額（カード）</li>}
      {m.debitColumn && <li>{m.debitColumn} → 出金</li>}
      {m.creditColumn && <li>{m.creditColumn} → 入金</li>}
    </ul>
  );
}