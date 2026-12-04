# Registro de Decisiones de Arquitectura (ADRs)

Este documento registra las decisiones técnicas vigentes de ÁUREA, incluyendo las correcciones arquitectónicas aprobadas en la revisión v2.

---

## ADR-001: Política de Presupuesto Objetivo `$0 USD` y Adaptación a Google Drive API (Abril 2027)

- **Estado:** Aceptada
- **Contexto:** ÁUREA busca operar sin costos recurrentes ni tarjetas de crédito expuestas, pero los planes gratuitos de nube cambian con el tiempo. En particular, Google anunció la división de Google Drive API el **1 de abril de 2027** entre **Standard Tier** (sin cuenta de Cloud Billing) y **Scaled Tier** (con facturación activa), junto con el _Workspace AI Tools Addendum_ (febrero de 2027). Además, Cloudflare R2 exige registrar tarjeta de pago.
- **Decisión:**
  1. Definir el presupuesto como **objetivo `$0 USD` honesto**, sin prometer gratuidad perpetua 100% garantizada ante cambios externos futuros.
  2. Operar el proyecto de Google Cloud exclusivamente en **Standard Tier** (prohibido vincular Cloud Billing o activar _Scaled Tier_), solicitando solo el scope mínimo `drive.file`.
  3. Mantener `cloudflare_r2` **deshabilitado** en `ZeroBudgetPolicy` por exigir método de pago.
  4. Mantener `backblaze_b2` **deshabilitado inicialmente**, habilitable solo manualmente como secundario opcional si se verifican _Daily Caps_ estrictos en `$0.00`.
- **Consecuencias:** Cero riesgo de cargos sorpresa por facturación vinculada; exige gestionar cuotas operativas (`operationsWindow`/`transferWindow`) y mantener adaptadores desacoplados.

---

## ADR-002: Cálculo de Cuota Sin Doble Conteo, Reserva Personal de 2 GiB y Bloqueo `FOR UPDATE`

- **Estado:** Aceptada
- **Contexto:** `storageQuota.usage` de Google Drive API ya incluye los archivos subidos por ÁUREA. Restar ambos valores duplicaba artificialmente el consumo. Asimismo, llenar al 100% una cuenta personal de Google bloquearía la recepción de correos en Gmail del usuario.
- **Decisión:**
  1. Calcular `externalUsedBytes = Math.max(0, providerReportedUsedBytes - aureaCommittedBytes)` y `effectiveUsedBytes = Math.max(providerReportedUsedBytes, externalUsedBytes + aureaCommittedBytes)`.
  2. Reservar un mínimo intocable de **2 GiB (`personalReserveBytes`)** en cada cuenta Google Drive.
  3. Serializar reservas previas en `upload_sessions` bloqueando la fila de `storage_accounts` con `SELECT ... FOR UPDATE`.
- **Consecuencias:** Precisión contable exacta y protección contra condiciones de carrera en subidas simultáneas.

---

## ADR-003: Sustitución de `lucide-vue-next` por `@lucide/vue` y Adopción de ESLint 10

- **Estado:** Aceptada (Implementada en Fase 2)
- **Contexto:** Durante la instalación y auditoría real del árbol de dependencias en npm, el paquete histórico `lucide-vue-next` figura como **deprecado** por el equipo mantenedor de Lucide en favor del paquete oficial con _scope_ `@lucide/vue`. Adicionalmente, el ecosistema moderno de linting para TypeScript + Vue 3 consolidó el formato _flat config_ en ESLint 10.
- **Decisión:**
  1. Sustituir `lucide-vue-next` por **`@lucide/vue` (`^1.0.0`)** en todo el proyecto, manteniendo _tree-shaking_ nativo ESM e iconografía idéntica sin paquetes obsoletos.
  2. Adoptar **ESLint 10 (`eslint@^10.0.0`, `@eslint/js@^10.0.0`)** con configuración plana (`eslint.config.js`), `typescript-eslint`, `eslint-plugin-vue` y regla de seguridad obligatoria `'vue/no-v-html': 'error'`.
- **Consecuencias:** Árbol `node_modules` sin advertencias de deprecación en iconografía y validación estática moderna alineada con Vite 7 y Vue 3.5.

---

## ADR-004: Elección de `konva` + `vue-konva` para el Estudio Creativo (Fase 6)

- **Estado:** Aceptada (Planificada para Fase 6)
- **Contexto:** El Estudio Creativo requiere edición fotográfica no destructiva (ajustes, marcos editoriales, texto tipográfico) y composición interactiva de collages multi-capa con soporte táctil (pellizco, rotación, arrastre) y exportación en alta resolución.
- **Decisión:** Elegir **`konva` + `vue-konva`** sobre manipulación manual del DOM o motores WebGL sobredimensionados.
- **Justificación:**
  - Modelo declarativo de escena/capas/nodos reactivo e idiomático con Vue 3 (`v-stage`, `v-layer`, `v-image`, `v-text`, `v-transformer`).
  - Soporte maduro para eventos táctiles móviles y exportación limpia `stage.toBlob({ pixelRatio })` sin contaminar el hilo principal de layout CSS.
  - Se instalará y cargará mediante _dynamic import_ exclusivo en la ruta `/estudio` durante la Fase 6 para no penalizar el bundle inicial.

---

## ADR-005: Detección Real de Formatos en `MediaRecorder` y `FFmpeg.wasm` con Carga Diferida

- **Estado:** Aceptada (Detector en Fase 2; Editor en Fase 6)
- **Contexto:** Los navegadores no comparten un único contenedor nativo en `MediaRecorder`: Chromium y Firefox suelen producir `video/webm;codecs=vp9,opus` (o `vp8`), mientras que Safari en iOS/macOS prioriza `video/mp4;codecs=avc1,mp4a` y puede presentar limitaciones al reproducir ciertos perfiles WebM sin transcodificar. Por otro lado, `FFmpeg.wasm` pesa decenas de megabytes y consume memoria significativa en móviles de gama media/baja.
- **Decisión:**
  1. Detectar dinámicamente en tiempo de ejecución las capacidades reales del navegador mediante `MediaRecorder.isTypeSupported(...)` (`src/services/metadata/deviceCapabilities.ts`), seleccionando de forma transparente el mejor contenedor soportado (`MP4` o `WebM`) sin asumir soporte universal fijo.
  2. Mantener **`FFmpeg.wasm` como herramienta estrictamente opcional y de carga diferida (_lazy-loaded on demand_)**, descargándola **únicamente** cuando el usuario abre la herramienta de recorte/conversión de video en Fase 6 y el dispositivo supera el umbral seguro de memoria/concurrencia; en dispositivos restringidos se prioriza grabación/subida nativa directa sin transcodificación en cliente.
- **Consecuencias:** Arranque instantáneo de la PWA y compatibilidad cruzada realista entre iOS Safari y Android/Desktop.

---

## ADR-006: Hashing SHA-256 Incremental en Web Worker y Puerta de PoC en Fase 4

- **Estado:** Aceptada
- **Contexto:** Hashear archivos de video grandes de una sola vez bloquea la UI o agota la RAM del navegador móvil, y la combinación de subidas reanudables + CORS móvil + streaming `Range` a través de Cloudflare Workers Free tiene restricciones reales de plataforma que no deben asumirse en papel.
- **Decisión:**
  1. Procesar todo cálculo SHA-256 por bloques (`Blob.slice`) dentro de un Web Worker dedicado.
  2. Establecer la **Fase 4 como puerta Go/No-Go obligatoria** que valide empíricamente subidas reanudables, CORS móvil, respuestas `206`/`416`, _seeking_, renovación de tickets HMAC y consumo real medido de CPU/memoria en Cloudflare Workers (prohibiendo asumir `0.5 ms` o `2 ms` sin medición real).

---

## ADR-007: Prohibición de Pings Artificiales a Supabase y Manejo de `project_paused`

- **Estado:** Aceptada
- **Contexto:** Supabase Free pausa bases de datos tras 7 días sin uso real. Automatizar consultas falsas (`SELECT 1`) incumple el espíritu de uso justo del proveedor y oculta fallos reales de disponibilidad.
- **Decisión:** Prohibir todo ping artificial; ejecutar únicamente tráfico y tareas legítimas, y dotar a la aplicación de detección explícita de `project_paused` (`src/services/database/health.ts` + `AureaStateCard` modo `paused`) con guía clara de reactivación.

---

## ADR-008: Cartas Selladas Bloqueadas en Servidor y Caché PWA `no-store`

- **Estado:** Aceptada
- **Contexto:** Un bloqueo temporal solo en interfaz Vue puede saltarse leyendo la red, y cachear fotos o cartas en el Service Worker expone datos privados en el dispositivo.
- **Decisión:**
  1. Imponer en servidor (PostgreSQL RLS + triggers + Worker) que las cartas sean editables en `draft` solo por su autor y queden completamente inmutables (texto y adjuntos) e ilegibles para el destinatario al pasar a `sealed` hasta `now() >= unlock_at`, permitiendo únicamente su cancelación explícita (`cancelled`).
  2. Limitar Workbox al _UI shell_ público estático y exigir `Cache-Control: private, no-store` en toda respuesta o binario privado.

---

## ADR-009: Flujo Git Flow con Worktrees Paralelos y Conventional Commits

- **Estado:** Aceptada (Activa desde Fase 2)
- **Contexto:** El desarrollo disciplinado por fases y dominios paralelos requiere trazabilidad limpia y cero colisiones de archivos al integrar.
- **Decisión:** Adoptar **Git Flow** (`main` estable ← `develop` integración ← `feature/*` por módulo/worktree con fronteras estrictas de archivos) y mensajes **Conventional Commits** (`feat`, `fix`, `docs`, `test`, `refactor`, `chore`).
