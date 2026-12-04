# ÁUREA — Archivo Privado de Recuerdos

ÁUREA es una plataforma web progresiva (PWA) privada, editorial y cinematográfica diseñada exclusivamente para conservar los recuerdos compartidos de **dos personas**: fotografías, videos, álbumes, línea de tiempo, mapa opcional de recuerdos, estudio creativo y cartas selladas en el tiempo.

> **Estado actual del proyecto:** **Fases 0, 1 y 2 completadas** (especificación corregida v2, sistema de diseño _Cine Noche_ en Figma, andamiaje técnico, contratos de cuotas/seguridad, shells responsivos y documentación de gobernanza). **Fase 3+ pendiente de aprobación.** Consulta [`docs/progress.md`](docs/progress.md).

---

## Principios Rectores

1. **Privacidad estricta para dos personas:** Acceso cerrado a un máximo de 2 cuentas autorizadas, validado en servidor mediante políticas Row Level Security (RLS), tickets HMAC de vida corta y caché PWA limitada exclusivamente al _shell_ público (`no-store` para cualquier dato o binario privado).
2. **Presupuesto objetivo `$0 USD` (con honestidad operativa):** Arquitectura diseñada para operar dentro de capas gratuitas verificadas **sin vincular tarjetas de crédito ni cuentas de facturación**. ÁUREA **no promete gratuidad perpetua 100% garantizada** ante cambios comerciales futuros de proveedores externos, pero impone candados técnicos estrictos para impedir cobros accidentales:
   - **Google Drive API (cambio oficial del 1 de abril de 2027):** Operación exclusiva en **Standard Tier** (sin cuenta de Google Cloud Billing vinculada) y con alcance mínimo `drive.file`, contemplando además el _Workspace AI Tools Addendum_ (febrero de 2027). Jamás se activará _Scaled Tier_.
   - **Cloudflare R2 deshabilitado:** Exige tarjeta de pago en cuenta Cloudflare; bloqueado por `ZeroBudgetPolicy`.
   - **Backblaze B2 deshabilitado por defecto:** Solo habilitable manualmente como respaldo secundario opcional si se verifica cuenta gratuita con _Daily Caps_ estrictos en `$0.00`.
3. **Integridad de metadatos y archivos:** Fechas reales preservadas con origen explícito (`exif | manual | unknown`, jamás reemplazando fechas desconocidas con la fecha de subida), hashing SHA-256 incremental por chunks en Web Worker y prohibición de eliminar archivos de origen en migraciones sin verificación previa de hash en destino y autorización explícita.

---

## Stack Tecnológico

### Implementado en el repositorio (Fase 2)

- **Frontend:** Vue 3.5 (`<script setup lang="ts">`), TypeScript `~5.8`, Vite 7, Vue Router 4, Pinia 3.
- **Estilos e iconografía:** Tailwind CSS v4 (`@tailwindcss/vite`), tokens CSS del tema editorial _Cine Noche_ y `@lucide/vue` (`^1.0.0`, reemplazo oficial del paquete deprecado `lucide-vue-next`).
- **PWA segura:** `vite-plugin-pwa` (Workbox restringido únicamente a activos estáticos públicos de UI, `runtimeCaching: []`).
- **Calidad y pruebas:** ESLint 10 (_flat config_ con `vue/no-v-html: error`), Prettier 3, Vitest 5 + `@vue/test-utils` (`jsdom`) y Playwright (`desktop-chromium` y `mobile-chromium`).

### Planificado por fases aprobadas (Fase 3+)

- **Fase 3 (Auth, BD y OAuth):** Supabase (PostgreSQL + RLS + Auth + miniaturas optimizadas) y Cloudflare Workers (mediación OAuth 2.0 con PKCE `S256`, bóveda cifrada AES-256-GCM y tickets HMAC).
- **Fase 4 (PoC obligatorio de almacenamiento y streaming):** Subidas reanudables, validación real de CORS móvil, streaming `Range` (`206`/`416`) y medición empírica de CPU/RAM en Workers.
- **Fase 5–6 (Multimedia, Mapa y Estudio Creativo):** `konva` + `vue-konva`, detección real de contenedores en `MediaRecorder` (WebM vs MP4), `FFmpeg.wasm` con carga diferida bajo demanda y `MapLibre GL JS`.

---

## Comandos de Desarrollo

Requisitos previos: **Node.js >= 22 LTS** y `npm`.

```bash
# Instalar dependencias
npm install

# Servidor local de desarrollo (http://localhost:5173)
npm run dev

# Verificación estática de tipos TypeScript + Vue
npm run typecheck

# Linter estático (ESLint 10)
npm run lint

# Pruebas unitarias (Vitest)
npm run test:unit

# Compilación de producción
npm run build

# Pruebas End-to-End (Playwright sobre build de preview en puerto 4173)
npm run test:e2e
```

---

## Variables de Entorno y Frontera de Secretos

Copia `.env.example` a `.env.local` para desarrollo local.

- **Variables públicas del cliente (`VITE_*`):** Solo identificadores públicos de entorno (`VITE_APP_ENV`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_WORKER_API_URL`, `VITE_ZERO_BUDGET_MODE=true`).
- **Secretos exclusivos de servidor (Cloudflare Workers):** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `WORKER_TOKEN_ENCRYPTION_KEY`, `TICKET_HMAC_SECRET` y `SUPABASE_SERVICE_ROLE_KEY` se gestionan únicamente mediante `wrangler secret put` y **jamás deben llevar el prefijo `VITE_`** ni almacenarse en el repositorio.

---

## Flujo de Trabajo Git (Git Flow)

El repositorio sigue **Git Flow** estricto con **Conventional Commits**:

- `main`: versiones estables listas para producción.
- `develop`: rama de integración verificada.
- `feature/*`: ramas aisladas por dominio funcional o documental (trabajadas mediante `git worktree` cuando operan en paralelo).

Prefijos requeridos en commits: `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`.

---

## Índice de Documentación Técnica (`docs/`)

| Documento                                      | Propósito                                                                                                                                                                    |
| :--------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`docs/architecture.md`](docs/architecture.md) | Topología híbrida `$0`, PoC obligatorio de Fase 4, SHA-256 en Web Worker, métricas reales en Workers y salud de Supabase sin pings artificiales.                             |
| [`docs/storage.md`](docs/storage.md)           | Cambio de Google Drive API (1 abr 2027), fórmula `QuotaSnapshot` sin doble conteo, reserva 2 GiB, sesiones atómicas `FOR UPDATE`, huérfanos y migración segura.              |
| [`docs/google-oauth.md`](docs/google-oauth.md) | OAuth 2.0 con PKCE (`S256`), `state` de un solo uso, validación de identidad en callback, scope `drive.file` y ciclo revocable de `refresh_token`.                           |
| [`docs/security.md`](docs/security.md)         | Tickets HMAC cortos, verificación en servidor de propiedad de archivos, cartas selladas (`draft`/`sealed`), caché PWA `no-store`, redacción de logs y política de contenido. |
| [`docs/database.md`](docs/database.md)         | Esquema relacional PostgreSQL, invariante de 2 miembros, sesiones de subida, modelo de cartas, fechas honestas y políticas RLS.                                              |
| [`docs/deployment.md`](docs/deployment.md)     | Despliegue en Cloudflare Pages + Workers + Supabase Free, segregación de secretos, cabeceras HTTP y candados anti-facturación.                                               |
| [`docs/testing.md`](docs/testing.md)           | Estrategia de pruebas estáticas, unitarias, E2E y matriz de validación para el PoC de Fase 4 y seguridad RLS.                                                                |
| [`docs/decisions.md`](docs/decisions.md)       | Registro de decisiones arquitectónicas (ADRs): `@lucide/vue`, ESLint 10, `konva + vue-konva`, `MediaRecorder` + `FFmpeg.wasm` diferido y Git Flow.                           |
| [`docs/roadmap.md`](docs/roadmap.md)           | Hoja de ruta completa Fases 0–8 con criterios de entrada, entregables y puertas Go/No-Go.                                                                                    |
| [`docs/progress.md`](docs/progress.md)         | Estado real auditable del proyecto: qué está completado en Fases 0–2 y qué permanece pendiente para Fase 3+.                                                                 |
