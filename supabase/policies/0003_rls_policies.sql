-- =============================================================================
-- ÁUREA — Fase 3: Políticas Row Level Security (0003)
-- Aislamiento estricto para exactamente 2 miembros autorizados en las 22 tablas
-- de `public`, bloqueo en servidor de cartas selladas antes de `unlock_at` y
-- protección de archivos adjuntos (`object_role = 'letter_attachment'`).
-- =============================================================================

BEGIN;

-- Ningún cliente anónimo (`anon`) puede consultar o mutar tablas de ÁUREA
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon;

-- =============================================================================
-- 1. Funciones auxiliares de autorización (`SECURITY DEFINER`)
-- =============================================================================
CREATE OR REPLACE FUNCTION public.is_couple_member(p_couple_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
     AND p_couple_id IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM public.couple_members cm
        WHERE cm.couple_id = p_couple_id
          AND cm.user_id = auth.uid()
          AND cm.member_slot IN ('user_1', 'user_2')
     );
$$;

CREATE OR REPLACE FUNCTION public.is_authorized_user()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM public.couple_members cm
        WHERE cm.user_id = auth.uid()
          AND cm.member_slot IN ('user_1', 'user_2')
     );
$$;

CREATE OR REPLACE FUNCTION public.shares_couple_with_user(p_target_user_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
  SELECT auth.uid() IS NOT NULL
     AND p_target_user_id IS NOT NULL
     AND EXISTS (
       SELECT 1
         FROM public.couple_members self_cm
         JOIN public.couple_members peer_cm
           ON self_cm.couple_id = peer_cm.couple_id
        WHERE self_cm.user_id = auth.uid()
          AND self_cm.member_slot IN ('user_1', 'user_2')
          AND peer_cm.user_id = p_target_user_id
          AND peer_cm.member_slot IN ('user_1', 'user_2')
     );
$$;

REVOKE ALL ON FUNCTION public.is_couple_member(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_couple_member(UUID) TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.is_authorized_user() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_authorized_user() TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.shares_couple_with_user(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.shares_couple_with_user(UUID) TO authenticated, service_role;

-- =============================================================================
-- 2. ENABLE + FORCE ROW LEVEL SECURITY en las 22 tablas de `public`
-- =============================================================================
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles FORCE ROW LEVEL SECURITY;

ALTER TABLE public.couples ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.couples FORCE ROW LEVEL SECURITY;

ALTER TABLE public.couple_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.couple_members FORCE ROW LEVEL SECURITY;

ALTER TABLE public.preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.preferences FORCE ROW LEVEL SECURITY;

ALTER TABLE public.storage_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_providers FORCE ROW LEVEL SECURITY;

ALTER TABLE public.storage_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_connections FORCE ROW LEVEL SECURITY;

ALTER TABLE public.storage_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_usage FORCE ROW LEVEL SECURITY;

ALTER TABLE public.upload_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.upload_sessions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.media_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.media_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_versions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.storage_objects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_objects FORCE ROW LEVEL SECURITY;

ALTER TABLE public.albums ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.albums FORCE ROW LEVEL SECURITY;

ALTER TABLE public.album_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.album_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.events FORCE ROW LEVEL SECURITY;

ALTER TABLE public.event_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.event_items FORCE ROW LEVEL SECURITY;

ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.favorites FORCE ROW LEVEL SECURITY;

ALTER TABLE public.letters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.letters FORCE ROW LEVEL SECURITY;

ALTER TABLE public.milestones ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.milestones FORCE ROW LEVEL SECURITY;

ALTER TABLE public.bucket_list ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bucket_list FORCE ROW LEVEL SECURITY;

ALTER TABLE public.storage_migrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_migrations FORCE ROW LEVEL SECURITY;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications FORCE ROW LEVEL SECURITY;

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;

-- =============================================================================
-- 3. Políticas granulares por tabla
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 3.1 profiles
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS profiles_select_couple_only ON public.profiles;
CREATE POLICY profiles_select_couple_only
  ON public.profiles
  FOR SELECT
  TO authenticated
  USING (
    (id = auth.uid() AND public.is_authorized_user())
    OR public.shares_couple_with_user(id)
  );

DROP POLICY IF EXISTS profiles_insert_self ON public.profiles;
CREATE POLICY profiles_insert_self
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    id = auth.uid()
    AND public.is_authorized_user()
  );

DROP POLICY IF EXISTS profiles_update_self ON public.profiles;
CREATE POLICY profiles_update_self
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    id = auth.uid()
    AND public.is_authorized_user()
  )
  WITH CHECK (
    id = auth.uid()
    AND public.is_authorized_user()
  );

-- -----------------------------------------------------------------------------
-- 3.2 couples
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS couples_select_members ON public.couples;
CREATE POLICY couples_select_members
  ON public.couples
  FOR SELECT
  TO authenticated
  USING (public.is_couple_member(id));

DROP POLICY IF EXISTS couples_update_members ON public.couples;
CREATE POLICY couples_update_members
  ON public.couples
  FOR UPDATE
  TO authenticated
  USING (public.is_couple_member(id))
  WITH CHECK (public.is_couple_member(id));

-- -----------------------------------------------------------------------------
-- 3.3 couple_members (solo lectura para miembros; provisión administrada en servidor)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS couple_members_select_members ON public.couple_members;
CREATE POLICY couple_members_select_members
  ON public.couple_members
  FOR SELECT
  TO authenticated
  USING (public.is_couple_member(couple_id));

-- -----------------------------------------------------------------------------
-- 3.4 preferences
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS preferences_select_own ON public.preferences;
CREATE POLICY preferences_select_own
  ON public.preferences
  FOR SELECT
  TO authenticated
  USING (
    user_id = auth.uid()
    AND public.is_authorized_user()
    AND (couple_id IS NULL OR public.is_couple_member(couple_id))
  );

DROP POLICY IF EXISTS preferences_insert_own ON public.preferences;
CREATE POLICY preferences_insert_own
  ON public.preferences
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_authorized_user()
    AND (couple_id IS NULL OR public.is_couple_member(couple_id))
  );

DROP POLICY IF EXISTS preferences_update_own ON public.preferences;
CREATE POLICY preferences_update_own
  ON public.preferences
  FOR UPDATE
  TO authenticated
  USING (
    user_id = auth.uid()
    AND public.is_authorized_user()
  )
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_authorized_user()
    AND (couple_id IS NULL OR public.is_couple_member(couple_id))
  );

-- -----------------------------------------------------------------------------
-- 3.5 storage_providers (catálogo solo lectura para la pareja autorizada)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS storage_providers_select_authorized ON public.storage_providers;
CREATE POLICY storage_providers_select_authorized
  ON public.storage_providers
  FOR SELECT
  TO authenticated
  USING (public.is_authorized_user());

-- -----------------------------------------------------------------------------
-- 3.6 storage_connections (estado seguro sin secretos)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS storage_connections_select_couple ON public.storage_connections;
CREATE POLICY storage_connections_select_couple
  ON public.storage_connections
  FOR SELECT
  TO authenticated
  USING (public.is_couple_member(couple_id));

DROP POLICY IF EXISTS storage_connections_update_owner ON public.storage_connections;
CREATE POLICY storage_connections_update_owner
  ON public.storage_connections
  FOR UPDATE
  TO authenticated
  USING (
    owner_user_id = auth.uid()
    AND public.is_couple_member(couple_id)
  )
  WITH CHECK (
    owner_user_id = auth.uid()
    AND public.is_couple_member(couple_id)
  );

-- -----------------------------------------------------------------------------
-- 3.7 storage_usage (lectura pareja; mutación vía RPC transaccional / Worker)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS storage_usage_select_couple ON public.storage_usage;
CREATE POLICY storage_usage_select_couple
  ON public.storage_usage
  FOR SELECT
  TO authenticated
  USING (public.is_couple_member(couple_id));

-- -----------------------------------------------------------------------------
-- 3.8 upload_sessions (inserción mediante RPC `reserve_upload_capacity`)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS upload_sessions_select_couple ON public.upload_sessions;
CREATE POLICY upload_sessions_select_couple
  ON public.upload_sessions
  FOR SELECT
  TO authenticated
  USING (public.is_couple_member(couple_id));

DROP POLICY IF EXISTS upload_sessions_update_owner ON public.upload_sessions;
CREATE POLICY upload_sessions_update_owner
  ON public.upload_sessions
  FOR UPDATE
  TO authenticated
  USING (
    owner_user_id = auth.uid()
    AND public.is_couple_member(couple_id)
  )
  WITH CHECK (
    owner_user_id = auth.uid()
    AND public.is_couple_member(couple_id)
  );

-- -----------------------------------------------------------------------------
-- 3.9 media_items
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS media_items_select_couple ON public.media_items;
CREATE POLICY media_items_select_couple
  ON public.media_items
  FOR SELECT
  TO authenticated
  USING (public.is_couple_member(couple_id));

DROP POLICY IF EXISTS media_items_insert_owner ON public.media_items;
CREATE POLICY media_items_insert_owner
  ON public.media_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    owner_user_id = auth.uid()
    AND public.is_couple_member(couple_id)
  );

DROP POLICY IF EXISTS media_items_update_couple ON public.media_items;
CREATE POLICY media_items_update_couple
  ON public.media_items
  FOR UPDATE
  TO authenticated
  USING (public.is_couple_member(couple_id))
  WITH CHECK (public.is_couple_member(couple_id));

DROP POLICY IF EXISTS media_items_delete_owner ON public.media_items;
CREATE POLICY media_items_delete_owner
  ON public.media_items
  FOR DELETE
  TO authenticated
  USING (
    owner_user_id = auth.uid()
    AND public.is_couple_member(couple_id)
  );

-- -----------------------------------------------------------------------------
-- 3.10 media_versions
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS media_versions_select_couple ON public.media_versions;
CREATE POLICY media_versions_select_couple
  ON public.media_versions
  FOR SELECT
  TO authenticated
  USING (public.is_couple_member(couple_id));

DROP POLICY IF EXISTS media_versions_insert_author ON public.media_versions;
CREATE POLICY media_versions_insert_author
  ON public.media_versions
  FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.is_couple_member(couple_id)
  );

DROP POLICY IF EXISTS media_versions_delete_author ON public.media_versions;
CREATE POLICY media_versions_delete_author
  ON public.media_versions
  FOR DELETE
  TO authenticated
  USING (
    created_by = auth.uid()
    AND public.is_couple_member(couple_id)
  );

-- -----------------------------------------------------------------------------
-- 3.11 storage_objects
--      Protección especial para `object_role = 'letter_attachment'`:
--      solo accesible si la carta asociada es `draft` del propio autor o ya
--      alcanzó su fecha de apertura en servidor (`unlock_at <= now()`).
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS storage_objects_select_guarded ON public.storage_objects;
CREATE POLICY storage_objects_select_guarded
  ON public.storage_objects
  FOR SELECT
  TO authenticated
  USING (
    public.is_couple_member(couple_id)
    AND (
      object_role <> 'letter_attachment'
      OR (
        letter_id IS NOT NULL
        AND EXISTS (
          SELECT 1
            FROM public.letters l
           WHERE l.id = storage_objects.letter_id
             AND l.couple_id = storage_objects.couple_id
             AND NOT (l.status = 'sealed' AND (l.unlock_at IS NULL OR l.unlock_at > now()))
             AND (
               (l.status = 'draft' AND l.author_user_id = auth.uid())
               OR (l.status IN ('sealed', 'unlocked') AND l.unlock_at IS NOT NULL AND l.unlock_at <= now())
             )
        )
      )
    )
  );

DROP POLICY IF EXISTS storage_objects_insert_guarded ON public.storage_objects;
CREATE POLICY storage_objects_insert_guarded
  ON public.storage_objects
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_couple_member(couple_id)
    AND (
      object_role <> 'letter_attachment'
      OR (
        letter_id IS NOT NULL
        AND EXISTS (
          SELECT 1
            FROM public.letters l
           WHERE l.id = storage_objects.letter_id
             AND l.couple_id = storage_objects.couple_id
             AND l.status = 'draft'
             AND l.author_user_id = auth.uid()
        )
      )
    )
  );

DROP POLICY IF EXISTS storage_objects_update_guarded ON public.storage_objects;
CREATE POLICY storage_objects_update_guarded
  ON public.storage_objects
  FOR UPDATE
  TO authenticated
  USING (
    public.is_couple_member(couple_id)
    AND (
      object_role <> 'letter_attachment'
      OR (
        letter_id IS NOT NULL
        AND EXISTS (
          SELECT 1
            FROM public.letters l
           WHERE l.id = storage_objects.letter_id
             AND l.couple_id = storage_objects.couple_id
             AND l.status = 'draft'
             AND l.author_user_id = auth.uid()
        )
      )
    )
  )
  WITH CHECK (
    public.is_couple_member(couple_id)
    AND (
      object_role <> 'letter_attachment'
      OR (
        letter_id IS NOT NULL
        AND EXISTS (
          SELECT 1
            FROM public.letters l
           WHERE l.id = storage_objects.letter_id
             AND l.couple_id = storage_objects.couple_id
             AND l.status = 'draft'
             AND l.author_user_id = auth.uid()
        )
      )
    )
  );

DROP POLICY IF EXISTS storage_objects_delete_guarded ON public.storage_objects;
CREATE POLICY storage_objects_delete_guarded
  ON public.storage_objects
  FOR DELETE
  TO authenticated
  USING (
    public.is_couple_member(couple_id)
    AND (
      object_role <> 'letter_attachment'
      OR (
        letter_id IS NOT NULL
        AND EXISTS (
          SELECT 1
            FROM public.letters l
           WHERE l.id = storage_objects.letter_id
             AND l.couple_id = storage_objects.couple_id
             AND l.status = 'draft'
             AND l.author_user_id = auth.uid()
        )
      )
    )
  );

-- -----------------------------------------------------------------------------
-- 3.12 albums
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS albums_select_couple ON public.albums;
CREATE POLICY albums_select_couple
  ON public.albums
  FOR SELECT
  TO authenticated
  USING (public.is_couple_member(couple_id));

DROP POLICY IF EXISTS albums_insert_member ON public.albums;
CREATE POLICY albums_insert_member
  ON public.albums
  FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.is_couple_member(couple_id)
  );

DROP POLICY IF EXISTS albums_update_couple ON public.albums;
CREATE POLICY albums_update_couple
  ON public.albums
  FOR UPDATE
  TO authenticated
  USING (public.is_couple_member(couple_id))
  WITH CHECK (public.is_couple_member(couple_id));

DROP POLICY IF EXISTS albums_delete_creator ON public.albums;
CREATE POLICY albums_delete_creator
  ON public.albums
  FOR DELETE
  TO authenticated
  USING (
    created_by = auth.uid()
    AND public.is_couple_member(couple_id)
  );

-- -----------------------------------------------------------------------------
-- 3.13 album_items
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS album_items_select_couple ON public.album_items;
CREATE POLICY album_items_select_couple
  ON public.album_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.albums a
       WHERE a.id = album_items.album_id
         AND public.is_couple_member(a.couple_id)
    )
  );

DROP POLICY IF EXISTS album_items_insert_couple ON public.album_items;
CREATE POLICY album_items_insert_couple
  ON public.album_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    added_by = auth.uid()
    AND EXISTS (
      SELECT 1
        FROM public.albums a
       WHERE a.id = album_items.album_id
         AND public.is_couple_member(a.couple_id)
    )
  );

DROP POLICY IF EXISTS album_items_update_couple ON public.album_items;
CREATE POLICY album_items_update_couple
  ON public.album_items
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.albums a
       WHERE a.id = album_items.album_id
         AND public.is_couple_member(a.couple_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
        FROM public.albums a
       WHERE a.id = album_items.album_id
         AND public.is_couple_member(a.couple_id)
    )
  );

DROP POLICY IF EXISTS album_items_delete_couple ON public.album_items;
CREATE POLICY album_items_delete_couple
  ON public.album_items
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.albums a
       WHERE a.id = album_items.album_id
         AND public.is_couple_member(a.couple_id)
    )
  );

-- -----------------------------------------------------------------------------
-- 3.14 events
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS events_select_couple ON public.events;
CREATE POLICY events_select_couple
  ON public.events
  FOR SELECT
  TO authenticated
  USING (public.is_couple_member(couple_id));

DROP POLICY IF EXISTS events_insert_couple ON public.events;
CREATE POLICY events_insert_couple
  ON public.events
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_couple_member(couple_id));

DROP POLICY IF EXISTS events_update_couple ON public.events;
CREATE POLICY events_update_couple
  ON public.events
  FOR UPDATE
  TO authenticated
  USING (public.is_couple_member(couple_id))
  WITH CHECK (public.is_couple_member(couple_id));

DROP POLICY IF EXISTS events_delete_couple ON public.events;
CREATE POLICY events_delete_couple
  ON public.events
  FOR DELETE
  TO authenticated
  USING (public.is_couple_member(couple_id));

-- -----------------------------------------------------------------------------
-- 3.15 event_items
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS event_items_select_couple ON public.event_items;
CREATE POLICY event_items_select_couple
  ON public.event_items
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.events e
       WHERE e.id = event_items.event_id
         AND public.is_couple_member(e.couple_id)
    )
  );

DROP POLICY IF EXISTS event_items_insert_couple ON public.event_items;
CREATE POLICY event_items_insert_couple
  ON public.event_items
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1
        FROM public.events e
       WHERE e.id = event_items.event_id
         AND public.is_couple_member(e.couple_id)
    )
  );

DROP POLICY IF EXISTS event_items_update_couple ON public.event_items;
CREATE POLICY event_items_update_couple
  ON public.event_items
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.events e
       WHERE e.id = event_items.event_id
         AND public.is_couple_member(e.couple_id)
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
        FROM public.events e
       WHERE e.id = event_items.event_id
         AND public.is_couple_member(e.couple_id)
    )
  );

DROP POLICY IF EXISTS event_items_delete_couple ON public.event_items;
CREATE POLICY event_items_delete_couple
  ON public.event_items
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.events e
       WHERE e.id = event_items.event_id
         AND public.is_couple_member(e.couple_id)
    )
  );

-- -----------------------------------------------------------------------------
-- 3.16 favorites
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS favorites_select_couple ON public.favorites;
CREATE POLICY favorites_select_couple
  ON public.favorites
  FOR SELECT
  TO authenticated
  USING (public.is_couple_member(couple_id));

DROP POLICY IF EXISTS favorites_insert_own ON public.favorites;
CREATE POLICY favorites_insert_own
  ON public.favorites
  FOR INSERT
  TO authenticated
  WITH CHECK (
    user_id = auth.uid()
    AND public.is_couple_member(couple_id)
  );

DROP POLICY IF EXISTS favorites_delete_own ON public.favorites;
CREATE POLICY favorites_delete_own
  ON public.favorites
  FOR DELETE
  TO authenticated
  USING (
    user_id = auth.uid()
    AND public.is_couple_member(couple_id)
  );

-- -----------------------------------------------------------------------------
-- 3.17 letters
--      Bloqueo estricto en servidor cuando `status = 'sealed' AND unlock_at > now()`:
--      ni autor ni destinatario pueden leer `body_content` ni editar la fila
--      directamente antes de `unlock_at` (las cabeceras se leen vía
--      `list_couple_letter_envelopes` y la cancelación vía `cancel_sealed_letter`).
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS letters_select_time_locked ON public.letters;
CREATE POLICY letters_select_time_locked
  ON public.letters
  FOR SELECT
  TO authenticated
  USING (
    public.is_couple_member(couple_id)
    AND NOT (status = 'sealed' AND (unlock_at IS NULL OR unlock_at > now()))
    AND (
      (status = 'draft' AND author_user_id = auth.uid())
      OR (status IN ('sealed', 'unlocked') AND unlock_at IS NOT NULL AND unlock_at <= now())
    )
  );

DROP POLICY IF EXISTS letters_insert_author ON public.letters;
CREATE POLICY letters_insert_author
  ON public.letters
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_couple_member(couple_id)
    AND author_user_id = auth.uid()
    AND (
      status = 'draft'
      OR (status = 'sealed' AND unlock_at IS NOT NULL AND unlock_at > now() AND sealed_at IS NOT NULL)
    )
  );

DROP POLICY IF EXISTS letters_update_draft_author_only ON public.letters;
CREATE POLICY letters_update_draft_author_only
  ON public.letters
  FOR UPDATE
  TO authenticated
  USING (
    public.is_couple_member(couple_id)
    AND author_user_id = auth.uid()
    AND status = 'draft'
    AND NOT (status = 'sealed' AND unlock_at > now())
  )
  WITH CHECK (
    public.is_couple_member(couple_id)
    AND author_user_id = auth.uid()
    AND (
      status = 'draft'
      OR (status = 'sealed' AND unlock_at IS NOT NULL AND unlock_at > now() AND sealed_at IS NOT NULL)
      OR (status = 'cancelled' AND cancelled_at IS NOT NULL)
    )
  );

DROP POLICY IF EXISTS letters_update_mark_unlocked ON public.letters;
CREATE POLICY letters_update_mark_unlocked
  ON public.letters
  FOR UPDATE
  TO authenticated
  USING (
    public.is_couple_member(couple_id)
    AND status = 'sealed'
    AND unlock_at IS NOT NULL
    AND unlock_at <= now()
  )
  WITH CHECK (
    public.is_couple_member(couple_id)
    AND status = 'unlocked'
    AND unlock_at IS NOT NULL
    AND unlock_at <= now()
  );

DROP POLICY IF EXISTS letters_delete_draft_author_only ON public.letters;
CREATE POLICY letters_delete_draft_author_only
  ON public.letters
  FOR DELETE
  TO authenticated
  USING (
    public.is_couple_member(couple_id)
    AND author_user_id = auth.uid()
    AND status = 'draft'
  );

-- -----------------------------------------------------------------------------
-- 3.18 milestones
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS milestones_select_couple ON public.milestones;
CREATE POLICY milestones_select_couple
  ON public.milestones
  FOR SELECT
  TO authenticated
  USING (public.is_couple_member(couple_id));

DROP POLICY IF EXISTS milestones_insert_couple ON public.milestones;
CREATE POLICY milestones_insert_couple
  ON public.milestones
  FOR INSERT
  TO authenticated
  WITH CHECK (public.is_couple_member(couple_id));

DROP POLICY IF EXISTS milestones_update_couple ON public.milestones;
CREATE POLICY milestones_update_couple
  ON public.milestones
  FOR UPDATE
  TO authenticated
  USING (public.is_couple_member(couple_id))
  WITH CHECK (public.is_couple_member(couple_id));

DROP POLICY IF EXISTS milestones_delete_couple ON public.milestones;
CREATE POLICY milestones_delete_couple
  ON public.milestones
  FOR DELETE
  TO authenticated
  USING (public.is_couple_member(couple_id));

-- -----------------------------------------------------------------------------
-- 3.19 bucket_list
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS bucket_list_select_couple ON public.bucket_list;
CREATE POLICY bucket_list_select_couple
  ON public.bucket_list
  FOR SELECT
  TO authenticated
  USING (public.is_couple_member(couple_id));

DROP POLICY IF EXISTS bucket_list_insert_member ON public.bucket_list;
CREATE POLICY bucket_list_insert_member
  ON public.bucket_list
  FOR INSERT
  TO authenticated
  WITH CHECK (
    created_by = auth.uid()
    AND public.is_couple_member(couple_id)
  );

DROP POLICY IF EXISTS bucket_list_update_couple ON public.bucket_list;
CREATE POLICY bucket_list_update_couple
  ON public.bucket_list
  FOR UPDATE
  TO authenticated
  USING (public.is_couple_member(couple_id))
  WITH CHECK (public.is_couple_member(couple_id));

DROP POLICY IF EXISTS bucket_list_delete_couple ON public.bucket_list;
CREATE POLICY bucket_list_delete_couple
  ON public.bucket_list
  FOR DELETE
  TO authenticated
  USING (public.is_couple_member(couple_id));

-- -----------------------------------------------------------------------------
-- 3.20 storage_migrations
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS storage_migrations_select_couple ON public.storage_migrations;
CREATE POLICY storage_migrations_select_couple
  ON public.storage_migrations
  FOR SELECT
  TO authenticated
  USING (public.is_couple_member(couple_id));

DROP POLICY IF EXISTS storage_migrations_insert_member ON public.storage_migrations;
CREATE POLICY storage_migrations_insert_member
  ON public.storage_migrations
  FOR INSERT
  TO authenticated
  WITH CHECK (
    initiated_by = auth.uid()
    AND public.is_couple_member(couple_id)
  );

DROP POLICY IF EXISTS storage_migrations_update_couple ON public.storage_migrations;
CREATE POLICY storage_migrations_update_couple
  ON public.storage_migrations
  FOR UPDATE
  TO authenticated
  USING (public.is_couple_member(couple_id))
  WITH CHECK (public.is_couple_member(couple_id));

-- -----------------------------------------------------------------------------
-- 3.21 notifications
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS notifications_select_recipient ON public.notifications;
CREATE POLICY notifications_select_recipient
  ON public.notifications
  FOR SELECT
  TO authenticated
  USING (
    recipient_user_id = auth.uid()
    AND public.is_couple_member(couple_id)
  );

DROP POLICY IF EXISTS notifications_update_recipient ON public.notifications;
CREATE POLICY notifications_update_recipient
  ON public.notifications
  FOR UPDATE
  TO authenticated
  USING (
    recipient_user_id = auth.uid()
    AND public.is_couple_member(couple_id)
  )
  WITH CHECK (
    recipient_user_id = auth.uid()
    AND public.is_couple_member(couple_id)
  );

DROP POLICY IF EXISTS notifications_delete_recipient ON public.notifications;
CREATE POLICY notifications_delete_recipient
  ON public.notifications
  FOR DELETE
  TO authenticated
  USING (
    recipient_user_id = auth.uid()
    AND public.is_couple_member(couple_id)
  );

-- -----------------------------------------------------------------------------
-- 3.22 audit_logs (registro inmutable: solo SELECT e INSERT, sin UPDATE ni DELETE)
-- -----------------------------------------------------------------------------
DROP POLICY IF EXISTS audit_logs_select_couple ON public.audit_logs;
CREATE POLICY audit_logs_select_couple
  ON public.audit_logs
  FOR SELECT
  TO authenticated
  USING (
    couple_id IS NOT NULL
    AND public.is_couple_member(couple_id)
  );

DROP POLICY IF EXISTS audit_logs_insert_couple ON public.audit_logs;
CREATE POLICY audit_logs_insert_couple
  ON public.audit_logs
  FOR INSERT
  TO authenticated
  WITH CHECK (
    couple_id IS NOT NULL
    AND public.is_couple_member(couple_id)
    AND (actor_user_id IS NULL OR actor_user_id = auth.uid())
  );

COMMIT;
