export type GmailConnection = {
  id: string;
  email: string;
  status: 'disconnected' | 'connected' | 'expired' | string;
  targetLabel: string;
  connectedAt: string | null;
  lastFetchAt: string | null;
  lastError: string | null;
};

export type GmailStatus = {
  oauthConfigured: boolean;
  loginSeparated: boolean;
  waitingCount: number;
  connections: GmailConnection[];
  lastJob: {
    id: string;
    status: string;
    result: {
      imported?: number;
      waiting?: number;
      skippedOutside?: number;
      already?: number;
    } | null;
    errorMessage: string | null;
    updatedAt: string;
  } | null;
  messages: {
    gmail_message_id: string;
    kind: string;
    status: string;
    subject: string | null;
    received_on: string | null;
    document_id: string | null;
    skip_reason: string | null;
    email?: string;
  }[];
};

export type SearchDocument = {
  id: string;
  status: string;
  source: string;
  vendor_name: string | null;
  transaction_date: string | null;
  amount_yen: number | null;
  item_summary: string | null;
  registration_number: string | null;
  file_name: string | null;
  mime_type: string | null;
  fileUrl: string;
};

export type LookupResponse = {
  ok: boolean;
  lookupId: string;
  queriedAt: string;
  registrationNumber: string;
  transactionDate: string | null;
  resultStatus: string;
  publishedName: string | null;
  registeredOn: string | null;
  dateRelation: string | null;
  note: string;
  deductibilityDecided: boolean;
};

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const body = (await res.json().catch(() => ({}))) as T & { message?: string; error?: string };
  if (!res.ok) {
    throw new Error(body.message || body.error || fallback);
  }
  return body;
}

export async function fetchGmailStatus() {
  const res = await fetch('/api/gmail/status', { credentials: 'include' });
  return readJson<GmailStatus>(res, '接続状態を取得できません');
}

export async function startGmailOauth(input: {
  targetLabel: string;
  returnTo: string;
  connectionId?: string;
}) {
  const res = await fetch('/api/gmail/oauth/start', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return readJson<{ ok: boolean; url: string }>(res, '承認を始められません');
}

export async function disconnectGmail(connectionId: string) {
  const res = await fetch('/api/gmail/disconnect', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ connectionId }),
  });
  return readJson<{ ok: boolean }>(res, '接続を解除できません');
}

export async function expireGmailDemo(connectionId: string) {
  const res = await fetch('/api/gmail/demo-expire', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ connectionId }),
  });
  return readJson<{ ok: boolean }>(res, '期限切れを再現できません');
}

export async function syncGmail(connectionId?: string) {
  const res = await fetch('/api/gmail/sync', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(connectionId ? { connectionId } : {}),
  });
  return readJson<{ ok: boolean; jobId: string }>(res, '取込を始められません');
}

export async function fetchJob(jobId: string) {
  const res = await fetch(`/api/jobs/${jobId}`, { credentials: 'include' });
  return readJson<{
    id: string;
    status: string;
    result: Record<string, unknown> | null;
    errorMessage: string | null;
  }>(res, '処理状況を取得できません');
}

export async function waitForJob(jobId: string, tries = 40) {
  for (let i = 0; i < tries; i += 1) {
    const job = await fetchJob(jobId);
    if (job.status === 'done' || job.status === 'failed') {
      return job;
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error('処理が終わりませんでした');
}

export async function downloadDocumentsCsv() {
  const res = await fetch('/api/search/documents.csv', { credentials: 'include' });
  if (!res.ok) {
    throw new Error('一覧を出せません');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'registered-documents.csv';
  link.click();
  URL.revokeObjectURL(url);
}

export async function searchDocuments(params: {
  dateFrom?: string;
  dateTo?: string;
  amountMin?: string;
  amountMax?: string;
  vendor?: string;
  status?: string;
}) {
  const query = new URLSearchParams();
  if (params.dateFrom) query.set('dateFrom', params.dateFrom);
  if (params.dateTo) query.set('dateTo', params.dateTo);
  if (params.amountMin) query.set('amountMin', params.amountMin);
  if (params.amountMax) query.set('amountMax', params.amountMax);
  if (params.vendor) query.set('vendor', params.vendor);
  if (params.status) query.set('status', params.status);
  const res = await fetch(`/api/search/documents?${query.toString()}`, {
    credentials: 'include',
  });
  return readJson<{ documents: SearchDocument[] }>(res, '検索できません');
}

export async function fetchOriginalText(documentId: string) {
  const res = await fetch(`/api/documents/${documentId}/file`, { credentials: 'include' });
  if (res.status === 403) {
    throw new Error('権限外の原本です');
  }
  if (!res.ok) {
    throw new Error('原本を開けません');
  }
  const mime = res.headers.get('content-type') ?? '';
  if (mime.startsWith('image/') || mime.includes('pdf')) {
    return '';
  }
  return res.text();
}

export async function fetchOriginalBlob(documentId: string) {
  const res = await fetch(`/api/documents/${documentId}/file`, { credentials: 'include' });
  if (res.status === 403) {
    throw new Error('権限外の原本です');
  }
  if (!res.ok) {
    throw new Error('原本を開けません');
  }
  const blob = await res.blob();
  return {
    mime: blob.type || res.headers.get('content-type') || '',
    url: URL.createObjectURL(blob),
  };
}

export async function lookupRegistration(input: {
  registrationNumber: string;
  transactionDate?: string | null;
  documentId?: string;
  simulateFailure?: boolean;
}) {
  const res = await fetch('/api/registrations/lookup', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  return readJson<LookupResponse>(res, '照会できません');
}

export async function startExport(documentIds: string[]) {
  const res = await fetch('/api/exports', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ documentIds }),
  });
  return readJson<{ ok: boolean; exportId: string; jobId: string }>(res, '出力を始められません');
}

export async function fetchExport(exportId: string) {
  const res = await fetch(`/api/exports/${exportId}`, { credentials: 'include' });
  return readJson<{
    exportId: string;
    status: string;
    ready: boolean;
    downloadUrl: string | null;
  }>(res, '出力状況を取得できません');
}

export async function waitForExport(exportId: string, tries = 25) {
  for (let i = 0; i < tries; i += 1) {
    const run = await fetchExport(exportId);
    if (run.status === 'done' || run.status === 'failed') {
      return run;
    }
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error('ZIPの作成が終わりませんでした');
}
