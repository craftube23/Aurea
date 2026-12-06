# ÁUREA — Archivo Cinematográfico y Privado de Recuerdos

![Estado](https://img.shields.io/badge/Fase_Actual-Fase_3_Completada-D4A373?style=flat-square&labelColor=171513)
![Vue 3](https://img.shields.io/badge/Vue-3.5_+_TypeScript_5.8-7A9E7E?style=flat-square&labelColor=171513)
![Tailwind v4](https://img.shields.io/badge/Tailwind_CSS-v4_Cine_Noche-D4A373?style=flat-square&labelColor=171513)
![Presupuesto](https://img.shields.io/badge/Presupuesto_Objetivo-%240_USD-7A9E7E?style=flat-square&labelColor=171513)

**ÁUREA** es una aplicación web progresiva (PWA) privada, íntima y editorial diseñada exclusivamente para **dos personas**. Más que una galería convencional, es una bóveda multimedia compartida para conservar, revelar, editar y revivir fotografías, videos, collages, historias estilo _Stories_, cartas selladas en el tiempo, fechas especiales y un mapa privado de lugares significativos.

- 🎨 **Diseño UI/UX y Prototipo Navegable en Figma:** [ÁUREA — Sistema de Diseño, 18 Vistas Desktop, 11 Vistas Mobile y Desgloses](https://www.figma.com/design/HSyaYVaZMg0K1vC3FseJMv)
- 📍 **Estado actual:** **Fases 0, 1, 2 y 3 completadas** (viabilidad y seguridad v2, sistema de diseño _Cine Noche_, contratos de almacenamiento `$0`, shells responsivos, migraciones PostgreSQL de 22 tablas + RLS forzada, autenticación privada para 2 miembros con 2FA TOTP, vistas de perfil/seguridad y guardia backend en Cloudflare Workers). **Fase 4 (Almacenamiento Principal Google Drive + PoC obligatorio) pendiente de aprobación.** Consulta [`docs/progress.md`](docs/progress.md).

---

## Tabla de Contenidos

1. [Visión y Dirección Creativa](#1-visión-y-dirección-creativa)
2. [Arquitectura del Sistema y Almacenamiento Híbrido ($0)](#2-arquitectura-del-sistema-y-almacenamiento-híbrido-0)
3. [Módulos y Pantallas de la Plataforma](#3-módulos-y-pantallas-de-la-plataforma)
4. [Seguridad, Privacidad y Candados de Presupuesto Cero](#4-seguridad-privacidad-y-candados-de-presupuesto-cero)
5. [Stack Tecnológico](#5-stack-tecnológico)
6. [Estructura Modular del Repositorio](#6-estructura-modular-del-repositorio)
7. [Instalación, Desarrollo y Pruebas](#7-instalación-desarrollo-y-pruebas)
8. [Flujo de Trabajo Git Flow](#8-flujo-de-trabajo-git-flow)
9. [Hoja de Ruta por Fases](#9-hoja-de-ruta-por-fases)
10. [Índice de Documentación Técnica (`docs/`)](#10-índice-de-documentación-técnica-docs)

---

## 1. Visión y Dirección Creativa

ÁUREA adopta la estética **Cine Íntimo & Editorial**, inspirada en libros fotográficos analógicos y salas de proyección nocturna, evitando plantillas genéricas o saturación visual para que la luz y las fotografías sean protagonistas:

- **Paleta _Cine Noche_:** Lienzo obsidiana (`#0E0D0C`), superficies espresso (`#171513`, `#211E1B`), tipografía marfil (`#F5F0E8`), acento ámbar dorado (`#D4A373`), terracota suave (`#C97B63`) y salvia (`#7A9E7E`).
- **Sistema Tipográfico:**
  - _Cormorant Garamond_ para titulares editoriales, recuerdos destacados y cartas.
  - _Plus Jakarta Sans_ para interfaz, controles y lectura fluida.
  - _JetBrains Mono_ para fechas y horas exactas de captura EXIF, códigos de tiempo y métricas técnicas.
- **Adaptación Responsiva Real:**
  - **Desktop (`>= 1100px`):** Barra lateral completa de `240px` y cuadrículas amplias.
  - **Tablet (`768px – 1099px`):** Colapso automático a _rail_ compacto de íconos (`72px`) expandible bajo demanda.
  - **Mobile (`< 768px`):** Barra inferior táctil de 5 accesos (`Inicio`, `Galería`, `+ Subir`, `Estudio`, `Nosotros`) y hojas modales inferiores (_bottom sheets_).

---

## 2. Arquitectura del Sistema y Almacenamiento Híbrido ($0)

La aplicación separa estrictamente los **metadatos relacionales** (Supabase PostgreSQL con RLS) del **almacenamiento binario pesado** (cuentas Google Drive conectadas voluntariamente por cada miembro mediante el permiso mínimo no sensible `drive.file`), presentando todo como una única galería unificada.

```mermaid
flowchart LR
    subgraph Cliente["Frontend PWA (Vue 3 + TS + Tailwind v4)"]
        UI["Vistas ÁUREA (Desktop · Tablet · Mobile)"]
        WORKER_HASH["Web Worker (SHA-256 por chunks + EXIF)"]
        STUDIO["Estudio Diferido (Konva + MediaRecorder / FFmpeg.wasm)"]
    end

    subgraph Edge["Cloudflare Pages + Workers"]
        API["Worker Seguro (PKCE OAuth + Tickets HMAC + Cuotas)"]
    end

    subgraph Datos["Supabase (Plan Gratuito)"]
        AUTH["Supabase Auth (2 Usuarios Autorizados + 2FA TOTP)"]
        PG[("PostgreSQL + Políticas RLS")]
        THUMBS["Supabase Storage (Solo Miniaturas WebP <= 900 MB)"]
    end

    subgraph Almacenamiento["Proveedores Multimedia Híbridos"]
        GD1["Google Drive Usuario 1 (drive.file · Reserva >= 2 GiB)"]
        GD2["Google Drive Usuario 2 (drive.file · Reserva >= 2 GiB)"]
        B2["Backblaze B2 (Secundario Opcional · Apagado por defecto)"]
    end

    UI -->|"Sesión JWT + Consultas RLS"| AUTH
    UI -->|"Metadatos"| PG
    UI -->|"Miniaturas firmadas"| THUMBS
    WORKER_HASH -->|"Reserva atómica + Init"| API
    API -->|"Sesión Resumable + Verificación"| GD1 & GD2
    WORKER_HASH -->|"Subida directa por chunks"| GD1
    API -.->|"Opcional con Daily Caps $0"| B2
```

### Cálculo exacto de cuotas sin doble conteo (`QuotaSnapshot`)

Cuando Google Drive reporta el espacio utilizado (`usage`), ese valor **ya incluye** los archivos guardados por ÁUREA dentro de esa cuenta. Nuestro motor `computeQuotaSnapshot` separa matemáticamente:

- `externalUsedBytes = max(0, providerReportedUsedBytes - aureaCommittedBytes)`
- `effectiveUsedBytes = max(providerReportedUsedBytes, externalUsedBytes + aureaCommittedBytes)`
- `safeFreeBytes = max(0, totalLimitBytes - effectiveUsedBytes - personalReserveBytes - pendingReservationsBytes)`

Garantizando al menos **2 GiB libres intocables** para uso personal en cada cuenta Google Drive y reservando capacidad de forma atómica (`upload_sessions`) antes de subir cualquier archivo.

---

## 3. Módulos y Pantallas de la Plataforma

| Ruta                | Módulo                         | Propósito Principal                                                                                                                                               |
| ------------------- | ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/login`            | **Acceso Privado**             | Inicio de sesión exclusivo para las 2 cuentas autorizadas + login opcional Google solo identidad (`openid email profile`).                                        |
| `/recuperar-clave`  | **Recuperación de Clave**      | Solicitud de enlace seguro y actualización de contraseña (`>= 12` caracteres).                                                                                    |
| `/verificacion-2fa` | **Desafío 2FA TOTP**           | Verificación de código de 6 dígitos para elevar la sesión de `aal1` a `aal2`.                                                                                     |
| `/perfil`           | **Perfil y Espacio de Pareja** | Perfil individual con avatar privado, estado de slots (`user_1` / `user_2`), enrolamiento 2FA TOTP y cierre de sesión global.                                     |
| `/inicio`           | **Dashboard de Recuerdos**     | Contador de días juntos, _"Un día como hoy"_, historias recientes, próximos hitos y resumen de cuota.                                                             |
| `/galeria`          | **Galería Multimedia**         | Cuadrícula adaptable con búsqueda, filtros combinables, favoritos, selección múltiple y papelera.                                                                 |
| `/subir`            | **Subida Inteligente EXIF**    | Extracción real de fecha/hora original (marcando `unknown` si no existe, jamás inventando la fecha actual) y detección de duplicados SHA-256.                     |
| `/linea-de-tiempo`  | **Línea de Tiempo**            | Historia cronológica navegable por años, meses, capítulos y acontecimientos.                                                                                      |
| `/albumes`          | **Álbumes y Eventos**          | Colecciones personalizadas y agrupaciones por fechas sin duplicar archivos físicos.                                                                               |
| `/recuerdos`        | **Proyector Estilo Stories**   | Presentación inmersiva con efecto _Ken Burns_, música opcional y respeto a `prefers-reduced-motion`.                                                              |
| `/mapa`             | **Mapa de Recuerdos**          | Lugares especiales sobre `MapLibre GL` + `OpenFreeMap` (`$0`), con ubicación 100% opcional y cero rastreo en vivo.                                                |
| `/estudio`          | **Estudio Creativo**           | **Editor de Fotos** y **Collages** (`Konva`) con versionado no destructivo + **Editor de Videos** en 2 niveles (`MediaRecorder` nativo y `FFmpeg.wasm` diferido). |
| `/cartas`           | **Cartas y Dedicatorias**      | Borradores editables y **cartas selladas** bloqueadas en servidor (texto y adjuntos) hasta `unlock_at`, con opción de cancelación por el autor.                   |
| `/calendario`       | **Calendario Especial**        | Aniversarios, tradiciones, cuentas regresivas y preferencias individuales de aviso.                                                                               |
| `/suenos`           | **Sueños y Planes**            | Lista compartida de metas y viajes vinculables a fotografías y videos al cumplirse.                                                                               |
| `/almacenamiento`   | **Administrador Híbrido ($0)** | Estado real por proveedor y por usuario, reserva personal, duplicados, reconciliación de huérfanos, migraciones seguras y respaldos.                              |
| `/configuracion`    | **Privacidad y Cuenta**        | Perfiles, seguridad 2FA, estado de salud de servicios (`paused`/`degraded`) y preferencias PWA.                                                                   |

---

## 4. Seguridad, Privacidad y Candados de Presupuesto Cero

- **Sin promesas falsas de gratuidad perpetua:** Ningún proveedor externo garantiza gratuidad eterna. ÁUREA protege el objetivo de **`$0 USD/mes`** prohibiendo vincular cuentas de facturación sin autorización y deshabilitando automáticamente cualquier proveedor cuyas condiciones cambien:
  - **Google Drive API (vigencia 1 de abril de 2027):** Operación estricta en **Standard Tier** (sin cuenta de Google Cloud Billing vinculada; ante picos devuelve `429` sin facturar). Prohibido activar _Scaled Tier_.
  - **Cloudflare R2 deshabilitado:** Exige tarjeta de pago en cuenta Cloudflare.
  - **Supabase sin pings artificiales:** Solo se ejecutan tareas con propósito funcional legítimo; si el proyecto gratuito entra en pausa por inactividad, la app detecta `project_paused` y guía la restauración limpia.
- **Google OAuth desacoplado y resiliente:** Separación estricta entre el login opcional de la aplicación (`openid email profile`, jamás `drive.file`) y la futura vinculación de almacenamiento en Google Drive (`drive.file` con PKCE `S256`, `state` de un solo uso y manejo de `invalid_grant` → `reauth_required`).
- **Seguridad desde el diseño:** Esquema `private` revocado a clientes, RLS forzada en las 22 tablas PostgreSQL, guardia backend en Cloudflare Workers (`workers/auth/`) con CORS restrictivo, rate limiting, `Cache-Control: private, no-store` y `Server-Timing` real, 2FA TOTP (`aal1` → `aal2`), tickets HMAC-SHA256 de vida corta (Fase 4), `vue/no-v-html: error`, sanitizador de logs (`redactor.ts`) y Service Worker PWA que **jamás** cachea datos privados.

---

## 5. Stack Tecnológico

- **Frontend Core:** Vue `3.5`, TypeScript `~5.8`, Vite `7`, Vue Router `4`, Pinia `3`, `@supabase/supabase-js` (PKCE + MFA TOTP).
- **UI & Estilos:** Tailwind CSS `v4` (`@tailwindcss/vite`), variables CSS _Cine Noche_, `@lucide/vue`, `vite-plugin-pwa`.
- **Backend & Datos (Fase 3 implementada):** Migraciones PostgreSQL + RLS en `supabase/` y guardia HTTP en Cloudflare Workers (`workers/auth/`).
- **Calidad y Testing:** ESLint `10`, Prettier `3`, Vitest `5` + `@vue/test-utils` (`jsdom`), Playwright (`desktop-chromium` 1440×900 y `mobile-chromium` 390×844).
- **Integraciones por fase aprobada (Fase 4+):** Google Drive API v3 (`drive.file`), Supabase Storage para miniaturas WebP, `exifr`, `konva` + `vue-konva`, `@ffmpeg/ffmpeg` (carga diferida) y `maplibre-gl`.

---

## 6. Estructura Modular del Repositorio

```text
AUREA/
├── docs/                       # Arquitectura, seguridad, cuotas $0, OAuth, BD, ADRs y progreso
├── public/                     # Activos estáticos públicos del shell (favicon.svg)
├── src/
│   ├── assets/styles/          # Tokens CSS Cine Noche extraídos de Figma (tokens.css)
│   ├── components/ui/          # Kit UI accesible (Button, Chip, Input, Card, Badge, Modal, StateCard)
│   ├── composables/            # Reactividad de viewport (Desktop / Tablet Rail / Mobile)
│   ├── features/               # Módulos de dominio (auth + 2FA, dashboard, gallery, timeline, albums,
│   │                           # memories, photo-editor, collage-editor, video-editor, letters,
│   │                           # calendar, bucket-list, map, storage-manager, settings + perfil)
│   ├── layouts/                # AppShellDesktop, AppShellMobile, AuthLayout y WorkspaceLayout
│   ├── router/                 # Rutas con carga diferida y guardias de sesión/2FA (guards.ts)
│   ├── services/               # Servicios desacoplados (auth/authService, database/supabaseClient,
│   │                           # storage/quotas, adapters, database/health, security/redactor)
│   ├── stores/                 # Estado global Pinia (auth + 2FA + pareja, navegación, preferencias)
│   ├── types/                  # Contratos TypeScript (Profile, QuotaSnapshot, MediaItem, Letter...)
│   └── utils/                  # Formateadores de bytes, fechas y contadores
├── supabase/                   # Migraciones SQL (0001-0002), políticas RLS (0003) y semillas (0004)
├── workers/                    # Cloudflare Workers: wrangler.toml, auth/ (Fase 3) y oauth/storage (Fase 4)
├── tests/
│   ├── unit/                   # Suite Vitest (UI, cuotas $0, SQL/RLS, Auth/2FA, Worker Auth, router)
│   └── e2e/                    # Suite End-to-End Playwright (Desktop y Mobile)
├── .env.example                # Plantilla limpia sin secretos reales
├── eslint.config.js            # Reglas estrictas TypeScript + Vue (prohibido v-html)
├── playwright.config.ts        # Configuración E2E multidispositivo
├── vite.config.ts              # Build + PWA segura (exclusión total de rutas privadas)
└── vitest.config.ts            # Configuración de pruebas unitarias
```

---

## 7. Instalación, Desarrollo y Pruebas

Requisitos previos: **Node.js >= 22 LTS** y **npm >= 10**.

```bash
# 1. Instalar dependencias
npm install

# 2. Configurar variables públicas locales (sin credenciales opera honestamente en modo 'unconfigured')
cp .env.example .env.local

# 3. Levantar entorno de desarrollo (http://localhost:5173)
npm run dev

# 4. Verificar tipos TypeScript, linter, tests unitarios y compilación de producción
npm run typecheck
npm run lint
npm run test:unit
npm run build

# 5. Ejecutar pruebas E2E multidispositivo con Playwright
npm run test:e2e
```

---

## 8. Flujo de Trabajo Git Flow

El desarrollo se organiza bajo **Git Flow** con **Conventional Commits** para mantener trazabilidad completa y permitir revertir cualquier entrega de forma aislada:

- **`main`:** Hitos estables validados e integrados.
- **`develop`:** Rama principal de integración continua entre fases.
- **`feature/*`:** Ramas atómicas por subsistema fusionadas en `develop` mediante `git merge --no-ff` (`feature/core-scaffold`, `feature/design-tokens-ui`, `feature/modular-contracts`, `feature/layouts-routing`, `feature/architecture-docs`, `feature/phase2-qa`, `feature/db-schema-and-rls`, `feature/auth-frontend-and-2fa`, `feature/worker-backend-auth`, `feature/phase3-docs`).

Convención de mensajes: `feat(scope): ...`, `fix(scope): ...`, `docs(scope): ...`, `test(scope): ...`, `chore(scope): ...`.

---

## 9. Hoja de Ruta por Fases

- [x] **Fase 0 — Análisis y viabilidad técnica (v2 corregida):** Cuotas reales, cambios Google Drive API abr 2027, seguridad OAuth y presupuesto `$0`.
- [x] **Fase 1 — Diseño UI/UX en Figma:** Identidad _Cine Íntimo & Editorial_, sistema de diseño, 18 vistas Desktop, 11 vistas Mobile y desgloses interactivos.
- [x] **Fase 2 — Fundamentos técnicos:** Proyecto Vue 3 + TS + Tailwind v4, tokens Figma, kit UI, contratos y calculadora `$0`, layouts responsivos, tests y documentación.
- [x] **Fase 3 — Autenticación y base de datos:** Esquema PostgreSQL de 22 tablas + `private`, políticas RLS forzadas, Supabase Auth (2 miembros + 2FA TOTP), rutas `/recuperar-clave`, `/verificacion-2fa`, `/perfil` y guardia backend en Cloudflare Workers.
- [ ] **Fase 4 — Almacenamiento principal (con PoC obligatorio · siguiente paso pendiente de aprobación):** Google OAuth PKCE (`drive.file`), subidas reanudables CORS, streaming `Range` (`206`/`416`) y medición real en Workers.
- [ ] **Fase 5 — Galería multimedia:** Subida EXIF honesta, hashing incremental en Worker, miniaturas WebP, filtros y álbumes.
- [ ] **Fase 6 — Almacenamiento híbrido:** `StorageManager`, segunda cuenta Drive, reconciliación de huérfanos, respaldos y migraciones seguras.
- [ ] **Fase 7 — Experiencia de recuerdos:** Dashboard vivo, línea de tiempo, motor determinista de recuerdos y proyector estilo _Stories_.
- [ ] **Fase 8 & 9 — Estudio creativo (Fotos, Collages y Videos):** `Konva` diferido + versiones no destructivas + editor de video en 2 niveles.
- [ ] **Fase 10, 11 & 12 — Vida compartida, PWA y estabilización:** Cartas selladas, calendario, sueños, mapa `MapLibre`, despliegue HTTPS y auditoría integral.

---

## 10. Índice de Documentación Técnica (`docs/`)

| Archivo                                        | Contenido                                                                                                                     |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| [`docs/architecture.md`](docs/architecture.md) | Topología general, PoC de archivos grandes, hashing en Web Worker, métricas reales en Workers y resiliencia de Supabase.      |
| [`docs/storage.md`](docs/storage.md)           | Google Drive API (abril 2027), `QuotaSnapshot` sin doble conteo, reservas atómicas, huérfanos, respaldos y migraciones.       |
| [`docs/google-oauth.md`](docs/google-oauth.md) | Flujo PKCE `S256`, `state` único, validación de identidad en callback y recuperación ante revocación o `invalid_grant`.       |
| [`docs/security.md`](docs/security.md)         | Modelo de amenazas, RLS, tickets HMAC, bloqueo en servidor de cartas selladas y adjuntos, PWA `no-store` y redacción de logs. |
| [`docs/database.md`](docs/database.md)         | Modelo relacional de las 22 tablas PostgreSQL, restricciones de integridad, índices y políticas de acceso.                    |
| [`docs/deployment.md`](docs/deployment.md)     | Despliegue en Cloudflare Pages/Workers y Supabase Free sin cuentas de facturación vinculadas.                                 |
| [`docs/testing.md`](docs/testing.md)           | Matriz de pruebas unitarias, integración y los 23 escenarios E2E obligatorios.                                                |
| [`docs/decisions.md`](docs/decisions.md)       | Registro de Decisiones de Arquitectura (ADRs) y sustituciones tecnológicas justificadas.                                      |
| [`docs/roadmap.md`](docs/roadmap.md)           | Entregables y criterios de aceptación por cada fase del proyecto.                                                             |
| [`docs/progress.md`](docs/progress.md)         | Bitácora honesta y verificable del avance real fase por fase.                                                                 |
