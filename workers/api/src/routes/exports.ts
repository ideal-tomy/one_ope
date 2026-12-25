import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { DEMO_COMPANY_ID, ownsR2Key } from '../lib/company';
import type { JobMessage } from '../lib/jobs';
import { requireAuth } from '../middleware/auth';

export const exportsRoute = new Hono<AppEnv>();

exportsRoute.use('*', requireAuth);

exportsRoute.post('/', async (c) => {
  const body = await c.req.json<{ documentIds?: string[] }>().catch(() => ({ documentIds: [] }));
  const ids = [...new Set(body.documentIds ?? [])].filter(Boolean);
  if (ids.length === 0) {
    return c.json({ error: 'document_ids_required', message: '出力する原本を選んでください' }, 400);
  }

  const allowed: string[] = [];
  for (const id of ids) {
    const doc = await c.env.DB.prepare(`SELECT id, company_id FROM documents WHERE id = ?`)
      .bind(id)
      .first<{ id: string; company_id: string }>();
    if (!doc) continue;
    if (doc.company_id !== DEMO_COMPANY_ID) {
      return c.json({ error: 'forbidden', message: '権限外の原本は出力できません' }, 403);
    }
    allowed.push(doc.id);
  }

  if (allowed.length === 0) {
    return c.json({ error: 'not_found', message: '出力できる原本がありません' }, 404);
  }

  const exportId = crypto.randomUUID();
  const jobId = crypto.randomUUID();
  await c.env.DB.batch([
    c.env.DB.prepare(
      `INSERT INTO export_runs (id, company_id, kind, status, document_ids_json)
       VALUES (?, ?, 'originals_zip', 'queued', ?)`,
    ).bind(exportId, DEMO_COMPANY_ID, JSON.stringify(allowed)),
    c.env.DB.prepare(
      `INSERT INTO jobs (id, company_id, kind, status, payload_json)
       VALUES (?, ?, 'zip_export', 'queued', ?)`,
    ).bind(jobId, DEMO_COMPANY_ID, JSON.stringify({ exportId })),
  ]);

  const message: JobMessage = {
    type: 'zip_export',
    jobId,
    companyId: DEMO_COMPANY_ID,
    exportId,
  };
  await c.env.JOBS.send(message);

  return c.json({ ok: true, exportId, jobId, status: 'queued' }, 202);
});

exportsRoute.get('/:exportId', async (c) => {
  const exportId = c.req.param('exportId');
  const run = await c.env.DB.prepare(
    `SELECT id, company_id, status, r2_key, created_at, finished_at FROM export_runs WHERE id = ?`,
  )
    .bind(exportId)
    .first<{
      id: string;
      company_id: string;
      status: string;
      r2_key: string | null;
      created_at: string;
      finished_at: string | null;
    }>();

  if (!run) {
    return c.json({ error: 'not_found' }, 404);
  }
  if (run.company_id !== DEMO_COMPANY_ID) {
    return c.json({ error: 'forbidden', message: '権限外の出力です' }, 403);
  }

  const job = await c.env.DB.prepare(
    `SELECT id, status, error_message FROM jobs
     WHERE company_id = ? AND kind = 'zip_export' AND payload_json LIKE ?
     ORDER BY created_at DESC LIMIT 1`,
  )
    .bind(DEMO_COMPANY_ID, `%${exportId}%`)
    .first<{ id: string; status: string; error_message: string | null }>();

  return c.json({
    exportId: run.id,
    status: run.status,
    ready: run.status === 'done',
    downloadUrl: run.status === 'done' ? `/api/exports/${run.id}/file` : null,
    jobStatus: job?.status ?? null,
    errorMessage: job?.error_message ?? null,
    createdAt: run.created_at,
    finishedAt: run.finished_at,
  });
});

exportsRoute.get('/:exportId/file', async (c) => {
  const exportId = c.req.param('exportId');
  const run = await c.env.DB.prepare(
    `SELECT company_id, status, r2_key FROM export_runs WHERE id = ?`,
  )
    .bind(exportId)
    .first<{ company_id: string; status: string; r2_key: string | null }>();

  if (!run) {
    return c.json({ error: 'not_found' }, 404);
  }
  if (run.company_id !== DEMO_COMPANY_ID || !ownsR2Key(DEMO_COMPANY_ID, run.r2_key)) {
    return c.json({ error: 'forbidden', message: '権限外の出力です' }, 403);
  }
  if (run.status !== 'done' || !run.r2_key) {
    return c.json({ error: 'not_ready', message: 'ZIPの作成が終わっていません' }, 409);
  }

  const obj = await c.env.BUCKET.get(run.r2_key);
  if (!obj) {
    return c.json({ error: 'not_found' }, 404);
  }

  return new Response(obj.body, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="originals-${exportId.slice(0, 8)}.zip"`,
      'Cache-Control': 'private, no-store',
    },
  });
});
