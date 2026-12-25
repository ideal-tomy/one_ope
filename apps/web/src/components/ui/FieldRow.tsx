import type { ReactNode } from 'react';

export function FieldRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="field-row">
      <div className="field-row-label">{label}</div>
      <div className="field-row-value">{children}</div>
    </div>
  );
}