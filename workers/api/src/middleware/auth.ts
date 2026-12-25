import { createMiddleware } from 'hono/factory';
import type { AppEnv } from '../env';

const SESSION_COOKIE = 'one_ope_session';

function parseAllowedIds(raw: string | undefined): Set<string> {
  if (!raw?.trim()) return new Set();
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  );
}

/** デモでは未設定なら通す。本番は ALLOWED_USER_IDS とセッション必須。 */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const allowed = parseAllowedIds(c.env.ALLOWED_USER_IDS);
  if (c.env.APP_ENV === 'demo' && allowed.size === 0) {
    await next();
    return;
  }

  const cookie = c.req.header('Cookie') ?? '';
  const match = cookie.match(new RegExp(`${SESSION_COOKIE}=([^;]+)`));
  const userId = match?.[1] ? decodeURIComponent(match[1]) : null;

  if (!userId || !allowed.has(userId)) {
    return c.json({ error: 'unauthorized', message: 'ログインが必要です' }, 401);
  }

  c.set('userId', userId as string);
  await next();
});

export function setDemoSessionCookie(userId: string) {
  return `${SESSION_COOKIE}=${encodeURIComponent(userId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800`;
}