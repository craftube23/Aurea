import {
  defaultSanitizedAuditLogger,
  emitSanitizedAuditLog,
  redactLogPayload,
  redactSensitiveString,
  validateCorsOrigin,
  verifyRequestAuth,
  type VerifyRequestAuthOptions,
  type WorkerAuthEnv,
} from './verifyRequestAuth';

export * from './verifyRequestAuth';

export interface WorkerExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

export interface AuthWorkerHandler {
  fetch(request: Request, env: WorkerAuthEnv, ctx?: WorkerExecutionContext): Promise<Response>;
}

interface LogoutAuditRequestBody {
  readonly scope?: 'global' | 'local';
  readonly reason?: string;
}

async function parseLogoutAuditBody(request: Request): Promise<{
  readonly scope: 'global' | 'local';
  readonly reason: string;
  readonly sanitizedBody: unknown;
}> {
  const rawText = await request.text();
  if (!rawText.trim()) {
    return {
      scope: 'global',
      reason: 'user_initiated_logout',
      sanitizedBody: {},
    };
  }

  try {
    const parsed = JSON.parse(rawText) as LogoutAuditRequestBody & Record<string, unknown>;
    const scope = parsed.scope === 'local' ? 'local' : 'global';
    const rawReason =
      typeof parsed.reason === 'string' && parsed.reason.trim()
        ? parsed.reason.trim().slice(0, 160)
        : 'user_initiated_logout';

    return {
      scope,
      reason: redactSensitiveString(rawReason),
      sanitizedBody: redactLogPayload(parsed),
    };
  } catch {
    return {
      scope: 'global',
      reason: 'malformed_logout_payload',
      sanitizedBody: { rawPreview: redactSensitiveString(rawText.slice(0, 160)) },
    };
  }
}

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  headers: Record<string, string>,
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...headers,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

export function createAuthWorker(defaultOptions: VerifyRequestAuthOptions = {}): AuthWorkerHandler {
  return {
    async fetch(
      request: Request,
      env: WorkerAuthEnv,
      _ctx?: WorkerExecutionContext,
    ): Promise<Response> {
      const url = new URL(request.url);
      const method = request.method.toUpperCase();
      const path = url.pathname;
      const auditLogger = defaultOptions.auditLogger ?? defaultSanitizedAuditLogger;

      // 1. Preflight CORS restrictivo: OPTIONS *
      if (method === 'OPTIONS') {
        const preflightCors = validateCorsOrigin(request, env.ALLOWED_ORIGINS, {
          requireOrigin: true,
        });

        if (!preflightCors.allowed) {
          emitSanitizedAuditLog(auditLogger, {
            event: 'auth_cors_preflight_blocked',
            level: 'warn',
            status: 403,
            errorCode: 'cors_origin_forbidden',
            method,
            path,
            detail: `Preflight OPTIONS bloqueado para origen: ${preflightCors.origin ?? 'ausente'}`,
            metadata: { origin: preflightCors.origin },
          });

          return (
            preflightCors.errorResponse ??
            jsonResponse(
              {
                error: 'Origen externo no autorizado por la política CORS de ÁUREA.',
                error_code: 'cors_origin_forbidden',
              },
              403,
              preflightCors.headers,
            )
          );
        }

        return new Response(null, {
          status: 204,
          headers: preflightCors.headers,
        });
      }

      // 2. GET /api/auth/me — Contexto verificado de miembro autorizado (user_1 | user_2)
      if (path === '/api/auth/me') {
        if (method !== 'GET') {
          const corsCheck = validateCorsOrigin(request, env.ALLOWED_ORIGINS);
          if (!corsCheck.allowed && corsCheck.errorResponse) {
            return corsCheck.errorResponse;
          }
          return jsonResponse(
            {
              error: 'Método HTTP no permitido para /api/auth/me.',
              error_code: 'method_not_allowed',
            },
            405,
            {
              ...corsCheck.headers,
              Allow: 'GET, OPTIONS',
            },
          );
        }

        const authResult = await verifyRequestAuth(request, env, defaultOptions);
        if (!authResult.ok) {
          return authResult.response;
        }

        const { userId, coupleId, memberSlot, assuranceLevel } = authResult.context;
        return jsonResponse(
          {
            userId,
            coupleId,
            memberSlot,
            assuranceLevel,
            timings: authResult.timings,
          },
          200,
          authResult.responseHeaders,
        );
      }

      // 3. POST /api/auth/logout-audit — Registro sanitizado de cierre/revocación con sesión validada
      if (path === '/api/auth/logout-audit') {
        if (method !== 'POST') {
          const corsCheck = validateCorsOrigin(request, env.ALLOWED_ORIGINS);
          if (!corsCheck.allowed && corsCheck.errorResponse) {
            return corsCheck.errorResponse;
          }
          return jsonResponse(
            {
              error: 'Método HTTP no permitido para /api/auth/logout-audit.',
              error_code: 'method_not_allowed',
            },
            405,
            {
              ...corsCheck.headers,
              Allow: 'POST, OPTIONS',
            },
          );
        }

        const authResult = await verifyRequestAuth(request, env, {
          ...defaultOptions,
          allowPendingMfa: true,
        });
        if (!authResult.ok) {
          return authResult.response;
        }

        const parsedBody = await parseLogoutAuditBody(request);
        const auditedAtIso = new Date().toISOString();

        emitSanitizedAuditLog(auditLogger, {
          event: 'auth_session_logout_revoked',
          level: 'info',
          status: 200,
          method,
          path,
          detail: `Cierre/revocación de sesión (${parsedBody.scope}) registrado para ${authResult.context.memberSlot}.`,
          metadata: {
            userId: authResult.context.userId,
            coupleId: authResult.context.coupleId,
            memberSlot: authResult.context.memberSlot,
            assuranceLevel: authResult.context.assuranceLevel,
            sessionId: authResult.context.sessionId,
            scope: parsedBody.scope,
            reason: parsedBody.reason,
            payload: parsedBody.sanitizedBody,
          },
          timestampIso: auditedAtIso,
        });

        return jsonResponse(
          {
            recorded: true,
            userId: authResult.context.userId,
            coupleId: authResult.context.coupleId,
            memberSlot: authResult.context.memberSlot,
            scope: parsedBody.scope,
            auditedAtIso,
          },
          200,
          authResult.responseHeaders,
        );
      }

      // 4. Rutas desconocidas (manteniendo CORS restrictivo y Cache-Control: private, no-store)
      const fallbackCors = validateCorsOrigin(request, env.ALLOWED_ORIGINS);
      if (!fallbackCors.allowed && fallbackCors.errorResponse) {
        return fallbackCors.errorResponse;
      }

      return jsonResponse(
        {
          error: 'Ruta no encontrada en el Worker de autenticación de ÁUREA.',
          error_code: 'route_not_found',
        },
        404,
        fallbackCors.headers,
      );
    },
  };
}

export default createAuthWorker();
