import { championshipSessions } from '../../championships/server/sessions.ts';

interface Env {
  DB?: Parameters<typeof championshipSessions>[0];
  CHAMPIONSHIP_ORIGIN?: string;
  CHAMPIONSHIP_AUTH_SECRET?: string;
  CHAMPIONSHIP_SMTP_USER?: string;
  CHAMPIONSHIP_SMTP_PASSWORD?: string;
}

export async function onRequestGet({ request, env }: { request: Request; env: Env }) {
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!env.DB) return Response.json({ role: null }, { status: 503, headers });
  try {
    const actor = await championshipSessions(env.DB).read(request);
    const url = new URL(request.url);
    const login = url.protocol === 'https:' && url.origin === env.CHAMPIONSHIP_ORIGIN &&
      (env.CHAMPIONSHIP_AUTH_SECRET?.length ?? 0) >= 32;
    return Response.json({
      role: actor?.role ?? null,
      linked: Boolean(actor?.playerId),
      login,
      emailLogin: login && Boolean(env.CHAMPIONSHIP_SMTP_USER && env.CHAMPIONSHIP_SMTP_PASSWORD),
    }, { headers });
  } catch {
    return Response.json({ role: null }, { status: 503, headers });
  }
}
