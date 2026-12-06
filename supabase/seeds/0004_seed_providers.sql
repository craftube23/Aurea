-- =============================================================================
-- ÁUREA — Fase 3: Semilla Inicial de Proveedores de Almacenamiento (0004)
-- Cumple política de presupuesto $0 absoluto (sin tarjeta de crédito):
-- - Google Drive (Miembro 1 y Miembro 2) habilitados con reserva mínima de 2 GiB
-- - Supabase Storage Free habilitado únicamente para miniaturas derivadas
-- - Backblaze B2 deshabilitado por defecto (contingencia opcional sin verificar)
-- - Cloudflare R2 deshabilitado por defecto (`requires_billing_card = true`)
-- =============================================================================

BEGIN;

INSERT INTO public.storage_providers (
  id,
  display_name,
  is_enabled,
  requires_billing_card,
  zero_budget_verified,
  default_personal_reserve_bytes
)
VALUES
  (
    'gdrive_user_1',
    'Google Drive — Miembro 1 (Almacenamiento principal)',
    true,
    false,
    true,
    2147483648
  ),
  (
    'gdrive_user_2',
    'Google Drive — Miembro 2 (Almacenamiento principal)',
    true,
    false,
    true,
    2147483648
  ),
  (
    'supabase_thumbs',
    'Supabase Storage Free — Miniaturas derivadas y avatares privados',
    true,
    false,
    true,
    104857600
  ),
  (
    'backblaze_b2',
    'Backblaze B2 Free Tier — Contingencia opcional (Deshabilitado por defecto)',
    false,
    false,
    false,
    1073741824
  ),
  (
    'cloudflare_r2',
    'Cloudflare R2 — Deshabilitado (Requiere registrar método de pago)',
    false,
    true,
    false,
    0
  )
ON CONFLICT (id) DO UPDATE
SET
  display_name = EXCLUDED.display_name,
  is_enabled = EXCLUDED.is_enabled,
  requires_billing_card = EXCLUDED.requires_billing_card,
  zero_budget_verified = EXCLUDED.zero_budget_verified,
  default_personal_reserve_bytes = EXCLUDED.default_personal_reserve_bytes;

COMMIT;
