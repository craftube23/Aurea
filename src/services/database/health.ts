export type SupabaseHealthStatus =
  'healthy' | 'degraded' | 'project_paused' | 'service_unavailable' | 'unconfigured';

/**
 * Política estricta de ÁUREA: prohibidos los pings artificiales (cron sintéticos vacíos)
 * para forzar actividad en Supabase Free Tier. La salud se deduce únicamente a partir de
 * operaciones legítimas iniciadas por las dos personas usuarias o respaldos reales.
 */
export const ALLOW_ARTIFICIAL_KEEPALIVE_PINGS = false as const;

export interface DatabaseHealthSignalInput {
  readonly supabaseUrl?: string | null;
  readonly supabaseAnonKey?: string | null;
  readonly httpStatus?: number | null;
  readonly errorCode?: string | null;
  readonly errorMessage?: string | null;
  readonly latencyMs?: number | null;
  readonly observedAtIso?: string;
}

export interface DatabaseHealthReport {
  readonly status: SupabaseHealthStatus;
  readonly canReadWriteMetadata: boolean;
  readonly requiresDashboardResume: boolean;
  readonly retryable: boolean;
  readonly summary: string;
  readonly observedAtIso: string;
}

const PLACEHOLDER_URL_FRAGMENTS = ['your-project-ref.supabase.co', 'example.supabase.co'];
const PLACEHOLDER_KEY_FRAGMENTS = ['your-supabase-public-anon-key', 'placeholder'];

const PAUSED_INDICATORS = [
  'project_paused',
  'project is paused',
  'database is paused',
  'inactivity',
  'restore project',
];

const UNAVAILABLE_CODES = new Set(['PGRST000', 'PGRST001', 'PGRST002', '57P03', '08006']);

export function isSupabaseEnvConfigured(
  supabaseUrl?: string | null,
  supabaseAnonKey?: string | null,
): boolean {
  const url = supabaseUrl?.trim() ?? '';
  const key = supabaseAnonKey?.trim() ?? '';

  if (!url || !key) {
    return false;
  }

  const lowerUrl = url.toLowerCase();
  const lowerKey = key.toLowerCase();

  if (PLACEHOLDER_URL_FRAGMENTS.some((fragment) => lowerUrl.includes(fragment))) {
    return false;
  }

  if (PLACEHOLDER_KEY_FRAGMENTS.some((fragment) => lowerKey.includes(fragment))) {
    return false;
  }

  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1'
    );
  } catch {
    return false;
  }
}

/**
 * Clasifica pasivamente el estado de salud de Supabase a partir de señales reales de red/API,
 * distinguiendo `project_paused` (típico tras 7 días sin uso en Free Tier) de `service_unavailable`.
 */
export function evaluateDatabaseHealth(input: DatabaseHealthSignalInput): DatabaseHealthReport {
  const observedAtIso = input.observedAtIso ?? new Date().toISOString();

  if (
    (input.supabaseUrl !== undefined || input.supabaseAnonKey !== undefined) &&
    !isSupabaseEnvConfigured(input.supabaseUrl, input.supabaseAnonKey)
  ) {
    return {
      status: 'unconfigured',
      canReadWriteMetadata: false,
      requiresDashboardResume: false,
      retryable: false,
      summary:
        'Variables públicas de Supabase pendientes de configurar; modo contractual Fase 2 activo.',
      observedAtIso,
    };
  }

  const httpStatus = input.httpStatus ?? null;
  const normalizedCode = input.errorCode?.trim().toUpperCase() ?? '';
  const normalizedMsg = input.errorMessage?.trim().toLowerCase() ?? '';

  const matchesPausedMessage = PAUSED_INDICATORS.some((token) => normalizedMsg.includes(token));
  if (httpStatus === 540 || normalizedCode === 'PROJECT_PAUSED' || matchesPausedMessage) {
    return {
      status: 'project_paused',
      canReadWriteMetadata: false,
      requiresDashboardResume: true,
      retryable: false,
      summary:
        'El proyecto gratuito de Supabase está en pausa por inactividad. Reanúdalo desde el panel de Supabase cuando deseen consultar o subir recuerdos.',
      observedAtIso,
    };
  }

  if (
    httpStatus === 502 ||
    httpStatus === 503 ||
    httpStatus === 504 ||
    httpStatus === 0 ||
    UNAVAILABLE_CODES.has(normalizedCode) ||
    normalizedMsg.includes('failed to fetch') ||
    normalizedMsg.includes('networkerror') ||
    normalizedMsg.includes('service unavailable')
  ) {
    return {
      status: 'service_unavailable',
      canReadWriteMetadata: false,
      requiresDashboardResume: false,
      retryable: true,
      summary:
        'Supabase no se encuentra disponible temporalmente o no hay conexión de red. Reintenta en unos instantes.',
      observedAtIso,
    };
  }

  if ((httpStatus !== null && httpStatus >= 500) || (input.latencyMs ?? 0) > 4_000) {
    return {
      status: 'degraded',
      canReadWriteMetadata: httpStatus === null || httpStatus < 500,
      requiresDashboardResume: false,
      retryable: true,
      summary: 'La base de datos responde con latencia elevada o degradación parcial.',
      observedAtIso,
    };
  }

  return {
    status: 'healthy',
    canReadWriteMetadata: true,
    requiresDashboardResume: false,
    retryable: false,
    summary: 'Conexión de metadatos operativa.',
    observedAtIso,
  };
}
