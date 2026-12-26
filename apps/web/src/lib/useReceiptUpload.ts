import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDemo } from './demoStore';

export type NoticeState = { notice?: string } | null;

export function useReceiptUpload() {
  const navigate = useNavigate();
  const { uploadAndStart } = useDemo();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const outcome = await uploadAndStart(file);
      navigate(outcome.next, { state: outcome.notice ? { notice: outcome.notice } : null });
    } catch {
      setError('送信できませんでした。通信を確認してください。');
    } finally {
      setBusy(false);
    }
  };

  return { busy, error, send };
}
