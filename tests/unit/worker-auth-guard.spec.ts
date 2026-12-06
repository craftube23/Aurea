import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createAuthWorker,
  SlidingWindowRateLimiter,
  verifyRequestAuth,
  type AssuranceLevel,
  type SanitizedAuditLogEntry,
  type WorkerAuthEnv,
} from '../../workers/auth';

const TEST_ENV: WorkerAuthEnv = {
  ALLOWED_ORIGINS: 'https://aurea.pages.dev, http://localhost:5173',
  ZERO_BUDGET_MODE: 'true',
  SUPABASE_URL: 'https://aurea-prod-unit.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_anon_test_key',
  SUPABASE_SERVICE_ROLE_KEY: 'sb_secret_super_private_service_role_key_do_not_leak_998877',
};

const COUPLE_ID = 'c0f8a920-4451-4e6b-9f12-771122334455';
const USER_1_ID = '11111111-2222-4333-8444-555555555551';
const USER_2_ID = '11111111-2222-4333-8444-555555555552';
const INTRUDER_USER_3_ID = '99999999-8888-4777-8666-555555555553';

function toBase64Url(input: string): string {
  return Buffer.from(input, 'utf-8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function buildSyntheticJwt(params: {
  readonly sub: string;
  readonly aal?: AssuranceLevel;
  readonly expSecondsFromNow?: number;
  readonly sessionId?: string;
}): string {
  const header = toBase64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const nowSeconds = Math.floor(Date.now() / 1_000);
  const payload = toBase64Url(
    JSON.stringify({
      sub: params.sub,
      aal: params.aal ?? 'aal1',
      exp: nowSeconds + (params.expSecondsFromNow ?? 3_600),
      iat: nowSeconds - 10,
      session_id: params.sessionId ?? 'sess-aurea-test-01',
      role: 'authenticated',
    }),
  );
  // Segmento de firma realista (>= 16 chars para activar también el patrón JWT del redactor)
  const signature = 'SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
  return `${header}.${payload}.${signature}`;
}

function parseServerTimingDurations(headerValue: string | null): Record<string, number> {
  if (!headerValue) {
    return {};
  }

  const metrics: Record<string, number> = {};
  for (const part of headerValue.split(',')) {
    const trimmed = part.trim();
    const match = /^([A-Za-z0-9_-]+);dur=([0-9.]+)$/.exec(trimmed);
    if (match && match[1] && match[2]) {
      metrics[match[1]] = Number.parseFloat(match[2]);
    }
  }
  return metrics;
}

describe('Cloudflare Workers Auth Guard — Fase 3 (Seguridad Backend y Aislamiento de 2 Miembros)', () => {
  it('1) acepta a user_1 y user_2 autorizados con Cache-Control: private, no-store y Server-Timing real medido', async () => {
    const auditLogs: SanitizedAuditLogEntry[] = [];

    const fetchMock: typeof fetch = async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

      if (url.endsWith('/auth/v1/user')) {
        const mergedHeaders = new Headers(
          init?.headers ?? (input instanceof Request ? input.headers : undefined),
        );
        const authHeader = mergedHeaders.get('Authorization');
        const token = authHeader?.replace(/^Bearer\s+/i, '') ?? '';
        const payloadPart = token.split('.')[1] ?? '';
        const decoded = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf-8')) as {
          sub: string;
        };
        const userId = decoded.sub;

        return new Response(
          JSON.stringify({
            id: userId,
            email: userId === USER_1_ID ? 'miembro1@aurea.priv' : 'miembro2@aurea.priv',
            factors: [],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/rest/v1/couple_members')) {
        const isUser1 = url.includes(encodeURIComponent(USER_1_ID));
        const isUser2 = url.includes(encodeURIComponent(USER_2_ID));
        if (isUser1 || isUser2) {
          return new Response(
            JSON.stringify([
              {
                user_id: isUser1 ? USER_1_ID : USER_2_ID,
                couple_id: COUPLE_ID,
                member_slot: isUser1 ? 'user_1' : 'user_2',
              },
            ]),
            { status: 200, headers: { 'Content-Type': 'application/json' } },
          );
        }
        return new Response(JSON.stringify([]), { status: 200 });
      }

      throw new Error(`Unexpected URL in fetchMock: ${url}`);
    };

    const worker = createAuthWorker({
      fetchImpl: fetchMock,
      rateLimiter: new SlidingWindowRateLimiter({ windowMs: 60_000, maxRequests: 20 }),
      auditLogger: (entry) => auditLogs.push(entry),
    });

    for (const [userId, expectedSlot] of [
      [USER_1_ID, 'user_1'],
      [USER_2_ID, 'user_2'],
    ] as const) {
      const token = buildSyntheticJwt({ sub: userId, aal: 'aal1' });
      const response = await worker.fetch(
        new Request('https://api.aurea.local/api/auth/me', {
          method: 'GET',
          headers: {
            Origin: 'https://aurea.pages.dev',
            Authorization: `Bearer ${token}`,
            'CF-Connecting-IP': '198.51.100.10',
          },
        }),
        TEST_ENV,
      );

      expect(response.status).toBe(200);
      expect(response.headers.get('Cache-Control')).toBe('private, no-store');
      expect(response.headers.get('Vary')).toBe('Origin');
      expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://aurea.pages.dev');

      const serverTiming = response.headers.get('Server-Timing');
      expect(serverTiming).toBeTruthy();
      const durations = parseServerTimingDurations(serverTiming);
      expect(durations.authVerify).toBeGreaterThanOrEqual(0);
      expect(durations.membershipCheck).toBeGreaterThanOrEqual(0);
      expect(durations.total).toBeGreaterThanOrEqual(0);
      expect(Number.isFinite(durations.total)).toBe(true);

      const body = (await response.json()) as {
        userId: string;
        coupleId: string;
        memberSlot: string;
        assuranceLevel: string;
        timings: { authVerifyMs: number; membershipCheckMs: number; totalDurationMs: number };
      };

      expect(body.userId).toBe(userId);
      expect(body.coupleId).toBe(COUPLE_ID);
      expect(body.memberSlot).toBe(expectedSlot);
      expect(body.assuranceLevel).toBe('aal1');
      expect(body.timings.totalDurationMs).toBeGreaterThanOrEqual(
        body.timings.authVerifyMs + body.timings.membershipCheckMs - 0.05,
      );
    }

    // Verifica también POST /api/auth/logout-audit con revocación sanitizada
    const user1Token = buildSyntheticJwt({ sub: USER_1_ID, aal: 'aal1' });
    const logoutResponse = await worker.fetch(
      new Request('https://api.aurea.local/api/auth/logout-audit', {
        method: 'POST',
        headers: {
          Origin: 'http://localhost:5173',
          Authorization: `Bearer ${user1Token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          scope: 'global',
          reason: 'Cierre manual desde miembro1@aurea.priv',
          access_token: user1Token,
        }),
      }),
      TEST_ENV,
    );

    expect(logoutResponse.status).toBe(200);
    expect(logoutResponse.headers.get('Cache-Control')).toBe('private, no-store');
    const logoutPayload = (await logoutResponse.json()) as {
      recorded: boolean;
      memberSlot: string;
      scope: string;
    };
    expect(logoutPayload.recorded).toBe(true);
    expect(logoutPayload.memberSlot).toBe('user_1');
    expect(logoutPayload.scope).toBe('global');

    const serializedLogs = JSON.stringify(auditLogs);
    expect(serializedLogs).not.toContain(user1Token);
    expect(serializedLogs).not.toContain('miembro1@aurea.priv');
  });

  it('2) rechaza con 403 not_authorized_couple_member a un 3er usuario autenticado ajeno a couple_members', async () => {
    const auditLogs: SanitizedAuditLogEntry[] = [];
    const intruderToken = buildSyntheticJwt({ sub: INTRUDER_USER_3_ID, aal: 'aal2' });

    const fetchMock: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

      if (url.endsWith('/auth/v1/user')) {
        return new Response(
          JSON.stringify({
            id: INTRUDER_USER_3_ID,
            email: 'intruso.externo@example.org',
            factors: [{ id: 'factor-1', factor_type: 'totp', status: 'verified' }],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/rest/v1/couple_members')) {
        // El 3er usuario NO existe en couple_members (invariante estricto de máximo 2 miembros)
        return new Response(JSON.stringify([]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }

      throw new Error(`Unexpected URL: ${url}`);
    };

    const worker = createAuthWorker({
      fetchImpl: fetchMock,
      rateLimiter: new SlidingWindowRateLimiter(),
      auditLogger: (entry) => auditLogs.push(entry),
    });

    const response = await worker.fetch(
      new Request('https://api.aurea.local/api/auth/me', {
        method: 'GET',
        headers: {
          Origin: 'https://aurea.pages.dev',
          Authorization: `Bearer ${intruderToken}`,
        },
      }),
      TEST_ENV,
    );

    expect(response.status).toBe(403);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.headers.get('Server-Timing')).toContain('membershipCheck;dur=');

    const body = (await response.json()) as { error_code: string; error: string };
    expect(body.error_code).toBe('not_authorized_couple_member');

    expect(auditLogs).toHaveLength(1);
    expect(auditLogs[0]?.errorCode).toBe('not_authorized_couple_member');
    const serializedAudit = JSON.stringify(auditLogs);
    expect(serializedAudit).not.toContain(intruderToken);
    expect(serializedAudit).not.toContain('intruso.externo@example.org');
    expect(serializedAudit).toContain('[REDACTED_EMAIL]');
    expect(serializedAudit).toContain('[REDACTED_TOKEN]');
  });

  it('3) rechaza con 401 ante ausencia de Bearer token, formato inválido, expiración o rechazo de Supabase', async () => {
    const auditLogs: SanitizedAuditLogEntry[] = [];
    let authEndpointCalls = 0;

    const fetchMock: typeof fetch = async () => {
      authEndpointCalls += 1;
      return new Response(JSON.stringify({ code: 401, message: 'Invalid JWT signature' }), {
        status: 401,
        headers: { 'Content-Type': 'application/json' },
      });
    };

    const worker = createAuthWorker({
      fetchImpl: fetchMock,
      rateLimiter: new SlidingWindowRateLimiter({ maxRequests: 50 }),
      auditLogger: (entry) => auditLogs.push(entry),
    });

    // Caso 3a: Sin cabecera Authorization
    const missingRes = await worker.fetch(
      new Request('https://api.aurea.local/api/auth/me', {
        method: 'GET',
        headers: { Origin: 'https://aurea.pages.dev' },
      }),
      TEST_ENV,
    );
    expect(missingRes.status).toBe(401);
    expect(((await missingRes.json()) as { error_code: string }).error_code).toBe(
      'missing_bearer_token',
    );

    // Caso 3b: Token expirado localmente (exp en el pasado, ahorra llamada de red)
    const expiredToken = buildSyntheticJwt({
      sub: USER_1_ID,
      expSecondsFromNow: -120,
    });
    const expiredRes = await worker.fetch(
      new Request('https://api.aurea.local/api/auth/me', {
        method: 'GET',
        headers: {
          Origin: 'https://aurea.pages.dev',
          Authorization: `Bearer ${expiredToken}`,
        },
      }),
      TEST_ENV,
    );
    expect(expiredRes.status).toBe(401);
    expect(((await expiredRes.json()) as { error_code: string }).error_code).toBe('token_expired');
    expect(authEndpointCalls).toBe(0);

    // Caso 3c: Token malformado
    const malformedRes = await worker.fetch(
      new Request('https://api.aurea.local/api/auth/me', {
        method: 'GET',
        headers: {
          Origin: 'https://aurea.pages.dev',
          Authorization: 'Bearer not-a-valid-jwt',
        },
      }),
      TEST_ENV,
    );
    expect(malformedRes.status).toBe(401);
    expect(((await malformedRes.json()) as { error_code: string }).error_code).toBe(
      'invalid_jwt_format',
    );

    // Caso 3d: Token bien formado pero firma/sesión rechazada por Supabase Auth (401)
    const revokedToken = buildSyntheticJwt({ sub: USER_1_ID, expSecondsFromNow: 600 });
    const rejectedRes = await worker.fetch(
      new Request('https://api.aurea.local/api/auth/me', {
        method: 'GET',
        headers: {
          Origin: 'https://aurea.pages.dev',
          Authorization: `Bearer ${revokedToken}`,
        },
      }),
      TEST_ENV,
    );
    expect(rejectedRes.status).toBe(401);
    expect(authEndpointCalls).toBe(1);
    expect(((await rejectedRes.json()) as { error_code: string }).error_code).toBe(
      'invalid_or_expired_token',
    );
  });

  it('4) rechaza con 403 mfa_aal2_required cuando el usuario tiene TOTP verificado pero la sesión sigue en aal1, y acepta en aal2', async () => {
    const fetchMock: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;

      if (url.endsWith('/auth/v1/user')) {
        return new Response(
          JSON.stringify({
            id: USER_1_ID,
            email: 'miembro1@aurea.priv',
            factors: [
              {
                id: 'totp-factor-verified-01',
                factor_type: 'totp',
                status: 'verified',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      if (url.includes('/rest/v1/couple_members')) {
        return new Response(
          JSON.stringify([
            {
              user_id: USER_1_ID,
              couple_id: COUPLE_ID,
              member_slot: 'user_1',
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }

      throw new Error(`Unexpected URL: ${url}`);
    };

    const worker = createAuthWorker({
      fetchImpl: fetchMock,
      rateLimiter: new SlidingWindowRateLimiter(),
    });

    // Intento en aal1 -> bloqueado con 403 mfa_aal2_required
    const aal1Token = buildSyntheticJwt({ sub: USER_1_ID, aal: 'aal1' });
    const blockedRes = await worker.fetch(
      new Request('https://api.aurea.local/api/auth/me', {
        method: 'GET',
        headers: {
          Origin: 'https://aurea.pages.dev',
          Authorization: `Bearer ${aal1Token}`,
        },
      }),
      TEST_ENV,
    );

    expect(blockedRes.status).toBe(403);
    expect(blockedRes.headers.get('Cache-Control')).toBe('private, no-store');
    expect(((await blockedRes.json()) as { error_code: string }).error_code).toBe(
      'mfa_aal2_required',
    );

    // Mismo usuario tras completar desafío TOTP (aal2) -> autorizado (200)
    const aal2Token = buildSyntheticJwt({ sub: USER_1_ID, aal: 'aal2' });
    const allowedRes = await worker.fetch(
      new Request('https://api.aurea.local/api/auth/me', {
        method: 'GET',
        headers: {
          Origin: 'https://aurea.pages.dev',
          Authorization: `Bearer ${aal2Token}`,
        },
      }),
      TEST_ENV,
    );

    expect(allowedRes.status).toBe(200);
    const allowedBody = (await allowedRes.json()) as {
      assuranceLevel: string;
      memberSlot: string;
    };
    expect(allowedBody.assuranceLevel).toBe('aal2');
    expect(allowedBody.memberSlot).toBe('user_1');
  });

  it('5) bloquea con 403 ante un Origin externo no autorizado en preflight OPTIONS y en rutas protegidas', async () => {
    let upstreamCalled = false;
    const worker = createAuthWorker({
      fetchImpl: async () => {
        upstreamCalled = true;
        return new Response('{}', { status: 200 });
      },
      rateLimiter: new SlidingWindowRateLimiter(),
    });

    // Preflight desde origen malicioso -> 403 sin Access-Control-Allow-Origin
    const evilPreflight = await worker.fetch(
      new Request('https://api.aurea.local/api/auth/me', {
        method: 'OPTIONS',
        headers: {
          Origin: 'https://evil-attacker.example.com',
          'Access-Control-Request-Method': 'GET',
        },
      }),
      TEST_ENV,
    );

    expect(evilPreflight.status).toBe(403);
    expect(evilPreflight.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(evilPreflight.headers.get('Vary')).toBe('Origin');
    expect(evilPreflight.headers.get('Cache-Control')).toBe('private, no-store');
    expect(((await evilPreflight.json()) as { error_code: string }).error_code).toBe(
      'cors_origin_forbidden',
    );

    // GET con token desde origen no autorizado -> bloqueado antes de llamar a Supabase
    const token = buildSyntheticJwt({ sub: USER_1_ID });
    const evilGet = await worker.fetch(
      new Request('https://api.aurea.local/api/auth/me', {
        method: 'GET',
        headers: {
          Origin: 'https://phishing-site.net',
          Authorization: `Bearer ${token}`,
        },
      }),
      TEST_ENV,
    );

    expect(evilGet.status).toBe(403);
    expect(evilGet.headers.get('Access-Control-Allow-Origin')).toBeNull();
    expect(upstreamCalled).toBe(false);

    // Preflight legítimo desde ALLOWED_ORIGINS -> 204 No Content con cabeceras explícitas
    const validPreflight = await worker.fetch(
      new Request('https://api.aurea.local/api/auth/me', {
        method: 'OPTIONS',
        headers: {
          Origin: 'http://localhost:5173',
          'Access-Control-Request-Method': 'GET',
        },
      }),
      TEST_ENV,
    );

    expect(validPreflight.status).toBe(204);
    expect(validPreflight.headers.get('Access-Control-Allow-Origin')).toBe('http://localhost:5173');
    expect(validPreflight.headers.get('Vary')).toBe('Origin');
    expect(validPreflight.headers.get('Cache-Control')).toBe('private, no-store');
  });

  it('6) aplica Rate Limiting en ventana deslizante devolviendo 429 + Retry-After y se recupera al avanzar la ventana', async () => {
    let simulatedNowMs = 1_760_000_000_000;
    const limiter = new SlidingWindowRateLimiter({
      windowMs: 10_000,
      maxRequests: 2,
      nowMs: () => simulatedNowMs,
    });

    const token = buildSyntheticJwt({ sub: USER_1_ID });
    const fetchMock: typeof fetch = async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.endsWith('/auth/v1/user')) {
        return new Response(JSON.stringify({ id: USER_1_ID, factors: [] }), { status: 200 });
      }
      return new Response(
        JSON.stringify([{ user_id: USER_1_ID, couple_id: COUPLE_ID, member_slot: 'user_1' }]),
        { status: 200 },
      );
    };

    const makeReq = () =>
      new Request('https://api.aurea.local/api/auth/me', {
        method: 'GET',
        headers: {
          Origin: 'https://aurea.pages.dev',
          Authorization: `Bearer ${token}`,
          'CF-Connecting-IP': '203.0.113.77',
        },
      });

    const first = await verifyRequestAuth(makeReq(), TEST_ENV, {
      fetchImpl: fetchMock,
      rateLimiter: limiter,
      nowMs: () => simulatedNowMs,
    });
    expect(first.ok).toBe(true);

    simulatedNowMs += 2_000;
    const second = await verifyRequestAuth(makeReq(), TEST_ENV, {
      fetchImpl: fetchMock,
      rateLimiter: limiter,
      nowMs: () => simulatedNowMs,
    });
    expect(second.ok).toBe(true);

    // 3ra petición dentro de la misma ventana de 10s -> 429 Too Many Requests
    simulatedNowMs += 1_000;
    const third = await verifyRequestAuth(makeReq(), TEST_ENV, {
      fetchImpl: fetchMock,
      rateLimiter: limiter,
      nowMs: () => simulatedNowMs,
    });
    expect(third.ok).toBe(false);
    if (!third.ok) {
      expect(third.status).toBe(429);
      expect(third.errorCode).toBe('rate_limit_exceeded');
      const retryAfter = Number(third.response.headers.get('Retry-After'));
      expect(retryAfter).toBe(7);
      expect(third.response.headers.get('Cache-Control')).toBe('private, no-store');
    }

    // Al avanzar más allá de la expiración del primer evento (+8s), la ventana deslizante libera cupo
    simulatedNowMs += 8_000;
    const fourth = await verifyRequestAuth(makeReq(), TEST_ENV, {
      fetchImpl: fetchMock,
      rateLimiter: limiter,
      nowMs: () => simulatedNowMs,
    });
    expect(fourth.ok).toBe(true);
  });

  it('7) detecta Supabase project_paused devolviendo 503 honesto y redacta 100% de tokens, correos y claves en logs', async () => {
    const auditLogs: SanitizedAuditLogEntry[] = [];
    const sensitiveJwt = buildSyntheticJwt({
      sub: USER_2_ID,
      aal: 'aal2',
      sessionId: 'sess-paused-check',
    });

    const pausedFetchMock: typeof fetch = async () => {
      return new Response(
        JSON.stringify({
          code: 'project_paused',
          message:
            'Project is paused due to inactivity on Free Tier. Restore project from dashboard.',
        }),
        {
          status: 540,
          headers: { 'Content-Type': 'application/json' },
        },
      );
    };

    const worker = createAuthWorker({
      fetchImpl: pausedFetchMock,
      rateLimiter: new SlidingWindowRateLimiter(),
      auditLogger: (entry) => auditLogs.push(entry),
    });

    const response = await worker.fetch(
      new Request('https://api.aurea.local/api/auth/me', {
        method: 'GET',
        headers: {
          Origin: 'https://aurea.pages.dev',
          Authorization: `Bearer ${sensitiveJwt}`,
        },
      }),
      TEST_ENV,
    );

    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(response.headers.get('Server-Timing')).toContain('authVerify;dur=');

    const payload = (await response.json()) as {
      error_code: string;
      health_status: string;
      requires_dashboard_resume: boolean;
      error: string;
    };
    expect(payload.error_code).toBe('project_paused');
    expect(payload.health_status).toBe('project_paused');
    expect(payload.requires_dashboard_resume).toBe(true);
    expect(payload.error.toLowerCase()).toContain('pausa');

    // También verifica 503 durante la consulta a couple_members asegurando que service_role_key jamás se filtre
    const memberPausedWorker = createAuthWorker({
      fetchImpl: async (input) => {
        const url =
          typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        if (url.endsWith('/auth/v1/user')) {
          return new Response(
            JSON.stringify({ id: USER_2_ID, email: 'secreto2@aurea.priv', factors: [] }),
            { status: 200 },
          );
        }
        return new Response(
          JSON.stringify({ code: 'PGRST002', message: 'Database is paused due to inactivity' }),
          { status: 503 },
        );
      },
      rateLimiter: new SlidingWindowRateLimiter(),
      auditLogger: (entry) => auditLogs.push(entry),
    });

    const memberPausedRes = await memberPausedWorker.fetch(
      new Request('https://api.aurea.local/api/auth/me', {
        method: 'GET',
        headers: {
          Origin: 'https://aurea.pages.dev',
          Authorization: `Bearer ${sensitiveJwt}`,
        },
      }),
      TEST_ENV,
    );
    expect(memberPausedRes.status).toBe(503);

    const fullLogDump = JSON.stringify(auditLogs);
    expect(fullLogDump).not.toContain(sensitiveJwt);
    expect(fullLogDump).not.toContain(TEST_ENV.SUPABASE_SERVICE_ROLE_KEY);
    expect(fullLogDump).not.toContain('secreto2@aurea.priv');
    expect(fullLogDump).toContain('[REDACTED_TOKEN]');
    expect(fullLogDump).toContain('[REDACTED_SECRET]');
  });

  it('verifica que workers/wrangler.toml mantiene guardarraíles $0 sin bindings R2, sin crons de keepalive y sin secretos en claro', () => {
    const wranglerPath = resolve(__dirname, '../../workers/wrangler.toml');
    const content = readFileSync(wranglerPath, 'utf-8');

    expect(content).toContain('compatibility_date = "2026-04-01"');
    expect(content).toContain('ZERO_BUDGET_MODE = "true"');
    expect(content).toContain('ALLOWED_ORIGINS =');
    expect(content).toContain('wrangler secret put SUPABASE_SERVICE_ROLE_KEY');
    expect(content).toContain('wrangler secret put WORKER_TOKEN_ENCRYPTION_KEY');
    expect(content).toContain('wrangler secret put TICKET_HMAC_SECRET');

    // Guardarraíles estrictos $0: sin bindings R2 ni crons activos fuera de comentarios
    const activeLines = content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith('#'));

    const activeConfig = activeLines.join('\n');
    expect(activeConfig).not.toContain('[[r2_buckets]]');
    expect(activeConfig).not.toContain('[triggers]');
    expect(activeConfig).not.toContain('crons');
    expect(activeConfig).not.toContain('SUPABASE_SERVICE_ROLE_KEY');
    expect(activeConfig).not.toContain('WORKER_TOKEN_ENCRYPTION_KEY');
    expect(activeConfig).not.toContain('TICKET_HMAC_SECRET');
  });
});
