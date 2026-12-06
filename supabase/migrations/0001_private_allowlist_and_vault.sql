-- =============================================================================
-- ÁUREA — Fase 3: Migración 0001
-- Esquema privado no expuesto a PostgREST, lista cerrada de 2 correos
-- autorizados (bloqueo de registro público en servidor) y bóveda OAuth PKCE.
-- =============================================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -----------------------------------------------------------------------------
-- 1. Esquema `private` aislado de clientes frontend (PostgREST: anon/authenticated)
-- -----------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS private;

REVOKE ALL ON SCHEMA private FROM PUBLIC, anon, authenticated;
GRANT USAGE ON SCHEMA private TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA private
  REVOKE ALL ON TABLES FROM PUBLIC, anon, authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA private
  REVOKE ALL ON SEQUENCES FROM PUBLIC, anon, authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA private
  REVOKE ALL ON FUNCTIONS FROM PUBLIC, anon, authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA private
  GRANT ALL ON TABLES TO service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA private
  GRANT ALL ON SEQUENCES TO service_role;

-- -----------------------------------------------------------------------------
-- 2. Lista cerrada de alta: máximo estricto de 2 correos autorizados
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS private.authorized_emails (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email_normalized TEXT NOT NULL UNIQUE
    CHECK (
      email_normalized = lower(btrim(email_normalized))
      AND char_length(email_normalized) BETWEEN 5 AND 320
      AND position('@' IN email_normalized) > 1
    ),
  member_slot TEXT NOT NULL UNIQUE
    CHECK (member_slot IN ('user_1', 'user_2')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION private.enforce_max_two_authorized_emails()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, pg_temp
AS $$
DECLARE
  v_existing_count INTEGER;
BEGIN
  NEW.email_normalized := lower(btrim(NEW.email_normalized));
  NEW.updated_at := now();

  IF TG_OP = 'INSERT' THEN
    LOCK TABLE private.authorized_emails IN EXCLUSIVE MODE;

    SELECT COUNT(*)::INTEGER
      INTO v_existing_count
      FROM private.authorized_emails;

    IF v_existing_count >= 2 THEN
      RAISE EXCEPTION 'max_two_authorized_emails_exceeded'
        USING ERRCODE = '23514',
              DETAIL = 'ÁUREA es un archivo privado cerrado para exactamente 2 miembros autorizados.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_max_two_authorized_emails ON private.authorized_emails;
CREATE TRIGGER trg_enforce_max_two_authorized_emails
  BEFORE INSERT OR UPDATE ON private.authorized_emails
  FOR EACH ROW
  EXECUTE FUNCTION private.enforce_max_two_authorized_emails();

-- -----------------------------------------------------------------------------
-- 3. Bloqueo en servidor de registro público (auth.users)
--    Rechaza cualquier alta cuyo correo no esté activo en private.authorized_emails.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.enforce_authorized_signup()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = private, pg_temp
AS $$
DECLARE
  v_normalized_email TEXT;
  v_is_allowed BOOLEAN;
BEGIN
  v_normalized_email := lower(btrim(COALESCE(NEW.email, '')));

  IF v_normalized_email = '' THEN
    RAISE EXCEPTION 'registration_disabled_unauthorized_email'
      USING ERRCODE = '42501',
            DETAIL = 'No se permite el alta sin correo electrónico verificado en la lista cerrada.';
  END IF;

  SELECT EXISTS (
    SELECT 1
      FROM private.authorized_emails ae
     WHERE ae.email_normalized = v_normalized_email
       AND ae.is_active = true
  ) INTO v_is_allowed;

  IF NOT COALESCE(v_is_allowed, false) THEN
    RAISE EXCEPTION 'registration_disabled_unauthorized_email'
      USING ERRCODE = '42501',
            DETAIL = 'El registro público está deshabilitado; este correo no pertenece a los 2 miembros autorizados.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_authorized_signup ON auth.users;
CREATE TRIGGER trg_enforce_authorized_signup
  BEFORE INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION private.enforce_authorized_signup();

-- -----------------------------------------------------------------------------
-- 4. Bóveda de tokens OAuth cifrados (AES-256-GCM en Fase 4)
--    Exclusiva de service_role desde Cloudflare Workers; jamás expuesta al cliente.
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS private.oauth_token_vault (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  connection_id UUID NOT NULL UNIQUE,
  couple_id UUID NOT NULL,
  owner_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  provider_id TEXT NOT NULL
    CHECK (provider_id IN ('gdrive_user_1', 'gdrive_user_2', 'backblaze_b2', 'cloudflare_r2')),
  cipher_algorithm TEXT NOT NULL DEFAULT 'AES-256-GCM'
    CHECK (cipher_algorithm = 'AES-256-GCM'),
  encrypted_refresh_token BYTEA NOT NULL,
  refresh_token_iv BYTEA NOT NULL
    CHECK (octet_length(refresh_token_iv) = 12),
  refresh_token_auth_tag BYTEA NOT NULL
    CHECK (octet_length(refresh_token_auth_tag) = 16),
  encrypted_access_token BYTEA,
  access_token_iv BYTEA
    CHECK (access_token_iv IS NULL OR octet_length(access_token_iv) = 12),
  access_token_auth_tag BYTEA
    CHECK (access_token_auth_tag IS NULL OR octet_length(access_token_auth_tag) = 16),
  access_token_expires_at TIMESTAMPTZ,
  key_version SMALLINT NOT NULL DEFAULT 1
    CHECK (key_version >= 1),
  rotated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_private_oauth_token_vault_owner_provider
  ON private.oauth_token_vault (owner_user_id, provider_id);

-- -----------------------------------------------------------------------------
-- 5. Estados OAuth 2.0 + PKCE (S256) de un solo uso con expiración estricta
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS private.oauth_pkce_states (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  state_hash TEXT NOT NULL UNIQUE
    CHECK (char_length(state_hash) = 64),
  nonce TEXT NOT NULL,
  couple_id UUID NOT NULL,
  initiated_by_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  member_slot TEXT NOT NULL
    CHECK (member_slot IN ('user_1', 'user_2')),
  provider_id TEXT NOT NULL
    CHECK (provider_id IN ('gdrive_user_1', 'gdrive_user_2')),
  expected_google_sub TEXT,
  expected_email TEXT,
  encrypted_code_verifier BYTEA NOT NULL,
  code_verifier_iv BYTEA NOT NULL
    CHECK (octet_length(code_verifier_iv) = 12),
  code_verifier_auth_tag BYTEA NOT NULL
    CHECK (octet_length(code_verifier_auth_tag) = 16),
  code_challenge TEXT NOT NULL,
  code_challenge_method TEXT NOT NULL DEFAULT 'S256'
    CHECK (code_challenge_method = 'S256'),
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  CHECK (expires_at > issued_at),
  CHECK (consumed_at IS NULL OR consumed_at >= issued_at)
);

CREATE INDEX IF NOT EXISTS idx_private_oauth_pkce_states_expiry
  ON private.oauth_pkce_states (expires_at)
  WHERE consumed_at IS NULL;

-- -----------------------------------------------------------------------------
-- 6. Defensa en profundidad sobre todas las tablas y funciones de `private`
-- -----------------------------------------------------------------------------
ALTER TABLE private.authorized_emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.authorized_emails FORCE ROW LEVEL SECURITY;

ALTER TABLE private.oauth_token_vault ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.oauth_token_vault FORCE ROW LEVEL SECURITY;

ALTER TABLE private.oauth_pkce_states ENABLE ROW LEVEL SECURITY;
ALTER TABLE private.oauth_pkce_states FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS private_authorized_emails_service_only ON private.authorized_emails;
CREATE POLICY private_authorized_emails_service_only
  ON private.authorized_emails
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS private_oauth_token_vault_service_only ON private.oauth_token_vault;
CREATE POLICY private_oauth_token_vault_service_only
  ON private.oauth_token_vault
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS private_oauth_pkce_states_service_only ON private.oauth_pkce_states;
CREATE POLICY private_oauth_pkce_states_service_only
  ON private.oauth_pkce_states
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

REVOKE ALL ON ALL TABLES IN SCHEMA private FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA private FROM PUBLIC, anon, authenticated;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA private FROM PUBLIC, anon, authenticated;

GRANT ALL ON ALL TABLES IN SCHEMA private TO service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA private TO service_role;

COMMIT;
