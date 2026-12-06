# Arquitectura de Seguridad, Privacidad y Gobernanza Ética

## 1. Modelo de Amenazas y Fronteras de Confianza

ÁUREA protege recuerdos personales íntimos de dos adultos asumiendo tres fronteras estrictas:

- **Navegador / PWA (No confiable para secretos globales):** Solo maneja el JWT de sesión de Supabase (PKCE) y recibe URLs firmadas o tickets HMAC efímeros. Jamás recibe `GOOGLE_CLIENT_SECRET`, `refresh_token`, `access_token` de Drive ni `SUPABASE_SERVICE_ROLE_KEY`. Si `.env.local` no configura Supabase, el frontend permanece honestamente en estado `unconfigured` sin simular sesiones falsas.
- **Cloudflare Workers (`workers/auth/`, frontera de mediación autenticada):** Verifica en servidor el Bearer JWT contra Supabase Auth, exige nivel MFA `aal2` cuando aplica, valida pertenencia a `couple_members` (`user_1` / `user_2`), aplica CORS restrictivo y rate limiting, y en Fase 4 firmará tickets HMAC y custodiará tokens OAuth cifrados con AES-256-GCM.
- **Supabase PostgreSQL (`supabase/`, autoridad de datos):** Bloquea el registro público vía trigger sobre `private.authorized_emails`, revoca el esquema `private` a clientes, fuerza RLS en las 22 tablas, protege cartas y adjuntos sellados hasta `unlock_at` y serializa reservas de cuota con `FOR UPDATE`.

---

## 2. Autenticación, Separación de Scopes Google y 2FA TOTP (Fase 3)

### 2.1 Separación estricta entre Login de App y Conexión de Google Drive

ÁUREA desacopla por completo la identidad de acceso a la aplicación de los permisos de almacenamiento en la nube:

- **Login opcional en ÁUREA (`signInWithGoogleAppLogin` en `src/services/auth/authService.ts`):** Solicita exclusivamente los alcances de identidad `openid email profile` mediante Supabase Auth (`flowType: 'pkce'`). **Jamás solicita `drive.file`** durante el inicio de sesión, y sigue sujeto al candado en servidor de `private.authorized_emails` y `couple_members`.
- **Conexión futura de almacenamiento Google Drive (Fase 4):** Se ejecutará como un flujo OAuth PKCE independiente y voluntario desde `/almacenamiento` pidiendo únicamente el alcance no sensible `https://www.googleapis.com/auth/drive.file`, con tokens cifrados en `private.oauth_token_vault`.

### 2.2 Segundo Factor TOTP (`aal1` → `aal2`) y Gestión de Sesión

- **Enrolamiento seguro sin XSS:** En `/perfil` (`ProfileAndCoupleView.vue`), el alta de factores TOTP (`supabase.auth.mfa.enroll`) renderiza el código QR mediante `<img :src="qrDataUrl" alt="Código QR TOTP" />` junto al secreto manual copiable, manteniendo prohibido `v-html`.
- **Elevación obligatoria a `aal2`:** Si un miembro posee un factor TOTP `verified` pero su JWT activo está en `aal1`, el store de autenticación marca `status = 'mfa_required'`, el guardia de rutas (`src/router/guards.ts`) bloquea las vistas privadas redirigiendo a `/verificacion-2fa`, y el Worker backend rechaza cualquier llamada a `/api/*` con `403 Forbidden` (`error_code: 'mfa_aal2_required'`).
- **Aislamiento de 2 miembros y cierre global:** Si un tercer usuario lograra autenticarse sin pertenecer a `couple_members` (`user_1` / `user_2`), el frontend revoca inmediatamente la sesión (`unauthorized_member`) y el backend responde `403 not_authorized_couple_member`. El usuario puede ejecutar cierre de sesión global (`scope: 'global'`) revocando todos sus dispositivos activos.
- **Avatares privados:** Las fotos de perfil se validan por MIME (`image/jpeg`, `image/png`, `image/webp`) y tamaño (`<= 2 MiB`), almacenándose en el bucket privado `avatars` y sirviéndose únicamente con URLs firmadas temporales (`createSignedUrl`).

---

## 3. Guardia Backend en Cloudflare Workers (`workers/auth/`)

Implementado en `workers/auth/verifyRequestAuth.ts`, `workers/auth/index.ts` y `workers/wrangler.toml` para blindar los endpoints `/api/auth/me`, `/api/auth/logout-audit` y las operaciones futuras de almacenamiento:

- **CORS restrictivo (`validateCorsOrigin`):** Solo autoriza orígenes explícitamente declarados en `ALLOWED_ORIGINS`, respondiendo `403` ante orígenes externos y adjuntando `Vary: Origin`.
- **Limitación de tasa (`SlidingWindowRateLimiter`):** Ventana deslizante en memoria por IP/sujeto que frena abuso devolviendo `429 Too Many Requests` con cabecera `Retry-After`.
- **Doble verificación en servidor:** Valida el Bearer JWT contra Supabase Auth (`/auth/v1/user`), comprueba el claim `aal` frente a factores MFA verificados y consulta la pertenencia real en `couple_members` (`user_1` / `user_2`).
- **Resiliencia `$0` honesta:** `wrangler.toml` opera con `ZERO_BUDGET_MODE = "true"`, sin bindings de Cloudflare R2 ni crons artificiales; si detecta que el proyecto Supabase Free está en reposo (`project_paused`), devuelve `503 Service Unavailable` con diagnóstico explícito.
- **No-cache y telemetría real (`Server-Timing`):** Toda respuesta privada incluye `Cache-Control: private, no-store` y mide tiempos reales con `performance.now()` (`authVerifyMs`, `membershipCheckMs`, `totalDurationMs`), expuestos en la cabecera estándar `Server-Timing`.

---

## 4. Tickets HMAC y Validación de Propiedad de Archivos (Fase 4)

Ningún archivo multimedia en Google Drive o proveedor secundario tendrá enlaces públicos permanentes:

- **Tickets `HMAC-SHA256` de vida corta (`60–300 s`):** Vinculados a `sub` (`user_id`), `op` (`upload` | `read` | `stream`), `res` (`uploadSessionId` | `mediaId`), `iat`, `exp` y `jti`, verificados en tiempo constante con `crypto.subtle.verify('HMAC', ...)`.
- **Verificación en servidor al cerrar subidas:** Antes de marcar una `upload_session` como completada, el Worker consultará directamente la API del proveedor verificando `trashed = false`, pertenencia a la carpeta administrada de ÁUREA (`drive.file`), `ownedByMe === true`, coincidencia exacta con `expected_bytes` y `mimeType` autorizado.

---

## 5. Seguridad e Inmutabilidad de Cartas Selladas (`letters`)

Impuesta directamente en PostgreSQL (`0002` y `0003`), sin depender de la interfaz cliente:

1. **`draft` (Borrador):** Solo `author_user_id = auth.uid()` puede leer, editar o gestionar adjuntos; invisible para el otro miembro.
2. **`sealed` antes de `now() >= unlock_at`:**
   - Las políticas RLS sobre `letters` bloquean cualquier `SELECT` o `UPDATE` directo de filas selladas cuyo `unlock_at > now()`, ocultando `body_content` incluso si se manipula el reloj del navegador.
   - Las políticas RLS sobre `storage_objects` (`object_role = 'letter_attachment'`) bloquean el acceso a los archivos adjuntos asociados hasta que `unlock_at <= now()`.
   - Los miembros consultan únicamente metadatos proyectados del sobre mediante la RPC `list_couple_letter_envelopes(p_couple_id)`.
3. **Cancelación auditable (`cancelled`):** Antes de `unlock_at`, solo el autor puede invocar `cancel_sealed_letter(p_letter_id)`, pasando el estado a `'cancelled'` sin permitir editar subrepticiamente el mensaje sellado original.
4. **`unlocked` (`now() >= unlock_at`):** Cumplida la fecha en el reloj del servidor, carta y adjuntos quedan accesibles para ambos miembros de la pareja.

---

## 6. Política de Caché PWA, Sanitización de Logs y Prevención XSS

- **Service Worker restringido al _UI Shell_ público (`vite.config.ts`):** `runtimeCaching: []` y exclusión de `/api/*` y `/oauth/*`. Ninguna foto privada, carta, miniatura firmada ni respuesta JSON autenticada se guarda en `CacheStorage` (`Cache-Control: private, no-store`).
- **Redacción automática (`src/services/security/redactor.ts`):** Aplicada tanto en cliente como en los logs de auditoría de `workers/auth/`, enmascarando JWTs (`Bearer ...`), `access_token`, `refresh_token`, `SUPABASE_SERVICE_ROLE_KEY`, secretos HMAC, URIs reanudables de Google Drive y correos electrónicos.
- **Defensa XSS:** Regla `vue/no-v-html: 'error'` activa en ESLint 10 y `Content-Security-Policy` sin `unsafe-eval`.

---

## 7. Política Ética y Legal de Contenido

ÁUREA está concebida exclusivamente como un archivo biográfico y afectivo privado para **dos personas adultas**.

> [!CAUTION]
> **Tolerancia cero y prohibición absoluta:** Queda estricta y terminantemente prohibido subir, almacenar, procesar o compartir cualquier imagen o material de abuso o explotación sexual infantil (**CSAM / CSAE**) o imágenes íntimas de menores de edad, así como cualquier otro contenido ilícito.

- Los proveedores subyacentes (Google Drive, Cloudflare y Supabase) aplican sus propios controles legales de detección y bloqueo inmediato de cuentas ante material ilícito, conllevando revocación inmediata de credenciales y reporte conforme a la ley aplicable.
