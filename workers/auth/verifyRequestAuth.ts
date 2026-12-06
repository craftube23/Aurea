import { evaluateDatabaseHealth, type SupabaseHealthStatus } from '@/services/database/health';
import { redactLogPayload, redactSensitiveText } from '@/services/security/redactor';
import type { CoupleMemberSlot } from '@/types/auth';

export const redactSensitiveString = redactSensitiveText;
export { redactLogPayload };

export type AssuranceLevel = 'aal1' | 'aal2';

export type AuthGuardErrorCode =
  | 'cors_origin_forbidden'
  | 'rate_limit_exceeded'
  | 'missing_bearer_token'
  | 'invalid_jwt_format'
  | 'token_expired'
  | 'invalid_or_expired_token'
  | 'mfa_aal2_required'
  | 'not_authorized_couple_member'
  | 'project_paused'
  | 'service_unavailable'
  | 'worker_misconfigured';

export interface WorkerAuthEnv {
  readonly ALLOWED_ORIGINS?: string;
  readonly ZERO_BUDGET_MODE?: string;
  readonly SUPABASE_URL: string;
  readonly SUPABASE_ANON_KEY?: string;
  readonly SUPABASE_SERVICE_ROLE_KEY: string;
  readonly WORKER_TOKEN_ENCRYPTION_KEY?: string;
  readonly TICKET_HMAC_SECRET?: string;
}

export interface AuthGuardTimings {
  readonly authVerifyMs: number;
  readonly membershipCheckMs: number;
  readonly totalDurationMs: number;
}

export interface VerifiedAuthContext {
  readonly userId: string;
  readonly coupleId: string;
  readonly memberSlot: CoupleMemberSlot;
  readonly assuranceLevel: AssuranceLevel;
  readonly sessionId: string | null;
}

export interface SanitizedAuditLogEntry {
  readonly event: string;
  readonly level: 'info' | 'warn' | 'error';
  readonly status: number;
  readonly errorCode?: AuthGuardErrorCode;
  readonly method: string;
  readonly path: string;
  readonly detail: string;
  readonly metadata: Record<string, unknown>;
  readonly timestampIso: string;
}

export type AuditLoggerFn = (entry: SanitizedAuditLogEntry) => void;

export interface CorsValidationOptions {
  readonly requireOrigin?: boolean;
}

export interface CorsValidationResult {
  readonly allowed: boolean;
  readonly origin: string | null;
  readonly headers: Record<string, string>;
  readonly errorResponse?: Response;
}

export interface RateLimitConsumeResult {
  readonly allowed: boolean;
  readonly limit: number;
  readonly remaining: number;
  readonly retryAfterSeconds: number;
  readonly resetAtMs: number;
}

export interface SlidingWindowRateLimiterOptions {
  readonly windowMs?: number;
  readonly maxRequests?: number;
  readonly maxTrackedKeys?: number;
  readonly nowMs?: () => number;
}

/**
 * Limitador de tasa en ventana deslizante en memoria del isolate para proteger endpoints
 * de autenticación y mediación sin requerir servicios externos de pago.
 */
export class SlidingWindowRateLimiter {
  private readonly windowMs: number;
  private readonly maxRequests: number;
  private readonly maxTrackedKeys: number;
  private readonly nowMs: () => number;
  private readonly buckets = new Map<string, number[]>();

  constructor(options: SlidingWindowRateLimiterOptions = {}) {
    this.windowMs = Math.max(1_000, options.windowMs ?? 60_000);
    this.maxRequests = Math.max(1, options.maxRequests ?? 30);
    this.maxTrackedKeys = Math.max(16, options.maxTrackedKeys ?? 2_048);
    this.nowMs = options.nowMs ?? (() => Date.now());
  }

  consume(subjectKey: string, nowOverrideMs?: number): RateLimitConsumeResult {
    const now = nowOverrideMs ?? this.nowMs();
    const cutoff = now - this.windowMs;
    const normalizedKey = subjectKey.trim() || 'anonymous-client';

    const existing = this.buckets.get(normalizedKey) ?? [];
    const activeTimestamps = existing.filter((timestamp) => timestamp > cutoff);

    if (activeTimestamps.length >= this.maxRequests) {
      this.buckets.set(normalizedKey, activeTimestamps);
      const oldestTimestamp = activeTimestamps[0] ?? now;
      const resetAtMs = oldestTimestamp + this.windowMs;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - now) / 1_000));

      return {
        allowed: false,
        limit: this.maxRequests,
        remaining: 0,
        retryAfterSeconds,
        resetAtMs,
      };
    }

    activeTimestamps.push(now);
    this.buckets.set(normalizedKey, activeTimestamps);
    this.pruneIfNeeded(cutoff);

    return {
      allowed: true,
      limit: this.maxRequests,
      remaining: Math.max(0, this.maxRequests - activeTimestamps.length),
      retryAfterSeconds: 0,
      resetAtMs: (activeTimestamps[0] ?? now) + this.windowMs,
    };
  }

  reset(): void {
    this.buckets.clear();
  }

  private pruneIfNeeded(cutoff: number): void {
    if (this.buckets.size <= this.maxTrackedKeys) {
      return;
    }

    for (const [key, timestamps] of this.buckets.entries()) {
      const filtered = timestamps.filter((timestamp) => timestamp > cutoff);
      if (filtered.length === 0) {
        this.buckets.delete(key);
      } else {
        this.buckets.set(key, filtered);
      }
    }

    while (this.buckets.size > this.maxTrackedKeys) {
      const oldestKey = this.buckets.keys().next().value;
      if (oldestKey === undefined) {
        break;
      }
      this.buckets.delete(oldestKey);
    }
  }
}

const defaultRateLimiter = new SlidingWindowRateLimiter({
  windowMs: 60_000,
  maxRequests: 30,
});

export interface VerifyRequestAuthOptions {
  readonly fetchImpl?: typeof fetch;
  readonly rateLimiter?: SlidingWindowRateLimiter;
  readonly auditLogger?: AuditLoggerFn;
  readonly nowMs?: () => number;
  readonly perfNow?: () => number;
  readonly allowPendingMfa?: boolean;
}

export type VerifyRequestAuthResult =
  | {
      readonly ok: true;
      readonly context: VerifiedAuthContext;
      readonly timings: AuthGuardTimings;
      readonly serverTimingHeader: string;
      readonly responseHeaders: Record<string, string>;
    }
  | {
      readonly ok: false;
      readonly status: number;
      readonly errorCode: AuthGuardErrorCode;
      readonly timings: AuthGuardTimings;
      readonly serverTimingHeader: string;
      readonly response: Response;
    };

interface DecodedJwtClaims {
  readonly sub: string | null;
  readonly aal: AssuranceLevel;
  readonly exp: number;
  readonly sessionId: string | null;
}

interface SupabaseAuthFactor {
  readonly id?: string;
  readonly factor_type?: string;
  readonly status?: string;
}

interface SupabaseAuthUserPayload {
  readonly id?: string;
  readonly email?: string;
  readonly factors?: readonly SupabaseAuthFactor[];
}

interface CoupleMemberRow {
  readonly user_id?: string;
  readonly couple_id?: string;
  readonly member_slot?: string;
}

export function buildPrivateSecurityHeaders(): Record<string, string> {
  return {
    'Cache-Control': 'private, no-store',
    Pragma: 'no-cache',
    Vary: 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'DENY',
  };
}

export function formatServerTimingHeader(timings: AuthGuardTimings): string {
  return [
    `authVerify;dur=${timings.authVerifyMs.toFixed(3)}`,
    `membershipCheck;dur=${timings.membershipCheckMs.toFixed(3)}`,
    `total;dur=${timings.totalDurationMs.toFixed(3)}`,
  ].join(', ');
}

function parseAllowedOrigins(allowedOriginsRaw?: string | null): Set<string> {
  const origins = new Set<string>();
  if (!allowedOriginsRaw) {
    return origins;
  }

  for (const rawEntry of allowedOriginsRaw.split(',')) {
    const trimmed = rawEntry.trim();
    if (!trimmed || trimmed === '*') {
      continue;
    }

    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        origins.add(parsed.origin);
      }
    } catch {
      // Ignorar entradas malformadas manteniendo política cerrada por defecto.
    }
  }

  return origins;
}

/**
 * Valida estrictamente la cabecera `Origin` frente a la lista blanca explícita `ALLOWED_ORIGINS`.
 * Nunca emite comodines `*` y adjunta siempre `Vary: Origin` y `Cache-Control: private, no-store`.
 */
export function validateCorsOrigin(
  request: Request,
  allowedOriginsRaw?: string | null,
  options: CorsValidationOptions = {},
): CorsValidationResult {
  const headers = buildPrivateSecurityHeaders();
  const originHeader = request.headers.get('Origin');

  if (!originHeader) {
    if (options.requireOrigin) {
      const errorResponse = new Response(
        JSON.stringify({
          error: 'Cabecera Origin requerida para preflight CORS en ÁUREA.',
          error_code: 'cors_origin_forbidden',
        }),
        {
          status: 403,
          headers: {
            ...headers,
            'Content-Type': 'application/json; charset=utf-8',
          },
        },
      );

      return {
        allowed: false,
        origin: null,
        headers,
        errorResponse,
      };
    }

    return {
      allowed: true,
      origin: null,
      headers,
    };
  }

  let normalizedOrigin: string | null = null;
  try {
    const parsedOrigin = new URL(originHeader);
    if (parsedOrigin.protocol === 'http:' || parsedOrigin.protocol === 'https:') {
      normalizedOrigin = parsedOrigin.origin;
    }
  } catch {
    normalizedOrigin = null;
  }

  const allowedOrigins = parseAllowedOrigins(allowedOriginsRaw);
  if (!normalizedOrigin || !allowedOrigins.has(normalizedOrigin)) {
    const errorResponse = new Response(
      JSON.stringify({
        error: 'Origen externo no autorizado por la política CORS de ÁUREA.',
        error_code: 'cors_origin_forbidden',
      }),
      {
        status: 403,
        headers: {
          ...headers,
          'Content-Type': 'application/json; charset=utf-8',
        },
      },
    );

    return {
      allowed: false,
      origin: originHeader,
      headers,
      errorResponse,
    };
  }

  const corsHeaders: Record<string, string> = {
    ...headers,
    'Access-Control-Allow-Origin': normalizedOrigin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Client-Info',
    'Access-Control-Expose-Headers': 'Server-Timing, Retry-After',
    'Access-Control-Max-Age': '600',
  };

  return {
    allowed: true,
    origin: normalizedOrigin,
    headers: corsHeaders,
  };
}

export function defaultSanitizedAuditLogger(entry: SanitizedAuditLogEntry): void {
  const safePayload = redactLogPayload(entry);
  const serialized = JSON.stringify(safePayload);
  if (entry.level === 'error') {
    console.error(serialized);
  } else if (entry.level === 'warn') {
    console.warn(serialized);
  } else {
    console.info(serialized);
  }
}

export function emitSanitizedAuditLog(
  auditLogger: AuditLoggerFn,
  rawEntry: Omit<SanitizedAuditLogEntry, 'detail' | 'metadata' | 'timestampIso'> & {
    readonly detail: string;
    readonly metadata?: Record<string, unknown>;
    readonly timestampIso?: string;
  },
): void {
  const sanitizedDetail = redactSensitiveString(rawEntry.detail);
  const sanitizedMetadata = redactLogPayload(rawEntry.metadata ?? {}) as Record<string, unknown>;

  auditLogger({
    event: rawEntry.event,
    level: rawEntry.level,
    status: rawEntry.status,
    errorCode: rawEntry.errorCode,
    method: rawEntry.method,
    path: redactSensitiveString(rawEntry.path),
    detail: sanitizedDetail,
    metadata: sanitizedMetadata,
    timestampIso: rawEntry.timestampIso ?? new Date().toISOString(),
  });
}

function resolveClientRateLimitKey(request: Request): string {
  const cfIp = request.headers.get('CF-Connecting-IP')?.trim();
  if (cfIp) {
    return `ip:${cfIp}`;
  }

  const forwardedFor = request.headers.get('X-Forwarded-For');
  if (forwardedFor) {
    const firstIp = forwardedFor.split(',')[0]?.trim();
    if (firstIp) {
      return `ip:${firstIp}`;
    }
  }

  return 'ip:local-client';
}

function extractBearerToken(authorizationHeader: string | null): string | null {
  if (!authorizationHeader) {
    return null;
  }

  const trimmed = authorizationHeader.trim();
  const match = /^Bearer\s+(\S+)$/i.exec(trimmed);
  if (!match || !match[1]) {
    return null;
  }

  return match[1];
}

function decodeBase64UrlUtf8(segment: string): string | null {
  if (!segment || !/^[A-Za-z0-9_-]+$/.test(segment)) {
    return null;
  }

  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const paddingNeeded = (4 - (normalized.length % 4)) % 4;
  const padded = normalized + '='.repeat(paddingNeeded);

  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
}

function decodeJwtClaimsSafely(
  token: string,
  nowMs: number,
):
  | { readonly ok: true; readonly claims: DecodedJwtClaims }
  | { readonly ok: false; readonly errorCode: 'invalid_jwt_format' | 'token_expired' } {
  const segments = token.split('.');
  if (segments.length !== 3) {
    return { ok: false, errorCode: 'invalid_jwt_format' };
  }

  const [rawHeader, rawPayload, rawSignature] = segments;
  if (!rawHeader || !rawPayload || !rawSignature) {
    return { ok: false, errorCode: 'invalid_jwt_format' };
  }

  const headerJson = decodeBase64UrlUtf8(rawHeader);
  const payloadJson = decodeBase64UrlUtf8(rawPayload);
  if (!headerJson || !payloadJson) {
    return { ok: false, errorCode: 'invalid_jwt_format' };
  }

  try {
    const parsedHeader = JSON.parse(headerJson) as unknown;
    const parsedPayload = JSON.parse(payloadJson) as unknown;

    if (
      typeof parsedHeader !== 'object' ||
      parsedHeader === null ||
      Array.isArray(parsedHeader) ||
      typeof parsedPayload !== 'object' ||
      parsedPayload === null ||
      Array.isArray(parsedPayload)
    ) {
      return { ok: false, errorCode: 'invalid_jwt_format' };
    }

    const payloadRecord = parsedPayload as Record<string, unknown>;
    const exp = payloadRecord.exp;
    if (typeof exp !== 'number' || !Number.isFinite(exp)) {
      return { ok: false, errorCode: 'invalid_jwt_format' };
    }

    if (exp * 1_000 <= nowMs) {
      return { ok: false, errorCode: 'token_expired' };
    }

    const aal: AssuranceLevel = payloadRecord.aal === 'aal2' ? 'aal2' : 'aal1';
    const sub =
      typeof payloadRecord.sub === 'string' && payloadRecord.sub ? payloadRecord.sub : null;
    const sessionId =
      typeof payloadRecord.session_id === 'string' && payloadRecord.session_id
        ? payloadRecord.session_id
        : null;

    return {
      ok: true,
      claims: {
        sub,
        aal,
        exp,
        sessionId,
      },
    };
  } catch {
    return { ok: false, errorCode: 'invalid_jwt_format' };
  }
}

function normalizeSupabaseBaseUrl(rawUrl: string | undefined): string | null {
  const trimmed = rawUrl?.trim() ?? '';
  if (!trimmed || trimmed.includes('your-project-ref.supabase.co')) {
    return null;
  }

  try {
    const parsed = new URL(trimmed);
    if (
      parsed.protocol === 'https:' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1'
    ) {
      return parsed.origin;
    }
    return null;
  } catch {
    return null;
  }
}

async function extractUpstreamErrorSignals(response: Response): Promise<{
  readonly code: string | null;
  readonly message: string | null;
}> {
  try {
    const text = await response.clone().text();
    if (!text) {
      return { code: null, message: response.statusText || null };
    }

    try {
      const parsed = JSON.parse(text) as Record<string, unknown>;
      const code =
        typeof parsed.code === 'string'
          ? parsed.code
          : typeof parsed.error_code === 'string'
            ? parsed.error_code
            : typeof parsed.error === 'string'
              ? parsed.error
              : null;
      const message =
        typeof parsed.message === 'string'
          ? parsed.message
          : typeof parsed.msg === 'string'
            ? parsed.msg
            : typeof parsed.error_description === 'string'
              ? parsed.error_description
              : text.slice(0, 240);
      return { code, message };
    } catch {
      return { code: null, message: text.slice(0, 240) };
    }
  } catch {
    return { code: null, message: response.statusText || null };
  }
}

function buildJsonFailure(params: {
  readonly status: number;
  readonly errorCode: AuthGuardErrorCode;
  readonly message: string;
  readonly baseHeaders: Record<string, string>;
  readonly timings: AuthGuardTimings;
  readonly extraHeaders?: Record<string, string>;
  readonly extraBody?: Record<string, unknown>;
}): VerifyRequestAuthResult {
  const serverTimingHeader = formatServerTimingHeader(params.timings);
  const response = new Response(
    JSON.stringify({
      error: params.message,
      error_code: params.errorCode,
      ...params.extraBody,
    }),
    {
      status: params.status,
      headers: {
        ...params.baseHeaders,
        ...params.extraHeaders,
        'Content-Type': 'application/json; charset=utf-8',
        'Server-Timing': serverTimingHeader,
      },
    },
  );

  return {
    ok: false,
    status: params.status,
    errorCode: params.errorCode,
    timings: params.timings,
    serverTimingHeader,
    response,
  };
}

function buildPausedOrUnavailableFailure(params: {
  readonly healthStatus: Extract<SupabaseHealthStatus, 'project_paused' | 'service_unavailable'>;
  readonly summary: string;
  readonly requiresDashboardResume: boolean;
  readonly retryable: boolean;
  readonly baseHeaders: Record<string, string>;
  readonly timings: AuthGuardTimings;
}): VerifyRequestAuthResult {
  const errorCode: AuthGuardErrorCode =
    params.healthStatus === 'project_paused' ? 'project_paused' : 'service_unavailable';

  return buildJsonFailure({
    status: 503,
    errorCode,
    message: params.summary,
    baseHeaders: params.baseHeaders,
    timings: params.timings,
    extraBody: {
      health_status: params.healthStatus,
      requires_dashboard_resume: params.requiresDashboardResume,
      retryable: params.retryable,
    },
  });
}

/**
 * Guardia real de autorización en servidor (Cloudflare Workers) para ÁUREA:
 * 1. Valida política CORS restrictiva sobre `ALLOWED_ORIGINS`.
 * 2. Aplica limitación de tasa en ventana deslizante (`429` + `Retry-After`).
 * 3. Extrae y verifica Bearer JWT contra Supabase Auth (`/auth/v1/user`) + claims `exp`/`aal`.
 * 4. Exige `aal2` (`403 mfa_aal2_required`) si la cuenta tiene factores TOTP verificados.
 * 5. Comprueba en backend pertenencia a `couple_members` (`user_1` o `user_2`), rechazando a
 *    cualquier tercer usuario autenticado con `403 not_authorized_couple_member`.
 * 6. Detecta `project_paused` / `503` de Supabase devolviendo `503` con diagnóstico honesto.
 * 7. Mide `authVerifyMs`, `membershipCheckMs` y `totalDurationMs` reales con `performance.now()`.
 */
export async function verifyRequestAuth(
  request: Request,
  env: WorkerAuthEnv,
  options: VerifyRequestAuthOptions = {},
): Promise<VerifyRequestAuthResult> {
  const perfNow = options.perfNow ?? (() => performance.now());
  const nowMs = options.nowMs ?? (() => Date.now());
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  const rateLimiter = options.rateLimiter ?? defaultRateLimiter;
  const auditLogger = options.auditLogger ?? defaultSanitizedAuditLogger;

  const requestStartPerf = perfNow();
  let authVerifyMs = 0;
  let membershipCheckMs = 0;

  const computeTimings = (): AuthGuardTimings => ({
    authVerifyMs,
    membershipCheckMs,
    totalDurationMs: Math.max(0, perfNow() - requestStartPerf),
  });

  const requestUrl = new URL(request.url);
  const method = request.method.toUpperCase();
  const path = requestUrl.pathname;

  // 1. Validación CORS estricta
  const corsCheck = validateCorsOrigin(request, env.ALLOWED_ORIGINS);
  if (!corsCheck.allowed) {
    const timings = computeTimings();
    emitSanitizedAuditLog(auditLogger, {
      event: 'auth_cors_origin_blocked',
      level: 'warn',
      status: 403,
      errorCode: 'cors_origin_forbidden',
      method,
      path,
      detail: `Bloqueo CORS para origen no autorizado: ${corsCheck.origin ?? 'sin-origin'}`,
      metadata: { origin: corsCheck.origin },
    });

    return buildJsonFailure({
      status: 403,
      errorCode: 'cors_origin_forbidden',
      message: 'Origen externo no autorizado por la política CORS de ÁUREA.',
      baseHeaders: corsCheck.headers,
      timings,
    });
  }

  // 2. Limitador de tasa en ventana deslizante
  const rateLimitKey = resolveClientRateLimitKey(request);
  const rateLimitDecision = rateLimiter.consume(rateLimitKey, nowMs());
  if (!rateLimitDecision.allowed) {
    const timings = computeTimings();
    emitSanitizedAuditLog(auditLogger, {
      event: 'auth_rate_limit_exceeded',
      level: 'warn',
      status: 429,
      errorCode: 'rate_limit_exceeded',
      method,
      path,
      detail: `Límite de tasa excedido para ${rateLimitKey}`,
      metadata: {
        retryAfterSeconds: rateLimitDecision.retryAfterSeconds,
        limit: rateLimitDecision.limit,
      },
    });

    return buildJsonFailure({
      status: 429,
      errorCode: 'rate_limit_exceeded',
      message: 'Demasiadas solicitudes en un intervalo corto. Intenta nuevamente en unos segundos.',
      baseHeaders: corsCheck.headers,
      timings,
      extraHeaders: {
        'Retry-After': String(rateLimitDecision.retryAfterSeconds),
      },
      extraBody: {
        retry_after_seconds: rateLimitDecision.retryAfterSeconds,
      },
    });
  }

  // 3. Extracción y decodificación segura inicial del Bearer JWT
  const rawAuthHeader = request.headers.get('Authorization');
  const bearerToken = extractBearerToken(rawAuthHeader);
  if (!bearerToken) {
    const timings = computeTimings();
    emitSanitizedAuditLog(auditLogger, {
      event: 'auth_missing_bearer_token',
      level: 'warn',
      status: 401,
      errorCode: 'missing_bearer_token',
      method,
      path,
      detail: `Solicitud rechazada por ausencia o formato inválido de cabecera Authorization: ${rawAuthHeader ?? 'ausente'}`,
    });

    return buildJsonFailure({
      status: 401,
      errorCode: 'missing_bearer_token',
      message: 'Autenticación requerida mediante cabecera Bearer token.',
      baseHeaders: corsCheck.headers,
      timings,
    });
  }

  const decodedJwt = decodeJwtClaimsSafely(bearerToken, nowMs());
  if (!decodedJwt.ok) {
    const timings = computeTimings();
    emitSanitizedAuditLog(auditLogger, {
      event: 'auth_jwt_rejected_locally',
      level: 'warn',
      status: 401,
      errorCode: decodedJwt.errorCode,
      method,
      path,
      detail: `Token Bearer inválido o expirado (${decodedJwt.errorCode}) en Authorization: Bearer ${bearerToken}`,
    });

    return buildJsonFailure({
      status: 401,
      errorCode: decodedJwt.errorCode,
      message:
        decodedJwt.errorCode === 'token_expired'
          ? 'La sesión ha expirado. Inicia sesión nuevamente.'
          : 'El formato del token de sesión no es válido.',
      baseHeaders: corsCheck.headers,
      timings,
    });
  }

  const supabaseBaseUrl = normalizeSupabaseBaseUrl(env.SUPABASE_URL);
  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? '';
  if (!supabaseBaseUrl || !serviceRoleKey) {
    const timings = computeTimings();
    emitSanitizedAuditLog(auditLogger, {
      event: 'auth_worker_misconfigured',
      level: 'error',
      status: 503,
      errorCode: 'worker_misconfigured',
      method,
      path,
      detail: 'Variables de servidor SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY no configuradas.',
    });

    return buildJsonFailure({
      status: 503,
      errorCode: 'worker_misconfigured',
      message: 'El servicio de verificación de identidad no está configurado en el servidor.',
      baseHeaders: corsCheck.headers,
      timings,
    });
  }

  // 4. Verificación real contra Supabase Auth (/auth/v1/user) midiendo authVerifyMs
  const authStartPerf = perfNow();
  let authResponse: Response;
  try {
    authResponse = await fetchImpl(`${supabaseBaseUrl}/auth/v1/user`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${bearerToken}`,
        apikey: env.SUPABASE_ANON_KEY?.trim() || serviceRoleKey,
        Accept: 'application/json',
      },
    });
    authVerifyMs = Math.max(0, perfNow() - authStartPerf);
  } catch (networkError) {
    authVerifyMs = Math.max(0, perfNow() - authStartPerf);
    const errMessage = networkError instanceof Error ? networkError.message : String(networkError);
    const health = evaluateDatabaseHealth({
      httpStatus: 0,
      errorMessage: errMessage,
      latencyMs: authVerifyMs,
    });
    const timings = computeTimings();

    emitSanitizedAuditLog(auditLogger, {
      event: 'auth_supabase_unreachable',
      level: 'error',
      status: 503,
      errorCode: health.status === 'project_paused' ? 'project_paused' : 'service_unavailable',
      method,
      path,
      detail: `Fallo de red consultando Supabase Auth con Bearer ${bearerToken}: ${errMessage}`,
      metadata: { healthStatus: health.status },
    });

    return buildPausedOrUnavailableFailure({
      healthStatus: health.status === 'project_paused' ? 'project_paused' : 'service_unavailable',
      summary: health.summary,
      requiresDashboardResume: health.requiresDashboardResume,
      retryable: health.retryable,
      baseHeaders: corsCheck.headers,
      timings,
    });
  }

  if (!authResponse.ok) {
    const upstreamError = await extractUpstreamErrorSignals(authResponse);
    const health = evaluateDatabaseHealth({
      httpStatus: authResponse.status,
      errorCode: upstreamError.code,
      errorMessage: upstreamError.message,
      latencyMs: authVerifyMs,
    });

    if (
      health.status === 'project_paused' ||
      health.status === 'service_unavailable' ||
      authResponse.status >= 500
    ) {
      const timings = computeTimings();
      const effectiveStatus =
        health.status === 'project_paused' ? 'project_paused' : 'service_unavailable';

      emitSanitizedAuditLog(auditLogger, {
        event: 'auth_supabase_paused_or_unavailable',
        level: 'error',
        status: 503,
        errorCode: effectiveStatus,
        method,
        path,
        detail: `Supabase Auth devolvió ${authResponse.status} (${upstreamError.code ?? 'sin-codigo'}): ${upstreamError.message ?? ''}`,
        metadata: {
          upstreamStatus: authResponse.status,
          healthStatus: effectiveStatus,
          authorization: `Bearer ${bearerToken}`,
        },
      });

      return buildPausedOrUnavailableFailure({
        healthStatus: effectiveStatus,
        summary: health.summary,
        requiresDashboardResume: health.requiresDashboardResume,
        retryable: health.retryable,
        baseHeaders: corsCheck.headers,
        timings,
      });
    }

    const timings = computeTimings();
    emitSanitizedAuditLog(auditLogger, {
      event: 'auth_supabase_token_rejected',
      level: 'warn',
      status: 401,
      errorCode: 'invalid_or_expired_token',
      method,
      path,
      detail: `Supabase Auth rechazó el token Bearer ${bearerToken} con estado ${authResponse.status}`,
      metadata: { upstreamStatus: authResponse.status },
    });

    return buildJsonFailure({
      status: 401,
      errorCode: 'invalid_or_expired_token',
      message: 'Sesión inválida o revocada en el servidor de identidad.',
      baseHeaders: corsCheck.headers,
      timings,
    });
  }

  let verifiedUser: SupabaseAuthUserPayload;
  try {
    verifiedUser = (await authResponse.json()) as SupabaseAuthUserPayload;
  } catch {
    const timings = computeTimings();
    return buildJsonFailure({
      status: 503,
      errorCode: 'service_unavailable',
      message: 'Respuesta ilegible del servicio de identidad.',
      baseHeaders: corsCheck.headers,
      timings,
    });
  }

  const verifiedUserId = typeof verifiedUser.id === 'string' ? verifiedUser.id.trim() : '';
  if (!verifiedUserId || (decodedJwt.claims.sub && decodedJwt.claims.sub !== verifiedUserId)) {
    const timings = computeTimings();
    emitSanitizedAuditLog(auditLogger, {
      event: 'auth_subject_mismatch',
      level: 'warn',
      status: 401,
      errorCode: 'invalid_or_expired_token',
      method,
      path,
      detail: 'Discrepancia entre el sujeto del JWT y el usuario verificado por Supabase Auth.',
    });

    return buildJsonFailure({
      status: 401,
      errorCode: 'invalid_or_expired_token',
      message: 'Identidad de sesión inconsistente.',
      baseHeaders: corsCheck.headers,
      timings,
    });
  }

  // 5. Verificación de nivel de aseguramiento 2FA TOTP (aal2 obligatorio si hay factor TOTP verificado)
  const hasVerifiedTotp =
    Array.isArray(verifiedUser.factors) &&
    verifiedUser.factors.some(
      (factor) => factor.factor_type === 'totp' && factor.status === 'verified',
    );

  const assuranceLevel = decodedJwt.claims.aal;
  if (hasVerifiedTotp && assuranceLevel === 'aal1' && !options.allowPendingMfa) {
    const timings = computeTimings();
    emitSanitizedAuditLog(auditLogger, {
      event: 'auth_mfa_aal2_required',
      level: 'warn',
      status: 403,
      errorCode: 'mfa_aal2_required',
      method,
      path,
      detail: `Usuario ${verifiedUserId} (${verifiedUser.email ?? 'sin-email'}) intentó operar en aal1 teniendo TOTP verificado.`,
      metadata: {
        userId: verifiedUserId,
        email: verifiedUser.email ?? null,
        assuranceLevel,
      },
    });

    return buildJsonFailure({
      status: 403,
      errorCode: 'mfa_aal2_required',
      message:
        'Esta cuenta tiene verificación en dos pasos activa. Completa el desafío TOTP (aal2) para continuar.',
      baseHeaders: corsCheck.headers,
      timings,
    });
  }

  // 6. Verificación de membresía autorizada en `couple_members` (`user_1` | `user_2`) midiendo membershipCheckMs
  const membershipUrl =
    `${supabaseBaseUrl}/rest/v1/couple_members` +
    `?select=user_id,couple_id,member_slot&user_id=eq.${encodeURIComponent(verifiedUserId)}&limit=1`;

  const membershipStartPerf = perfNow();
  let membershipResponse: Response;
  try {
    membershipResponse = await fetchImpl(membershipUrl, {
      method: 'GET',
      headers: {
        apikey: serviceRoleKey,
        Authorization: `Bearer ${serviceRoleKey}`,
        Accept: 'application/json',
      },
    });
    membershipCheckMs = Math.max(0, perfNow() - membershipStartPerf);
  } catch (networkError) {
    membershipCheckMs = Math.max(0, perfNow() - membershipStartPerf);
    const errMessage = networkError instanceof Error ? networkError.message : String(networkError);
    const health = evaluateDatabaseHealth({
      httpStatus: 0,
      errorMessage: errMessage,
      latencyMs: membershipCheckMs,
    });
    const timings = computeTimings();

    emitSanitizedAuditLog(auditLogger, {
      event: 'auth_membership_query_unreachable',
      level: 'error',
      status: 503,
      errorCode: health.status === 'project_paused' ? 'project_paused' : 'service_unavailable',
      method,
      path,
      detail: `Fallo de red consultando couple_members: ${errMessage}`,
      metadata: { userId: verifiedUserId, healthStatus: health.status },
    });

    return buildPausedOrUnavailableFailure({
      healthStatus: health.status === 'project_paused' ? 'project_paused' : 'service_unavailable',
      summary: health.summary,
      requiresDashboardResume: health.requiresDashboardResume,
      retryable: health.retryable,
      baseHeaders: corsCheck.headers,
      timings,
    });
  }

  if (!membershipResponse.ok) {
    const upstreamError = await extractUpstreamErrorSignals(membershipResponse);
    const health = evaluateDatabaseHealth({
      httpStatus: membershipResponse.status,
      errorCode: upstreamError.code,
      errorMessage: upstreamError.message,
      latencyMs: membershipCheckMs,
    });
    const timings = computeTimings();
    const effectiveStatus =
      health.status === 'project_paused' ? 'project_paused' : 'service_unavailable';

    emitSanitizedAuditLog(auditLogger, {
      event: 'auth_membership_query_failed',
      level: 'error',
      status: 503,
      errorCode: effectiveStatus,
      method,
      path,
      detail: `Error ${membershipResponse.status} consultando couple_members (${upstreamError.code ?? 'sin-codigo'}): ${upstreamError.message ?? ''}`,
      metadata: {
        userId: verifiedUserId,
        upstreamStatus: membershipResponse.status,
        service_role_key: serviceRoleKey,
      },
    });

    return buildPausedOrUnavailableFailure({
      healthStatus: effectiveStatus,
      summary: health.summary,
      requiresDashboardResume: health.requiresDashboardResume,
      retryable: health.retryable,
      baseHeaders: corsCheck.headers,
      timings,
    });
  }

  let memberRows: CoupleMemberRow[];
  try {
    const parsedRows = (await membershipResponse.json()) as unknown;
    memberRows = Array.isArray(parsedRows) ? (parsedRows as CoupleMemberRow[]) : [];
  } catch {
    const timings = computeTimings();
    return buildJsonFailure({
      status: 503,
      errorCode: 'service_unavailable',
      message: 'Respuesta inválida al verificar membresía del espacio privado.',
      baseHeaders: corsCheck.headers,
      timings,
    });
  }

  const memberRecord = memberRows[0];
  const memberSlot = memberRecord?.member_slot;
  const coupleId = typeof memberRecord?.couple_id === 'string' ? memberRecord.couple_id.trim() : '';

  if (
    !memberRecord ||
    memberRecord.user_id !== verifiedUserId ||
    !coupleId ||
    (memberSlot !== 'user_1' && memberSlot !== 'user_2')
  ) {
    const timings = computeTimings();
    emitSanitizedAuditLog(auditLogger, {
      event: 'auth_unauthorized_third_user_blocked',
      level: 'warn',
      status: 403,
      errorCode: 'not_authorized_couple_member',
      method,
      path,
      detail: `Bloqueo de aislamiento: usuario autenticado ${verifiedUserId} (${verifiedUser.email ?? 'sin-email'}) no pertenece a couple_members.`,
      metadata: {
        userId: verifiedUserId,
        email: verifiedUser.email ?? null,
        authorization: `Bearer ${bearerToken}`,
      },
    });

    return buildJsonFailure({
      status: 403,
      errorCode: 'not_authorized_couple_member',
      message:
        'Acceso denegado: tu cuenta no pertenece al espacio compartido privado autorizado de ÁUREA.',
      baseHeaders: corsCheck.headers,
      timings,
    });
  }

  const finalTimings = computeTimings();
  const serverTimingHeader = formatServerTimingHeader(finalTimings);

  return {
    ok: true,
    context: {
      userId: verifiedUserId,
      coupleId,
      memberSlot,
      assuranceLevel,
      sessionId: decodedJwt.claims.sessionId,
    },
    timings: finalTimings,
    serverTimingHeader,
    responseHeaders: {
      ...corsCheck.headers,
      'Server-Timing': serverTimingHeader,
    },
  };
}
