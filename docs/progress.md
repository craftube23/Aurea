# Registro de Progreso Real del Proyecto

Este documento mantiene una bitácora honesta y verificable del estado real de implementación de ÁUREA. No se declaran como terminadas integraciones externas que pertenecen a fases posteriores.

---

## Estado Global Actual

- **Versión base del repositorio:** `0.2.0`
- **Fases completadas:** **Fase 0, Fase 1 y Fase 2**
- **Fases pendientes:** **Fase 3 a Fase 8** (_pendientes de revisión y aprobación antes de iniciar_)

---

## Hitos Completados

### Fase 0 — Especificación Técnica v2 y Gobernanza `$0 USD` (Completada)

- Revisión integral de arquitectura incorporando las 9 correcciones obligatorias:
  1. Política honesta de presupuesto objetivo `$0 USD` contemplando el cambio oficial de Google Drive API del **1 de abril de 2027** (_Standard Tier_ sin Cloud Billing vs _Scaled Tier_ de pago y _Workspace AI Tools Addendum_ de febrero de 2027), bloqueo de Cloudflare R2 y Backblaze B2 deshabilitado inicialmente con _Daily Caps_ `$0`.
  2. Ecuación exacta de `QuotaSnapshot` libre de doble conteo, reserva personal mínima de `2 GiB` por cuenta Drive y sesiones atómicas `upload_sessions` con `FOR UPDATE`.
  3. Ciclo de vida realista de `refresh_token` revocables en Google OAuth, PKCE (`S256`), `state` de un solo uso, validación de identidad en callback y alcance mínimo `drive.file`.
  4. Puerta de PoC obligatorio en Fase 4 para subidas reanudables, CORS móvil, `Range` (`206`/`416`), _seeking_, renovación de tickets, SHA-256 por chunks en Web Worker, medición real en Cloudflare Workers y prohibición de pings artificiales a Supabase (`project_paused`).
  5. Seguridad de extremo a servidor: tickets HMAC cortos, validación de propiedad al cerrar subidas, cartas editables en `draft` y bloqueadas en servidor al pasar a `sealed` hasta `unlock_at` (con cancelación), caché PWA exclusiva para UI pública (`no-store` en privados), sanitización de logs y prohibición absoluta de imágenes íntimas de menores.

### Fase 1 — Diseño UI/UX Editorial _Cine Noche_ en Figma (Completada)

- Definición aprobada del sistema visual oscuro cálido, escalas tipográficas (`Cormorant Garamond`, `Plus Jakarta Sans`, `JetBrains Mono`), componentes reutilizables y maquetas responsivas Desktop/Mobile (`D01–D18`, `M01+`).

### Fase 2 — Andamiaje, Sistema UI, Contratos `$0`, Shells y Documentación (Completada)

- **Repositorio y Git Flow (`feature/core-scaffold` → `develop`):** Inicialización con Vue 3.5, TypeScript `~5.8`, Vite 7, Tailwind CSS v4, `@lucide/vue` (reemplazo justificado del paquete deprecado `lucide-vue-next`), `vite-plugin-pwa` restringido a activos públicos, ESLint 10 (_flat config_ con `vue/no-v-html: error`), Prettier, Vitest 5 y Playwright.
- **Sistema de Diseño y Componentes (`feature/design-tokens-ui`):** Variables CSS y `@theme` fieles a _Cine Noche_ + componentes accesibles (`AureaButton`, `AureaChip`, `AureaInput`, `AureaCard`, `AureaBadge`, `AureaStateCard` con soporte `paused`, `AureaModal`) y pruebas unitarias en `tests/unit/ui-components.spec.ts`.
- **Contratos Modulares, Cuotas y Seguridad (`feature/modular-contracts`):** Plantilla segura `.env.example`, contratos estrictos en `src/types/`, calculadora `computeQuotaSnapshot` sin doble conteo + `ZeroBudgetPolicy`, interfaces de adaptadores/migraciones, diagnóstico de salud de Supabase sin pings artificiales, detector real de `MediaRecorder`/dispositivo, sanitizador de logs `redactor.ts`, estructura base `supabase/` y `workers/`, y pruebas exhaustivas en `tests/unit/quota-and-security.spec.ts`.
- **Layouts Responsivos y Enrutamiento (`feature/layouts-routing`):** Breakpoints reactivos Desktop/Tablet/Mobile, `AppShellDesktop`, `AppShellMobile`, `AuthLayout`, `WorkspaceLayout`, stores Pinia, rutas con carga diferida (`lazy-loaded`) fieles al diseño editorial y pruebas en `tests/unit/router-and-shells.spec.ts`.
- **Documentación Técnica y Gobernanza (`feature/architecture-docs`):** Creación de `README.md` y los 10 documentos normativos en `docs/` (`architecture.md`, `database.md`, `security.md`, `storage.md`, `google-oauth.md`, `deployment.md`, `roadmap.md`, `testing.md`, `decisions.md`, `progress.md`).

---

## Alcance Explícitamente Pendiente (Fase 3+)

En cumplimiento de la regla de honestidad técnica de Fase 2, los siguientes elementos **aún no están conectados a servicios externos en vivo** y aguardan aprobación para Fase 3+:

- Migraciones SQL ejecutadas contra un proyecto Supabase activo y autenticación real de sesión (`Fase 3`).
- Implementación ejecutable de Cloudflare Workers (`workers/auth`, `workers/oauth`, `workers/storage`) y vinculación OAuth real con Google Cloud Console en _Standard Tier_ (`Fases 3 y 4`).
- PoC empírico de subidas reanudables, CORS móvil, streaming `Range` (`206`/`416`) y medición real de CPU/RAM en Workers (`Fase 4`).
- Persistencia real de galería, extracción EXIF en cola de subida, `MapLibre GL JS` (`Fase 5`), editores `konva + vue-konva` y `FFmpeg.wasm` diferido (`Fase 6`), motor de cartas selladas en servidor (`Fase 7`) y reconciliador de huérfanos/migraciones (`Fase 8`).
