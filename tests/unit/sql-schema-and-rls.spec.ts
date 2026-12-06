import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT_DIR = resolve(process.cwd());

const SQL_PATHS = {
  migration0001: resolve(ROOT_DIR, 'supabase/migrations/0001_private_allowlist_and_vault.sql'),
  migration0002: resolve(ROOT_DIR, 'supabase/migrations/0002_relational_schema_22_tables.sql'),
  policies0003: resolve(ROOT_DIR, 'supabase/policies/0003_rls_policies.sql'),
  seed0004: resolve(ROOT_DIR, 'supabase/seeds/0004_seed_providers.sql'),
} as const;

const REQUIRED_PUBLIC_TABLES = [
  'profiles',
  'couples',
  'couple_members',
  'preferences',
  'storage_providers',
  'storage_connections',
  'storage_usage',
  'upload_sessions',
  'media_items',
  'media_versions',
  'storage_objects',
  'albums',
  'album_items',
  'events',
  'event_items',
  'favorites',
  'letters',
  'milestones',
  'bucket_list',
  'storage_migrations',
  'notifications',
  'audit_logs',
] as const;

function readSql(path: string): string {
  return readFileSync(path, 'utf8');
}

function extractTableBlock(sql: string, schema: string, tableName: string): string {
  const pattern = new RegExp(
    `CREATE\\s+TABLE\\s+IF\\s+NOT\\s+EXISTS\\s+${schema}\\.${tableName}\\s*\\(([\\s\\S]*?)\\n\\);`,
    'i',
  );
  const match = sql.match(pattern);
  if (!match || !match[1]) {
    throw new Error(`No se encontró bloque CREATE TABLE para ${schema}.${tableName}`);
  }
  return match[1];
}

function extractFunctionBlock(sql: string, qualifiedName: string): string {
  const escaped = qualifiedName.replace('.', '\\.');
  const pattern = new RegExp(
    `CREATE\\s+OR\\s+REPLACE\\s+FUNCTION\\s+${escaped}\\s*\\([\\s\\S]*?\\$\\$;`,
    'i',
  );
  const match = sql.match(pattern);
  if (!match || !match[0]) {
    throw new Error(`No se encontró función SQL ${qualifiedName}`);
  }
  return match[0];
}

describe('Fase 3 — Esquema PostgreSQL (22 tablas), Lista Cerrada y Políticas RLS', () => {
  const sql0001 = readSql(SQL_PATHS.migration0001);
  const sql0002 = readSql(SQL_PATHS.migration0002);
  const sql0003 = readSql(SQL_PATHS.policies0003);
  const sql0004 = readSql(SQL_PATHS.seed0004);

  describe('0001_private_allowlist_and_vault.sql — Esquema private y bloqueo de registro público', () => {
    it('aísla el esquema private revocando permisos a PUBLIC, anon y authenticated', () => {
      expect(sql0001).toMatch(/CREATE\s+SCHEMA\s+IF\s+NOT\s+EXISTS\s+private\s*;/i);
      expect(sql0001).toMatch(
        /REVOKE\s+ALL\s+ON\s+SCHEMA\s+private\s+FROM\s+PUBLIC,\s*anon,\s*authenticated\s*;/i,
      );
      expect(sql0001).toMatch(
        /REVOKE\s+ALL\s+ON\s+ALL\s+TABLES\s+IN\s+SCHEMA\s+private\s+FROM\s+PUBLIC,\s*anon,\s*authenticated\s*;/i,
      );
      expect(sql0001).toMatch(/GRANT\s+USAGE\s+ON\s+SCHEMA\s+private\s+TO\s+service_role\s*;/i);
    });

    it('restringe private.authorized_emails a máximo 2 filas (user_1 y user_2) y bloquea altas no autorizadas en auth.users', () => {
      const authorizedEmailsBlock = extractTableBlock(sql0001, 'private', 'authorized_emails');
      expect(authorizedEmailsBlock).toMatch(/email_normalized\s+TEXT\s+NOT\s+NULL\s+UNIQUE/i);
      expect(authorizedEmailsBlock).toMatch(
        /member_slot\s+TEXT\s+NOT\s+NULL\s+UNIQUE[\s\S]*?CHECK\s*\(\s*member_slot\s+IN\s*\(\s*'user_1'\s*,\s*'user_2'\s*\)\s*\)/i,
      );

      expect(sql0001).toMatch(/v_existing_count\s*>=\s*2/);
      expect(sql0001).toContain("RAISE EXCEPTION 'max_two_authorized_emails_exceeded'");

      const signupTriggerFn = extractFunctionBlock(sql0001, 'private.enforce_authorized_signup');
      expect(signupTriggerFn).toContain(
        "RAISE EXCEPTION 'registration_disabled_unauthorized_email'",
      );
      expect(sql0001).toMatch(
        /CREATE\s+TRIGGER\s+trg_enforce_authorized_signup[\s\S]*?BEFORE\s+INSERT\s+ON\s+auth\.users[\s\S]*?EXECUTE\s+FUNCTION\s+private\.enforce_authorized_signup\(\)/i,
      );
    });

    it('define bóveda private.oauth_token_vault (AES-256-GCM) y private.oauth_pkce_states (S256 de un solo uso)', () => {
      const vaultBlock = extractTableBlock(sql0001, 'private', 'oauth_token_vault');
      expect(vaultBlock).toContain("'AES-256-GCM'");
      expect(vaultBlock).toMatch(/encrypted_refresh_token\s+BYTEA\s+NOT\s+NULL/i);
      expect(vaultBlock).toMatch(/refresh_token_iv\s+BYTEA\s+NOT\s+NULL/i);
      expect(vaultBlock).toMatch(/refresh_token_auth_tag\s+BYTEA\s+NOT\s+NULL/i);

      const pkceBlock = extractTableBlock(sql0001, 'private', 'oauth_pkce_states');
      expect(pkceBlock).toContain("'S256'");
      expect(pkceBlock).toMatch(/expires_at\s+TIMESTAMPTZ\s+NOT\s+NULL/i);
      expect(pkceBlock).toMatch(/consumed_at\s+TIMESTAMPTZ/i);

      expect(sql0001).toMatch(
        /ALTER\s+TABLE\s+private\.oauth_token_vault\s+ENABLE\s+ROW\s+LEVEL\s+SECURITY\s*;/i,
      );
      expect(sql0001).toMatch(
        /ALTER\s+TABLE\s+private\.oauth_token_vault\s+FORCE\s+ROW\s+LEVEL\s+SECURITY\s*;/i,
      );
    });
  });

  describe('0002_relational_schema_22_tables.sql — Las 22 tablas relacionales y RPCs transaccionales', () => {
    it('declara exactamente las 22 tablas relacionales requeridas en el esquema public', () => {
      expect(REQUIRED_PUBLIC_TABLES).toHaveLength(22);

      const createdPublicTables = Array.from(
        sql0002.matchAll(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+public\.([a-z_]+)\s*\(/gi),
        (match) => match[1],
      );

      expect(createdPublicTables).toHaveLength(22);
      expect(new Set(createdPublicTables)).toEqual(new Set(REQUIRED_PUBLIC_TABLES));
    });

    it('impone cardinalidad máxima de 2 miembros (user_1 y user_2) en public.couple_members', () => {
      const coupleMembersBlock = extractTableBlock(sql0002, 'public', 'couple_members');
      expect(coupleMembersBlock).toMatch(
        /user_id\s+UUID\s+NOT\s+NULL\s+UNIQUE\s+REFERENCES\s+public\.profiles\(id\)/i,
      );
      expect(coupleMembersBlock).toMatch(
        /member_slot\s+TEXT\s+NOT\s+NULL[\s\S]*?CHECK\s*\(\s*member_slot\s+IN\s*\(\s*'user_1'\s*,\s*'user_2'\s*\)\s*\)/i,
      );
      expect(coupleMembersBlock).toMatch(/UNIQUE\s*\(\s*couple_id\s*,\s*member_slot\s*\)/i);

      const limitFn = extractFunctionBlock(sql0002, 'public.enforce_couple_two_member_limit');
      expect(limitFn).toMatch(/v_couple_count\s*>=\s*2\s+OR\s+v_global_count\s*>=\s*2/i);
      expect(limitFn).toContain("RAISE EXCEPTION 'couple_member_limit_exceeded'");
    });

    it('garantiza que media_items NO contiene columnas de URL pública permanente y respeta date_source honesto', () => {
      const mediaItemsBlock = extractTableBlock(sql0002, 'public', 'media_items');

      const columnNames = mediaItemsBlock
        .split('\n')
        .map((line) => line.trim())
        .filter(
          (line) =>
            line.length > 0 &&
            !line.startsWith('--') &&
            !line.startsWith('CHECK') &&
            !line.startsWith('UNIQUE') &&
            !line.startsWith('PRIMARY KEY') &&
            !line.startsWith('FOREIGN KEY') &&
            !line.startsWith('OR ') &&
            !line.startsWith('(') &&
            !line.startsWith(')'),
        )
        .map((line) => line.split(/\s+/)[0]);

      for (const col of columnNames) {
        expect(col).not.toMatch(/url|permalink|public_link|cdn/i);
      }

      expect(columnNames).toEqual(
        expect.arrayContaining([
          'id',
          'couple_id',
          'owner_user_id',
          'media_type',
          'mime_type',
          'size_bytes',
          'captured_date',
          'date_source',
          'sha256_hash',
          'processing_status',
        ]),
      );

      expect(mediaItemsBlock).toMatch(
        /date_source\s*=\s*'unknown'\s+AND\s+captured_date\s+IS\s+NULL/i,
      );
    });

    it('protege integridad de cartas selladas, FK diferida en storage_objects y borrado seguro en storage_migrations', () => {
      const lettersBlock = extractTableBlock(sql0002, 'public', 'letters');
      expect(lettersBlock).toMatch(
        /CHECK\s*\(\s*status\s*<>\s*'sealed'\s+OR\s+unlock_at\s+IS\s+NOT\s+NULL\s*\)/i,
      );

      expect(sql0002).toMatch(
        /ALTER\s+TABLE\s+public\.storage_objects[\s\S]*?FOREIGN\s+KEY\s*\(\s*letter_id\s*\)[\s\S]*?REFERENCES\s+public\.letters\(id\)\s+ON\s+DELETE\s+SET\s+NULL/i,
      );

      const migrationsBlock = extractTableBlock(sql0002, 'public', 'storage_migrations');
      expect(migrationsBlock).toMatch(
        /CHECK\s*\(\s*source_deleted_at\s+IS\s+NULL\s+OR\s*\(\s*verified_sha256\s+IS\s+NOT\s+NULL\s+AND\s+source_delete_authorized\s*=\s*true\s*\)\s*\)/i,
      );
    });

    it('implementa reserve_upload_capacity con FOR UPDATE y ecuación sin doble conteo de cuota', () => {
      const reserveRpc = extractFunctionBlock(sql0002, 'public.reserve_upload_capacity');

      expect(reserveRpc).toMatch(/FROM\s+public\.storage_usage[\s\S]*?FOR\s+UPDATE/i);
      expect(reserveRpc).toMatch(
        /v_external_used\s*:=\s*GREATEST\(\s*0\s*,\s*v_usage\.provider_reported_used_bytes\s*-\s*v_usage\.aurea_committed_bytes\s*\)/i,
      );
      expect(reserveRpc).toMatch(
        /v_effective_used\s*:=\s*GREATEST\(\s*v_usage\.provider_reported_used_bytes\s*,\s*v_external_used\s*\+\s*v_usage\.aurea_committed_bytes\s*\)/i,
      );
      expect(reserveRpc).toContain('2147483648');
      expect(reserveRpc).toMatch(/IF\s+v_safe_free\s*<\s*p_expected_bytes\s+THEN/i);
      expect(reserveRpc).toMatch(/INSERT\s+INTO\s+public\.upload_sessions/i);
    });

    it('implementa list_couple_letter_envelopes sin exponer body_content y cancel_sealed_letter exclusivo del autor', () => {
      const envelopesRpc = extractFunctionBlock(sql0002, 'public.list_couple_letter_envelopes');
      expect(envelopesRpc).not.toContain('body_content');
      expect(envelopesRpc).toContain('unlock_at');
      expect(envelopesRpc).toContain('sealed_at');

      const cancelRpc = extractFunctionBlock(sql0002, 'public.cancel_sealed_letter');
      expect(cancelRpc).toMatch(/v_letter\.author_user_id\s+IS\s+DISTINCT\s+FROM\s+v_caller_id/i);
      expect(cancelRpc).toContain("RAISE EXCEPTION 'only_author_can_cancel_letter'");
      expect(cancelRpc).toMatch(/v_letter\.unlock_at\s*<=\s*now\(\)/i);
    });
  });

  describe('0003_rls_policies.sql — ENABLE + FORCE RLS en las 22 tablas y cápsula de tiempo en servidor', () => {
    it('ejecuta ENABLE ROW LEVEL SECURITY y FORCE ROW LEVEL SECURITY en cada una de las 22 tablas', () => {
      for (const tableName of REQUIRED_PUBLIC_TABLES) {
        const enablePattern = new RegExp(
          `ALTER\\s+TABLE\\s+public\\.${tableName}\\s+ENABLE\\s+ROW\\s+LEVEL\\s+SECURITY\\s*;`,
          'i',
        );
        const forcePattern = new RegExp(
          `ALTER\\s+TABLE\\s+public\\.${tableName}\\s+FORCE\\s+ROW\\s+LEVEL\\s+SECURITY\\s*;`,
          'i',
        );
        const policyPattern = new RegExp(`ON\\s+public\\.${tableName}\\b`, 'i');

        expect(sql0003, `Falta ENABLE RLS en public.${tableName}`).toMatch(enablePattern);
        expect(sql0003, `Falta FORCE RLS en public.${tableName}`).toMatch(forcePattern);
        expect(sql0003, `Falta CREATE POLICY en public.${tableName}`).toMatch(policyPattern);
      }

      expect(sql0003).toMatch(
        /REVOKE\s+ALL\s+ON\s+ALL\s+TABLES\s+IN\s+SCHEMA\s+public\s+FROM\s+anon\s*;/i,
      );
    });

    it('define public.is_couple_member con SECURITY DEFINER y search_path fijo', () => {
      const helperFn = extractFunctionBlock(sql0003, 'public.is_couple_member');
      expect(helperFn).toMatch(/SECURITY\s+DEFINER/i);
      expect(helperFn).toMatch(/SET\s+search_path\s*=\s*public,\s*pg_temp/i);
      expect(helperFn).toMatch(/member_slot\s+IN\s*\(\s*'user_1'\s*,\s*'user_2'\s*\)/i);
    });

    it('bloquea lectura y edición directa de cartas selladas y adjuntos letter_attachment antes de unlock_at', () => {
      expect(sql0003).toMatch(
        /CREATE\s+POLICY\s+letters_select_time_locked\s+ON\s+public\.letters\s+FOR\s+SELECT[\s\S]*?NOT\s*\(\s*status\s*=\s*'sealed'\s+AND\s*\(\s*unlock_at\s+IS\s+NULL\s+OR\s+unlock_at\s*>\s*now\(\)\s*\)\s*\)[\s\S]*?unlock_at\s*<=\s*now\(\)/i,
      );

      expect(sql0003).toMatch(
        /CREATE\s+POLICY\s+letters_update_draft_author_only\s+ON\s+public\.letters\s+FOR\s+UPDATE[\s\S]*?status\s*=\s*'draft'[\s\S]*?NOT\s*\(\s*status\s*=\s*'sealed'\s+AND\s+unlock_at\s*>\s*now\(\)\s*\)/i,
      );

      expect(sql0003).toMatch(
        /CREATE\s+POLICY\s+storage_objects_select_guarded\s+ON\s+public\.storage_objects\s+FOR\s+SELECT[\s\S]*?object_role\s*<>\s*'letter_attachment'[\s\S]*?l\.status\s*=\s*'draft'\s+AND\s+l\.author_user_id\s*=\s*auth\.uid\(\)[\s\S]*?l\.unlock_at\s*<=\s*now\(\)/i,
      );
    });
  });

  describe('0004_seed_providers.sql — Gobernanza $0 de proveedores en semilla inicial', () => {
    it('deshabilita por defecto cloudflare_r2 (requires_billing_card = true) y backblaze_b2', () => {
      expect(sql0004).toMatch(
        /\(\s*'cloudflare_r2'\s*,[\s\S]*?,\s*false\s*,\s*true\s*,\s*false\s*,\s*0\s*\)/i,
      );
      expect(sql0004).toMatch(
        /\(\s*'backblaze_b2'\s*,[\s\S]*?,\s*false\s*,\s*false\s*,\s*false\s*,\s*1073741824\s*\)/i,
      );
      expect(sql0004).toMatch(
        /\(\s*'gdrive_user_1'\s*,[\s\S]*?,\s*true\s*,\s*false\s*,\s*true\s*,\s*2147483648\s*\)/i,
      );
      expect(sql0004).toMatch(
        /\(\s*'gdrive_user_2'\s*,[\s\S]*?,\s*true\s*,\s*false\s*,\s*true\s*,\s*2147483648\s*\)/i,
      );
      expect(sql0004).toMatch(
        /\(\s*'supabase_thumbs'\s*,[\s\S]*?,\s*true\s*,\s*false\s*,\s*true\s*,\s*104857600\s*\)/i,
      );
    });
  });
});
