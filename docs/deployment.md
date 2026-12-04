# Guía de Despliegue, Variables de Entorno y Guardarraíles `$0 USD`

## 1. Topología de Despliegue

| Capa                    | Servicio           | Plan Objetivo                                                          | Rama / Origen                                   |
| :---------------------- | :----------------- | :--------------------------------------------------------------------- | :---------------------------------------------- |
| Frontend SPA / PWA      | Cloudflare Pages   | Free (sin tarjeta requerida para Pages/Workers básicos)                | Producción: `main` · Preview: `develop`         |
| API de Mediación        | Cloudflare Workers | Free (`100,000 req/día`, `10 ms CPU/invocación`)                       | `workers/{auth,oauth,storage}`                  |
| Base de Datos y Auth    | Supabase           | Free Tier (`500 MB DB`, `1 GB Storage`, sin _Spend Cap_ de pago)       | `supabase/{migrations,policies}`                |
| Pool de Objetos Pesados | Google Drive API   | **Standard Tier** (`$0`, sin Cloud Billing vinculado)                  | Cuentas OAuth `gdrive_user_1` y `gdrive_user_2` |
| Respaldo Opcional       | Backblaze B2       | Deshabilitado inicialmente (`$0 Daily Caps` obligatorios si se activa) | Configuración explícita verificada              |
| Almacenamiento R2       | Cloudflare R2      | **Deshabilitado** (exige registrar método de pago)                     | Bloqueado en `ZeroBudgetPolicy`                 |

---

## 2. Segregación Estricta de Variables de Entorno

### 2.1 Variables públicas del cliente (`.env.example` / Cloudflare Pages)

Todo valor prefijado con `VITE_` se incrusta en el bundle JavaScript público descargado por el navegador. **Solo pueden incluirse URLs públicas y la clave `anon` de Supabase** (cuya seguridad recae al 100% en RLS):

```dotenv
VITE_APP_ENV=production
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<public-anon-jwt>
VITE_WORKER_API_URL=https://api.<tu-dominio-o-workers-dev>
VITE_ZERO_BUDGET_MODE=true
```

### 2.2 Secretos exclusivos de Cloudflare Workers (`wrangler secret put`)

> [!CAUTION]
> **Jamás prefijar estos nombres con `VITE_` ni escribirlos en archivos versionados.** Se cargan exclusivamente en el almacén cifrado de secretos de Cloudflare Workers:

| Secreto                       | Uso exclusivo en Worker                                                                                                 |
| :---------------------------- | :---------------------------------------------------------------------------------------------------------------------- |
| `GOOGLE_CLIENT_ID`            | Identificador del cliente OAuth 2.0 Web en Google Cloud (_Standard Tier_).                                              |
| `GOOGLE_CLIENT_SECRET`        | Secreto de intercambio de código OAuth y renovación de `refresh_token`.                                                 |
| `WORKER_TOKEN_ENCRYPTION_KEY` | Clave simétrica de 32 bytes (Base64/Hex) para cifrar `refresh_token` con AES-256-GCM antes de guardarlos en PostgreSQL. |
| `TICKET_HMAC_SECRET`          | Secreto de 32 bytes para firmar y verificar tickets HMAC de vida corta (`upload`, `read`, `stream`).                    |
| `SUPABASE_SERVICE_ROLE_KEY`   | Acceso administrativo desde el Worker hacia RPCs transaccionales (`reserve_upload_quota`, bóveda OAuth y auditoría).    |

Comandos de carga segura (a ejecutar en Fase 3):

```bash
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put WORKER_TOKEN_ENCRYPTION_KEY
npx wrangler secret put TICKET_HMAC_SECRET
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
```

---

## 3. Checklist Obligatorio de Guardarraíles Anti-Cobro (`$0 Mode`)

Antes de conectar credenciales reales en Fase 3, se deben verificar manualmente los siguientes candados:

1. **Google Cloud Console (Cambio Drive API del 1 de abril de 2027):**
   - Confirmar en _Billing_ que el proyecto **dice explícitamente "Billing account: None" (sin cuenta de facturación vinculada)**, garantizando la permanencia en **Standard Tier** y la imposibilidad técnica de incurrir en cargos de _Scaled Tier_.
   - Habilitar únicamente `Google Drive API`.
   - Configurar pantalla de consentimiento OAuth solicitando exclusivamente `openid`, `email`, `profile` y `https://www.googleapis.com/auth/drive.file`, revisando la conformidad con el _Workspace AI Tools Addendum_ (febrero de 2027).
2. **Cloudflare:**
   - Mantener Workers en el plan **Free** (sin suscripción _Workers Paid_).
   - **No activar Cloudflare R2** ni añadir tarjeta para desbloquearlo (`cloudflare_r2` permanece bloqueado por código en `ZeroBudgetPolicy`).
3. **Supabase:**
   - Permanecer en **Free Plan** sin método de pago adjunto.
   - **No configurar cronjobs ni pings sintéticos** para evitar la pausa de 7 días; usar la pantalla de recuperación legítima (`AureaStateCard` con `state="paused"`) si el proyecto entra en reposo tras una semana sin abrir la aplicación.
4. **Backblaze B2 (solo si en el futuro se decide activar manualmente):**
   - Mantener `enabled = false` por defecto.
   - Solo pasar a `zeroBudgetVerified = true` tras comprobar en consola B2 que _Caps & Alerts_ tiene topes diarios de almacenamiento, descarga y transacciones fijados en **`$0.00`** sin tarjeta expuesta a sobrecargos.

---

## 4. Cabeceras HTTP de Seguridad en Producción

Cloudflare Pages y Cloudflare Workers deben emitir las siguientes cabeceras de endurecimiento:

- **En activos estáticos con hash de contenido (`/assets/*`):**
  - `Cache-Control: public, max-age=31536000, immutable`
- **En `index.html`, `sw.js` y manifiesto PWA:**
  - `Cache-Control: no-cache`
- **En todas las rutas privadas de Workers (`/api/*`, `/oauth/*`, streams y tickets):**
  - `Cache-Control: private, no-store, no-cache, must-revalidate`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: no-referrer`
  - `X-Frame-Options: DENY`
- **Cabeceras generales del sitio:**
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
  - `Permissions-Policy: geolocation=(self), camera=(self), microphone=(self), payment=()`

---

## 5. Flujo de Publicación y Rollback (Git Flow)

1. El desarrollo se realiza en ramas `feature/*` creadas desde `develop`.
2. Antes de fusionar cualquier `feature/*` hacia `develop`, deben pasar en limpio:
   - `npm run typecheck`
   - `npm run lint`
   - `npm run test:unit`
   - `npm run build`
3. `develop` despliega automáticamente un entorno de _Preview_ aislado en Cloudflare Pages para validación integral y E2E.
4. Solo versiones aprobadas se fusionan de `develop` a `main` mediante `--no-ff` y etiqueta semántica (`v0.2.0`, `v0.3.0`...).
5. En caso de regresión, Cloudflare Pages y `wrangler rollback` permiten revertir al despliegue inmutable anterior en menos de un minuto, mientras que las migraciones SQL de Fase 3+ incluirán siempre script de reversión compatible o patrón _expand-and-contract_.
