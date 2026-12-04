# Arquitectura de Almacenamiento Federado, Cuotas y Migración Segura

## 1. Gobernanza de Presupuesto Objetivo `$0 USD`

ÁUREA emplea un pool federado de almacenamiento diseñado para operar con costo **`$0 USD` sin tarjeta de crédito vinculada**, asumiendo de forma transparente que ningún proveedor comercial garantiza por contrato gratuidad perpetua inmutable.

### 1.1 Cambio oficial de Google Drive API (1 de abril de 2027) y _Workspace AI Tools Addendum_

Google anunció cambios estructurales en la plataforma Google Drive API que impactan directamente cualquier integración OAuth de terceros:

1. **División de niveles a partir del 1 de abril de 2027 (_Standard Tier_ vs _Scaled Tier_):**
   - **Standard Tier (sin Cloud Billing):** Nivel gratuito para proyectos de Google Cloud que **no tienen cuenta de facturación vinculada**. Opera con cuotas de peticiones acotadas y acceso restringido a archivos gestionados explícitamente por la aplicación (`drive.file`).
   - **Scaled Tier (de pago):** Nivel para proyectos que vinculan una cuenta de **Google Cloud Billing** con el fin de obtener mayores cuotas o capacidades ampliadas sujetas a facturación.
2. **Workspace AI Tools Addendum (febrero de 2027):** Actualización contractual de Google sobre tratamiento de herramientas conectadas y gobernanza de APIs en el ecosistema Workspace/Drive.

**Regla inquebrantable de ÁUREA:**

- El proyecto de Google Cloud Console de ÁUREA **jamás debe vincular una cuenta de Cloud Billing ni activar _Scaled Tier_**.
- Si Google reduce cuotas del _Standard Tier_, ÁUREA absorbe la restricción mediante su control local de `operationsWindow`/`transferWindow` y su capa de adaptadores multi-proveedor, **nunca** habilitando facturación automática.
- Solo se solicita el scope mínimo no sensible de archivo por app: `https://www.googleapis.com/auth/drive.file`.

### 1.2 Matriz de proveedores (`ProviderId`) y `ZeroBudgetPolicy`

| `ProviderId`      | Rol en ÁUREA                                 | Estado inicial        | Regla de presupuesto `$0`                                                                                                                                             |
| :---------------- | :------------------------------------------- | :-------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `gdrive_user_1`   | Primario (fotos, videos, adjuntos de cartas) | Habilitable vía OAuth | _Standard Tier_ sin Cloud Billing; reserva personal mínima de **2 GiB**.                                                                                              |
| `gdrive_user_2`   | Primario (balanceo del pool compartido)      | Habilitable vía OAuth | _Standard Tier_ sin Cloud Billing; reserva personal mínima de **2 GiB**.                                                                                              |
| `supabase_thumbs` | Miniaturas WebP/AVIF ligeras                 | Habilitable (Fase 3)  | Exclusivo para miniaturas derivadas (`<= 80 KiB` típ.); prohibido subir originales pesados.                                                                           |
| `backblaze_b2`    | Secundario opcional de contingencia          | **Deshabilitado**     | Solo habilitable manualmente si se configura cuenta gratuita (10 GB) sin tarjeta o con **Daily Caps estrictos en `$0.00`** verificados (`zeroBudgetVerified = true`). |
| `cloudflare_r2`   | No utilizado en modo `$0`                    | **Deshabilitado**     | Bloqueado por `ZeroBudgetPolicy`: Cloudflare exige registrar tarjeta/método de pago para activar R2.                                                                  |

---

## 2. Fórmula Exacta de `QuotaSnapshot` (Sin Doble Conteo)

### 2.1 Por qué ocurría doble conteo en diseños ingenuos

Cuando se consulta `about.get?fields=storageQuota` en Google Drive API, el campo `storageQuota.usage` (`providerReportedUsedBytes`) reporta el uso total de la cuenta Google (Drive + Gmail + Google Photos), el cual **ya incluye los bytes subidos por ÁUREA** (`aureaCommittedBytes`), salvo un posible retraso eventual de pocos minutos tras una subida reciente.

Si una calculadora restara `totalLimitBytes - providerReportedUsedBytes - aureaCommittedBytes`, **descontaría dos veces** cada recuerdo guardado en ÁUREA.

### 2.2 Ecuación canónica implementada (`quotaCalculator.ts`)

Para cada proveedor se evalúan las siguientes magnitudes en bytes enteros no negativos:

- `totalLimitBytes`: límite bruto de la cuenta (ej. `15 GiB` en Google Drive estándar).
- `providerReportedUsedBytes`: uso total reportado por la API del proveedor (`storageQuota.usage`).
- `aureaCommittedBytes`: suma exacta de `size_bytes` de los objetos confirmados (`committed`) de ÁUREA en ese proveedor según PostgreSQL.
- `personalReserveBytes`: colchón intocable para uso personal ajeno a ÁUREA (**mínimo obligatorio `2 GiB = 2,147,483,648` bytes** en cada cuenta de Google Drive).
- `pendingReservationsBytes`: suma de `reserved_bytes` en sesiones `upload_sessions` activas no expiradas (`status IN ('reserved', 'uploading')`).

El cálculo exacto libre de doble conteo es:

```ts
// 1. Uso externo ajeno a ÁUREA (Gmail, Google Photos, otros archivos Drive del usuario)
const externalUsedBytes = Math.max(0, providerReportedUsedBytes - aureaCommittedBytes);

// 2. Uso efectivo real: cubre también el caso en que Drive aún no refleje una subida recién confirmada en BD
const effectiveUsedBytes = Math.max(
  providerReportedUsedBytes,
  externalUsedBytes + aureaCommittedBytes,
);

// 3. Techo utilizable por ÁUREA respetando la reserva personal mínima (2 GiB en Drive)
const usableCapacityBytes = Math.max(0, totalLimitBytes - personalReserveBytes);

// 4. Espacio libre seguro descontando uso efectivo y reservas de subidas concurrentes en curso
const safeFreeBytes = Math.max(
  0,
  usableCapacityBytes - effectiveUsedBytes - pendingReservationsBytes,
);
```

### 2.3 Ventanas operativas (`operationsWindow` y `transferWindow`)

Además de `safeFreeBytes`, `QuotaSnapshot` evalúa dos ventanas deslizantes:

- `operationsWindow`: conteo de operaciones de API consumidas frente al techo prudencial de la ventana actual (protege cuotas por minuto/día del _Standard Tier_ de Drive API y Class A/B de B2).
- `transferWindow`: bytes subidos y descargados en las últimas 24 horas frente al presupuesto diario seguro (impide agotar ancho de banda diario gratuito).

Un proveedor solo es elegible para recibir una nueva subida de tamaño `S` si simultáneamente:

1. `ZeroBudgetPolicy` lo autoriza (`enabled && zeroBudgetVerified`).
2. `oauthStatus === 'connected'`.
3. `safeFreeBytes >= S`.
4. `operationsWindow` y `transferWindow` tienen margen suficiente.

---

## 3. Reservas Atómicas de Subida (`upload_sessions` con `FOR UPDATE`)

Si ambos miembros suben videos grandes al mismo tiempo, una comprobación optimista en memoria provocaría una condición de carrera (_TOCTOU_) capaz de invadir la reserva personal de `2 GiB`.

### Protocolo transaccional de reserva

1. El cliente envía metadatos previos al Worker (`sizeBytes`, `sha256Hex`, `mimeType`).
2. El Worker abre una transacción en PostgreSQL (función RPC `reserve_upload_quota`) que ejecuta:
   ```sql
   SELECT * FROM storage_accounts
   WHERE provider_id = $1
   FOR UPDATE;
   ```
3. Con la fila de `storage_accounts` bloqueada, PostgreSQL expira sesiones vencidas (`expires_at < now()`), suma `pendingReservationsBytes` de las sesiones activas restantes y calcula `safeFreeBytes` con la fórmula de la sección 2.2.
4. Si `safeFreeBytes >= sizeBytes`, inserta una fila en `upload_sessions` (`status = 'reserved'`, TTL acotado) y libera el bloqueo al hacer `COMMIT`.
5. Solo tras persistir la reserva atómica, el Worker solicita la sesión reanudable al proveedor y devuelve el ticket HMAC de subida al cliente.
6. Cuando la subida concluye y el Worker verifica la propiedad y tamaño del archivo en el proveedor, la misma sesión pasa atómicamente de `'uploading'` a `'committed'` e inserta la fila en `media_items`. Si falla o expira, la reserva se libera automáticamente.

---

## 4. Respaldos de Metadatos, Detección de Huérfanos y Migración Segura

### 4.1 Respaldos exportables de metadatos

Los binarios viven en las cuentas de almacenamiento de la pareja, pero el contexto editorial (fechas EXIF/manuales, álbumes, hitos, coordenadas opcionales, hashes SHA-256 y mapeo `provider_object_id`) vive en PostgreSQL.

- ÁUREA contempla la exportación periódica bajo demanda de un **paquete JSON estructurado de respaldo de metadatos** (con suma de verificación SHA-256), permitiendo reconstruir el catálogo completo incluso si se migrara la base de datos en el futuro.
- Las cartas en estado `'sealed'` cuya fecha `unlock_at` aún no se ha cumplido exportan únicamente su sobre criptográfico/estado sin revelar el cuerpo al destinatario antes de tiempo.

### 4.2 Auditoría y detección de huérfanos

Un proceso de reconciliación auditable compara el inventario confirmado en PostgreSQL frente al listado real de la carpeta gestionada de ÁUREA en cada proveedor (`drive.file`):

1. **Huérfanos de almacenamiento (_Storage Orphans_):** Archivos presentes en el proveedor sin fila correspondiente en `media_items` ni sesión activa en `upload_sessions` (por ejemplo, una subida cuyo navegador se cerró en el último segundo antes de notificar cierre). Nunca se borran a ciegas: se registran en `orphan_audit_logs` en cuarentena para vinculación o limpieza confirmada.
2. **Referencias rotas (_Broken Metadata References_):** Filas en `media_items` cuyo `provider_object_id` fue eliminado o movido a la papelera externamente por el usuario en su Google Drive. Se marcan con estado de alerta de integridad en el Gestor de Almacenamiento para restaurar desde papelera de Drive o re-subir verificando su `sha256_hex`.

### 4.3 Regla de oro para migración segura entre proveedores

Para balancear espacio entre `gdrive_user_1` y `gdrive_user_2` (o evacuar un proveedor en contingencia), toda migración sigue una máquina de estados estricta (`storage_migrations`):

1. **Copia al destino:** Transferencia del binario hacia el proveedor destino reservando cuota previamente.
2. **Verificación de integridad en destino:** Lectura/verificación en el proveedor destino comprobando que `size_bytes` coincide exactamente y que el **hash SHA-256 calculado sobre los bytes almacenados en destino es idéntico al `sha256_hex` original**.
3. **Conmutación atómica de puntero:** Actualización transaccional de `provider_id` y `provider_object_id` en `media_items` una vez superada la prueba de hash.
4. **Eliminación diferida con autorización:** **Jamás se borra el archivo en el proveedor de origen de forma automática sin haber completado con éxito la verificación criptográfica SHA-256 en el destino y contar con autorización explícita de limpieza.** Si cualquier paso intermedio falla, el origen permanece intacto y se aborta el borrador en destino.
