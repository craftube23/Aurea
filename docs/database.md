# Modelo de Base de Datos y Políticas RLS (Supabase PostgreSQL)

> **Estado de implementación (Fase 3 completada):** Migraciones SQL, políticas RLS estrictas y semillas implementadas en `supabase/` y verificadas estructuralmente en `tests/unit/sql-schema-and-rls.spec.ts`.

---

## 1. Arquitectura de Migraciones (`supabase/`)

El esquema se divide en cuatro archivos deterministas ejecutados en orden secuencial:

| Orden  | Archivo                                                    | Propósito                                                                                                                  |
| ------ | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `0001` | `supabase/migrations/0001_private_allowlist_and_vault.sql` | Esquema `private` revocado a clientes, lista cerrada de 2 correos, trigger anti-registro público y bóvedas OAuth/PKCE.     |
| `0002` | `supabase/migrations/0002_relational_schema_22_tables.sql` | Las 22 tablas relacionales en `public`, restricciones de integridad, índices y funciones RPC transaccionales.              |
| `0003` | `supabase/policies/0003_rls_policies.sql`                  | `ENABLE` + `FORCE ROW LEVEL SECURITY` en las 22 tablas, `is_couple_member()` y candados de cartas/adjuntos sellados.       |
| `0004` | `supabase/seeds/0004_seed_providers.sql`                   | Catálogo base de `storage_providers` bajo política `$0 USD` (`cloudflare_r2` y `backblaze_b2` deshabilitados por defecto). |

---

## 2. Esquema `private` y Bloqueo de Registro Público (`0001`)

Ninguna tabla del esquema `private` se expone jamás en PostgREST ni a clientes autenticados del navegador:

```sql
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
```

1. **`private.authorized_emails`:** Almacena como máximo estricto **2 filas** (`member_slot IN ('user_1', 'user_2')`, `UNIQUE`), correspondientes a los correos normalizados de los dos únicos adultos autorizados.
2. **Trigger `private.enforce_authorized_signup()` (`BEFORE INSERT ON auth.users`):** Verifica que `NEW.email` exista en `private.authorized_emails`. Cualquier intento de alta o login OAuth inicial con un correo ajeno aborta en PostgreSQL con `RAISE EXCEPTION 'registration_disabled_unauthorized_email'`, manteniendo el registro público deshabilitado en servidor.
3. **`private.oauth_token_vault` y `private.oauth_pkce_states`:** Almacenan material cifrado AES-256-GCM de Google Drive (Fase 4) y estados `state` PKCE de un solo uso con expiración, accesibles exclusivamente mediante `service_role` desde Cloudflare Workers.

---

## 3. Modelo Relacional de 22 Tablas en `public` (`0002`)

```mermaid
erDiagram
  COUPLES ||--|{ COUPLE_MEMBERS : has_two_slots
  PROFILES ||--|| COUPLE_MEMBERS : binds_user
  COUPLES ||--o{ STORAGE_CONNECTIONS : links
  COUPLES ||--o{ STORAGE_USAGE : tracks_quota
  COUPLES ||--o{ UPLOAD_SESSIONS : reserves
  COUPLES ||--o{ MEDIA_ITEMS : owns
  MEDIA_ITEMS ||--o{ MEDIA_VERSIONS : versions
  MEDIA_ITEMS ||--o{ STORAGE_OBJECTS : locates
  LETTERS ||--o{ STORAGE_OBJECTS : attaches
  ALBUMS ||--o{ ALBUM_ITEMS : groups
  EVENTS ||--o{ EVENT_ITEMS : groups
```

### 3.1 Identidad, Invariante de Pareja y Preferencias (Tablas 1–4)

- **`profiles` (1):** Perfil vinculado `1:1` a `auth.users(id)` (`email`, `display_name`, `avatar_storage_object_id`, `bio`).
- **`couples` (2) y `couple_members` (3):** Garantizan el invariante cerrado de dos integrantes mediante `member_slot TEXT NOT NULL CHECK (member_slot IN ('user_1', 'user_2'))`, `UNIQUE (user_id)` y `UNIQUE (couple_id, member_slot)`.
- **`preferences` (4):** Preferencias individuales y de privacidad (`theme = 'cine_noche'`, `motion_mode IN ('system', 'reduce', 'standard')`, `gps_privacy_hidden = true`, `auto_memories_enabled`, `muted_memory_categories`, `notification_prefs`).

### 3.2 Proveedores, Cuotas `$0` y Reservas Atómicas (Tablas 5–8)

- **`storage_providers` (5):** Catálogo restringido a `'gdrive_user_1'`, `'gdrive_user_2'`, `'supabase_thumbs'`, `'backblaze_b2'` y `'cloudflare_r2'`, con banderas `is_enabled`, `requires_billing_card` y `zero_budget_verified`.
- **`storage_connections` (6):** Metadatos seguros de conexión OAuth sin secretos (`member_slot`, `google_sub`, `masked_email`, `status IN ('connected', 'token_expired', 'reauth_required', 'disconnected', 'provider_degraded')`, `granted_scopes`).
- **`storage_usage` (7):** Métricas por pareja y proveedor (`total_limit_bytes`, `provider_reported_used_bytes`, `aurea_committed_bytes`, `personal_reserve_bytes >= 2147483648` por defecto, `pending_reservations_bytes`, contadores de operaciones y egreso).
- **`upload_sessions` (8):** Reservas en vuelo (`expected_bytes > 0`, `expected_mime`, `expected_sha256`, `status IN ('reserved', 'uploading', 'completed', 'cancelled', 'expired')`, `expires_at`).

### 3.3 Multimedia Honesta y Objetos Físicos (Tablas 9–16)

- **`media_items` (9):** Metadatos de fotos, videos, collages y ediciones **sin columnas de URL pública permanente**. Preserva integridad cronológica mediante `captured_date`, `captured_time` y `date_source IN ('exif', 'manual', 'unknown')` (si no hay EXIF ni fecha manual, la fecha de captura permanece `NULL` y `date_source = 'unknown'`, sin falsificarla con `uploaded_at`).
- **`media_versions` (10):** Historial no destructivo (`version_number`, `recipe_json`, `sha256_hash`).
- **`storage_objects` (11):** Mapeo físico (`object_role IN ('original', 'thumbnail', 'avatar', 'version', 'letter_attachment', 'backup')`, `external_object_id`, `logical_path`, `sha256_hash`, `remote_state`).
- **`albums` (12), `album_items` (13), `events` (14), `event_items` (15) y `favorites` (16):** Organización editorial sin duplicar binarios.

### 3.4 Vida Compartida, Migraciones y Auditoría (Tablas 17–22)

- **`letters` (17):** Cápsulas de tiempo (`author_user_id`, `recipient_user_id`, `title`, `body_content`, `paper_theme`, `status IN ('draft', 'sealed', 'cancelled', 'unlocked')`, `unlock_at`, `sealed_at`, `cancelled_at`), vinculada a adjuntos en `storage_objects.letter_id`.
- **`milestones` (18) y `bucket_list` (19):** Fechas especiales recurrentes y metas compartidas vinculables a eventos.
- **`storage_migrations` (20):** Transferencias entre proveedores con candado `CHECK (source_deleted_at IS NULL OR (verified_sha256 IS NOT NULL AND source_delete_authorized = true))`.
- **`notifications` (21) y `audit_logs` (22):** Avisos internos y bitácora con `metadata_redacted JSONB`.

---

## 4. Funciones RPC Transaccionales (`0002`)

1. **`public.reserve_upload_capacity(...)`:**
   - Bloquea la fila del proveedor con `SELECT ... FROM public.storage_usage WHERE couple_id = p_couple_id AND provider_id = p_provider_id FOR UPDATE`, serializando reservas concurrentes.
   - Calcula la cuota libre real **sin doble conteo**:
     - `external_used = GREATEST(0, provider_reported_used_bytes - aurea_committed_bytes)`
     - `effective_used = GREATEST(provider_reported_used_bytes, external_used + aurea_committed_bytes)`
     - `safe_free = GREATEST(0, total_limit_bytes - effective_used - personal_reserve_bytes - pending_reservations_bytes)`
   - Rechaza si `safe_free < p_expected_bytes`; de lo contrario incrementa `pending_reservations_bytes` e inserta la sesión en `upload_sessions`.
2. **`public.list_couple_letter_envelopes(p_couple_id UUID)`:**
   - Devuelve únicamente las cabeceras seguras de los sobres (`id`, `title`, `author_user_id`, `recipient_user_id`, `status`, `unlock_at`, `sealed_at`) para los miembros de la pareja, omitiendo `body_content` y adjuntos mientras `status = 'sealed' AND unlock_at > now()`.
3. **`public.cancel_sealed_letter(p_letter_id UUID)`:**
   - Permite exclusivamente al `author_user_id` transicionar una carta `'sealed'` a `'cancelled'` (`cancelled_at = now()`) antes de `unlock_at`, sin permitir alterar el texto sellado original.

---

## 5. Gobernanza RLS (`0003`) y Semilla `$0` (`0004`)

- **Cobertura total:** Las **22 tablas** de `public` aplican `ENABLE ROW LEVEL SECURITY` y `FORCE ROW LEVEL SECURITY`.
- **Autorización de pareja:** `public.is_couple_member(p_couple_id UUID)` (`SECURITY DEFINER SET search_path = public, pg_temp`) valida pertenencia activa en `couple_members` (`user_1` o `user_2`). Un usuario `anon` o un tercer usuario autenticado obtiene `0` filas en todas las tablas.
- **Protección en servidor de cartas y adjuntos sellados:**
  - En `letters`: bloqueado cualquier `SELECT` o `UPDATE` directo cuando `status = 'sealed' AND unlock_at > now()` (evaluado con el reloj del servidor PostgreSQL). Solo se leen borradores del propio autor o cartas con `unlock_at <= now()`.
  - En `storage_objects`: cuando `object_role = 'letter_attachment'`, la política exige que la carta asociada sea `draft` del propio autor o haya alcanzado `unlock_at <= now()`, impidiendo enumerar o abrir adjuntos antes de tiempo.
- **Semilla de proveedores (`0004`):** Registra `supabase_thumbs`, `gdrive_user_1` y `gdrive_user_2` bajo modo `$0`, manteniendo `cloudflare_r2` (`is_enabled = false`, `requires_billing_card = true`) y `backblaze_b2` (`is_enabled = false`) apagados por defecto.

---

## 6. Aplicación en un Proyecto Supabase Free

1. Crear proyecto en **Supabase Free Tier** (sin vincular facturación de pago ni programar pings artificiales).
2. En **Authentication → Providers**, habilitar _Email/Password_ (y opcionalmente _Google_ solo para identidad `openid email profile`).
3. Ejecutar en **SQL Editor** (o mediante `npx supabase db push` con el proyecto enlazado) los scripts en orden estricto:
   1. `supabase/migrations/0001_private_allowlist_and_vault.sql`
   2. `supabase/migrations/0002_relational_schema_22_tables.sql`
   3. `supabase/policies/0003_rls_policies.sql`
   4. `supabase/seeds/0004_seed_providers.sql`
4. Insertar desde el **SQL Editor** (rol administrativo) los 2 únicos correos permitidos en `private.authorized_emails` (`user_1` y `user_2`) antes del primer inicio de sesión, y crear el bucket privado `avatars` (sin acceso público permanente).
