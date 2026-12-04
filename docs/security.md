# Arquitectura de Seguridad, Privacidad y Gobernanza Ética

## 1. Modelo de Amenazas y Fronteras de Confianza

ÁUREA protege recuerdos personales íntimos de dos adultos asumiendo las siguientes fronteras:

- **Navegador / PWA (No confiable para secretos globales):** Solo almacena el JWT de sesión de usuario de Supabase y recibe tickets HMAC efímeros de alcance mínimo. Nunca posee `GOOGLE_CLIENT_SECRET`, `refresh_token`, `access_token` de Drive ni `SUPABASE_SERVICE_ROLE_KEY`.
- **Cloudflare Workers (Frontera de mediación autenticada):** Verifica el JWT de Supabase y la pertenencia a `couple_members`, firma y valida tickets HMAC de corta duración, valida en servidor la propiedad de archivos subidos y cifra tokens OAuth con AES-256-GCM.
- **Supabase PostgreSQL (Autoridad de control de acceso):** Aplica RLS obligatoria en todas las tablas, bloquea mutaciones de cartas selladas y serializa reservas de almacenamiento con `FOR UPDATE`.

---

## 2. Tickets HMAC de Vida Corta

Ningún archivo privado de Google Drive o proveedor secundario se expone jamás mediante enlaces públicos ("cualquiera con el enlace") ni mediante URLs permanentes.

- **Firma criptográfica:** Emitidos por el Worker con `HMAC-SHA256` empleando `TICKET_HMAC_SECRET` (256 bits).
- **Carga útil vinculada (_bound claims_):**
  - `sub`: `user_id` autenticado solicitante.
  - `op`: `'upload' | 'read' | 'stream'`.
  - `res`: identificador interno (`uploadSessionId` o `mediaId`, sin exponer credenciales del proveedor).
  - `iat` y `exp`: ventana de validez estricta (típ. `60–300 segundos` para lectura/inicio de stream; renovable de forma autenticada durante subidas largas o reproducción continua).
  - `jti`: identificador único para trazabilidad y revocación puntual si aplica.
- **Comparación en tiempo constante:** La verificación de la firma HMAC se ejecuta mediante `crypto.subtle.verify('HMAC', ...)` evitando ataques de temporización (_timing attacks_).

---

## 3. Validación en Servidor de Propiedad de Archivos al Completar Subida

Confiar ciegamente en que el cliente reporte "subida completada con `providerObjectId = X`" permitiría que un cliente manipulado inyecte un ID arbitrario, altere tamaños de cuota o asocie un objeto no verificado.

Al invocarse el cierre de una `upload_session`:

1. El Worker comprueba que la `upload_session` existe, pertenece a `auth.uid()`, está en estado `'reserved'` o `'uploading'` y no ha sido reutilizada.
2. El Worker consulta directamente la API del proveedor (ej. `files.get` de Google Drive con el token del `storage_account` correspondiente) verificando en servidor:
   - Que el objeto existe y **no está en papelera** (`trashed = false`).
   - Que el objeto fue creado bajo la aplicación (`drive.file`) y reside exactamente dentro del **directorio raíz administrado de ÁUREA** de esa cuenta (`parents` coincide con `aurea_root_folder_id`).
   - Que `ownedByMe === true` para el titular de la cuenta Drive vinculada.
   - Que el tamaño real en bytes reportado por el proveedor coincide con `reserved_bytes` (y, cuando el proveedor expone checksum verificable, es consistente con la integridad declarada) y el `mimeType` es coherente con la familia autorizada.
3. Solo si todas las comprobaciones en servidor pasan, se confirma `status = 'committed'` y se crea el registro en `media_items`. De lo contrario, se aborta la sesión y se rechaza la petición.

---

## 4. Seguridad e Inmutabilidad de Cartas Selladas (`Letters`)

Las cartas cápsula del tiempo siguen reglas impuestas **en servidor** (PostgreSQL + Worker), nunca dependientes de ocultar botones en el frontend:

1. **Estado `draft` (Borrador):**
   - Editable libremente (título, cuerpo y adjuntos) **solo por su autor**.
   - Completamente invisible en consultas y adjuntos para el otro miembro de la pareja.
2. **Transición a `sealed` (Sellada):**
   - Requiere una fecha futura válida `unlock_at > now()`.
   - A partir del instante en que pasa a `sealed`, **tanto el texto (`title`, `body_markdown`) como los archivos adjuntos (`letter_attachments` y sus objetos asociados) quedan bloqueados contra edición o sustitución en servidor** hasta que se cumpla `now() >= unlock_at`.
   - Antes de `unlock_at`, el destinatario puede conocer la existencia del sobre sellado y su cuenta regresiva, pero **ni la API ni la base de datos entregan el texto ni emiten tickets HMAC para los adjuntos** de esa carta.
3. **Opción de cancelación (`cancelled`):**
   - Mientras la carta permanece en `sealed` y aún no ha llegado `unlock_at`, el autor conserva el derecho explícito de **cancelar** el envío (`status = 'cancelled'`).
   - Cancelar invalida la entrega programada sin permitir editar subrepticiamente una carta ya sellada manteniendo su sello original; si el autor desea redactar otra versión, debe crear o trabajar en un nuevo borrador con nuevo sello auditable.
4. **Estado `unlocked` (Desbloqueada):**
   - Una vez que el reloj del servidor alcanza `now() >= unlock_at`, el contenido y sus adjuntos quedan accesibles para ambos miembros de la pareja y se preservan como recuerdo histórico.

---

## 5. Política de Caché PWA y Control de Almacenamiento en Navegador

En dispositivos compartidos o móviles, cachear contenido íntimo en `CacheStorage` del Service Worker supone un riesgo grave de exposición tras cerrar sesión.

- **Workbox restringido al _UI Shell_ público (`vite.config.ts`):**
  - `globPatterns: ['**/*.{js,css,html,svg,woff2}']` cachea exclusivamente código estático compilado, estilos, fuentes e íconos de interfaz.
  - `runtimeCaching: []` (vacío por diseño) y `navigateFallbackDenylist: [/^\/api\//, /^\/oauth\//]`.
- **Prohibición de cachear datos privados:**
  - Todo endpoint de Worker (`/api/*`, `/oauth/*`), respuestas JSON de metadatos, cartas, miniaturas firmadas y streams de fotos/videos incluyen obligatoriamente:
    ```http
    Cache-Control: private, no-store, no-cache, must-revalidate
    Pragma: no-cache
    ```
- **Cierre de sesión limpio:** Al cerrar sesión se revoca el token local de Supabase, se limpian los stores de Pinia en memoria, se revocan `ObjectURL` activos (`URL.revokeObjectURL`) y se purga cualquier cola temporal en almacenamiento local del navegador.

---

## 6. Sanitización de Logs y Prevención XSS

### 6.1 Redacción automática (`src/services/security/redactor.ts`)

Ningún log de consola, reporte de error o traza diagnóstica en cliente o Cloudflare Workers puede imprimir credenciales o enlaces sensibles en texto claro. El sanitizador redacta sistemáticamente:

- `access_token`, `refresh_token`, `id_token`, códigos OAuth (`code=`) y cabeceras `Authorization: Bearer ...`.
- `TICKET_HMAC_SECRET`, `WORKER_TOKEN_ENCRYPTION_KEY`, `SUPABASE_SERVICE_ROLE_KEY` y parámetros `?ticket=` / `signature=`.
- **URIs de subida reanudable de Google Drive** (`upload_id=` / `https://www.googleapis.com/upload/drive/...`), ya que actúan como capacidades temporales de escritura al portador.
- Direcciones de correo electrónico personales (enmascaradas para diagnóstico seguro).

### 6.2 Prevención de inyección en UI

- La regla `vue/no-v-html: 'error'` está activa en ESLint 10: cualquier renderizado de texto de usuario o cartas debe pasar por interpolación segura de Vue o componentes estructurados sin inyección HTML cruda.
- Despliegue con `Content-Security-Policy` (CSP) estricta sin `unsafe-eval` (habilitando `wasm-unsafe-eval` únicamente en la ruta/worker aislado cuando se cargue `FFmpeg.wasm` en Fase 6 si es requerido por el navegador).

---

## 7. Política Ética y Legal de Contenido

ÁUREA está concebida exclusivamente como un archivo biográfico y afectivo privado para **dos personas adultas**.

> [!CAUTION]
> **Tolerancia cero y prohibición absoluta:** Queda estricta y terminantemente prohibido subir, almacenar, procesar o compartir cualquier imagen o material de abuso o explotación sexual infantil (**CSAM / CSAE**) o imágenes íntimas de menores de edad, así como cualquier otro contenido ilícito.

- Los proveedores de infraestructura subyacentes (Google Drive, Cloudflare y Supabase) aplican sus propios sistemas legales de detección de hashes conocidos, cumplimiento normativo y bloqueo inmediato de cuentas ante material ilegal.
- Cualquier violación de esta prohibición implica la revocación inmediata de credenciales, inhabilitación del sistema y sujeción a las obligaciones legales de reporte aplicables en cada jurisdicción.
