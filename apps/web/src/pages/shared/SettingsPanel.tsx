import { useCallback, useEffect, useState } from 'react';
import { Button } from '../../components/ui/Button';
import { FieldRow } from '../../components/ui/FieldRow';
import {
  connectGmail,
  disconnectGmail,
  expireGmailDemo,
  fetchGmailStatus,
  reconnectGmail,
  syncGmail,
  waitForJob,
  type GmailStatus,
} from '../../lib/collectApi';

const STATUS_LABEL: Record<string, string> = {
  disconnected: '未接続',
  connected: '接続中',
  expired: '期限切れ',
};

const KIND_LABEL: Record<string, string> = {
  attachment: '添付',
  body: '本文',
  link: 'リンク',
};

const MAIL_STATUS: Record<string, string> = {
  imported: '取込済',
  waiting: '取得待ち',
  skipped: '対象外',
};

export function SettingsPanel() {
  const [data, setData] = useState<GmailStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setData(await fetchGmailStatus());
  }, []);

  useEffect(() => {
    void reload().catch(() => setError('APIに接続できません。`npm run dev` で起動してください。'));
  }, [reload]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await action();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作に失敗しました');
    } finally {
      setBusy(false);
    }
  };

  const conn = data?.connection;
  const status = conn?.status ?? 'disconnected';

  return (
    <div className="stack-16">
      <section>
        <h2 className="section-heading">メールから取り込む</h2>
        <p className="muted">対象ラベルのメールだけ取り込みます。</p>
        <FieldRow label="状態">{STATUS_LABEL[status] ?? status}</FieldRow>
        <FieldRow label="対象ラベル">{conn?.targetLabel ?? '経理'}</FieldRow>
        <FieldRow label="最終取込">{conn?.lastFetchAt ?? 'まだ取り込んでいません'}</FieldRow>
        <FieldRow label="取得待ち">{`${conn?.waitingCount ?? 0}件`}</FieldRow>
        {status === 'expired' && (
          <div className="error-banner" role="alert">
            接続の期限が切れています。再接続してください。
          </div>
        )}
        {conn?.lastError && status !== 'expired' && (
          <div className="error-banner" role="alert">
            {conn.lastError}
          </div>
        )}
        <div className="stack-8" style={{ marginTop: 16 }}>
          {status === 'disconnected' && (
            <Button disabled={busy} onClick={() => void run(async () => {
              await connectGmail();
              setMessage('メール取込に接続しました。ログインとは別の同意です。');
            })}>
              接続する
            </Button>
          )}
          {status === 'connected' && (
            <>
              <Button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const { jobId } = await syncGmail();
                    const job = await waitForJob(jobId);
                    if (job.status === 'failed') {
                      throw new Error(job.errorMessage || '取込に失敗しました');
                    }
                    const result = job.result as {
                      imported?: number;
                      waiting?: number;
                      skippedOutside?: number;
                    } | null;
                    setMessage(
                      `取込 ${result?.imported ?? 0}件、取得待ち ${result?.waiting ?? 0}件、ラベル外 ${result?.skippedOutside ?? 0}件`,
                    );
                  })
                }
              >
                いま取り込む
              </Button>
              <Button
                variant="secondary"
                disabled={busy}
                onClick={() => void run(async () => {
                  await expireGmailDemo();
                  setMessage('期限切れを表示しました。再接続できます。');
                })}
              >
                期限切れを試す
              </Button>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => void run(async () => {
                  await disconnectGmail();
                  setMessage('接続を解除しました。');
                })}
              >
                接続解除
              </Button>
            </>
          )}
          {status === 'expired' && (
            <>
              <Button
                disabled={busy}
                onClick={() => void run(async () => {
                  await reconnectGmail();
                  setMessage('再接続しました。');
                })}
              >
                再接続
              </Button>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() => void run(async () => {
                  await disconnectGmail();
                  setMessage('接続を解除しました。');
                })}
              >
                接続解除
              </Button>
            </>
          )}
        </div>
        {data?.messages && data.messages.length > 0 && (
          <ul className="plain-list">
            {data.messages.map((mail) => (
              <li key={mail.gmail_message_id}>
                {mail.received_on}　{mail.subject}　{KIND_LABEL[mail.kind] ?? mail.kind}　
                {MAIL_STATUS[mail.status] ?? mail.status}
              </li>
            ))}
          </ul>
        )}
      </section>

      <hr className="divider" />

      <section>
        <h2 className="section-heading">原本の保存</h2>
        <p className="muted">原本は検索から開けます。</p>
        <FieldRow label="保存">利用できます</FieldRow>
        <FieldRow label="検索">日付・金額・取引先で探せます</FieldRow>
      </section>

      <hr className="divider" />

      <section>
        <h2 className="section-heading">バックアップ</h2>
        <p className="muted">原本保存とは別に控えを確認します。</p>
        <FieldRow label="状態">未実施</FieldRow>
        <p className="muted">バックアップは引渡し工程で用意します。</p>
      </section>

      {message && <p>{message}</p>}
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
    </div>
  );
}
