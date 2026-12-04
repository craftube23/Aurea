# Modelo de Base de Datos y Políticas RLS (Supabase PostgreSQL)

> **Estado de implementación:** Esquema y políticas especificados para ejecución de migraciones reales en **Fase 3** (`supabase/migrations/` y `supabase/policies/`). En Fase 2 los contratos TypeScript espejo viven en `src/types/`.

---

## 1. Invariante Fundamental: Archivo Cerrado de Dos Personas

ÁUREA no es una red social multi-tenant abierta; es una instancia privada para **exactamente dos miembros adultos autorizados**.

- La tabla `couple_members` almacena los identificadores `user_id` (`auth.users.id`) de los dos integrantes.
- Un _trigger_ `BEFORE INSERT` y una restricción de cardinalidad garantizan en motor PostgreSQL que `COUNT(*) <= 2`. Cualquier intento de registrar un tercer usuario es rechazado por la base de datos independientemente del cliente.
- La función SQL `SECURITY DEFINER` `public.is_authorized_partner()` verifica `EXISTS (SELECT 1 FROM public.couple_members WHERE user_id = auth.uid() AND revoked_at IS NULL)` y constituye la base de todas las políticas Row Level Security (RLS).

---

## 2. Diagrama Entidad-Relación Núcleo

```mermaid
erDiagram
  COUPLE_MEMBERS ||--o{ STORAGE_ACCOUNTS : owns
  COUPLE_MEMBERS ||--o{ UPLOAD_SESSIONS : starts
  COUPLE_MEMBERS ||--o{ MEDIA_ITEMS : uploads
  COUPLE_MEMBERS ||--o{ LETTERS : writes
  STORAGE_ACCOUNTS ||--o{ UPLOAD_SESSIONS : locks_for_update
  STORAGE_ACCOUNTS ||--o{ MEDIA_ITEMS : stores
  MEDIA_ITEMS ||--o{ ALBUM_ITEMS : belongs_to
  ALBUMS ||--o{ ALBUM_ITEMS : groups
  LETTERS ||--o{ LETTER_ATTACHMENTS : attaches
  MEDIA_ITEMS ||--o{ LETTER_ATTACHMENTS : linked_as
  MEDIA_ITEMS ||--o{ STORAGE_MIGRATIONS : migrates
```

---

## 3. Especificación de Tablas Principales

### 3.1 `couple_members`

- `user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT`
- `display_name text NOT NULL`
- `email text NOT NULL UNIQUE`
- `partner_slot smallint NOT NULL UNIQUE CHECK (partner_slot IN (1, 2))`
- `joined_at timestamptz NOT NULL DEFAULT now()`
- `revoked_at timestamptz NULL`

### 3.2 `storage_accounts`

- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `provider_id text NOT NULL UNIQUE CHECK (provider_id IN ('gdrive_user_1', 'gdrive_user_2', 'supabase_thumbs', 'backblaze_b2', 'cloudflare_r2'))`
- `owner_user_id uuid NULL REFERENCES public.couple_members(user_id)`
- `google_subject_id text NULL` (inmutable tras primera vinculación para impedir cruce de cuentas)
- `oauth_status text NOT NULL CHECK (oauth_status IN ('connected', 'token_expired', 'reauth_required', 'disconnected', 'provider_degraded'))`
- `encrypted_refresh_token bytea NULL` (accesible **solo** vía `service_role` desde Cloudflare Worker, revocado en vista cliente)
- `encryption_iv bytea NULL`
- `total_limit_bytes bigint NOT NULL CHECK (total_limit_bytes >= 0)`
- `provider_reported_used_bytes bigint NOT NULL DEFAULT 0 CHECK (provider_reported_used_bytes >= 0)`
- `personal_reserve_bytes bigint NOT NULL DEFAULT 2147483648` (`CHECK (provider_id NOT LIKE 'gdrive_%' OR personal_reserve_bytes >= 2147483648)`)
- `zero_budget_verified boolean NOT NULL DEFAULT false`
- `enabled boolean NOT NULL DEFAULT false`
- `last_quota_sync_at timestamptz NULL`

### 3.3 `upload_sessions` (Reservas Atómicas)

- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `provider_id text NOT NULL REFERENCES public.storage_accounts(provider_id)`
- `user_id uuid NOT NULL REFERENCES public.couple_members(user_id)`
- `reserved_bytes bigint NOT NULL CHECK (reserved_bytes > 0)`
- `expected_sha256 char(64) NOT NULL`
- `expected_mime text NOT NULL`
- `resumable_session_ref text NULL` (cifrado o solo accesible en servidor)
- `status text NOT NULL CHECK (status IN ('reserved', 'uploading', 'committed', 'expired', 'aborted'))`
- `expires_at timestamptz NOT NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`

> La creación de filas en `upload_sessions` se realiza exclusivamente mediante la función transaccional `reserve_upload_quota(...)` que ejecuta `SELECT ... FROM storage_accounts WHERE provider_id = p_provider FOR UPDATE` para impedir sobreasignación por concurrencia.

### 3.4 `media_items` y Honestidad de Fechas (`date_source`)

- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `uploader_id uuid NOT NULL REFERENCES public.couple_members(user_id)`
- `provider_id text NOT NULL REFERENCES public.storage_accounts(provider_id)`
- `provider_object_id text NOT NULL`
- `thumb_storage_path text NULL` (ruta en `supabase_thumbs`)
- `sha256_hex char(64) NOT NULL`
- `size_bytes bigint NOT NULL CHECK (size_bytes > 0)`
- `mime_type text NOT NULL`
- `media_kind text NOT NULL CHECK (media_kind IN ('photo', 'video', 'collage', 'audio'))`
- `width integer NULL`, `height integer NULL`, `duration_ms integer NULL`
- `captured_at timestamptz NULL`
- `date_source text NOT NULL CHECK (date_source IN ('exif', 'manual', 'unknown'))`
- `gps_lat double precision NULL`, `gps_lng double precision NULL`
- `is_gps_shared boolean NOT NULL DEFAULT false` (coordenadas GPS desactivadas salvo consentimiento explícito)
- `caption text NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`
- `deleted_at timestamptz NULL`
- `UNIQUE (provider_id, provider_object_id)`

**Regla de integridad cronológica:**

- Si el archivo posee metadatos EXIF/QuickTime fiables, `captured_at` toma ese valor y `date_source = 'exif'`.
- Si el usuario asigna o corrige explícitamente la fecha del recuerdo, `date_source = 'manual'`.
- Si el archivo carece de EXIF (ej. imagen reenviada por mensajería) y el usuario no indica fecha, **`captured_at` permanece `NULL` y `date_source = 'unknown'`**. Queda prohibido copiar `created_at` (fecha de subida) dentro de `captured_at` fingiendo que el recuerdo ocurrió el día de la carga.

### 3.5 `letters` y `letter_attachments` (Cartas Selladas en Servidor)

- `id uuid PRIMARY KEY DEFAULT gen_random_uuid()`
- `author_id uuid NOT NULL REFERENCES public.couple_members(user_id)`
- `recipient_id uuid NOT NULL REFERENCES public.couple_members(user_id) CHECK (author_id <> recipient_id)`
- `title text NOT NULL`
- `body_markdown text NOT NULL`
- `status text NOT NULL CHECK (status IN ('draft', 'sealed', 'cancelled', 'unlocked'))`
- `unlock_at timestamptz NULL` (`CHECK (status NOT IN ('sealed', 'unlocked') OR unlock_at IS NOT NULL)`)
- `sealed_at timestamptz NULL`
- `cancelled_at timestamptz NULL`
- `created_at timestamptz NOT NULL DEFAULT now()`, `updated_at timestamptz NOT NULL DEFAULT now()`

**Invariantes impuestas en PostgreSQL (Triggers + RLS + Vistas Seguras):**

1. **`draft`:** Solo `author_id = auth.uid()` puede leer, editar texto, agregar/quitar `letter_attachments` o sellar la carta. El destinatario no ve borradores ajenos.
2. **`sealed` antes de `now() >= unlock_at`:**
   - Un trigger `BEFORE UPDATE` en `letters` y `BEFORE INSERT OR UPDATE OR DELETE` en `letter_attachments` **bloquea cualquier modificación** de `title`, `body_markdown`, `unlock_at` o adjuntos mientras `OLD.status = 'sealed'`.
   - La única mutación permitida al autor antes de `unlock_at` es cambiar `status` de `'sealed'` a `'cancelled'` (registrando `cancelled_at = now()`).
   - El destinatario puede ver metadatos del sobre (`id`, `author_id`, `title`, `status = 'sealed'`, `unlock_at`) mediante una vista/RPC proyectada, pero **PostgreSQL jamás entrega `body_markdown` ni permite emitir tickets sobre `letter_attachments` hasta que el reloj del servidor cumple `now() >= unlock_at`**.
3. **Desbloqueo (`now() >= unlock_at`):** Evaluado exclusivamente con `now()` en servidor PostgreSQL/Worker, nunca con la hora local manipulable del navegador.

### 3.6 Tablas de Organización, Auditoría y Migración

- `albums`, `album_items`, `events`, `timeline_milestones`, `calendar_dates`, `bucket_list_items`: todas protegidas por `is_authorized_partner()`.
- `oauth_states`: estados PKCE efímeros de un solo uso (`state_hash`, `code_verifier_enc`, `user_id`, `expires_at`, `used_at`), exclusivos de `service_role`.
- `storage_migrations`: registro auditable de migraciones entre proveedores (`source_provider_id`, `target_provider_id`, `expected_sha256`, `target_verified_sha256`, `verified_at`, `source_delete_authorized_by`, `source_deleted_at`).
- `orphan_audit_logs`: hallazgos de reconciliación entre PostgreSQL y carpetas de proveedores (`orphan_type: 'storage_orphan' | 'broken_reference'`, `resolution_status`).

---

## 4. Gobernanza Row Level Security (RLS)

1. **100% de tablas en `public` ejecutan:**
   ```sql
   ALTER TABLE public.<table_name> ENABLE ROW LEVEL SECURITY;
   ALTER TABLE public.<table_name> FORCE ROW LEVEL SECURITY;
   ```
2. **Separación de columnas sensibles:** `storage_accounts.encrypted_refresh_token`, `storage_accounts.encryption_iv` y toda la tabla `oauth_states` tienen permisos `REVOKE ALL ON ... FROM anon, authenticated`; el frontend consulta únicamente una vista segura `storage_accounts_public` sin material criptográfico.
3. **Clave `SUPABASE_SERVICE_ROLE_KEY`:** Vive exclusivamente como secreto en Cloudflare Workers; jamás se expone al navegador ni a pipelines cliente.
