# Hoja de Ruta del Proyecto (Roadmap Fases 0–8)

ÁUREA avanza por fases secuenciales auditables. **Ninguna fase posterior a la Fase 2 se inicia sin verificación técnica y aprobación explícita.**

---

## Resumen de Estado Actual

| Fase       | Nombre                                                                           | Estado                    |
| :--------- | :------------------------------------------------------------------------------- | :------------------------ |
| **Fase 0** | Auditoría Crítica de Arquitectura y Especificación Corregida v2                  | **Completada**            |
| **Fase 1** | Diseño Editorial _Cine Noche_ en Figma (Desktop + Mobile)                        | **Completada**            |
| **Fase 2** | Andamiaje Base, Contratos `$0`, Shells UI y Documentación Técnica                | **Completada**            |
| **Fase 3** | Autenticación Real, Esquema PostgreSQL + RLS y Google OAuth PKCE                 | _Pendiente de aprobación_ |
| **Fase 4** | **Puerta PoC Obligatoria:** Subidas Reanudables, CORS Móvil y Streaming `Range`  | _Pendiente de aprobación_ |
| **Fase 5** | Galería Multimedia, EXIF Honesto, Álbumes, Línea de Tiempo y Mapa Opcional       | _Pendiente de aprobación_ |
| **Fase 6** | Estudio Creativo (`konva + vue-konva`, `MediaRecorder` y `FFmpeg.wasm` diferido) | _Pendiente de aprobación_ |
| **Fase 7** | Cartas Selladas en Servidor, Calendario, Sueños & Planes y Reproductor           | _Pendiente de aprobación_ |
| **Fase 8** | Auditoría de Huérfanos, Migraciones Verificadas, E2E Integrales y Lanzamiento    | _Pendiente de aprobación_ |

---

## Detalle por Fase

### Fase 0 — Auditoría Crítica y Correcciones Arquitectónicas v2 (Completada)

- Incorporación de las **9 correcciones obligatorias**: presupuesto objetivo `$0 USD` honesto y cambio de Google Drive API del 1 de abril de 2027 (_Standard Tier_ sin Cloud Billing), ecuación `QuotaSnapshot` sin doble conteo + reserva personal de 2 GiB + reservas `FOR UPDATE`, `refresh_token` revocables con PKCE `S256` y `state` único, puerta PoC en Fase 4 + SHA-256 por chunks en Web Worker + medición real en Workers + prohibición de pings artificiales a Supabase, tickets HMAC + validación de propiedad en servidor + cartas selladas + PWA `no-store` + redacción de logs + política anti-CSAM, y selección justificada de librerías/Git Flow.

### Fase 1 — Sistema de Diseño _Cine Noche_ en Figma (Completada)

- Definición de tokens cromáticos oscuros cálidos (`#0E0D0C`, `#171513`, `#211E1B`, acento ámbar `#D4A373`), tipografía editorial (`Cormorant Garamond`, `Plus Jakarta Sans`, `JetBrains Mono`) y pantallas clave Desktop (`D01–D18`) y Mobile (`M01+`).

### Fase 2 — Andamiaje Base, Contratos `$0`, Shells UI y Gobernanza (Completada)

- Configuración real de Vue 3.5, TypeScript `~5.8`, Vite 7, Tailwind CSS v4, `@lucide/vue`, `vite-plugin-pwa` (solo UI pública), ESLint 10, Prettier, Vitest y Playwright sobre flujo Git Flow (`main` → `develop` → `feature/*`).
- Componentes UI base accesibles (incluyendo `AureaStateCard` con estado `paused`).
- Contratos estrictos TypeScript, calculadora pura `computeQuotaSnapshot` sin doble conteo, `ZeroBudgetPolicy`, detector `MediaRecorder`/capacidades, diagnóstico de salud de Supabase y redactor de secretos en logs, respaldados por pruebas unitarias reales.
- Shells responsivos (`AppShellDesktop`, `AppShellMobile`, `AuthLayout`, `WorkspaceLayout`), navegación reactiva y vistas estructurales honestas.
- Suite completa de documentación técnica en `README.md` y `docs/*.md`.

---

### Fase 3 — Autenticación Real, Base de Datos RLS y Google OAuth PKCE (Pendiente de aprobación)

- Creación de migraciones SQL en `supabase/migrations/` y políticas en `supabase/policies/` con restricción dura de 2 miembros (`couple_members`).
- Implementación de `workers/auth` y `workers/oauth`: flujo PKCE (`S256`), `state` atómico de un solo uso, validación de identidad (`sub`) en callback, cifrado AES-256-GCM de `refresh_token` y manejo real de `invalid_grant` vs degradación temporal.
- Primera medición real de `cpuTime` y memoria en Cloudflare Workers para operaciones WebCrypto (HMAC y AES-GCM).
- Conexión real de `LoginView`, guardias de navegación y panel de vinculación OAuth en `/almacenamiento`.

### Fase 4 — Puerta de PoC Obligatoria: Subidas, Streaming y Métricas Reales (Pendiente de aprobación)

> **Criterio Go/No-Go:** La Fase 5 no puede comenzar hasta aprobar el informe empírico de esta fase.

- Implementación del Web Worker de hashing SHA-256 incremental por chunks.
- Implementación de `workers/storage`: reservas atómicas `FOR UPDATE`, emisión/renovación de tickets HMAC cortos, validación en servidor de propiedad/tamaño al cerrar subida y proxy de streaming por rangos.
- Pruebas reales en escritorio, Safari iOS y Chrome Android validando:
  1. Subidas reanudables de archivos grandes y comportamiento real de CORS móvil (activando fallback por chunks si procede).
  2. Respuestas `206 Partial Content`, `416 Range Not Satisfiable` y _seeking_ fluido en video.
  3. Renovación de tickets HMAC sin interrupción.
  4. Medición real de CPU (`< 10 ms` plan Free) y RAM constante en Cloudflare Workers.

### Fase 5 — Galería Multimedia, EXIF Honesto, Álbumes, Timeline y Mapa (Pendiente de aprobación)

- Cola real de subida con extracción EXIF/QuickTime en cliente respetando `dateSource: 'exif' | 'manual' | 'unknown'` (jamás falseando fechas desconocidas con la fecha de subida) y generación de miniaturas optimizadas hacia `supabase_thumbs`.
- Galería filtrable con scroll virtualizado, visor cinematográfico, álbumes, eventos, línea de tiempo y mapa opcional (`MapLibre GL JS`) con privacidad GPS desactivada por defecto (`is_gps_shared = false`).

### Fase 6 — Estudio Creativo (Pendiente de aprobación)

- Integración diferida (_code-split_) de `konva + vue-konva` para el editor fotográfico y compositor de collages exportables al archivo privado.
- Grabadora e interfaz de video basada en la detección real de `MediaRecorder` (`WebM` vs `MP4`) e integración bajo demanda de `FFmpeg.wasm` solo en dispositivos compatibles cuando se requiera recorte/conversión.

### Fase 7 — Cartas Selladas, Calendario, Sueños y Reproductor de Recuerdos (Pendiente de aprobación)

- Flujo completo de cartas en servidor (`draft` editable por autor → `sealed` bloqueado en texto y adjuntos hasta `unlock_at` con opción única de `cancelled` → `unlocked` al cumplirse hora del servidor).
- Calendario de aniversarios/hitos, lista interactiva de sueños compartidos (`bucket_list_items`) y reproductor narrativo de recuerdos.

### Fase 8 — Resiliencia, Huérfanos, Migraciones y Cierre E2E (Pendiente de aprobación)

- Exportador/verificador de respaldos JSON de metadatos.
- Escáner de huérfanos (`orphan_audit_logs`) y asistente de migración segura entre proveedores (copia → verificación SHA-256 en destino → cambio de puntero → borrado en origen solo con autorización explícita).
- Suite Playwright E2E de extremo a extremo, auditoría final de seguridad/cabeceras y pase a `main` (`v1.0.0`).
