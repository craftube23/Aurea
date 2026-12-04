# Registro de Progreso Real del Proyecto

Este documento mantiene una bitácora honesta y verificable del estado real de implementación de ÁUREA. No se declaran como terminadas integraciones externas que pertenecen a fases posteriores.

---

## Estado Global Actual

- **Versión base del repositorio:** `0.3.0`
- **Fases completadas:** **Fase 0, Fase 1, Fase 2 y Fase 3**
- **Fases pendientes:** **Fase 4 a Fase 8** (_Fase 4 — Almacenamiento Principal Google Drive + PoC obligatorio pendiente de revisión y aprobación antes de iniciar_)

---

## Hitos Completados

### Fase 0 — Especificación Técnica v2 y Gobernanza `$0 USD` (Completada)

- Incorporación de las 9 salvaguardas arquitectónicas: presupuesto objetivo `$0 USD` adaptado a las políticas de Google Drive API del **1 de abril de 2027** (_Standard Tier_ sin Cloud Billing), bloqueo de Cloudflare R2 y Backblaze B2 apagado por defecto; `QuotaSnapshot` sin doble conteo con reserva mínima de `2 GiB` y `FOR UPDATE`; OAuth PKCE `S256` resiliente (`drive.file`); puerta de PoC obligatorio en Fase 4; tickets HMAC cortos, bloqueo en servidor de cartas selladas, caché PWA exclusiva para UI pública, redacción de logs y tolerancia cero ante material ilícito.

### Fase 1 — Diseño UI/UX Editorial _Cine Noche_ en Figma (Completada)

- Sistema de diseño oscuro cálido aprobado, escalas tipográficas (`Cormorant Garamond`, `Plus Jakarta Sans`, `JetBrains Mono`), kit de componentes y maquetas responsivas Desktop/Mobile (`D01–D18`, `M01+`).

### Fase 2 — Andamiaje, Sistema UI, Contratos `$0`, Shells y Documentación (Completada)

- **Andamiaje y Calidad (`feature/core-scaffold`):** Vue 3.5, TypeScript `~5.8`, Vite 7, Tailwind CSS v4, `@lucide/vue`, `vite-plugin-pwa` restringido a activos públicos, ESLint 10 (`vue/no-v-html: error`), Prettier, Vitest 5 y Playwright.
- **Tokens y Kit UI (`feature/design-tokens-ui`):** Variables CSS _Cine Noche_, componentes accesibles (`AureaButton`, `AureaChip`, `AureaInput`, `AureaCard`, `AureaBadge`, `AureaStateCard` con modo `paused`, `AureaModal`) y `tests/unit/ui-components.spec.ts`.
- **Contratos, Cuotas y Seguridad (`feature/modular-contracts`):** `.env.example`, contratos en `src/types/`, `computeQuotaSnapshot` + `ZeroBudgetPolicy`, salud pasiva de Supabase, detector de `MediaRecorder`, `redactor.ts` y `tests/unit/quota-and-security.spec.ts`.
- **Layouts y Rutas (`feature/layouts-routing`):** Shells responsivos Desktop/Tablet/Mobile, stores Pinia, rutas diferidas y `tests/unit/router-and-shells.spec.ts`.
- **Documentación Base (`feature/architecture-docs`):** `README.md` y los 10 documentos técnicos en `docs/`.

### Fase 3 — Autenticación Privada, 2FA TOTP, Esquema PostgreSQL/RLS y Guardia Backend (Completada)

- **Esquema Relacional de 22 Tablas y RLS (`feature/db-schema-and-rls`):** Migraciones deterministas en `supabase/` (`0001_private_allowlist_and_vault.sql`, `0002_relational_schema_22_tables.sql`, `0003_rls_policies.sql`, `0004_seed_providers.sql`) con esquema `private` revocado a clientes, bloqueo de registro público vía trigger sobre `private.authorized_emails`, invariante de 2 miembros (`user_1` / `user_2`), `ENABLE` + `FORCE ROW LEVEL SECURITY` en las 22 tablas, candados de servidor sobre `letters` y `letter_attachment` antes de `unlock_at`, RPCs `reserve_upload_capacity` (`FOR UPDATE` sin doble conteo), `list_couple_letter_envelopes` y `cancel_sealed_letter`, semilla `$0` y suite `tests/unit/sql-schema-and-rls.spec.ts`.
- **Autenticación Frontend, 2FA TOTP y Perfiles (`feature/auth-frontend-and-2fa`):** Cliente Supabase PKCE (`supabaseClient.ts`), `authService.ts` y store `useAuthStore` con separación estricta entre login opcional Google (`openid email profile`, jamás `drive.file`) y futura conexión Drive, flujo completo 2FA TOTP (`aal1` → `aal2` con QR seguro en `<img>`), revocación automática ante terceros (`unauthorized_member`), carga privada de avatares validados (`<= 2 MiB` con URL firmada), guardias de ruta y vistas editoriales en `/login`, `/recuperar-clave`, `/verificacion-2fa` y `/perfil`, operando honestamente en estado `unconfigured` cuando no se proveen credenciales en `.env.local`, verificado en `tests/unit/auth-frontend.spec.ts`.
- **Guardia Backend en Cloudflare Workers (`feature/worker-backend-auth`):** Configuración limpia en `workers/wrangler.toml` (`ZERO_BUDGET_MODE = "true"`, sin R2 ni crons artificiales) y endpoints en `workers/auth/` (`GET /api/auth/me`, `POST /api/auth/logout-audit`) con CORS restrictivo (`ALLOWED_ORIGINS`), `SlidingWindowRateLimiter` (`429` + `Retry-After`), verificación en servidor de JWT + `aal2` + pertenencia a `couple_members`, detección de `project_paused` (`503`), `Cache-Control: private, no-store`, telemetría real `Server-Timing` (`performance.now()`), logs redactados y suite `tests/unit/worker-auth-guard.spec.ts`.
- **Documentación de Arquitectura y Seguridad (`feature/phase3-docs`):** Actualización de `README.md`, `docs/database.md`, `docs/security.md`, `docs/testing.md` y `docs/progress.md`.

---

## Alcance Explícitamente Pendiente (Fase 4+)

Manteniendo trazabilidad honesta, los siguientes bloques **aguardan aprobación explícita para iniciar la Fase 4**:

- **Fase 4 — Almacenamiento Principal Google Drive + PoC Obligatorio:** Flujo OAuth PKCE independiente con scope `drive.file` en Google Cloud _Standard Tier_ (`workers/oauth/`), bóveda AES-256-GCM en `private.oauth_token_vault`, tickets HMAC cortos y ejecución empírica del PoC obligatorio (subidas reanudables multiparte, CORS móvil en iOS Safari / Android Chrome, streaming `Range` `206`/`416`, verificación de propiedad al cerrar subidas y medición real de CPU/RAM en Workers).
- **Despliegue con credenciales reales:** Aplicación de las migraciones `0001–0004` sobre el proyecto Supabase Free del usuario y publicación de Workers con secretos vía `wrangler secret put`.
- **Fases 5 a 8+:** Subida EXIF e indexación real de galería con miniaturas WebP, `StorageManager` multi-cuenta, reconciliación de huérfanos/migraciones, motor de recuerdos/Stories, estudio creativo diferido (`Konva` + `FFmpeg.wasm`) y mapa privado `MapLibre GL JS`.
