import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { FieldRow } from '../../components/ui/FieldRow';
import {
  disconnectGmail,
  fetchGmailStatus,
  startGmailOauth,
  syncGmail,
  waitForJob,
  type GmailConnection,
  type GmailStatus,
} from '../../lib/collectApi';

const STATUS_LABEL: Record<string, string> = {
  disconnected: '未接続',
  connected: '接続中',
  expired: '期限切れ',
};

const MAIL_STATUS: Record<string, string> = {
  imported: '取込済',
  waiting: '取得待ち',
  skipped: '対象外',
};

const GMAIL_RETURN: Record<string, string> = {
  ok: 'メールを接続しました。',
  denied: '承認がキャンセルされました。',
  expired: '承認の期限が切れました。',
  setup: 'Googleの設定がまだです。',
  token: '再接続が必要です。',
  error: '接続できませんでした。',
};

export function SettingsPanel() {
  const location = useLocation();
  const [params, setParams] = useSearchParams();
  const searchTo = location.pathname.startsWith('/pc') ? '/pc/search' : '/m/search';
  const returnTo = location.pathname.startsWith('/pc') ? '/pc/settings' : '/m/settings';
  const [data, setData] = useState<GmailStatus | null>(null);
  const [label, setLabel] = useState('経理');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setData(await fetchGmailStatus());
  }, []);

  useEffect(() => {
    void reload().catch(() => setError('設定を読めませんでした。'));
  }, [reload]);

  useEffect(() => {
    const result = params.get('gmail');
    if (!result) return;
    const text = GMAIL_RETURN[result];
    if (result === 'ok') setMessage(text ?? 'メールを接続しました。');
    else setError(text ?? '接続できませんでした。');
    const next = new URLSearchParams(params);
    next.delete('gmail');
    setParams(next, { replace: true });
  }, [params, setParams]);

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

  const startOauth = async (connection?: GmailConnection) => {
    const started = await startGmailOauth({
      targetLabel: connection?.targetLabel || label.trim() || '経理',
      returnTo,
      connectionId: connection?.id,
    });
    window.location.assign(started.url);
  };

  const importNow = async (connectionId?: string) => {
    const { jobId } = await syncGmail(connectionId);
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
      `取込 ${result?.imported ?? 0}件、取得待ち ${result?.waiting ?? 0}件、対象外 ${result?.skippedOutside ?? 0}件`,
    );
  };

  const connections = data?.connections ?? [];
  const connected = connections.filter((row) => row.status === 'connected');

  return (
    <div className="stack-16">
      <section>
        <h2 className="section-heading">メール取込</h2>
        <p>指定ラベルのメールを取り込みます。</p>
        <FieldRow label="取得待ち">{`${data?.waitingCount ?? 0}件`}</FieldRow>
        {!data?.oauthConfigured && (
          <div className="error-banner" role="alert">
            Googleの設定がまだです。
          </div>
        )}

        {connections.length === 0 && <p>まだメールがありません。</p>}

        {connections.map((conn) => (
          <div key={conn.id} className="settings-account">
            <div className="settings-account-email">{conn.email}</div>
            <FieldRow label="状態">{STATUS_LABEL[conn.status] ?? conn.status}</FieldRow>
            <FieldRow label="ラベル">{conn.targetLabel}</FieldRow>
            <FieldRow label="最終取込">{conn.lastFetchAt ?? 'まだ取り込んでいません'}</FieldRow>
            {conn.status === 'expired' && (
              <div className="error-banner" role="alert">
                接続の期限が切れています。再接続してください。
              </div>
            )}
            {conn.lastError && conn.status !== 'expired' && (
              <div className="error-banner" role="alert">
                {conn.lastError}
              </div>
            )}
            <div className="stack-8 settings-actions">
              {conn.status === 'connected' && (
                <Button disabled={busy} onClick={() => void run(() => importNow(conn.id))}>
                  いま取り込む
                </Button>
              )}
              {conn.status === 'expired' && (
                <Button disabled={busy} onClick={() => void run(() => startOauth(conn))}>
                  再接続
                </Button>
              )}
              {conn.status !== 'disconnected' && (
                <Button
                  variant="ghost"
                  disabled={busy}
                  onClick={() =>
                    void run(async () => {
                      await disconnectGmail(conn.id);
                      setMessage('接続を解除しました。');
                    })
                  }
                >
                  接続解除
                </Button>
              )}
              {conn.status === 'disconnected' && (
                <Button disabled={busy} onClick={() => void run(() => startOauth(conn))}>
                  再接続
                </Button>
              )}
            </div>
          </div>
        ))}

        {connected.length > 1 && (
          <div className="stack-8 settings-actions">
            <Button disabled={busy} onClick={() => void run(() => importNow())}>
              すべて取り込む
            </Button>
          </div>
        )}

        <div className="settings-add">
          <label className="settings-label" htmlFor="gmail-label">
            対象ラベル
          </label>
          <input
            id="gmail-label"
            className="field-input"
            type="text"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
          />
          <div className="stack-8 settings-actions">
            <Button
              disabled={busy || !data?.oauthConfigured}
              onClick={() => void run(() => startOauth())}
            >
              メールを追加
            </Button>
          </div>
        </div>

        {data?.messages && data.messages.length > 0 && (
          <div className="settings-mail-list">
            <h3 className="settings-subhead">取り込んだメール</h3>
            {data.messages.map((mail) => (
              <div key={`${mail.email ?? ''}-${mail.gmail_message_id}`} className="settings-mail-row">
                <div>
                  <div className="settings-mail-subject">{mail.subject || '件名なし'}</div>
                  <div className="settings-mail-date">
                    {mail.received_on}
                    {mail.email ? `　${mail.email}` : ''}
                  </div>
                </div>
                <div className="settings-mail-status">
                  {MAIL_STATUS[mail.status] ?? mail.status}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <hr className="divider" />

      <section>
        <h2 className="section-heading">原本</h2>
        <p>登録した領収書の画像を探せます。</p>
        <Link to={searchTo} className="settings-link-row">
          原本を探す
        </Link>
      </section>

      <hr className="divider" />

      <section>
        <h2 className="section-heading">バックアップ</h2>
        <FieldRow label="状態">未実施</FieldRow>
        <p>まだ使えません。</p>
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
