import { Hono } from 'hono';
import type { AppEnv } from '../env';
import { requireAuth, setDemoSessionCookie } from '../middleware/auth';

export const auth = new Hono<AppEnv>();

auth.get('/me', requireAuth, async (c) => {
  const userId = c.var.userId;
  if (!userId && c.env.APP_ENV === 'demo' && !c.env.ALLOWED_USER_IDS) {
    return c.json({
      ok: true,
      mode: 'demo_open',
      user: { id: 'demo-local', name: 'デモ（認証なし）' },
    });
  }
  return c.json({
    ok: true,
    mode: 'session',
    user: userId ? { id: userId } : null,
  });
});

/** 本番前のスタブ。Google OAuth 実装まで、許可IDのセッションCookieを発行する。 */
auth.post('/dev-login', async (c) => {
  if (c.env.APP_ENV !== 'demo') {
    return c.json({ error: 'forbidden' }, 403);
  }

  const body = await c.req
    .json<{ userId?: string }>()
    .catch(() => ({ userId: undefined }) satisfies { userId?: string });
  const userId = body.userId ?? 'demo-owner@example.com';
  const allowed = (c.env.ALLOWED_USER_IDS ?? 'demo-owner@example.com')
    .split(',')
    .map((s) => s.trim());

  if (!allowed.includes(userId)) {
    return c.json({ error: 'not_allowed', message: '許可されていないユーザーです' }, 403);
  }

  c.header('Set-Cookie', setDemoSessionCookie(userId));
  return c.json({ ok: true, userId });
});

auth.post('/logout', async (c) => {
  c.header('Set-Cookie', 'one_ope_session=; Path=/; HttpOnly; Max-Age=0');
  return c.json({ ok: true });
});