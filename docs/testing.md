# Estrategia de Pruebas y Aseguramiento de Calidad

ÁUREA prioriza pruebas deterministas que verifican invariantes matemáticas, contratos de seguridad y accesibilidad real, evitando simulaciones engañosas que aparenten integraciones de red aún no implementadas.

---

## 1. Pirámide de Verificación Actual (Fase 2)

### 1.1 Tipado Estático y Linting

- **`npm run typecheck`** (`vue-tsc -b --noEmit`): garantiza consistencia estricta de tipos entre plantillas `.vue`, stores Pinia, rutas y contratos de dominio (`src/types/*`).
- **`npm run lint`** (`eslint .` con ESLint 10): valida reglas de TypeScript, convenciones de Vue 3 y bloquea vectores XSS como `v-html` (`'vue/no-v-html': 'error'`).

### 1.2 Pruebas Unitarias (`Vitest 5` + `@vue/test-utils` + `jsdom`)

Ejecutables mediante `npm run test:unit` (`vitest run`) sobre `tests/unit/**/*.spec.ts`:

1. **`tests/unit/quota-and-security.spec.ts`:**
   - Verifica que `computeQuotaSnapshot` **no contabilice dos veces** `aureaCommittedBytes` cuando `providerReportedUsedBytes` ya los incluye, y cubra también el desfase eventual cuando `providerReportedUsedBytes < aureaCommittedBytes`.
   - Verifica el respeto estricto a la **reserva personal mínima de 2 GiB** en cuentas de Google Drive y el descuento exacto de `pendingReservationsBytes` concurrentes.
   - Comprueba que `ZeroBudgetPolicy` rechace cualquier operación hacia `cloudflare_r2` o hacia `backblaze_b2` no verificado en modo `$0`.
   - Valida que `redactor.ts` enmascare `access_token`, `refresh_token`, tickets HMAC, URIs de subida reanudable y correos electrónicos en cadenas y objetos anidados.
   - Verifica la selección honesta de formatos soportados en `MediaRecorder` (`MP4` vs `WebM`) y perfiles de chunking.
2. **`tests/unit/ui-components.spec.ts`:**
   - Verifica variantes, bloqueo efectivo de eventos en estados `loading` y `disabled` de `AureaButton`.
   - Verifica atributos de accesibilidad (`aria-invalid`, `aria-describedby`, asociación `label`/`id`) en `AureaInput`.
   - Verifica los cuatro estados de `AureaStateCard`, incluido explícitamente `state="paused"` para recuperación legítima de instancias Supabase pausadas.
3. **`tests/unit/router-and-shells.spec.ts`:**
   - Verifica la resolución de todas las rutas de la aplicación, redirección `/` → `/inicio`, conmutación limpia entre `AppShellDesktop` y `AppShellMobile` según viewport y renderizado estructural sin errores.

### 1.3 Pruebas End-to-End (`Playwright`)

Configuradas en `playwright.config.ts` y ejecutables mediante `npm run test:e2e` contra el servidor de previsualización compilado (`http://127.0.0.1:4173`):

- **Proyecto `desktop-chromium`:** Viewport `1440 × 900` validando sidebar editorial completo, navegación principal y vistas de escritorio.
- **Proyecto `mobile-chromium`:** Perfil `Pixel 7` (`390 × 844`) validando barra inferior táctil de 5 accesos, adaptabilidad móvil y ausencia de desbordamientos horizontales.

---

## 2. Matriz de Pruebas Obligatorias para Fases Siguientes (Fases 3–8)

### Fase 3 — Seguridad RLS y OAuth PKCE

- **Pruebas negativas de RLS en PostgreSQL:**
  - Usuario no autenticado (`anon`): `0` filas leídas/escritas en todas las tablas.
  - Tercer usuario autenticado ajeno a `couple_members`: rechazo total tanto de inserción en `couple_members` como de lectura/escritura en cualquier tabla.
  - Inaccesibilidad de columnas `encrypted_refresh_token` y tabla `oauth_states` desde cliente autenticado.
- **Pruebas de máquina de estados OAuth:**
  - Rechazo de callback con `state` expirado o repetido (ataque de _replay_).
  - Rechazo de callback cuando el `sub` devuelto por Google difiere del titular registrado del slot.
  - Respuesta `400 invalid_grant` transicionando a `reauth_required` sin bucles de reintento, frente a `503 Service Unavailable` transicionando a `provider_degraded` preservando el token cifrado.

### Fase 4 — Protocolo del PoC Obligatorio de Almacenamiento y Streaming

- **Subidas reanudables y concurrencia:**
  - Dos solicitudes paralelas que juntas exceden `safeFreeBytes`: gracias a `SELECT ... FOR UPDATE`, exactamente una obtiene reserva en `upload_sessions` y la segunda recibe rechazo limpio de cuota insuficiente sin invadir la reserva de `2 GiB`.
  - Corte simulado de red a mitad de un archivo multiparte y reanudación exitosa desde el byte exacto confirmado (`308 Resume Incomplete`), incluyendo renovación de ticket HMAC en vuelo.
  - Validación empírica de CORS en dispositivos reales **iOS Safari** y **Android Chrome**.
- **Streaming HTTP `Range` y propiedad:**
  - Solicitud `Range: bytes=0-1048575` devuelve `206 Partial Content`, `Accept-Ranges: bytes`, `Content-Range` exacto y `Cache-Control: private, no-store`.
  - Solicitud con byte inicial fuera de rango devuelve `416 Range Not Satisfiable`.
  - Intento de cerrar subida con un `providerObjectId` inexistente, ajeno a la carpeta ÁUREA o de tamaño distinto es rechazado por el Worker.
- **Benchmarks reales en Workers:** Registro documentado de `cpuTime` medido en `wrangler` y consumo constante de memoria durante streaming de archivos `> 200 MiB`.

### Fases 7–8 — Cartas Selladas y Migración Segura

- Intento de leer `body_markdown` o solicitar ticket de adjunto de una carta `sealed` antes de `unlock_at` (incluso adelantando el reloj del navegador del cliente): **denegado en servidor**.
- Intento del autor de editar `body_markdown` o adjuntos de una carta `sealed`: **denegado por trigger PostgreSQL**; intento del autor de pasar a `cancelled` antes de `unlock_at`: **permitido**.
- Simulacro de corrupción de bytes en destino durante migración entre proveedores: el verificador SHA-256 detecta discrepancia, aborta la conmutación y **mantiene intacto el archivo original**.
