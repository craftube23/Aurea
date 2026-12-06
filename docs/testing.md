# Estrategia de Pruebas y Aseguramiento de Calidad

ÁUREA prioriza pruebas deterministas que verifican invariantes matemáticas, aislamiento de seguridad en base de datos/backend y accesibilidad real, evitando simulaciones engañosas que aparenten servicios en vivo cuando el entorno local no está configurado.

---

## 1. Pirámide de Verificación Actual (Fases 0–3)

### 1.1 Tipado Estático y Linting

- **`npm run typecheck`** (`vue-tsc -b --noEmit`): garantiza consistencia estricta de tipos entre plantillas `.vue`, stores Pinia, rutas, contratos de dominio (`src/types/*`) y guardia Cloudflare Workers (`workers/auth/*`).
- **`npm run lint`** (`eslint .` con ESLint 10): valida reglas de TypeScript, convenciones de Vue 3 y bloquea vectores XSS como `v-html` (`'vue/no-v-html': 'error'`).

### 1.2 Pruebas Unitarias y de Integración (`Vitest 5` + `@vue/test-utils` + `jsdom`)

Ejecutables mediante `npm run test:unit` (`vitest run`) sobre `tests/unit/**/*.spec.ts`:

1. **`tests/unit/quota-and-security.spec.ts`:**
   - Verifica que `computeQuotaSnapshot` **no contabilice dos veces** `aureaCommittedBytes` cuando `providerReportedUsedBytes` ya los incluye, respeta la reserva personal mínima de `2 GiB` en Google Drive y descuenta `pendingReservationsBytes`.
   - Comprueba que `ZeroBudgetPolicy` rechace `cloudflare_r2` y `backblaze_b2` no verificado en modo `$0`, valida `redactor.ts` y comprueba la detección honesta de `MediaRecorder`.
2. **`tests/unit/ui-components.spec.ts`:**
   - Verifica variantes, bloqueo en `loading`/`disabled` (`AureaButton`), atributos ARIA (`AureaInput`) y modos de `AureaStateCard` (incluido `state="paused"`).
3. **`tests/unit/router-and-shells.spec.ts`:**
   - Verifica la resolución de rutas, redirección `/` → `/inicio` y conmutación responsiva entre `AppShellDesktop` y `AppShellMobile`.
4. **`tests/unit/sql-schema-and-rls.spec.ts` (Fase 3 — Esquema SQL y Aislamiento RLS):**
   - Inspecciona las migraciones reales en `supabase/` comprobando la definición de las **22 tablas** en `public` con `ENABLE ROW LEVEL SECURITY` y `FORCE ROW LEVEL SECURITY`.
   - Verifica `REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated`, el bloqueo de registro público sobre `private.authorized_emails` y el invariante de 2 miembros (`user_1` / `user_2`) en `couple_members`.
   - Valida el bloqueo antes de `unlock_at` tanto en `letters` selladas como en objetos `letter_attachment`, la ecuación sin doble conteo con `FOR UPDATE` en `reserve_upload_capacity`, la ausencia de URLs públicas permanentes en `media_items` y el apagado por defecto de `cloudflare_r2` y `backblaze_b2` en `0004_seed_providers.sql`.
5. **`tests/unit/auth-frontend.spec.ts` (Fase 3 — Auth, 2FA TOTP y Guardias Frontend):**
   - Valida con cliente Supabase inyectado el inicio de sesión de `user_1` y `user_2` cargando perfil y espacio compartido.
   - Comprueba que un **3er usuario autenticado** ajeno a `couple_members` es rechazado con `'unauthorized_member'` y su sesión se revoca de inmediato.
   - Verifica que el login opcional con Google solicita exclusivamente `openid email profile` y **jamás** `drive.file`.
   - Valida la transición MFA TOTP (`aal1` → `mfa_required` → redirección a `/verificacion-2fa` → verificación a `aal2`), el bloqueo de rutas privadas sin sesión, la recuperación/cambio de contraseña, la validación MIME/tamaño (`<= 2 MiB`) de avatares privados y la detección de `database_paused` / `unconfigured`.
6. **`tests/unit/worker-auth-guard.spec.ts` (Fase 3 — Guardia Backend Cloudflare Workers):**
   - Comprueba la aceptación de `user_1` y `user_2` en `workers/auth/` con `Cache-Control: private, no-store` y cabecera `Server-Timing` medida realmente con `performance.now()`.
   - Verifica el rechazo **`403 not_authorized_couple_member`** ante un 3er usuario autenticado, `401` sin/mal Bearer token y **`403 mfa_aal2_required`** cuando existe factor TOTP verificado pero el token sigue en `aal1`.
   - Valida el bloqueo CORS (`403`) ante orígenes no permitidos, el rate limiting (`429` + `Retry-After`), la detección de Supabase `project_paused` (`503`) y que ningún token ni correo íntegro aparezca en los logs redactados.

### 1.3 Pruebas End-to-End (`Playwright`)

Configuradas en `playwright.config.ts` y ejecutables mediante `npm run test:e2e` contra el servidor compilado (`http://127.0.0.1:4173`):

- **`desktop-chromium` (`1440 × 900`):** Valida sidebar editorial completo, navegación principal y vistas de escritorio.
- **`mobile-chromium` (`390 × 844`, Pixel 7):** Valida barra inferior táctil de 5 accesos, adaptabilidad móvil y ausencia de desbordamientos horizontales.

---

## 2. Matriz de Pruebas Obligatorias para Fases Siguientes (Fases 4–8)

### Fase 4 — OAuth PKCE de Google Drive y PoC Obligatorio de Almacenamiento/Streaming

- **Máquina de estados OAuth (`drive.file`):**
  - Rechazo de callback con `state` expirado o repetido (_replay_) y rechazo cuando el `sub` de Google difiere del titular vinculado al slot.
  - Transición `400 invalid_grant` → `reauth_required` sin bucles de reintento, frente a `503 Service Unavailable` → `provider_degraded` preservando el token cifrado.
- **Subidas reanudables, concurrencia y CORS móvil:**
  - Dos reservas paralelas que juntas superan `safeFreeBytes`: gracias a `SELECT ... FOR UPDATE`, solo una obtiene sesión en `upload_sessions` sin invadir la reserva personal de `2 GiB`.
  - Corte simulado de red y reanudación desde el byte confirmado (`308 Resume Incomplete`) con renovación de ticket HMAC en vuelo, validado empíricamente en **iOS Safari** y **Android Chrome**.
- **Streaming HTTP `Range`, propiedad y benchmarks en Workers:**
  - Respuestas `206 Partial Content` (`Accept-Ranges`, `Content-Range`, `Cache-Control: private, no-store`) y `416 Range Not Satisfiable` fuera de rango.
  - Rechazo al cerrar subida con un `external_object_id` inexistente, ajeno a la carpeta ÁUREA o de tamaño distinto, más registro real de `cpuTime` y memoria constante en `wrangler` para archivos `> 200 MiB`.

### Fases 7–8 — Verificación E2E de Cartas Selladas y Migración Segura

- Pruebas integradas contra instancia PostgreSQL activa confirmando denegación de lectura/tickets sobre cartas `sealed` antes de `unlock_at`, cancelación por el autor y aborto seguro ante discrepancia SHA-256 durante migraciones entre proveedores.
