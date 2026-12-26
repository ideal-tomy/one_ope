import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { AppEnv } from './env';
import { enqueueScheduledGmail } from './lib/gmailSync';
import { handleJobMessage, type JobMessage } from './lib/jobs';
import { auth } from './routes/auth';
import { documents } from './routes/documents';
import { exportsRoute } from './routes/exports';
import { gmail } from './routes/gmail';
import { imports } from './routes/imports';
import { invoices } from './routes/invoices';
import { jobs } from './routes/jobs';
import { assets } from './routes/assets';
import { close } from './routes/close';
import { ledger } from './routes/ledger';
import { officers } from './routes/officers';
import { reconcile } from './routes/reconcile';
import { registrations } from './routes/registrations';
import { search } from './routes/search';

const app = new Hono<AppEnv>();

app.use(
  '/api/*',
  cors({
    origin: (origin) => origin || '*',
    credentials: true,
  }),
);

app.get('/api/health', async (c) => {
  let dbOk = false;
  let companyName: string | null = null;
  try {
    await c.env.DB.prepare('SELECT 1 AS ok').first();
    dbOk = true;
    const row = await c.env.DB.prepare('SELECT name FROM companies LIMIT 1').first<{
      name: string;
    }>();
    companyName = row?.name ?? null;
  } catch {
    dbOk = false;
  }

  return c.json({
    ok: true,
    service: 'one-ope-demo',
    appEnv: c.env.APP_ENV,
    db: dbOk,
    companyName,
    ts: new Date().toISOString(),
  });
});

app.route('/api/auth', auth);
app.route('/api/documents', documents);
app.route('/api/imports', imports);
app.route('/api/invoices', invoices);
app.route('/api/ledger', ledger);
app.route('/api/officers', officers);
app.route('/api/assets', assets);
app.route('/api/close', close);
app.route('/api/reconcile', reconcile);
app.route('/api/gmail', gmail);
app.route('/api/search', search);
app.route('/api/registrations', registrations);
app.route('/api/exports', exportsRoute);
app.route('/api/jobs', jobs);

app.all('*', async (c) => {
  if (c.req.path.startsWith('/api/')) {
    return c.json({ error: 'not_found' }, 404);
  }
  return c.env.ASSETS.fetch(c.req.raw);
});

export default {
  fetch: app.fetch,
  async queue(batch: MessageBatch<JobMessage>, env: AppEnv['Bindings']) {
    for (const message of batch.messages) {
      try {
        await handleJobMessage(env, message.body);
        message.ack();
      } catch {
        message.retry();
      }
    }
  },
  async scheduled(_event: ScheduledEvent, env: AppEnv['Bindings'], ctx: ExecutionContext) {
    ctx.waitUntil(enqueueScheduledGmail(env));
  },
};