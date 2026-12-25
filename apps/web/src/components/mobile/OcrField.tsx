import type { ReactNode } from 'react';

export function OcrField({
  label,
  fromOcr,
  children,
}: {
  label: string;
  fromOcr?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="ocr-field">
      <div className="ocr-field-head">
        <span className="ocr-field-label">{label}</span>
        {fromOcr && <span className="ocr-badge">読み取り</span>}
      </div>
      <div className="ocr-field-value">{children}</div>
    </div>
  );
}