# Arquitectura del Sistema — ÁUREA (Especificación v2 Corregida)

## 1. Visión General y Restricción de Presupuesto Objetivo `$0 USD`

ÁUREA separa el plano de interfaz, el plano de mediación criptográfica, el plano relacional de metadatos y el plano de almacenamiento de objetos pesados para sostener una operación privada de dos personas con **presupuesto objetivo de `$0 USD`**, sin vincular tarjetas de crédito ni cuentas de facturación.

> [!IMPORTANT]
> **Honestidad sobre capas gratuitas:** El objetivo `$0 USD` es una restricción de diseño e ingeniería verificable hoy, **no una promesa de gratuidad perpetua 100% garantizada**. Los proveedores externos pueden modificar cuotas o términos (como la reestructuración oficial de Google Drive API del **1 de abril de 2027**). Por ello, cada proveedor se encapsula detrás de adaptadores intercambiables y respaldos exportables de metadatos.

```mermaid
flowchart LR
  subgraph Client["Cliente PWA (Cloudflare Pages)"]
    UI["Vue 3 + Pinia + Router"]
    WW["Web Worker: SHA-256 por chunks + EXIF"]
  end

  subgraph Edge["Mediación Serverless (Cloudflare Workers)"]
    AuthW["OAuth PKCE + Bóveda AES-GCM"]
    TickW["Tickets HMAC + Validación Propiedad"]
    StreamW["Proxy Streaming Range (206/416)"]
  end

  subgraph Data["Plano de Datos (Supabase Free)"]
    PG["PostgreSQL + RLS (máx. 2 usuarios)"]
    Thumbs["Supabase Storage (solo miniaturas)"]
  end

  subgraph Pool["Pool Federado de Objetos ($0 Standard Tier)"]
    GD1["Google Drive Cuenta 1 (drive.file)"]
    GD2["Google Drive Cuenta 2 (drive.file)"]
    B2["Backblaze B2 (Opcional / Deshabilitado inicial)"]
  end

  UI --> WW
  UI -->|JWT Supabase + HTTPS| TickW
  UI -->|Lectura/Escritura RLS| PG
  UI -->|Miniaturas optimizadas| Thumbs
  AuthW -->|Tokens cifrados + Reservas FOR UPDATE| PG
  TickW -->|Sesión reanudable / Verificación objeto| GD1
  TickW -->|Sesión reanudable / Verificación objeto| GD2
  StreamW -->|Byte Range| GD1
  StreamW -->|Byte Range| GD2
  TickW -.->|Solo si Daily Cap $0 verificado| B2
```

---

## 2. Estructura Modular del Repositorio

```text
├── docs/                       # Especificación técnica, seguridad, almacenamiento y ADRs
├── public/                     # Activos estáticos públicos mínimos (favicon)
├── src/
│   ├── assets/styles/          # Tokens CSS editoriales "Cine Noche" + Tailwind v4
│   ├── components/ui/          # Sistema de componentes base accesibles (AureaButton, AureaStateCard...)
│   ├── composables/            # Lógica reactiva reutilizable (breakpoints de viewport)
│   ├── features/               # Módulos de dominio con vistas de carga diferida (lazy-loaded)
│   │   ├── auth/               # Acceso privado dividido
│   │   ├── dashboard/          # Resumen editorial e indicadores
│   │   ├── gallery/            # Exploración multimedia, subida EXIF y filtros
│   │   ├── timeline/           # Hitos cronológicos
│   │   ├── albums/             # Colecciones curadas
│   │   ├── events/             # Eventos compartidos
│   │   ├── memories/           # Reproductor cinematográfico
│   │   ├── photo-editor/       # Edición fotográfica (Fase 6: Konva)
│   │   ├── collage-editor/     # Compositor de collages (Fase 6: Konva)
│   │   ├── video-editor/       # Recorte/grabación de video (Fase 6: MediaRecorder / FFmpeg.wasm)
│   │   ├── letters/            # Cartas en borrador y selladas hasta fecha futura
│   │   ├── calendar/           # Fechas especiales
│   │   ├── bucket-list/        # Sueños y planes compartidos
│   │   ├── map/                # Mapa privado con GPS estrictamente opcional
│   │   ├── storage-manager/    # Panel de cuotas sin doble conteo y estado de proveedores
│   │   └── settings/           # Preferencias, respaldos y salud del sistema
│   ├── layouts/                # Shells Desktop (sidebar 240px / rail 72px), Mobile (bottom nav) y Auth
│   ├── router/                 # Rutas SPA con code-splitting por vista
│   ├── services/
│   │   ├── database/           # Diagnóstico de salud de Supabase (incl. project_paused)
│   │   ├── metadata/           # Capacidades del dispositivo, códecs MediaRecorder y perfil de chunks
│   │   ├── security/           # Sanitización/redacción de secretos en logs
│   │   └── storage/            # Calculadora pura QuotaSnapshot, ZeroBudgetPolicy, adaptadores y migración
│   ├── stores/                 # Stores Pinia (navegación, preferencias)
│   ├── types/                  # Contratos estrictos TypeScript de dominio
│   └── utils/                  # Formateadores puros deterministas
├── supabase/                   # Migraciones SQL, políticas RLS y semillas (implementación en Fase 3)
├── workers/                    # Cloudflare Workers: auth, oauth y storage (implementación en Fases 3-4)
└── tests/                      # Suite unitaria (Vitest) y End-to-End (Playwright)
```

---

## 3. Archivos Grandes, Hashing Incremental y Streaming

Los videos domésticos modernos grabados desde móvil superan con facilidad entre `100 MiB` y `1.5 GiB`. Cargar el archivo completo en memoria provoca cierres forzosos (_OOM crash_) en Safari iOS y Android Chrome.

### 3.1 Hashing SHA-256 incremental por chunks en Web Worker

- **Prohibido ejecutar `crypto.subtle.digest('SHA-256', fullFileArrayBuffer)`** sobre archivos grandes en el hilo principal o en memoria completa.
- El archivo se lee secuencialmente mediante `Blob.slice(offset, offset + chunkSize)` dentro de un **Web Worker dedicado**, alimentando un acumulador SHA-256 incremental por bloques (tamaño adaptativo de `2 MiB` a `8 MiB` según `navigator.deviceMemory` y `hardwareConcurrency`, definido en `src/services/metadata/deviceCapabilities.ts`).
- El hilo principal de Vue permanece libre a 60 fps recibiendo únicamente eventos de progreso (`bytesProcessed / totalBytes`) y el digest hexadecimal final de 64 caracteres.

### 3.2 Subidas reanudables (_Resumable Uploads_) y renovación de tickets

- Toda subida mayor a `5 MiB` utiliza sesiones reanudables por chunks múltiplos de `256 KiB` (p. ej. `4 MiB` u `8 MiB`).
- Antes de iniciar la transferencia, el Worker reserva cuota atómica (`upload_sessions` con `FOR UPDATE`) y entrega un **ticket HMAC de vida corta**.
- Si una subida grande en red móvil lenta se aproxima a la ventana de expiración del ticket HMAC, el cliente solicita al Worker la **renovación autenticada del ticket** vinculada al mismo `uploadSessionId` activo sin reiniciar los bytes ya confirmados (`308 Resume Incomplete`).
- Al finalizar el último byte, el Worker valida en servidor que el archivo creado pertenece a la cuenta/carpeta gestionada de ÁUREA y coincide con el tamaño reservado antes de confirmar el registro en PostgreSQL.

### 3.3 Streaming de video con `Range` (`206` / `416`) y _seeking_

- Los videos privados nunca se descargan enteros antes de reproducirse ni exponen tokens OAuth de Google Drive al navegador.
- El endpoint de streaming del Worker traduce peticiones con cabecera `Range: bytes=start-end` autenticadas mediante ticket HMAC de lectura/stream:
  - Responde `206 Partial Content` con `Content-Range: bytes start-end/total`, `Accept-Ranges: bytes` y `Cache-Control: private, no-store`, canalizando el `ReadableStream` de origen en _zero-copy_ sin almacenar el video en memoria del Worker.
  - Si el rango solicitado excede el tamaño real del objeto o está mal formado, responde explícitamente `416 Range Not Satisfiable` con `Content-Range: bytes */total` para que el reproductor HTML5 recupere el _seeking_ correctamente en escritorio y móvil.

---

## 4. Puerta de PoC Obligatorio en Fase 4 (_Go/No-Go Gate_)

> [!WARNING]
> **Bloqueo arquitectónico obligatorio:** Queda prohibido construir la galería multimedia definitiva de Fase 5 sin haber superado y documentado primero el **PoC técnico real de Fase 4**.

El PoC de Fase 4 debe demostrar con pruebas reales en escritorio y dispositivos móviles reales (Safari iOS y Chrome Android):

1. **Subidas reanudables y CORS móvil real:** Verificar el comportamiento exacto de cabeceras `Access-Control-Allow-Origin` y `Content-Range` contra las _Resumable Upload URIs_ de Google Drive (`Standard Tier` con `drive.file`) desde Safari iOS y Chrome Android, incluyendo interrupción de red Wi-Fi/datos y reanudación desde el último offset confirmado. Si algún navegador móvil bloquea cabeceras en subida directa a la URI reanudable, se activa el modo de retransmisión por chunks acotados vía Worker dentro de los límites del plan gratuito.
2. **Streaming `Range` (`206`/`416`) y _seeking_:** Adelantar y retroceder a puntos arbitrarios de un video MP4/WebM de varios cientos de megabytes sin descargas completas ni fugas de memoria.
3. **Renovación de tickets HMAC en vuelo:** Confirmar la rotación sin cortes de tickets cortos durante transferencias prolongadas y reproducción extendida.

---

## 5. Medición Empírica en Cloudflare Workers (Cero Suposiciones)

El plan gratuito de Cloudflare Workers impone un límite estricto de **10 ms de tiempo de CPU por invocación** y **128 MB de memoria por isolate** (el tiempo de espera de red I/O en `fetch` hacia Google Drive o Supabase no computa como CPU mientras se haga _streaming_ sin transformar byte a byte en JS).

- **Regla de ingeniería:** En ÁUREA **no se asumen cifras arbitrarias como `0.5 ms` o `2 ms` de CPU como hechos comprobados**.
- Cada operación criptográfica y de mediación en Workers (derivación/verificación HMAC-SHA256, cifrado/descifrado AES-256-GCM de `refresh_token`, parseo de cabeceras `Range` y tubería `ReadableStream`) debe instrumentarse y medirse empíricamente en Fases 3 y 4 usando `wrangler` y métricas reales de ejecución (`cpuTime` en logs de cola / Analytics de Workers), verificando también que ningún Worker concatene buffers binarios de usuario en RAM.

---

## 6. Salud de Supabase y Prohibición de Pings Artificiales

El plan gratuito de Supabase pausa automáticamente los proyectos tras **7 días consecutivos sin actividad legítima**.

- **Prohibición estricta:** Queda terminantemente prohibido configurar cronjobs sintéticos, GitHub Actions con `SELECT 1` o _heartbeats_ artificiales cuyo único propósito sea evadir la pausa por inactividad del proveedor gratuito.
- **Uso exclusivo de tareas legítimas:** Solo interactúan con Supabase el tráfico real de los dos miembros autorizados y tareas de mantenimiento auténticas que tengan trabajo real pendiente.
- **Detección y recuperación elegante de `project_paused`:**
  - El módulo `src/services/database/health.ts` modela explícitamente los estados `'healthy' | 'degraded' | 'project_paused' | 'service_unavailable'`.
  - Cuando el cliente o el Worker detecta códigos/respuestas propias de instancia pausada o inalcanzable (`540`, fallo de resolución del gateway de proyecto pausado o rechazo transitorio durante restauración), la UI no muestra pantallas rotas ni errores crípticos: renderiza `AureaStateCard` en modo `state="paused"`, explicando con claridad que el archivo permanece íntegro en reposo e indicando el paso legítimo de reactivación desde el panel de Supabase.
