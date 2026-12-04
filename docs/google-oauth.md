# Integración Google OAuth 2.0, PKCE y Ciclo de Vida de Tokens

## 1. Principios de Mínimo Privilegio y Alineación 2027

ÁUREA conecta hasta dos cuentas personales de Google (`gdrive_user_1` y `gdrive_user_2`) para conformar el pool privado de objetos bajo tres reglas estrictas:

1. **Scope mínimo `drive.file`:** Solo se solicita `openid email profile https://www.googleapis.com/auth/drive.file`. ÁUREA únicamente puede ver y administrar los archivos y carpetas que la propia aplicación crea; **no tiene permiso para leer ni listar el resto del Google Drive personal de ninguno de los dos usuarios**.
2. **Cumplimiento del cambio de Google Drive API del 1 de abril de 2027:** El cliente OAuth opera exclusivamente dentro de un proyecto Google Cloud en **Standard Tier (sin cuenta de Cloud Billing vinculada)**, revisando además los términos aplicables del _Workspace AI Tools Addendum_ (febrero de 2027).
3. **Cero tokens de Google en el navegador:** El frontend de ÁUREA jamás recibe ni almacena `access_token` ni `refresh_token` de Google. Todo el flujo OAuth se negocia y cifra en el Cloudflare Worker de OAuth (`workers/oauth`).

---

## 2. Flujo Authorization Code + PKCE (`S256`) y Validación en Callback

```mermaid
sequenceDiagram
  actor U as Usuario Autenticado (ÁUREA)
  participant SPA as Frontend PWA
  participant W as Cloudflare Worker (OAuth)
  participant DB as Supabase PostgreSQL
  participant G as Google OAuth 2.0

  U->>SPA: Clic en "Vincular Google Drive (Cuenta 1/2)"
  SPA->>W: POST /api/oauth/google/start (JWT Supabase + slot esperado)
  W->>W: Verifica JWT + membresía de pareja (RLS/2 usuarios)
  W->>W: Genera code_verifier, code_challenge (S256) y state único (TTL 10 min)
  W->>DB: Guarda oauth_states (state_hash, code_verifier_enc, user_id, expected_slot, expires_at)
  W-->>SPA: URL de autorización Google (scope=drive.file, code_challenge_method=S256, state)
  SPA->>G: Redirección HTTPS a consentimiento Google
  G-->>W: GET /api/oauth/google/callback?code=...&state=...
  W->>DB: Consume atómicamente oauth_states (DELETE ... WHERE used_at IS NULL AND expires_at > now())
  W->>G: POST /token (code + code_verifier + client_secret)
  G-->>W: access_token, refresh_token (si emitido), id_token
  W->>W: Valida firma/claims id_token (sub, email_verified) == identidad esperada del miembro
  W->>W: Cifra refresh_token con AES-256-GCM (WORKER_TOKEN_ENCRYPTION_KEY)
  W->>DB: Actualiza storage_accounts (status='connected', sub, encrypted_refresh_token)
  W-->>SPA: Redirección 303 a /almacenamiento?oauth=connected (Cache-Control: no-store)
```

### Controles de seguridad obligatorios en el flujo

- **PKCE (`S256`) obligatorio:** `code_verifier` aleatorio de alta entropía (`>= 43` caracteres URL-safe) y `code_challenge = BASE64URL(SHA256(code_verifier))`. Impide interceptación de código de autorización.
- **`state` criptográfico de un solo uso:** Cada inicio de flujo genera un `state` impredecible con expiración corta (`10 minutos`) ligado al `user_id` autenticado y al slot (`gdrive_user_1` o `gdrive_user_2`). En el callback se consume de manera atómica: cualquier `state` inexistente, expirado o reutilizado se rechaza con `400 Bad Request`.
- **Validación estricta de identidad en callback:** El Worker verifica criptográficamente el `id_token` devuelto por Google (`iss`, `aud`, `exp`, `email_verified === true`) y comprueba:
  1. Que la sesión iniciadora pertenece al miembro autorizado propietario de ese slot.
  2. Si el slot ya había estado vinculado previamente a un `google_subject_id` (`sub`), que la reautenticación corresponde **exactamente al mismo `sub`**, impidiendo conectar por error otra cuenta de Gmail donde los `provider_object_id` previos no existirían bajo `drive.file`.

---

## 3. `refresh_token` Revocables y No Permanentes

> [!IMPORTANT]
> **Corrección arquitectónica clave:** Un `refresh_token` de Google OAuth **jamás debe tratarse como credencial permanente o infalible**.

En entornos reales, un `refresh_token` puede dejar de funcionar en cualquier momento por causas legítimas de la plataforma de Google:

1. **Estado de publicación de la app OAuth:** Si la pantalla de consentimiento OAuth en Google Cloud permanece en modo _Testing_ (usuarios de prueba externos), Google caduca los `refresh_token` automáticamente a los **7 días**. Incluso pasando a _In production_ para alcance no sensible (`drive.file`), los puntos siguientes siguen aplicando.
2. **Revocación explícita del usuario** desde los controles de seguridad de su cuenta de Google (`myaccount.google.com/permissions`).
3. **Eventos de seguridad o cambio de contraseña** en la cuenta Google (especialmente cuando hay scopes de Drive asociados).
4. **Límite de tokens activos por cuenta/cliente** (máximo de `100` `refresh_token` válidos por combinación usuario–`client_id`; emitir el 101 invalida el más antiguo).
5. **Inactividad prolongada** (tokens sin uso durante 6 meses).

### Reglas sobre solicitud de consentimiento

- Solo se envía `access_type=offline` en vinculación inicial o reconexión explícita (`reauth_required`).
- **No se fuerza `prompt=consent` indiscriminadamente en cada inicio de sesión**, para no rotar innecesariamente tokens ni agotar el límite de tokens por cliente. Solo se incluye `prompt=consent` cuando la bóveda carece de `refresh_token` válido o tras un estado `reauth_required`.
- Si Google devuelve un nuevo `refresh_token` durante una rotación o reconexión, el Worker reemplaza atómicamente el valor cifrado en `storage_accounts`.

---

## 4. Máquina de Estados `OAuthConnectionStatus` y Manejo de Fallos

El contrato `OAuthConnectionStatus` (`src/types/auth.ts`) distingue con precisión entre fallos permanentes de autorización y degradaciones temporales del proveedor:

| Estado              | Significado técnico                                                             | Acción del Worker                                                                       | Acción en UI (`/almacenamiento`)                                                     |
| :------------------ | :------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------- |
| `connected`         | Token operativo y última renovación exitosa.                                    | Renueva `access_token` bajo demanda en memoria/caché efímera.                           | Insignia verde _Conectado_; permite subidas y lecturas.                              |
| `token_expired`     | `access_token` vencido pendiente de intercambio silencioso con `refresh_token`. | Ejecuta `POST /token` (`grant_type=refresh_token`) con bloqueo anti-estampida.          | Transparente para el usuario si el refresh tiene éxito.                              |
| `reauth_required`   | `refresh_token` inválido, revocado o caducado definitivamente.                  | **Detiene reintentos automáticos**; conserva metadatos e historial `google_subject_id`. | Aviso claro pidiendo al propietario del slot reconectar su cuenta Google con 1 clic. |
| `provider_degraded` | Fallo transitorio de red o error `429` / `5xx` en servidores de Google.         | Aplica _exponential backoff + jitter_; **conserva intacto el `refresh_token` cifrado**. | Aviso temporal de degradación externa sin pedir revinculación innecesaria.           |
| `disconnected`      | Cuenta aún no vinculada o desvinculada intencionalmente.                        | Bloquea nuevas reservas de subida hacia ese proveedor.                                  | Estado inicial limpio listo para vincular.                                           |

### Clasificación de respuestas del endpoint `/token` y Drive API

- **`400 invalid_grant` en refresh:** Indica revocación, expiración de 7 días (modo _Testing_), cambio de credenciales de seguridad o token reemplazado. El Worker marca inmediatamente `oauth_status = 'reauth_required'`, limpia el `access_token` efímero y **no reintenta en bucle**.
- **`401 Unauthorized` en llamada a Drive API:** Se ejecuta **un único** intento sincronizado de renovación mediante `refresh_token`. Si la renovación responde `invalid_grant` o la segunda llamada vuelve a rechazar credenciales (`401`/`403 insufficientPermissions`), transiciona a `reauth_required`.
- **`429 Too Many Requests` o `500 / 502 / 503 / 504`:** Jamás se interpreta como token revocado. Se registra en la ventana de salud del proveedor (`provider_degraded`), respetando `Retry-After` y protegiendo el `refresh_token` almacenado.

---

## 5. Cifrado de Tokens en Reposo

- Cada `refresh_token` se cifra en el Worker antes de escribirse en PostgreSQL utilizando **AES-256-GCM** (`WebCrypto API`) con la clave maestra `WORKER_TOKEN_ENCRYPTION_KEY` (secreto de 256 bits inyectado en Cloudflare Workers, nunca presente en Supabase ni en el repositorio).
- Se genera un vector de inicialización (**IV de 12 bytes / 96 bits**) criptográficamente aleatorio en cada cifrado y se vincula como _Additional Authenticated Data (AAD)_ el par `storage_account_id:google_subject_id`, impidiendo trasplantar un ciphertext entre filas o cuentas distintas.
