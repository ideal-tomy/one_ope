import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { DEMO_COMPANY_ID } from '../lib/company';
import { lookupRegistrationMock } from '../lib/ntaMock';
import { requireAuth } from '../middleware/auth';

export const registrations = new Hono<AppEnv>();

registrations.use('*', requireAuth);

registrations.post('/lookup', async (c) => {
  const body = await c.req.json<{
    registrationNumber?: string;
    transactionDate?: string;
    documentId?: string;
    simulateFailure?: boolean;
  }>();

  const registrationNumber = body.registrationNumber?.trim() ?? '';
  if (!registrationNumber) {
    return c.json({ error: 'registration_number_required' }, 400);
  }

  let transactionDate = body.transactionDate ?? null;
  if (body.documentId) {
    const doc = await c.env.DB.prepare(
      `SELECT company_id, transaction_date, registration_number FROM documents WHERE id = ?`,
    )
      .bind(body.documentId)
      .first<{
        company_id: string;
        transaction_date: string | null;
        registration_number: string | null;
      }>();
    if (!doc) {
      return c.json({ error: 'not_found' }, 404);
    }
    if (doc.company_id !== DEMO_COMPANY_ID) {
      return c.json({ error: 'forbidden', message: '権限外の原本です' }, 403);
    }
    transactionDate = transactionDate ?? doc.transaction_date;
  }

  const result = lookupRegistrationMock({
    registrationNumber,
    transactionDate,
    simulateFailure: Boolean(body.simulateFailure) || c.req.query('simulateFailure') === '1',
  });

  const lookupId = crypto.randomUUID();
  const queriedAt = new Date().toISOString();
  await c.env.DB.prepare(
    `INSERT INTO registration_lookups (
       id, company_id, document_id, registration_number, transaction_date, queried_at,
       result_status, published_name, registered_on, date_relation, note
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      lookupId,
      DEMO_COMPANY_ID,
      body.documentId ?? null,
      registrationNumber,
      transactionDate,
      queriedAt,
      result.resultStatus,
      result.publishedName,
      result.registeredOn,
      result.dateRelation,
      result.note,
    )
    .run();

  return c.json({
    ok: true,
    lookupId,
    queriedAt,
    registrationNumber,
    transactionDate,
    resultStatus: result.resultStatus,
    publishedName: result.publishedName,
    registeredOn: result.registeredOn,
    dateRelation: result.dateRelation,
    note: result.note,
    deductibilityDecided: false,
  });
});

registrations.get('/', async (c) => {
  const documentId = c.req.query('documentId');
  const rows = documentId
    ? await c.env.DB.prepare(
        `SELECT * FROM registration_lookups
         WHERE company_id = ? AND document_id = ?
         ORDER BY queried_at DESC`,
      )
        .bind(DEMO_COMPANY_ID, documentId)
        .all()
    : await c.env.DB.prepare(
        `SELECT * FROM registration_lookups WHERE company_id = ? ORDER BY queried_at DESC LIMIT 20`,
      )
        .bind(DEMO_COMPANY_ID)
        .all();

  return c.json({ lookups: rows.results ?? [] });
});
