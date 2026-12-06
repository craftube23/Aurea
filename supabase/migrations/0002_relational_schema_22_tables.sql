-- =============================================================================
-- ÁUREA — Fase 3: Migración 0002
-- Esquema relacional completo de las 22 tablas requeridas en `public`,
-- restricciones de integridad (2 miembros, honestidad cronológica, cartas
-- selladas, migración verificada por SHA-256) y funciones RPC transaccionales.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- Función utilitaria para mantener `updated_at` sincronizado en servidor
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- -----------------------------------------------------------------------------
-- 1. profiles
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE
    CHECK (email = lower(btrim(email)) AND position('@' IN email) > 1),
  display_name TEXT NOT NULL
    CHECK (char_length(btrim(display_name)) BETWEEN 1 AND 80),
  avatar_storage_object_id UUID,
  bio TEXT
    CHECK (bio IS NULL OR char_length(bio) <= 500),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 2. couples
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.couples (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  space_name TEXT NOT NULL DEFAULT 'ÁUREA'
    CHECK (char_length(btrim(space_name)) BETWEEN 1 AND 80),
  anniversary_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 3. couple_members (invariante estricto de archivo cerrado de 2 miembros)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.couple_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id UUID NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  user_id UUID NOT NULL UNIQUE REFERENCES public.profiles(id) ON DELETE CASCADE,
  member_slot TEXT NOT NULL
    CHECK (member_slot IN ('user_1', 'user_2')),
  joined_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (couple_id, member_slot)
);

CREATE OR REPLACE FUNCTION public.enforce_couple_two_member_limit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_couple_count INTEGER;
  v_global_count INTEGER;
BEGIN
  PERFORM 1
    FROM public.couples c
   WHERE c.id = NEW.couple_id
   FOR UPDATE;

  IF TG_OP = 'INSERT' THEN
    SELECT COUNT(*)::INTEGER
      INTO v_couple_count
      FROM public.couple_members cm
     WHERE cm.couple_id = NEW.couple_id;

    SELECT COUNT(*)::INTEGER
      INTO v_global_count
      FROM public.couple_members;

    IF v_couple_count >= 2 OR v_global_count >= 2 THEN
      RAISE EXCEPTION 'couple_member_limit_exceeded'
        USING ERRCODE = '23514',
              DETAIL = 'La instancia privada de ÁUREA admite exclusivamente 2 miembros (user_1 y user_2).';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_couple_two_member_limit ON public.couple_members;
CREATE TRIGGER trg_enforce_couple_two_member_limit
  BEFORE INSERT OR UPDATE ON public.couple_members
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_couple_two_member_limit();

-- -----------------------------------------------------------------------------
-- 4. preferences
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.preferences (
  user_id UUID PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
  couple_id UUID REFERENCES public.couples(id) ON DELETE CASCADE,
  theme TEXT NOT NULL DEFAULT 'cine_noche',
  motion_mode TEXT NOT NULL DEFAULT 'system'
    CHECK (motion_mode IN ('system', 'reduce', 'standard')),
  gps_privacy_hidden BOOLEAN NOT NULL DEFAULT true,
  auto_memories_enabled BOOLEAN NOT NULL DEFAULT true,
  muted_memory_categories TEXT[] NOT NULL DEFAULT '{}',
  notification_prefs JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 5. storage_providers
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.storage_providers (
  id TEXT PRIMARY KEY
    CHECK (id IN ('gdrive_user_1', 'gdrive_user_2', 'supabase_thumbs', 'backblaze_b2', 'cloudflare_r2')),
  display_name TEXT NOT NULL,
  is_enabled BOOLEAN NOT NULL DEFAULT false,
  requires_billing_card BOOLEAN NOT NULL DEFAULT false,
  zero_budget_verified BOOLEAN NOT NULL DEFAULT false,
  default_personal_reserve_bytes BIGINT NOT NULL DEFAULT 0
    CHECK (default_personal_reserve_bytes >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (NOT (requires_billing_card = true AND is_enabled = true AND zero_budget_verified = false)),
  CHECK (id NOT LIKE 'gdrive_%' OR default_personal_reserve_bytes >= 2147483648)
);

-- -----------------------------------------------------------------------------
-- 6. storage_connections (metadatos seguros sin tokens ni secretos)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.storage_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id UUID NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  provider_id TEXT NOT NULL REFERENCES public.storage_providers(id) ON DELETE RESTRICT,
  member_slot TEXT
    CHECK (member_slot IN ('user_1', 'user_2')),
  google_sub TEXT,
  masked_email TEXT,
  status TEXT NOT NULL
    CHECK (status IN ('connected', 'token_expired', 'reauth_required', 'disconnected', 'provider_degraded')),
  revocation_cause TEXT,
  granted_scopes TEXT[] NOT NULL DEFAULT '{}',
  connected_at TIMESTAMPTZ,
  last_verified_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (couple_id, provider_id)
);

-- Vincula bóveda privada de tokens con la conexión pública sin exponer secretos
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'fk_private_vault_storage_connection'
  ) THEN
    ALTER TABLE private.oauth_token_vault
      ADD CONSTRAINT fk_private_vault_storage_connection
      FOREIGN KEY (connection_id)
      REFERENCES public.storage_connections(id)
      ON DELETE CASCADE;
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- 7. storage_usage
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.storage_usage (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id UUID NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  provider_id TEXT NOT NULL REFERENCES public.storage_providers(id) ON DELETE RESTRICT,
  total_limit_bytes BIGINT NOT NULL DEFAULT 0
    CHECK (total_limit_bytes >= 0),
  provider_reported_used_bytes BIGINT NOT NULL DEFAULT 0
    CHECK (provider_reported_used_bytes >= 0),
  aurea_committed_bytes BIGINT NOT NULL DEFAULT 0
    CHECK (aurea_committed_bytes >= 0),
  personal_reserve_bytes BIGINT NOT NULL DEFAULT 2147483648
    CHECK (personal_reserve_bytes >= 0),
  pending_reservations_bytes BIGINT NOT NULL DEFAULT 0
    CHECK (pending_reservations_bytes >= 0),
  ops_used BIGINT NOT NULL DEFAULT 0
    CHECK (ops_used >= 0),
  ops_safe_limit BIGINT NOT NULL DEFAULT 0
    CHECK (ops_safe_limit >= 0),
  egress_bytes_used BIGINT NOT NULL DEFAULT 0
    CHECK (egress_bytes_used >= 0),
  egress_safe_limit BIGINT NOT NULL DEFAULT 0
    CHECK (egress_safe_limit >= 0),
  reconciled_at TIMESTAMPTZ,
  UNIQUE (couple_id, provider_id),
  CHECK (provider_id NOT LIKE 'gdrive_%' OR personal_reserve_bytes >= 2147483648)
);

-- -----------------------------------------------------------------------------
-- 8. upload_sessions
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.upload_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id UUID NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  provider_id TEXT NOT NULL REFERENCES public.storage_providers(id) ON DELETE RESTRICT,
  expected_bytes BIGINT NOT NULL
    CHECK (expected_bytes > 0),
  expected_mime TEXT NOT NULL
    CHECK (char_length(btrim(expected_mime)) > 0),
  expected_sha256 TEXT,
  status TEXT NOT NULL
    CHECK (status IN ('reserved', 'uploading', 'completed', 'cancelled', 'expired')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 9. media_items (sin referencias externas abiertas; acceso solo vía tickets efímeros)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.media_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id UUID NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  owner_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  title TEXT,
  description TEXT,
  media_type TEXT NOT NULL
    CHECK (media_type IN ('photo', 'video', 'collage', 'edit')),
  mime_type TEXT NOT NULL
    CHECK (char_length(btrim(mime_type)) > 0),
  size_bytes BIGINT NOT NULL
    CHECK (size_bytes >= 0),
  captured_date DATE,
  captured_time TIME,
  timezone TEXT,
  date_source TEXT NOT NULL
    CHECK (date_source IN ('exif', 'manual', 'unknown')),
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  duration_ms INTEGER
    CHECK (duration_ms IS NULL OR duration_ms >= 0),
  width INTEGER
    CHECK (width IS NULL OR width > 0),
  height INTEGER
    CHECK (height IS NULL OR height > 0),
  orientation SMALLINT
    CHECK (orientation IS NULL OR orientation BETWEEN 1 AND 8),
  sha256_hash TEXT NOT NULL
    CHECK (char_length(btrim(sha256_hash)) >= 32),
  original_media_id UUID REFERENCES public.media_items(id) ON DELETE SET NULL,
  processing_status TEXT NOT NULL
    CHECK (processing_status IN ('pending', 'ready', 'processing', 'failed')),
  latitude DOUBLE PRECISION
    CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION
    CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
  location_label TEXT,
  deleted_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (date_source = 'unknown' AND captured_date IS NULL AND captured_time IS NULL)
    OR (date_source IN ('exif', 'manual') AND captured_date IS NOT NULL)
  )
);

-- -----------------------------------------------------------------------------
-- 10. media_versions
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.media_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  media_item_id UUID NOT NULL REFERENCES public.media_items(id) ON DELETE CASCADE,
  couple_id UUID NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  version_number INTEGER NOT NULL
    CHECK (version_number >= 1),
  recipe_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  size_bytes BIGINT NOT NULL
    CHECK (size_bytes >= 0),
  sha256_hash TEXT NOT NULL
    CHECK (char_length(btrim(sha256_hash)) >= 32),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (media_item_id, version_number)
);

-- -----------------------------------------------------------------------------
-- 11. storage_objects
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.storage_objects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id UUID NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  media_item_id UUID REFERENCES public.media_items(id) ON DELETE SET NULL,
  version_id UUID REFERENCES public.media_versions(id) ON DELETE SET NULL,
  letter_id UUID,
  provider_id TEXT NOT NULL REFERENCES public.storage_providers(id) ON DELETE RESTRICT,
  connection_id UUID REFERENCES public.storage_connections(id) ON DELETE SET NULL,
  object_role TEXT NOT NULL
    CHECK (object_role IN ('original', 'thumbnail', 'avatar', 'version', 'letter_attachment', 'backup')),
  external_object_id TEXT NOT NULL,
  logical_path TEXT NOT NULL,
  size_bytes BIGINT NOT NULL
    CHECK (size_bytes >= 0),
  sha256_hash TEXT NOT NULL
    CHECK (char_length(btrim(sha256_hash)) >= 32),
  remote_state TEXT NOT NULL DEFAULT 'present'
    CHECK (remote_state IN ('present', 'missing_remote', 'orphan_remote', 'trashed')),
  integrity_verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (provider_id, external_object_id),
  CHECK (object_role <> 'letter_attachment' OR letter_id IS NOT NULL)
);

-- FK diferida desde profiles.avatar_storage_object_id hacia storage_objects
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'fk_profiles_avatar_storage_object'
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT fk_profiles_avatar_storage_object
      FOREIGN KEY (avatar_storage_object_id)
      REFERENCES public.storage_objects(id)
      ON DELETE SET NULL;
  END IF;
END;
$$;

-- -----------------------------------------------------------------------------
-- 12. albums
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.albums (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id UUID NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  name TEXT NOT NULL
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
  description TEXT,
  cover_media_id UUID REFERENCES public.media_items(id) ON DELETE SET NULL,
  album_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 13. album_items
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.album_items (
  album_id UUID NOT NULL REFERENCES public.albums(id) ON DELETE CASCADE,
  media_item_id UUID NOT NULL REFERENCES public.media_items(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  added_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (album_id, media_item_id)
);

-- -----------------------------------------------------------------------------
-- 14. events
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id UUID NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  title TEXT NOT NULL
    CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  description TEXT,
  cover_media_id UUID REFERENCES public.media_items(id) ON DELETE SET NULL,
  start_date DATE NOT NULL,
  end_date DATE,
  source TEXT NOT NULL
    CHECK (source IN ('manual', 'auto_detected')),
  is_hidden BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (end_date IS NULL OR end_date >= start_date)
);

-- -----------------------------------------------------------------------------
-- 15. event_items
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.event_items (
  event_id UUID NOT NULL REFERENCES public.events(id) ON DELETE CASCADE,
  media_item_id UUID NOT NULL REFERENCES public.media_items(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (event_id, media_item_id)
);

-- -----------------------------------------------------------------------------
-- 16. favorites
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.favorites (
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  media_item_id UUID NOT NULL REFERENCES public.media_items(id) ON DELETE CASCADE,
  couple_id UUID NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, media_item_id)
);

-- -----------------------------------------------------------------------------
-- 17. letters + FK diferida de storage_objects.letter_id
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.letters (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id UUID NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  author_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  recipient_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  title TEXT NOT NULL
    CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  body_content TEXT NOT NULL DEFAULT '',
  paper_theme TEXT NOT NULL DEFAULT 'marfil_editorial',
  status TEXT NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft', 'sealed', 'cancelled', 'unlocked')),
  unlock_at TIMESTAMPTZ,
  sealed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status <> 'sealed' OR unlock_at IS NOT NULL),
  CHECK (status <> 'unlocked' OR unlock_at IS NOT NULL),
  CHECK (recipient_user_id IS NULL OR author_user_id <> recipient_user_id)
);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM pg_constraint
     WHERE conname = 'fk_storage_objects_letter_id'
  ) THEN
    ALTER TABLE public.storage_objects
      ADD CONSTRAINT fk_storage_objects_letter_id
      FOREIGN KEY (letter_id)
      REFERENCES public.letters(id)
      ON DELETE SET NULL;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.enforce_letter_immutability()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
  IF OLD.status = 'cancelled' THEN
    RAISE EXCEPTION 'cancelled_letter_immutable'
      USING ERRCODE = '23514',
            DETAIL = 'Una carta cancelada es inmutable y no admite cambios posteriores.';
  END IF;

  IF OLD.status = 'sealed' THEN
    IF OLD.unlock_at > now() THEN
      -- Antes de unlock_at, la única transición válida es cancelar (vía RPC autorizada)
      IF NEW.status <> 'cancelled'
         OR NEW.title IS DISTINCT FROM OLD.title
         OR NEW.body_content IS DISTINCT FROM OLD.body_content
         OR NEW.unlock_at IS DISTINCT FROM OLD.unlock_at
         OR NEW.author_user_id IS DISTINCT FROM OLD.author_user_id
         OR NEW.recipient_user_id IS DISTINCT FROM OLD.recipient_user_id
      THEN
        RAISE EXCEPTION 'sealed_letter_locked_until_unlock_at'
          USING ERRCODE = '42501',
                DETAIL = 'El contenido y la fecha de desbloqueo de una carta sellada están bloqueados en servidor.';
      END IF;
    ELSE
      -- Una vez cumplido unlock_at <= now(), solo se permite marcar status = 'unlocked' sin alterar el texto
      IF NEW.status <> 'unlocked'
         OR NEW.title IS DISTINCT FROM OLD.title
         OR NEW.body_content IS DISTINCT FROM OLD.body_content
         OR NEW.unlock_at IS DISTINCT FROM OLD.unlock_at
         OR NEW.author_user_id IS DISTINCT FROM OLD.author_user_id
         OR NEW.recipient_user_id IS DISTINCT FROM OLD.recipient_user_id
      THEN
        RAISE EXCEPTION 'unlocked_letter_content_immutable'
          USING ERRCODE = '23514',
                DETAIL = 'El texto de una carta sellada/desbloqueada no admite edición retroactiva.';
      END IF;
    END IF;
  ELSIF OLD.status = 'unlocked' THEN
    RAISE EXCEPTION 'unlocked_letter_content_immutable'
      USING ERRCODE = '23514',
            DETAIL = 'Una carta desbloqueada es de solo lectura.';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_letter_immutability ON public.letters;
CREATE TRIGGER trg_enforce_letter_immutability
  BEFORE UPDATE ON public.letters
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_letter_immutability();

-- -----------------------------------------------------------------------------
-- 18. milestones
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.milestones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id UUID NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  title TEXT NOT NULL
    CHECK (char_length(btrim(title)) BETWEEN 1 AND 160),
  milestone_date DATE NOT NULL,
  category TEXT NOT NULL
    CHECK (category IN ('anniversary', 'birthday', 'tradition', 'special')),
  recurring_yearly BOOLEAN NOT NULL DEFAULT true,
  notify_days_before SMALLINT NOT NULL DEFAULT 3
    CHECK (notify_days_before BETWEEN 0 AND 365),
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 19. bucket_list
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.bucket_list (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id UUID NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  created_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  title TEXT NOT NULL
    CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
  description TEXT,
  category TEXT NOT NULL DEFAULT 'viaje',
  priority TEXT NOT NULL DEFAULT 'medium'
    CHECK (priority IN ('low', 'medium', 'high')),
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'in_progress', 'completed')),
  target_date DATE,
  completed_at TIMESTAMPTZ,
  linked_event_id UUID REFERENCES public.events(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 20. storage_migrations
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.storage_migrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id UUID NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  initiated_by UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  source_object_id UUID NOT NULL REFERENCES public.storage_objects(id) ON DELETE RESTRICT,
  source_provider_id TEXT NOT NULL REFERENCES public.storage_providers(id) ON DELETE RESTRICT,
  target_provider_id TEXT NOT NULL REFERENCES public.storage_providers(id) ON DELETE RESTRICT,
  status TEXT NOT NULL
    CHECK (status IN ('pending', 'copying', 'verifying_hash', 'awaiting_delete_approval', 'completed', 'failed', 'cancelled')),
  verified_sha256 TEXT,
  source_delete_authorized BOOLEAN NOT NULL DEFAULT false,
  source_deleted_at TIMESTAMPTZ,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  CHECK (source_provider_id <> target_provider_id),
  CHECK (source_deleted_at IS NULL OR (verified_sha256 IS NOT NULL AND source_delete_authorized = true))
);

-- -----------------------------------------------------------------------------
-- 21. notifications
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id UUID NOT NULL REFERENCES public.couples(id) ON DELETE CASCADE,
  recipient_user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- 22. audit_logs
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  couple_id UUID REFERENCES public.couples(id) ON DELETE SET NULL,
  actor_user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  metadata_redacted JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- -----------------------------------------------------------------------------
-- Triggers `updated_at` para tablas mutables
-- -----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_profiles_touch_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_touch_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_couples_touch_updated_at ON public.couples;
CREATE TRIGGER trg_couples_touch_updated_at
  BEFORE UPDATE ON public.couples
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_preferences_touch_updated_at ON public.preferences;
CREATE TRIGGER trg_preferences_touch_updated_at
  BEFORE UPDATE ON public.preferences
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_storage_connections_touch_updated_at ON public.storage_connections;
CREATE TRIGGER trg_storage_connections_touch_updated_at
  BEFORE UPDATE ON public.storage_connections
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_upload_sessions_touch_updated_at ON public.upload_sessions;
CREATE TRIGGER trg_upload_sessions_touch_updated_at
  BEFORE UPDATE ON public.upload_sessions
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_media_items_touch_updated_at ON public.media_items;
CREATE TRIGGER trg_media_items_touch_updated_at
  BEFORE UPDATE ON public.media_items
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_albums_touch_updated_at ON public.albums;
CREATE TRIGGER trg_albums_touch_updated_at
  BEFORE UPDATE ON public.albums
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_events_touch_updated_at ON public.events;
CREATE TRIGGER trg_events_touch_updated_at
  BEFORE UPDATE ON public.events
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

DROP TRIGGER IF EXISTS trg_bucket_list_touch_updated_at ON public.bucket_list;
CREATE TRIGGER trg_bucket_list_touch_updated_at
  BEFORE UPDATE ON public.bucket_list
  FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

-- -----------------------------------------------------------------------------
-- Índices estratégicos de consulta para biblioteca, cronología, RLS y cuotas
-- -----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_couple_members_couple_user
  ON public.couple_members (couple_id, user_id);

CREATE INDEX IF NOT EXISTS idx_storage_connections_couple_status
  ON public.storage_connections (couple_id, status);

CREATE INDEX IF NOT EXISTS idx_upload_sessions_active_reservations
  ON public.upload_sessions (couple_id, provider_id, status, expires_at);

CREATE INDEX IF NOT EXISTS idx_media_items_couple_captured
  ON public.media_items (couple_id, captured_date DESC NULLS LAST, uploaded_at DESC)
  WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_media_items_couple_sha256
  ON public.media_items (couple_id, sha256_hash);

CREATE INDEX IF NOT EXISTS idx_media_versions_media_item
  ON public.media_versions (media_item_id, version_number DESC);

CREATE INDEX IF NOT EXISTS idx_storage_objects_couple_media
  ON public.storage_objects (couple_id, media_item_id, object_role);

CREATE INDEX IF NOT EXISTS idx_storage_objects_letter_attachments
  ON public.storage_objects (letter_id, object_role)
  WHERE letter_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_albums_couple_date
  ON public.albums (couple_id, album_date DESC NULLS LAST);

CREATE INDEX IF NOT EXISTS idx_events_couple_dates
  ON public.events (couple_id, start_date DESC);

CREATE INDEX IF NOT EXISTS idx_favorites_couple_user
  ON public.favorites (couple_id, user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_letters_couple_status_unlock
  ON public.letters (couple_id, status, unlock_at);

CREATE INDEX IF NOT EXISTS idx_milestones_couple_date
  ON public.milestones (couple_id, milestone_date);

CREATE INDEX IF NOT EXISTS idx_bucket_list_couple_status
  ON public.bucket_list (couple_id, status, priority);

CREATE INDEX IF NOT EXISTS idx_storage_migrations_couple_status
  ON public.storage_migrations (couple_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_recipient_unread
  ON public.notifications (recipient_user_id, created_at DESC)
  WHERE read_at IS NULL;

CREATE INDEX IF NOT EXISTS idx_audit_logs_couple_created
  ON public.audit_logs (couple_id, created_at DESC);

-- =============================================================================
-- Funciones RPC Transaccionales Seguras
-- =============================================================================

-- -----------------------------------------------------------------------------
-- RPC 1: Reserva atómica de capacidad sin doble conteo (`SELECT ... FOR UPDATE`)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.reserve_upload_capacity(
  p_couple_id UUID,
  p_provider_id TEXT,
  p_expected_bytes BIGINT,
  p_expected_mime TEXT,
  p_expected_sha256 TEXT DEFAULT NULL,
  p_ttl_seconds INTEGER DEFAULT 900
)
RETURNS public.upload_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id UUID;
  v_provider public.storage_providers%ROWTYPE;
  v_usage public.storage_usage%ROWTYPE;
  v_connection_status TEXT;
  v_active_pending_bytes BIGINT;
  v_min_personal_reserve BIGINT;
  v_external_used BIGINT;
  v_effective_used BIGINT;
  v_safe_free BIGINT;
  v_session public.upload_sessions%ROWTYPE;
BEGIN
  v_caller_id := auth.uid();

  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'unauthenticated'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.couple_members cm
     WHERE cm.couple_id = p_couple_id
       AND cm.user_id = v_caller_id
       AND cm.member_slot IN ('user_1', 'user_2')
  ) THEN
    RAISE EXCEPTION 'not_authorized_couple_member'
      USING ERRCODE = '42501';
  END IF;

  IF p_expected_bytes IS NULL OR p_expected_bytes <= 0 THEN
    RAISE EXCEPTION 'invalid_expected_bytes'
      USING ERRCODE = '22023';
  END IF;

  IF p_expected_mime IS NULL OR btrim(p_expected_mime) = '' THEN
    RAISE EXCEPTION 'invalid_expected_mime'
      USING ERRCODE = '22023';
  END IF;

  IF p_ttl_seconds IS NULL OR p_ttl_seconds < 60 OR p_ttl_seconds > 3600 THEN
    RAISE EXCEPTION 'invalid_reservation_ttl'
      USING ERRCODE = '22023';
  END IF;

  SELECT *
    INTO v_provider
    FROM public.storage_providers sp
   WHERE sp.id = p_provider_id;

  IF NOT FOUND OR NOT v_provider.is_enabled THEN
    RAISE EXCEPTION 'provider_disabled'
      USING ERRCODE = '42501';
  END IF;

  IF v_provider.requires_billing_card AND NOT v_provider.zero_budget_verified THEN
    RAISE EXCEPTION 'zero_budget_card_required'
      USING ERRCODE = '42501';
  END IF;

  IF p_provider_id LIKE 'gdrive_%' THEN
    SELECT sc.status
      INTO v_connection_status
      FROM public.storage_connections sc
     WHERE sc.couple_id = p_couple_id
       AND sc.provider_id = p_provider_id;

    IF v_connection_status IS DISTINCT FROM 'connected' THEN
      RAISE EXCEPTION 'oauth_disconnected_or_expired'
        USING ERRCODE = '42501';
    END IF;
  END IF;

  -- Bloqueo pesimista por fila para impedir sobreasignación concurrente
  SELECT *
    INTO v_usage
    FROM public.storage_usage su
   WHERE su.couple_id = p_couple_id
     AND su.provider_id = p_provider_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'storage_usage_not_initialized'
      USING ERRCODE = 'P0002';
  END IF;

  -- Expira sesiones huérfanas vencidas antes de calcular reservas activas
  UPDATE public.upload_sessions us
     SET status = 'expired',
         updated_at = now()
   WHERE us.couple_id = p_couple_id
     AND us.provider_id = p_provider_id
     AND us.status IN ('reserved', 'uploading')
     AND us.expires_at <= now();

  SELECT COALESCE(SUM(us.expected_bytes), 0)::BIGINT
    INTO v_active_pending_bytes
    FROM public.upload_sessions us
   WHERE us.couple_id = p_couple_id
     AND us.provider_id = p_provider_id
     AND us.status IN ('reserved', 'uploading')
     AND us.expires_at > now();

  IF v_usage.ops_safe_limit > 0 AND v_usage.ops_used >= v_usage.ops_safe_limit THEN
    RAISE EXCEPTION 'operations_window_exhausted'
      USING ERRCODE = '53100';
  END IF;

  IF v_usage.egress_safe_limit > 0 AND v_usage.egress_bytes_used >= v_usage.egress_safe_limit THEN
    RAISE EXCEPTION 'transfer_window_exhausted'
      USING ERRCODE = '53100';
  END IF;

  v_min_personal_reserve := CASE
    WHEN p_provider_id LIKE 'gdrive_%' THEN GREATEST(v_usage.personal_reserve_bytes, 2147483648)
    ELSE GREATEST(v_usage.personal_reserve_bytes, 0)
  END;

  -- Ecuación corregida sin doble conteo:
  -- provider_reported_used_bytes en Google Drive ya incluye aurea_committed_bytes.
  v_external_used := GREATEST(0, v_usage.provider_reported_used_bytes - v_usage.aurea_committed_bytes);
  v_effective_used := GREATEST(v_usage.provider_reported_used_bytes, v_external_used + v_usage.aurea_committed_bytes);
  v_safe_free := GREATEST(
    0,
    v_usage.total_limit_bytes - v_effective_used - v_min_personal_reserve - v_active_pending_bytes
  );

  IF v_safe_free < p_expected_bytes THEN
    RAISE EXCEPTION 'insufficient_safe_free_bytes'
      USING ERRCODE = '53100',
            DETAIL = format('safe_free=%s expected_bytes=%s', v_safe_free, p_expected_bytes);
  END IF;

  UPDATE public.storage_usage su
     SET pending_reservations_bytes = v_active_pending_bytes + p_expected_bytes
   WHERE su.id = v_usage.id;

  INSERT INTO public.upload_sessions (
    couple_id,
    owner_user_id,
    provider_id,
    expected_bytes,
    expected_mime,
    expected_sha256,
    status,
    expires_at
  )
  VALUES (
    p_couple_id,
    v_caller_id,
    p_provider_id,
    p_expected_bytes,
    btrim(p_expected_mime),
    p_expected_sha256,
    'reserved',
    now() + make_interval(secs => p_ttl_seconds)
  )
  RETURNING * INTO v_session;

  RETURN v_session;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_upload_capacity(UUID, TEXT, BIGINT, TEXT, TEXT, INTEGER)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.reserve_upload_capacity(UUID, TEXT, BIGINT, TEXT, TEXT, INTEGER)
  TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- RPC 2: Cabeceras de sobres de cartas SIN `body_content` ni adjuntos
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_couple_letter_envelopes(
  p_couple_id UUID
)
RETURNS TABLE (
  id UUID,
  couple_id UUID,
  title TEXT,
  author_user_id UUID,
  recipient_user_id UUID,
  paper_theme TEXT,
  status TEXT,
  unlock_at TIMESTAMPTZ,
  sealed_at TIMESTAMPTZ,
  cancelled_at TIMESTAMPTZ,
  is_content_accessible BOOLEAN,
  created_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id UUID;
BEGIN
  v_caller_id := auth.uid();

  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'unauthenticated'
      USING ERRCODE = '42501';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.couple_members cm
     WHERE cm.couple_id = p_couple_id
       AND cm.user_id = v_caller_id
       AND cm.member_slot IN ('user_1', 'user_2')
  ) THEN
    RAISE EXCEPTION 'not_authorized_couple_member'
      USING ERRCODE = '42501';
  END IF;

  RETURN QUERY
  SELECT
    l.id,
    l.couple_id,
    l.title,
    l.author_user_id,
    l.recipient_user_id,
    l.paper_theme,
    l.status,
    l.unlock_at,
    l.sealed_at,
    l.cancelled_at,
    (
      (l.status = 'draft' AND l.author_user_id = v_caller_id)
      OR (l.status IN ('sealed', 'unlocked') AND l.unlock_at IS NOT NULL AND l.unlock_at <= now())
    ) AS is_content_accessible,
    l.created_at,
    l.updated_at
  FROM public.letters l
  WHERE l.couple_id = p_couple_id
    AND (
      l.status <> 'draft'
      OR l.author_user_id = v_caller_id
    )
  ORDER BY COALESCE(l.unlock_at, l.created_at) DESC;
END;
$$;

REVOKE ALL ON FUNCTION public.list_couple_letter_envelopes(UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.list_couple_letter_envelopes(UUID)
  TO authenticated, service_role;

-- -----------------------------------------------------------------------------
-- RPC 3: Cancelación en servidor de carta sellada antes de `unlock_at` (solo autor)
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.cancel_sealed_letter(
  p_letter_id UUID
)
RETURNS TABLE (
  id UUID,
  status TEXT,
  cancelled_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_caller_id UUID;
  v_letter public.letters%ROWTYPE;
  v_cancelled_at TIMESTAMPTZ;
BEGIN
  v_caller_id := auth.uid();

  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'unauthenticated'
      USING ERRCODE = '42501';
  END IF;

  SELECT *
    INTO v_letter
    FROM public.letters l
   WHERE l.id = p_letter_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'letter_not_found'
      USING ERRCODE = 'P0002';
  END IF;

  IF NOT EXISTS (
    SELECT 1
      FROM public.couple_members cm
     WHERE cm.couple_id = v_letter.couple_id
       AND cm.user_id = v_caller_id
       AND cm.member_slot IN ('user_1', 'user_2')
  ) THEN
    RAISE EXCEPTION 'not_authorized_couple_member'
      USING ERRCODE = '42501';
  END IF;

  IF v_letter.author_user_id IS DISTINCT FROM v_caller_id THEN
    RAISE EXCEPTION 'only_author_can_cancel_letter'
      USING ERRCODE = '42501';
  END IF;

  IF v_letter.status <> 'sealed' THEN
    RAISE EXCEPTION 'letter_not_in_sealed_state'
      USING ERRCODE = '22023';
  END IF;

  IF v_letter.unlock_at IS NULL OR v_letter.unlock_at <= now() THEN
    RAISE EXCEPTION 'sealed_letter_unlock_window_elapsed'
      USING ERRCODE = '22023';
  END IF;

  v_cancelled_at := now();

  UPDATE public.letters l
     SET status = 'cancelled',
         cancelled_at = v_cancelled_at,
         updated_at = v_cancelled_at
   WHERE l.id = p_letter_id;

  INSERT INTO public.audit_logs (
    couple_id,
    actor_user_id,
    action,
    target_type,
    target_id,
    metadata_redacted
  )
  VALUES (
    v_letter.couple_id,
    v_caller_id,
    'letter.sealed.cancelled',
    'letters',
    p_letter_id::TEXT,
    jsonb_build_object('previous_status', 'sealed')
  );

  RETURN QUERY
  SELECT p_letter_id, 'cancelled'::TEXT, v_cancelled_at;
END;
$$;

REVOKE ALL ON FUNCTION public.cancel_sealed_letter(UUID)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.cancel_sealed_letter(UUID)
  TO authenticated, service_role;

COMMIT;
