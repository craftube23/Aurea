export const REDACTION_MARKERS = {
  TOKEN: '[REDACTED_TOKEN]',
  TICKET: '[REDACTED_TICKET]',
  RESUMABLE_URI: '[REDACTED_RESUMABLE_UPLOAD_URI]',
  EMAIL: '[REDACTED_EMAIL]',
  SECRET: '[REDACTED_SECRET]',
} as const;

const SENSITIVE_KEY_PATTERNS: readonly {
  readonly regex: RegExp;
  readonly replacement: string;
}[] = [
  {
    regex: /^(access_?token|refresh_?token|id_?token|bearer_?token|oauth_?token|authorization)$/i,
    replacement: REDACTION_MARKERS.TOKEN,
  },
  {
    regex:
      /^(ticket|upload_?ticket|read_?ticket|hmac_?ticket|x-aurea-ticket|hmac_?signature|hmacsignaturehex|signaturehex|ticket_?hmac_?secret)$/i,
    replacement: REDACTION_MARKERS.TICKET,
  },
  {
    regex: /^(upload_?endpoint_?uri|resumable_?uri|resumable_?upload_?url|upload_?session_?uri)$/i,
    replacement: REDACTION_MARKERS.RESUMABLE_URI,
  },
  {
    regex: /^(email|google_?email|user_?email|recipient_?email|author_?email)$/i,
    replacement: REDACTION_MARKERS.EMAIL,
  },
  {
    regex:
      /^(password|passphrase|client_?secret|google_?client_?secret|service_?role_?key|supabase_?service_?role_?key|worker_?token_?encryption_?key|encryption_?key|code_?verifier|secret)$/i,
    replacement: REDACTION_MARKERS.SECRET,
  },
];

// URLs completas de subida reanudable (Google Drive uploadType=resumable / upload_id, o endpoints firmados)
const RESUMABLE_URI_REGEX =
  /https?:\/\/[^\s"'<>]*(?:uploadType=resumable[^\s"'<>]*|upload_id=[A-Za-z0-9._~-]+[^\s"'<>]*|\/upload\/drive\/v\d+\/files\?[^\s"'<>]+)/gi;

// URLs pre-firmadas S3/B2/GCS/Supabase con firma en query string
const PRESIGNED_URL_PARAM_REGEX =
  /([?&](?:X-Amz-Signature|X-Amz-Credential|X-Goog-Signature|token)=)[^&\s"'<>]+/gi;

// Query / form params sensibles en cadenas o URLs
const TOKEN_QUERY_PARAM_REGEX =
  /([?&;#]|^)(access_token|refresh_token|id_token|code_verifier)=([^&\s"'<>]+)/gi;

const TICKET_QUERY_PARAM_REGEX =
  /([?&;#]|^)(ticket|aurea_ticket|hmac|sig|signature|x-aurea-ticket)=([^&\s"'<>]+)/gi;

// Cabeceras Authorization Bearer / Basic embebidas en texto
const BEARER_HEADER_REGEX = /\b(Bearer|Basic)\s+[A-Za-z0-9\-._~+/]+=*/gi;

// Tokens específicos de Google OAuth (ya29.* access tokens y 1//* refresh tokens) y JWTs
const GOOGLE_ACCESS_TOKEN_REGEX = /\bya29\.[A-Za-z0-9\-._~]+/g;
const GOOGLE_REFRESH_TOKEN_REGEX = /\b1\/\/[A-Za-z0-9\-._~]+/g;
const JWT_TOKEN_REGEX = /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;

// Tickets cortos HMAC con prefijo de ÁUREA o secretos Supabase
const AUREA_TICKET_TOKEN_REGEX = /\baurea_tkt_[A-Za-z0-9\-._~]+/gi;
const SUPABASE_SECRET_KEY_REGEX = /\bsb_secret_[A-Za-z0-9\-._~]+/gi;

// JSON serializado dentro de strings de error/log
const INLINE_JSON_SECRET_REGEX =
  /"(access_token|refresh_token|id_token|ticket|hmacSignatureHex|uploadEndpointUri|client_secret|service_role_key|code_verifier)"\s*:\s*"([^"]*)"/gi;

// Correos electrónicos en logs
const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;

function resolveKeyRedactionMarker(key: string): string | null {
  const normalized = key.trim();
  for (const entry of SENSITIVE_KEY_PATTERNS) {
    if (entry.regex.test(normalized)) {
      return entry.replacement;
    }
  }
  return null;
}

/**
 * Redacta secretos, tokens OAuth, tickets HMAC, URIs resumables de subida y correos
 * dentro de cualquier cadena de texto destinada a consola o telemetría.
 */
export function redactSensitiveText(input: string): string {
  if (!input) {
    return input;
  }

  return input
    .replace(INLINE_JSON_SECRET_REGEX, (_match, keyName: string) => {
      const marker = resolveKeyRedactionMarker(keyName) ?? REDACTION_MARKERS.SECRET;
      return `"${keyName}":"${marker}"`;
    })
    .replace(RESUMABLE_URI_REGEX, REDACTION_MARKERS.RESUMABLE_URI)
    .replace(PRESIGNED_URL_PARAM_REGEX, `$1${REDACTION_MARKERS.TICKET}`)
    .replace(
      TOKEN_QUERY_PARAM_REGEX,
      (_match, prefix: string, param: string) => `${prefix}${param}=${REDACTION_MARKERS.TOKEN}`,
    )
    .replace(
      TICKET_QUERY_PARAM_REGEX,
      (_match, prefix: string, param: string) => `${prefix}${param}=${REDACTION_MARKERS.TICKET}`,
    )
    .replace(
      BEARER_HEADER_REGEX,
      (_match, scheme: string) => `${scheme} ${REDACTION_MARKERS.TOKEN}`,
    )
    .replace(GOOGLE_ACCESS_TOKEN_REGEX, REDACTION_MARKERS.TOKEN)
    .replace(GOOGLE_REFRESH_TOKEN_REGEX, REDACTION_MARKERS.TOKEN)
    .replace(JWT_TOKEN_REGEX, REDACTION_MARKERS.TOKEN)
    .replace(AUREA_TICKET_TOKEN_REGEX, REDACTION_MARKERS.TICKET)
    .replace(SUPABASE_SECRET_KEY_REGEX, REDACTION_MARKERS.SECRET)
    .replace(EMAIL_REGEX, REDACTION_MARKERS.EMAIL);
}

function redactRecursive(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value === 'string') {
    return redactSensitiveText(value);
  }

  if (
    value === null ||
    value === undefined ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return value;
  }

  if (typeof value === 'symbol' || typeof value === 'function') {
    return String(value);
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? 'Invalid Date' : value.toISOString();
  }

  if (value instanceof URL) {
    return redactSensitiveText(value.toString());
  }

  if (typeof value === 'object') {
    if (seen.has(value)) {
      return '[Circular]';
    }
    seen.add(value);

    if (value instanceof Error) {
      const sanitizedError: Record<string, unknown> = {
        name: value.name,
        message: redactSensitiveText(value.message),
      };
      if (typeof value.stack === 'string') {
        sanitizedError.stack = redactSensitiveText(value.stack);
      }
      if ('cause' in value && value.cause !== undefined) {
        sanitizedError.cause = redactRecursive(value.cause, seen);
      }
      return sanitizedError;
    }

    if (Array.isArray(value)) {
      return value.map((item) => redactRecursive(item, seen));
    }

    if (typeof Headers !== 'undefined' && value instanceof Headers) {
      const headersRecord: Record<string, string> = {};
      value.forEach((headerVal, headerKey) => {
        const keyMarker = resolveKeyRedactionMarker(headerKey);
        headersRecord[headerKey] = keyMarker ?? redactSensitiveText(headerVal);
      });
      return headersRecord;
    }

    if (value instanceof Map) {
      const mapRecord: Record<string, unknown> = {};
      value.forEach((entryVal, entryKey) => {
        const strKey = redactSensitiveText(String(entryKey));
        const keyMarker = resolveKeyRedactionMarker(String(entryKey));
        mapRecord[strKey] = keyMarker ?? redactRecursive(entryVal, seen);
      });
      return mapRecord;
    }

    const output: Record<string, unknown> = {};
    for (const [key, propValue] of Object.entries(value as Record<string, unknown>)) {
      const keyMarker = resolveKeyRedactionMarker(key);
      if (keyMarker !== null && propValue !== null && propValue !== undefined) {
        output[key] = keyMarker;
      } else {
        output[key] = redactRecursive(propValue, seen);
      }
    }
    return output;
  }

  return value;
}

/**
 * Sanitiza recursivamente estructuras arbitrarias (objetos, arrays, `Error`, `Headers`, `URL`)
 * garantizando que jamás se filtren credenciales, tickets ni PII en logs.
 */
export function redactLogPayload<T>(payload: T): unknown {
  return redactRecursive(payload, new WeakSet<object>());
}
