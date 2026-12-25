import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { DEMO_COMPANY_ID } from '../lib/company';
import { requireAuth } from '../middleware/auth';

export const jobs = new Hono<AppEnv>();

jobs.use('*', requireAuth);

jobs.get('/:jobId', async (c) => {
  const jobId = c.req.param('jobId');
  const job = await c.env.DB.prepare(
    `SELECT id, company_id, kind, status, result_json, error_message, created_at, updated_at
     FROM jobs WHERE id = ?`,
  )
    .bind(jobId)
    .first<{
      id: string;
      company_id: string;
      kind: string;
      status: string;
      result_json: string | null;
      error_message: string | null;
      created_at: string;
      updated_at: string;
    }>();

  if (!job) {
    return c.json({ error: 'not_found' }, 404);
  }
  if (job.company_id !== DEMO_COMPANY_ID) {
    return c.json({ error: 'forbidden' }, 403);
  }

  return c.json({
    id: job.id,
    kind: job.kind,
    status: job.status,
    result: job.result_json ? JSON.parse(job.result_json) : null,
    errorMessage: job.error_message,
    createdAt: job.created_at,
    updatedAt: job.updated_at,
  });
});
