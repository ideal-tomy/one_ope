import { useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CaptureTips } from '../../components/mobile/CaptureTips';
import { RegistrationSteps } from '../../components/mobile/RegistrationSteps';
import { Button } from '../../components/ui/Button';
import { useDemo } from '../../lib/demoStore';

export function M02Capture() {
  const navigate = useNavigate();
  const { uploadAndStart, state } = useDemo();
  const cameraInputId = useId();
  const fileInputId = useId();
  const cameraRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      await uploadAndStart(file);
      navigate('/m/capture/preview');
    } catch {
      setError('送信に失敗しました。通信を確認して、もう一度お試しください。');
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
      <RegistrationSteps current={1} />
      {state.scenarios.networkFailure && (
        <div className="error-banner" role="alert">
          通信に失敗しました。接続を確認して再試行してください。
        </div>
      )}
      {error && (
        <div className="error-banner" role="alert">
          {error}
        </div>
      )}
      <CaptureTips />

      <div className="capture-frame" aria-hidden>
        <div className="capture-frame-inner" />
        <p className="muted capture-frame-caption">領収書全体が入るように撮影します</p>
      </div>

      <input
        ref={cameraRef}
        id={cameraInputId}
        type="file"
        accept="image/*"
        capture="environment"
        className="visually-hidden"
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />
      <input
        ref={fileRef}
        id={fileInputId}
        type="file"
        accept="image/*,application/pdf"
        className="visually-hidden"
        onChange={(e) => void handleFile(e.target.files?.[0])}
      />

      <div className="stack-8" style={{ marginTop: 24 }}>
        <Button
          fullWidth
          disabled={uploading}
          onClick={() => cameraRef.current?.click()}
        >
          {uploading ? '読み取っています…' : 'カメラで撮る'}
        </Button>
        <Button
          variant="secondary"
          fullWidth
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
        >
          写真・PDFを選ぶ
        </Button>
      </div>
      <p className="muted" style={{ marginTop: 16 }}>
        読取後に日付と金額を確認します。
      </p>
    </>
  );
}