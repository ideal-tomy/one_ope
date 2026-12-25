import { ownsR2Key } from './company';

type DocumentRow = {
  id: string;
  company_id: string;
  r2_key: string | null;
  mime_type: string | null;
  file_name: string | null;
  vendor_name: string | null;
  transaction_date: string | null;
  amount_yen: number | null;
  item_summary: string | null;
};

export async function loadOwnedDocument(
  db: D1Database,
  documentId: string,
  companyId: string,
): Promise<DocumentRow | 'not_found' | 'forbidden'> {
  const doc = await db
    .prepare(
      `SELECT id, company_id, r2_key, mime_type, file_name, vendor_name, transaction_date, amount_yen, item_summary
       FROM documents WHERE id = ?`,
    )
    .bind(documentId)
    .first<DocumentRow>();

  if (!doc) return 'not_found';
  if (doc.company_id !== companyId) return 'forbidden';
  if (doc.r2_key && !ownsR2Key(companyId, doc.r2_key)) return 'forbidden';
  return doc;
}

export async function readOriginalBytes(
  bucket: R2Bucket,
  doc: DocumentRow,
): Promise<{ bytes: Uint8Array; mimeType: string; fileName: string }> {
  if (doc.r2_key) {
    const obj = await bucket.get(doc.r2_key);
    if (obj) {
      return {
        bytes: new Uint8Array(await obj.arrayBuffer()),
        mimeType: doc.mime_type || obj.httpMetadata?.contentType || 'application/octet-stream',
        fileName: doc.file_name || `${doc.id}.bin`,
      };
    }
  }

  const text = [
    doc.vendor_name ?? '取引先',
    doc.transaction_date ?? '',
    doc.item_summary ?? '',
    `合計 ${doc.amount_yen ?? 0}円`,
  ].join('\n');
  const bytes = new TextEncoder().encode(text);
  if (doc.r2_key) {
    await bucket.put(doc.r2_key, bytes, {
      httpMetadata: { contentType: 'text/plain; charset=utf-8' },
    });
  }
  return {
    bytes,
    mimeType: 'text/plain; charset=utf-8',
    fileName: doc.file_name || `${doc.id}.txt`,
  };
}
