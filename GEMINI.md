# GEMINI.md — Plataforma SaaS Interactiva TikTok Live ↔ Multi-Juego (Juegos Web y Roblox)

## 1. Visión del Proyecto
Construir una plataforma SaaS completa, escalable y **multi-streamer / multi-juego** para conectar eventos en tiempo real de **TikTok Live** (regalos, likes, compartidos, seguidores, comentarios) con **juegos interactivos** —tanto **Juegos Web instantáneos** en el navegador (listos para OBS y sin instalar nada) como experiencias de **Roblox** (y preparada para futuros motores como Unity o Godot)—, controlada desde una aplicación web interactiva con roles (`ADMIN` y `STREAMER`).

Cada streamer administra su propia vinculación (`@usuario_tiktok` y, opcionalmente para juegos de Roblox, `robloxUsername`), sus reglas de regalos, parámetros y títulos de bandos personalizados sin interferir con otros streamers, mientras el administrador gestiona usuarios, juegos globales (`WEB` y `ROBLOX`), catálogos de acciones y claves de integración.

## 2. Arquitectura y Stack Tecnológico (Monorepo Escalable)
El proyecto está estructurado como un monorepo con npm workspaces, separando claramente los **SDKs reutilizables** de cada **juego individual por plataforma**:

    /
    ├── apps/
    │   ├── server/          # Backend Node.js + TypeScript (Auth JWT, Admin/Streamer API, TikTok Live, Socket.IO, Puente Roblox)
    │   └── web/             # Panel Web SaaS por Roles (React + Vite + TypeScript + Tailwind + React Router + Zustand)
    ├── packages/
    │   └── shared/          # Tipos TypeScript compartidos, esquemas Zod, contratos de eventos y catálogo base LATAM/VE
    ├── sdks/
    │   ├── roblox-luau/     # SDK compartido y desacoplado para Roblox (TikTokBridge.luau + Rojo)
    │   └── web-js/          # SDK compartido para Juegos Web en tiempo real (@tiksync/web-sdk)
    ├── games/
    │   ├── roblox/
    │   │   ├── _template/             # Plantilla base mínima para clonar futuros juegos de Roblox
    │   │   └── obby-caotico-tiktok/   # Juego temático "Obby Caótico TikTok" (lógica de Roblox en Fase B)
    │   └── web/
    │       ├── robot-cleaner/         # Juego web interactivo 9:16 "Robot Cleaner 2D" (60 FPS + panel lateral externo)
    │       ├── robot-cleaner-3d/      # Juego web 3D real (Three.js) 9:16 "Robot Cleaner 3D" en supermercado procedural
    │       ├── tower-battle/          # Juego web interactivo responsive (16:9 + 9:16) "Tower Battle VS" 2.5D con chat + regalos
    │       ├── versus-arena/          # Juego web interactivo responsive (16:9 + 9:16) "Versus Arena TikTok" 1vs1 tira y afloja
    │       ├── territory-clash/       # Juego web interactivo responsive (16:9 + 9:16) "Territory Clash VS" de conquista de territorio en pantalla dividida
    │       └── subway-runner-tiktok/  # Juego web 3D (Three.js) responsive (9:16 + 16:9) "Subway Runner TikTok" Endless Runner 3 carriles con 12 efectos Anime/Meme
    └── GEMINI.md

### Regla de Desacoplamiento de Juegos y SDKs
- Cada juego vive en `games/<plataforma>/<nombre-juego>/` y debe ser autocontenido.
- Los juegos de Roblox importan `sdks/roblox-luau/` mediante rutas relativas en su `default.project.json` (ej. `../../../sdks/roblox-luau/TikTokBridge.luau`) sin modificar el SDK compartido.

### Stack definido
- **Backend (`apps/server`)**: Node.js (v20+), TypeScript estricto, Express (rutas modulares por dominio: `auth.routes.ts`, `oauth.routes.ts`, `admin.routes.ts`, `adminUsers.routes.ts`, `adminGames.routes.ts`, `adminPlatform.routes.ts`, `platform.routes.ts`, `tiktok.routes.ts`, `subscriptions.routes.ts`, `webhooks.routes.ts`, `feedback.routes.ts`, `announcements.routes.ts`), middleware reutilizable `requireGameAccess` (`middlewares/gameAccess.middleware.ts`), servicio desacoplado de pasarelas `PaymentGatewayService` (`services/payment/`), Socket.IO (salas aisladas por `userId` con autenticación JWT), `bcryptjs`, `jsonwebtoken`, `nodemailer` (SMTP con respaldo de consola en desarrollo), `tiktok-live-connector`, Prisma ORM + SQLite con `PRAGMA journal_mode = WAL;` (listo para migrar a PostgreSQL cambiando solo `provider` y `DATABASE_URL`).
- **Frontend (`apps/web`)**: React + Vite + TypeScript, React Router DOM, Tailwind CSS, Lucide Icons, Socket.IO Client, Zustand. Interfaz en modo oscuro con identidad neon/cibernética oficial (`Logo.tsx`), Sidebar lateral fijo y Topbar fija.
- **Roblox (`sdks/roblox-luau` y `games/roblox/*`)**: Luau modular compatible con Rojo (`default.project.json`).
- **Validación (`packages/shared`)**: Zod para validar contratos entre Web, Backend y Roblox (`enums.ts`, `countries.ts` con catálogo mundial `ALL_COUNTRIES`, `platform.ts`, `emailTemplates.ts`, `entities.ts`, `subscriptions.ts`, `feedback.ts`, `announcements.ts`, `events.ts`, `gifts.ts`).

## 3. Modelo de Datos Prisma (Multi-Streamer + Plataforma + Permisos + WAL)
Al iniciar conexión con SQLite se ejecuta automáticamente `PRAGMA journal_mode = WAL;` y `PRAGMA busy_timeout = 5000;` para evitar bloqueos `SQLITE_BUSY` con múltiples streamers concurrentes.

1. **`User`**:
   - `id` (UUID), `username` (alias único `@username`), `name`, `email` (único), `passwordHash` (`bcryptjs`).
   - `role` (`ADMIN` | `STREAMER`), `isActive` (boolean — si es `false`, bloquea login/API y desconecta inmediatamente su sesión de TikTok Live).
   - Verificación y cumplimiento legal: `emailVerified` (boolean), `emailVerificationCode` (código de 6 dígitos), `emailVerificationExpiresAt` (DateTime), `acceptedTermsAt` (DateTime).
   - Recuperación de contraseña: `resetPasswordCode` (hash SHA-256 del código de 6 dígitos, nullable), `resetPasswordExpiresAt` (DateTime nullable, vigencia 15 min), `resetPasswordAttempts` (Int default `0`, límite 5 intentos fallidos), `resetPasswordVerified` (boolean default `false`).
   - OAuth 2.0: `oauthProvider` (`google` | `discord`), `oauthId` (índice único compuesto `(oauthProvider, oauthId)`).
   - Suscripción y permisos granulares: `subscriptionStatus` (`FREE` | `PRO` | `VIP`), `allowedMenus` (JSON string array de claves permitidas: `["dashboard", "games", "configurator", "profile", "subscriptions"]`).
   - Vinculación de stream: `tiktokUsername` (nullable), `robloxUsername` (nullable), `countryCode` (nullable, ej. `VE`, `MX`, `CO`, `ES`).
   - `createdAt`, `updatedAt`.

2. **`PlatformSetting`** (Configuración global de la plataforma gestionada por `ADMIN`, fila singleton `id = "default"`):
   - Legal y Redes: `id` (`"default"`), `termsAndConditions` (texto/Markdown legal vigente), `termsUpdatedAt` (DateTime), `socialLinksJson` (JSON con enlaces, estado activo/inactivo y bandera `showComingSoon` para TikTok, Discord, YouTube, Instagram y X).
   - Correo SMTP y Notificaciones: `smtpHost`, `smtpPort`, `smtpSecure`, `smtpUser`, `smtpPass` (secreto blindado, nunca expuesto al frontend), `smtpFrom`, `adminNotificationEmail` (correo del administrador para avisos de pagos en revisión), `trialWarningDaysBefore` (Int default `2`, días de anticipación para enviar el aviso de vencimiento de prueba gratuita).
   - Autenticación Social OAuth 2.0 y Sesiones (dinámica): `enableGoogleAuth` (Boolean default `true`), `enableDiscordAuth` (Boolean default `true`), `sessionExpirationMinutes` (Int default `120` = 2 horas), `googleClientId`, `googleClientSecret` (secreto), `discordClientId`, `discordClientSecret` (secreto).
   - Pasarelas de Pago: `paypalClientId`, `paypalClientSecret` (secreto), `paypalMode` (`SANDBOX` | `LIVE`), `binancePayApiKey`, `binancePaySecretKey` (secreto).
   - Integración Roblox Open Cloud (Imágenes Automáticas): `robloxOpenCloudKey` (secreto blindado, nunca expuesto al frontend), `robloxCreatorType` (`"USER"` | `"GROUP"`, por defecto `"USER"`), `robloxCreatorId` (ID numérico del usuario o grupo creador en Roblox).
   - `createdAt`, `updatedAt`.

3. **`Game`**:
   - `id` (UUID), `name`, `slug`, `description`, `thumbnailUrl`, `imageUrl` (portada para tarjetas), `isBeta` (boolean — marca juegos en Fase Beta).
   - `platform` (`GamePlatform`: `WEB` | `ROBLOX`, por defecto `ROBLOX` para juegos de Roblox y `WEB` para juegos web interactivos).
   - `playUrl` (String nullable — URL desplegada o ruta interna `/play/<slug>/` aplicable únicamente cuando `platform === 'WEB'`, ej. `https://cleaner2d.apptiksync.com`).
   - `robloxUniverseId` (opcional, para Open Cloud), `robloxPlaceId`, `robloxUrl` (opcional — enlace público del juego en Roblox para el botón **"Ver en Roblox"**, aplicable únicamente cuando `platform === 'ROBLOX'`).
   - `apiKey` (secreto único para autenticar las peticiones HTTP del servidor de Roblox o integraciones dedicadas de Juegos Web).
   - `isActive` (boolean — controla si el juego es visible y utilizable por los streamers).
   - `deliveryMode` (`POLLING` | `OPEN_CLOUD`, aplicable a `ROBLOX`).
   - Relación muchos-a-muchos `subscriptionPlans` (`@relation("SubscriptionPlanGames")`) con `SubscriptionPlan`.

4. **`GameAction`** (Catálogo global de acciones por juego gestionado por `ADMIN`):
   - `id`, `gameId` (FK), `actionKey`, `displayName`, `description`, `category` (ej. `Sabotaje` | `Ayuda`), `defaultParamsJson`.

5. **`StreamerGameConfig`** (Personalización por `userId` + `gameId`):
   - `id`, `userId` (FK), `gameId` (FK).
   - `sabotageColumnTitle` (por defecto `"SABOTAJES"`, editable por el streamer).
   - `helpColumnTitle` (por defecto `"AYUDAS"`, editable por el streamer).

6. **`EventMapping`** (Reglas TikTok -> Acción aisladas por `userId` + `gameId`):
   - `id`, `userId` (FK), `gameId` (FK), `gameActionId` (FK).
   - `eventType` (`GIFT` | `LIKE_THRESHOLD` | `SHARE` | `FOLLOW` | `CHAT_COMMAND` | `JOIN`).
   - `tiktokGiftId`, `tiktokGiftName`, `giftCoinValue`, `giftImageUrl`, `robloxAssetId` (nullable, asignado automáticamente desde el catálogo interno sin pedir IDs al streamer), `threshold`, `chatKeyword`.
   - `paramsOverrideJson`, `cooldownMs`, `priority`, `isEnabled`, `streakMode` (`ON_REPEAT_END` | `PER_UNIT`).

7. **`GiftCatalog`** (Caché regional de regalos por país):
   - `id`, `giftId`, `name`, `diamondCount`, `imageUrl`, `robloxAssetId` (nullable, ícono gráfico `rbxassetid://...` generado automáticamente vía Roblox Open Cloud Assets API al sincronizar o editable manualmente por `ADMIN`), `countryCode`, `isCustom`, `updatedAt`.
   - Índice único `(giftId, countryCode)`. Se refresca automáticamente si supera 24 horas o manualmente vía `POST /api/gifts/sync`, `POST /api/admin/gifts/sync` o `POST /api/tiktok/sync-gifts`.

8. **`EventLog`** (Historial y auditoría):
   - `id`, `userId` (nullable), `gameId`, `targetRobloxUsername`, `tiktokUser`, `eventType`, `actionKey`, `payloadJson`, `status` (`QUEUED` | `SENT` | `EXECUTED` | `FAILED` | `IGNORED`), `createdAt`.

9. **`SubscriptionPlan`** (Planes de Suscripción configurables por `ADMIN`):
   - `id` (UUID), `name` (único), `description`, `price` (Float USD), `discountPercent` (Int `0..100`), `durationDays` (Int).
   - **Condiciones de Descuento**: `discountCondition` (`ALWAYS` | `FIRST_TIME_USER` | `DATE_RANGE`, default `ALWAYS`), `discountStartDate` (DateTime nullable), `discountEndDate` (DateTime nullable).
   - **Días Gratuitos Promocionales**: `freeDays` (Int), `freeDaysCondition` (`NONE` | `FIRST_PURCHASE` | `DATE_RANGE` | `ALWAYS`), `freeDaysStartDate` (DateTime nullable), `freeDaysEndDate` (DateTime nullable).
   - **Días de Prueba Gratuita ($0 USD)**: `trialDays` (Int, default `0`), `trialCondition` (`NONE` | `FIRST_TIME_USER` | `DATE_RANGE` | `ALWAYS`), `trialStartDate` (DateTime nullable), `trialEndDate` (DateTime nullable).
   - `isActive` (boolean), `externalPayPalPlanId` (nullable, enlace futuro con PayPal).
   - Relación muchos-a-muchos `planGames` con `Game`: define qué juegos exactos desbloquea el plan.

10. **`PaymentMethod`** (Formas de Pago configurables por `ADMIN`):
    - `id` (UUID), `name` (único), `providerType` (`MANUAL` | `BINANCE_PAY` | `PAYPAL`), `details` (instrucciones/datos de cuenta), `iconType`, `isActive` (boolean).

11. **`UserSubscription`** (Suscripciones y pagos de usuarios):
    - `id` (UUID), `userId` (FK), `planId` (FK), `paymentMethodId` (FK nullable).
    - `status` (`PENDING` | `ACTIVE` | `EXPIRED` | `REJECTED`), `isTrial` (boolean, default `false`), `trialWarningSent` (boolean, default `false` — garantiza un único aviso automático de vencimiento de prueba por suscripción), `paymentReference` (comprobante manual), `rejectionReason` (motivo del rechazo guardado y enviado por correo al usuario).
    - Campos de pasarelas automáticas: `externalTransactionId`, `externalSubscriptionId`, `gatewayMetadataJson` (incluye desglose de prorrateo y respuestas de pasarela).
    - `amountPaid` (Float final con descuento y prorrateo), `bonusDaysGranted` (Int días promocionales otorgados), `startsAt`, `expiresAt`, `createdAt`.

12. **`GameFeedback`** (Reportes de Mejoras y Errores por Juego):
    - `id` (UUID), `userId` (FK hacia `User`), `gameId` (FK hacia `Game`).
    - `type` (`BUG` | `IMPROVEMENT`), `title` (String), `description` (Text).
    - `status` (`OPEN` | `IN_REVIEW` | `RESOLVED` | `DISMISSED`, por defecto `OPEN`).
    - `adminNotes` (Text nullable — respuesta o nota del administrador visible para el usuario).
    - `createdAt`, `updatedAt`.

13. **`PlatformAnnouncement`** (Tablón de Novedades y Actualizaciones):
    - `id` (UUID), `title` (String), `content` (Text — notas de versión o descripción de la novedad).
    - `category` (`NEW_GAME` | `GAME_UPDATE` | `PLATFORM` | `EVENT`, por defecto `PLATFORM`).
    - `gameId` (FK nullable hacia `Game`), `version` (String nullable, ej. `v1.2.0`).
    - `isPublished` (Boolean, por defecto `true`), `createdAt`, `updatedAt`.

14. **`EmailTemplate`** (Plantillas Editables y Activables para los 10 Correos Automáticos):
    - `id` (UUID), `key` (String único: `WELCOME` | `VERIFICATION` | `PASSWORD_RESET` | `ADMIN_PAYMENT_REVIEW` | `PAYMENT_REJECTED` | `MANUAL_PLAN_ASSIGNED` | `INVOICE` | `TRIAL_STARTED` | `TRIAL_EXPIRING` | `ACCOUNT_DELETED`).
    - `name`, `description`, `isActive` (Boolean default `true` — permite encender/apagar el envío del correo al instante).
    - `subject`, `bodyHtml` (HTML editable con diseño oscuro/neon), `defaultSubject`, `defaultBodyHtml` (respaldo original para restauración).
    - `availableVariables` (JSON con la lista de variables `{{...}}` soportadas), `updatedAt`.

## 4. Flujo de Comunicación y Reglas Técnicas Críticas

### A. Autenticación, OAuth 2.0, Verificación de Correo y Plataforma (`apps/server`)
- **Auth JWT y Verificación (`src/routes/auth.routes.ts`)**:
  - `GET /api/auth/check-username?username=...`: verifica disponibilidad del alias único en tiempo real.
  - `POST /api/auth/register`: crea cuenta `STREAMER` validando alias único y `acceptTerms: true` (registra `acceptedTermsAt`), genera código numérico de 6 dígitos (`emailService.ts` vía `nodemailer` SMTP o consola en desarrollo).
  - `POST /api/auth/verify-email` y `POST /api/auth/resend-verification`: valida/reenvía el código de 6 dígitos, dispara automáticamente el correo de bienvenida (`WELCOME`) al activar la cuenta y entrega JWT al confirmar.
  - **Recuperación de Contraseña (`Forgot Password`)**:
    - `POST /api/auth/forgot-password`: recibe `email`, genera un código de 6 dígitos (almacenado hasheado en `resetPasswordCode` con expiración de 15 minutos y `resetPasswordAttempts = 0`) y envía el correo vía plantilla `PASSWORD_RESET` (devolviendo siempre respuesta genérica exitosa).
    - `POST /api/auth/verify-reset-code`: valida límite máximo de 5 intentos fallidos (invalidando el código si se supera), vigencia y coincidencia del código, marcando `resetPasswordVerified = true`.
    - `POST /api/auth/reset-password`: verifica que el código esté confirmado y vigente, actualiza `passwordHash` con `bcryptjs` y limpia todos los campos de recuperación.
  - `GET /api/auth/config`: endpoint público ligero que devuelve `{ enableGoogleAuth, enableDiscordAuth, googleConfigured, discordConfigured }` para mostrar u ocultar botones OAuth en Login y Registro.
  - `POST /api/auth/login` (valida credenciales, `isActive === true`, `emailVerified === true` y `rememberMe`: si está marcada emite un JWT de `30 días`; si no, usa exactamente `sessionExpirationMinutes` desde `PlatformSetting`), `GET /api/auth/me`, `PATCH /api/auth/profile`, `GET /api/auth/roblox-lookup/:username`.
  - **Eliminación de Cuenta (`DELETE /api/auth/me`)**: protegido con `requireAuth`; impide eliminar la única cuenta `ADMIN` activa (`409`), valida contraseña actual en cuentas locales o la palabra exacta `"ELIMINAR"` en cuentas OAuth, elimina ordenadamente registros dependientes (`UserSubscription`, `EventMapping`, `StreamerGameConfig`, `GameFeedback`), anonimiza `EventLog` y elimina `User` dentro de `prisma.$transaction`, desconectando además TikTok Live, colas en memoria y WebSockets del usuario y disparando en segundo plano la plantilla `ACCOUNT_DELETED`.
- **OAuth 2.0 Google & Discord (`src/routes/oauth.routes.ts`, `src/services/oauthService.ts`)**:
  - Lee dinámicamente `enableGoogleAuth`/`enableDiscordAuth`, `googleClientId`/`googleClientSecret` y `discordClientId`/`discordClientSecret` desde `PlatformSetting` en cada petición (con respaldo en `.env`) sin requerir reiniciar el servidor.
  - Rechaza con HTTP `403 OAUTH_DISABLED` (o redirige con aviso claro en `/login`) cualquier intento de usar un proveedor OAuth deshabilitado por el Administrador.
  - `GET /api/auth/oauth/providers`: informa disponibilidad de Google y Discord en tiempo real.
  - `GET /api/auth/oauth/:provider` y `GET /api/auth/oauth/:provider/callback`: flujo OAuth 2.0 completo con estado anti-CSRF, creación/vinculación de cuenta con alias único y envío automático de la plantilla `WELCOME` al crearse la cuenta por primera vez.
- **Plataforma Pública, Admin y Correos Dinámicos (`src/routes/platform.routes.ts`, `src/routes/adminPlatform.routes.ts`, `src/services/emailService.ts`)**:
  - `GET /api/platform/public`: entrega únicamente Términos y Condiciones vigentes y redes sociales activas al Registro y al Sidebar.
  - `GET /api/admin/platform` y `PUT /api/admin/platform` (`requireAdmin`): gestión en caliente de SMTP, `trialWarningDaysBefore`, OAuth, pasarelas de pago, Roblox Open Cloud (`robloxOpenCloudKey`, `robloxCreatorType`, `robloxCreatorId`), Términos y Condiciones y redes sociales; **blindaje de secretos** devolviendo solo indicadores booleanos (`hasSmtpPass`, `hasGoogleClientSecret`, `hasDiscordClientSecret`, `hasPaypalClientSecret`, `hasBinancePaySecretKey`, `hasRobloxOpenCloudKey`) y preservando los valores en base de datos si llegan vacíos o enmascarados.
  - `POST /api/admin/platform/test-email` (`requireAdmin`): valida y envía un correo real de prueba con la configuración SMTP activa.
  - **Plantillas de Correo Editables y Motor Unificado (`src/services/email/`)**:
    - Endpoints Admin: `GET /api/admin/platform/email-templates`, `PATCH /api/admin/platform/email-templates/:key` (toggle `isActive` y edición de `subject`/`bodyHtml`), `POST /api/admin/platform/email-templates/:key/restore` (restaurar original) y `POST /api/admin/platform/email-templates/:key/test` (envío de prueba real con datos ficticios).
    - Motor modular (`templateEngine.ts`, `defaultTemplates.ts`, `emailTemplateService.ts`, `mailer.ts`, `trialExpiryJob.ts`): todos los envíos del backend pasan exclusivamente por `sendTemplatedEmail(templateKey, to, variables)`, respetando `isActive === false` (omite envío con log informativo sin fallar), sustituyendo variables `{{...}}` y usando la configuración SMTP de `PlatformSetting` (con respaldo en consola en desarrollo).
    - **Tarea Periódica de Vencimiento de Prueba (`trialExpiryJob.ts`)**: se ejecuta 10 segundos tras arrancar el servidor y luego cada 1 hora, enviando `TRIAL_EXPIRING` a suscripciones de prueba (`isTrial: true`, `status: 'ACTIVE'`, `trialWarningSent: false`) próximas a vencer según `trialWarningDaysBefore` y marcando `trialWarningSent = true`.
- **Admin (`/api/admin/...` — `admin.routes.ts`, `adminDashboard.routes.ts`, `adminUsers.routes.ts`, `adminGames.routes.ts`)**:
  - **Dashboard Ejecutivo Consolidado (`GET /api/admin/dashboard-stats`)**: consolida en tiempo real pulso en vivo (streamers activos en TikTok Live con `@tiktokUsername`, juego conectado, viewers y contador de eventos de sesión, más conexiones activas de Socket.IO), usuarios registrados (total, hoy y últimos 7 días), planes activos desglosados por plan con alertas de vencimiento (≤ 7 días), resumen financiero (ingresos del mes, histórico y pagos pendientes de aprobación), actividad de juegos (eventos 24h/total, Top Juegos, Top Acciones y salud del catálogo TikTok vs. `robloxAssetId`), tickets de Mejoras/Errores abiertos y últimos 5 usuarios registrados.
  - Gestión completa de usuarios (crear, editar, alias único, rol `STREAMER` ↔ `ADMIN`, suscripción, verificación de correo, **permisos granulares `allowedMenus`**, habilitar/inhabilitar desconectando lives activos) y gestión de juegos/acciones/parámetros técnicos globales/API keys.
- **Sesiones Independientes**: `TikTokManager`, `SessionStateService` y las salas de Socket.IO (`user:<userId>`) están aislados por `userId` para permitir múltiples streamers simultáneos.
- **Catálogo Mundial de Países (`packages/shared/src/countries.ts`, `CountrySelector.tsx`)**:
  - `ALL_COUNTRIES` contiene los 249 países y territorios ISO 3166-1 alpha-2 en mayúsculas con su nombre en español y bandera emoji, validados en todos los esquemas Zod (`CountryCodeSchema`, `OptionalCountryCodeSchema`, `SyncGiftsInputSchema`) y en `normalizeCountryCode` (`giftCatalogService.ts`).
  - Todas las vistas y formularios de selección de país (`RegisterPage`, `ProfileView`, `AdminUsersPanel`, `AdminGiftsPanel`) utilizan el componente reutilizable buscable `CountrySelector`.
- **Caché de Regalos por País y Subida Automática a Roblox Open Cloud (`src/routes/gifts.ts`, `src/routes/adminGifts.routes.ts`, `src/routes/tiktok.routes.ts`, `src/services/giftCatalogService.ts`, `src/services/roblox/RobloxAssetUploaderService.ts`)**:
  - Al invocar `POST /api/tiktok/sync-gifts`, `POST /api/gifts/sync` o `POST /api/admin/gifts/sync`, primero verifica si `@username` está en vivo resolviendo su `roomId` mediante `fetchRoomInfo()` (evitando el error `[fetchRoomGiftsRoute] Missing roomId`).
  - Si la cuenta no está en vivo, nunca devuelve error: intenta aprovechar una sala activa de la misma región, consulta el catálogo oficial de TikTok Webcast o sincroniza desde la caché regional (`GiftCatalog`) / catálogo de respaldo LATAM/VE en `packages/shared`, devolviendo un mensaje amigable.
  - **Roblox Open Cloud Assets API (`RobloxAssetUploaderService.ts`)**: Al finalizar `POST /api/gifts/sync` o `POST /api/admin/gifts/sync`, si `robloxOpenCloudKey` y `robloxCreatorId` están configurados en `PlatformSetting`, dispara automáticamente una cola en segundo plano (anti-timeout) que toma los regalos con `imageUrl` y `robloxAssetId` nulo/vacío, descarga su imagen de TikTok (`.webp`), la convierte a `.png` limpio con `sharp`, la sube mediante `multipart/form-data` a `POST https://apis.roblox.com/assets/v1/assets` (`assetType: "Image"`), consulta `GET https://apis.roblox.com/assets/v1/operations/{operationId}` hasta `done: true` y guarda `rbxassetid://<assetId>` en `GiftCatalog` (y `EventMapping`), con pausas de `1.2s` entre subidas, reintentos ante `429 Too Many Requests` y estado en vivo expuesto en `GET /api/gifts/roblox-upload-status`.

### B. Suscripciones, Días de Prueba, Plan Único con Prorrateo, Pasarelas Directas y Control de Acceso (`apps/server`)
- **Días de Prueba (`trialDays`) y Expiración Automática en Tiempo Real (`Lazy Expiration`) (`src/services/subscriptionService.ts`)**:
  - Los planes admiten días de prueba a costo `$0` (`trialDays`, `trialCondition`: `NONE` | `FIRST_TIME_USER` | `DATE_RANGE` | `ALWAYS`, independientes de los `freeDays` promocionales). Al activarse vía `POST /api/subscriptions/trial`, se crea una `UserSubscription` con `status: 'ACTIVE'`, `isTrial: true`, `amountPaid: 0` y `expiresAt = now + trialDays`, y se envía automáticamente el comprobante oficial mediante la plantilla `TRIAL_STARTED`.
  - **Lazy Expiration**: Tanto `requireGameAccess`, `GET /api/auth/me`, `GET /api/subscriptions/me` como `GET /api/subscriptions/plans` ejecutan `syncExpiredSubscriptions(userId)` en tiempo real: si `status === 'ACTIVE'` y `expiresAt <= new Date()`, se actualiza al instante a `EXPIRED`, sincroniza `User.subscriptionStatus` a `FREE` y bloquea el acceso a juegos.
- **Regla de Plan Único y Cálculo de Prorrateo (`src/services/prorationService.ts`)**:
  - Un usuario nunca puede poseer dos suscripciones `ACTIVE` simultáneamente. En el panel Admin (`POST /api/admin/subscriptions/assign`), asignar un plan a un usuario que ya tiene uno activo devuelve `409 USER_ALREADY_HAS_ACTIVE_PLAN`; primero debe ejecutarse `POST /api/admin/subscriptions/:id/cancel` (**"Quitar / Cancelar Plan Actual"**).
  - En upgrades de streamers (cuando tienen un plan pago `ACTIVE` con `isTrial: false` y eligen un **plan superior** de mayor precio o mayor duración):
    - `valorDiarioActual = amountPaid / diasTotalesPlanActual`
    - `diasRestantes = Math.max(0, Math.ceil((expiresAt - now) / (1000 * 60 * 60 * 24)))`
    - `saldoFavor = Math.min(amountPaid, valorDiarioActual * diasRestantes)`
    - `montoFinal = Math.max(0, precioNuevoPlanConDescuento - saldoFavor)`
  - Al completarse/aprobarse el upgrade (o la conversión desde prueba gratuita), una transacción atómica marca la suscripción anterior como `EXPIRED` y activa la nueva con renovación reiniciada a `now + durationDays + bonusDaysGranted`. Los planes inferiores o iguales mientras hay un plan pago vigente quedan bloqueados con aviso claro.
- **Evaluación Centralizada de Condiciones de Descuento (`src/services/discountService.ts`)**:
  - `evaluatePlanDiscount(userId, plan)` evalúa `isDiscountEligible`, `effectiveDiscountPercent`, `effectivePrice` y `discountLabel` según `discountCondition` (`ALWAYS`, `FIRST_TIME_USER` sin suscripciones `ACTIVE`/`EXPIRED` previas, o `DATE_RANGE` vigente entre `discountStartDate` y `discountEndDate`).
  - Se aplica de forma unificada en `GET /api/subscriptions/plans`, en el checkout (`POST /api/subscriptions/request` para PayPal, Binance Pay y Manual), en el cálculo de prorrateo (`prorationService.ts`), en las facturas enviadas por correo y en las etiquetas de planes de `GET /api/games`.
- **Evaluación Automática de Días Gratuitos (`src/services/subscriptionService.ts`)**:
  - Calcula automáticamente `bonusDaysGranted` según `freeDaysCondition`: `ALWAYS`, `FIRST_PURCHASE` (sin compras previas `isTrial: false` en estado `ACTIVE`/`EXPIRED`) o `DATE_RANGE`.
- **Middleware `requireGameAccess` (`src/middlewares/gameAccess.middleware.ts`)**:
  - Ejecuta `syncExpiredSubscriptions(user.id)` (Lazy Expiration) y protege `/api/games/:gameId*`, `/api/live/active-game`, `/api/live/connect` y `/api/simulate`. Los usuarios `ADMIN` siempre tienen acceso total.
- **Rutas de Suscripciones (`src/routes/subscriptions.routes.ts`)**:
  - Streamer (`/api/subscriptions`): `GET /plans` (con elegibilidad de días gratis, días de prueba y desglose de prorrateo), `GET /payment-methods`, `GET /me`, `POST /trial`, `POST /request` (bloquea duplicados `PENDING` y aplica prorrateo), `POST /paypal/capture` (captura idempotente al regresar de PayPal), `POST /binance/verify` (verificación idempotente de orden Binance Pay) y `POST /:id/cancel-pending` (descarta checkouts abandonados de pasarela directa).
  - Admin (`/api/admin/plans`, `/api/admin/payment-methods`, `/api/admin/subscriptions`): CRUD de planes (incluyendo `trialDays`/`trialCondition`) y formas de pago, `POST /:id/approve` (activa y envía factura), `POST /:id/reject` (envía correo con motivo), `POST /:id/cancel` (quita plan activo) y `POST /assign` (bloquea solapamiento y envía correo de activación).
- **Pasarelas Directas PayPal & Binance Pay Idempotentes (`src/services/payment/paypal.service.ts`, `binance.service.ts`, `src/routes/webhooks.routes.ts`)**:
  - **PayPal REST API v2 Orders (`paypal.service.ts`)**: Lee dinámicamente `paypalClientId`, `paypalClientSecret` y `paypalMode` (`SANDBOX` | `LIVE`) desde `PlatformSetting`, crea la orden con `approveUrl`, captura mediante `POST /api/subscriptions/paypal/capture` o webhook `POST /api/webhooks/paypal`.
  - **Binance Pay API v3/v2 (`binance.service.ts`)**: Firma con HMAC-SHA512 usando `binancePayApiKey`/`binancePaySecretKey` de `PlatformSetting`, devuelve `checkoutUrl` + `qrcodeLink`, y confirma vía webhook `POST /api/webhooks/binance-pay` o `POST /api/subscriptions/binance/verify`.
  - **Idempotencia Anti-Duplicados**: Tanto los webhooks como los endpoints de captura/verificación y la transición atómica `PENDING -> ACTIVE` en `activateSubscription` verifican si la suscripción ya está `ACTIVE`: en ese caso responden `200 OK` inmediatamente sin modificar fechas ni reenviar la factura por correo.
  - **Métodos `MANUAL`**: Mantienen el flujo de referencia manual + estado `PENDING` + notificación al `adminNotificationEmail` para aprobación administrativa.

### C. Feedback por Juego y Tablón de Novedades (`apps/server`)
- **Feedback de Juegos (`src/routes/feedback.routes.ts`)**:
  - Streamer/Usuario (`/api/feedback`, `requireAuth`): `POST /` (crea reporte `BUG` o `IMPROVEMENT` vinculado al juego; exige suscripción `ACTIVE` vigente con acceso al `gameId` o rol `ADMIN`, devolviendo `403 Forbidden` en caso contrario) y `GET /me` (historial de reportes del usuario autenticado, opcionalmente filtrado por `?gameId=...`).
  - Admin (`/api/admin/feedback`, `requireAuth` + `requireAdmin`): `GET /open-count` (contador ligero de reportes `OPEN` para el badge del menú lateral), `GET /` (listado con filtros `gameId`, `type`, `status`, `q` y contadores por estado), `PATCH /:id` (actualiza `status` y `adminNotes`) y `DELETE /:id`.
- **Novedades / Changelog (`src/routes/announcements.routes.ts`)**:
  - Usuarios (`/api/announcements`, `requireAuth` — accesible por defecto para todos los usuarios sin restricción de `allowedMenus`): `GET /` (publicaciones con `isPublished: true` ordenadas de más reciente a más antigua, con filtros `category`/`gameId`, más `recentCount` y `hasRecent` para los últimos 7 días).
  - Admin (`/api/admin/announcements`, `requireAuth` + `requireAdmin`): `GET /` (todas las publicaciones con filtros `category`, `isPublished`, `gameId`), `POST /`, `PATCH /:id` (editar o publicar/ocultar) y `DELETE /:id`.

### D. Puente Multi-Streamer Backend ↔ Roblox (`HttpService` 500 req/min)
- Cada evento en cola incluye `targetRobloxUsername` (el usuario de Roblox del streamer dueño de la regla).
- **Polling por Lote (`GET /api/roblox/poll?players=user1,user2,...`)**: Autenticado con `x-game-api-key`, recibe todos los jugadores conectados en el servidor de Roblox en una sola petición y retorna en un único lote todos los eventos pendientes dirigidos a esos jugadores (marcándolos como `SENT`).
- **Sincronización de Configuración (`GET /api/roblox/config?players=user1,user2,...`)**: Devuelve a Roblox los títulos personalizados (`sabotageColumnTitle`, `helpColumnTitle`) y las reglas/regalos activos de cada streamer conectado, resolviendo automáticamente por debajo `giftName`, `robloxAssetId` (`rbxassetid://...` desde `GiftCatalog` o el diccionario interno en `packages/shared/src/gifts.ts`), `actionType` (`SABOTAGE` | `HELP`) y `actionShortDetail` sin pedir IDs técnicos al streamer.
- **Open Cloud MessagingService (Opcional)**: Soportado vía `RobloxDispatcher` cuando el juego usa `deliveryMode: OPEN_CLOUD`.

## 5. Frontend Web por Roles, Identidad y Layout Fijo (`apps/web`)
- **Identidad Oficial**: Logo SVG vectorial neon (`components/Logo.tsx`) + Favicon (`public/favicon.svg`) en tonos cian, violeta y magenta, adaptado automáticamente a modo claro y oscuro.
- **Sistema de Temas Global (`ThemeProvider` — `src/context/ThemeContext.tsx`, `index.html`, `src/index.css`)**:
  - Soporta tres modos: `dark` (Oscuro — estilo cibernético/neon por defecto), `light` (Claro — lienzo gris-azulado suave `#f4f6fb`, tarjetas elevadas blancas `#ffffff` con bordes sutiles, contraste WCAG AA garantizado en textos, inputs, tablas y modales, conservando los acentos neón cian/magenta de marca en botones CTA, badges y estados activos) y `system` (Automático — detecta `window.matchMedia('(prefers-color-scheme: dark)')` y responde en tiempo real a cambios del sistema operativo).
  - Persiste la preferencia en `localStorage` (`tiksync_theme`) y aplica la clase `.dark` / `.light` + `colorScheme` en `document.documentElement` mediante un script inline síncrono en `index.html` antes del primer renderizado para evitar parpadeos (FOUC).
  - Selector compacto `ThemeSelector` (`components/PreferencesControls.tsx` con iconos Sol, Luna y Monitor) disponible tanto en la barra superior pública (`AuthBackground.tsx`) como en la Topbar autenticada (`AppShell.tsx`).
- **Internacionalización Multi-Idioma (`LanguageProvider` — `src/i18n/`)**:
  - Sistema ligero y tipado (`LanguageProvider`, `useTranslation()`, `translate()`, `getLocalizedCountryName()`) con diccionarios estrictamente tipados `src/i18n/es.ts` y `src/i18n/en.ts` para Español (`es`) e Inglés (`en`).
  - Detecta el idioma inicial desde `localStorage` (`tiksync_lang`) o automáticamente desde `navigator.language` (`es*` → Español; cualquier otro → Inglés), sincronizando `document.documentElement.lang`, `document.title`, fechas/horas localizadas (`locale`), notificaciones toast del store (`useTikSyncStore.ts`) y tutoriales interactivos (`data/streamerTutorials.ts`).
  - En `CountrySelector.tsx` (y tarjetas de perfil/usuarios), los nombres de los 249 países de `ALL_COUNTRIES` se muestran en español cuando el idioma es `es` y se traducen automáticamente al inglés usando `Intl.DisplayNames(['en'], { type: 'region' })` cuando el idioma es `en` (permitiendo buscar por nombre en ambos idiomas o código ISO-2).
  - Selector compacto `LanguageSelector` (`ES | EN` en `components/PreferencesControls.tsx`) accesible permanentemente en la barra superior pública (`AuthBackground.tsx`) y en la Topbar autenticada (`AppShell.tsx`).
- **Rutas públicas (`/login`, `/register`, `/verify-email`)**:
  - Barra superior pública con logo compacto y selectores globales de Tema e Idioma (`PreferencesControls`), fondo cibernético/neon animado (`AuthBackground.tsx`), logo protagonista, botones de Google y Discord (`OAuthButtons.tsx`) consultando `GET /api/auth/config` para ocultarse automáticamente cuando el Administrador deshabilita el proveedor, casilla **"Recordar mi sesión"** en `/login` (extiende el JWT a 30 días y recuerda el correo en `localStorage`, o aplica `sessionExpirationMinutes` cuando no está marcada), limpieza automática ante `401 Unauthorized` con aviso amigable, y enlace **"¿Olvidaste tu contraseña?"** en `/login` con modal de recuperación en 3 pasos (`ForgotPasswordModal.tsx`).
  - Registro sin campos de TikTok/Roblox, con validación de alias único en vivo, casilla obligatoria con modal dinámico de Términos y Condiciones (`TermsModal.tsx`) y pantalla de confirmación de correo por código de 6 dígitos (`VerifyEmailPage.tsx`).
- **Layout Fijo (`AppShell.tsx`) y Modales Propios (`ConfirmModal.tsx`)**:
  - **Sidebar Lateral Fijo (`fixed`)**: Bloque superior del Logo (`h-20` exactamente alineado con la Topbar), navegación dinámica plana (Streamer) o con **grupos acordeón desplegables (`ShellNavGroup`)** y badges acumulados (Admin) en medio, y sección de **Redes Sociales Oficiales de TikSync** (`SocialLinksBar.tsx`) abajo.
  - **Topbar Fija (`sticky`, `h-20`)**: Selectores compactos de **Tema** (`Claro` / `Oscuro` / `Auto`) e **Idioma** (`ES | EN`), botón **"Novedades"** accesible para todos los usuarios (con punto indicador animado si hay novedades publicadas en los últimos 7 días que navega a `/novedades`) junto a la tarjeta interactiva del usuario en la esquina superior derecha, que despliega un **Popup / Dropdown moderno** con los datos del usuario (nombre, `@username`, correo, rol, plan), el estado en vivo (**Tiempo real** y **TikTok Live**) y el botón **Cerrar Sesión**.
  - **Modales de Confirmación (`ConfirmModal.tsx`)**: Reemplazan por completo `window.confirm` / `alert` en toda la aplicación con estética oscura/neon.
- **`/novedades` (Todos los usuarios autenticados — `AnnouncementsPage.tsx`)**: Timeline limpio y moderno de novedades publicadas (`isPublished: true`) ordenadas de la más reciente a la más antigua, con filtros por categoría (`Nuevo Juego`, `Actualización de Juego`, `Plataforma`, `Evento`), badge `NUEVO` (< 7 días), versión, juego asociado, fecha y botón **`? Ver Tutorial`** para streamers.
- **`/admin` (Solo `ADMIN` — Menú lateral reorganizado con Acordeón y Submenús)**:
  1. **Dashboard (`AdminDashboardPanel.tsx`)**: Vista principal ejecutiva alimentada por `GET /api/admin/dashboard-stats` con actualización automática cada 30s, tarjetas KPI (Pulso en Vivo, Usuarios, Ingresos del Mes/Total, Eventos 24h/Total), acceso directo a Pagos Pendientes de Aprobación, listado de Streamers en Vivo, desglose de Planes Activos y alertas de vencimiento, Top Juegos y Acciones, Salud del Catálogo TikTok ↔ Roblox, tarjeta de Mejoras/Errores y tabla de últimos 5 usuarios registrados.
  2. **Seguridad y Usuarios**:
     - *Usuarios* (`AdminUsersPanel.tsx`): CRUD completo + control de Plan Único (**"Quitar / Cancelar Plan"** / **"Asignar Plan"**).
     - *Roles y Permisos* (`AdminRolesPermissionsPanel.tsx`): Matriz interactiva de roles (`ADMIN` / `STREAMER`) y permisos granulares de menú (`allowedMenus`) + modal `UserMenuPermissionsModal.tsx`.
  3. **Juegos y Regalos**:
     - *Juegos y Acciones* (`AdminGamesPanel.tsx` + `ParamEditor.tsx`): Catálogo global multi-plataforma con selector **`Juego Web (WEB)`** vs **`Juego Roblox (ROBLOX)`** y **campos condicionales por plataforma** (en `WEB` muestra únicamente `playUrl` y oculta por completo `robloxUrl`, `robloxPlaceId`, `robloxUniverseId`, `deliveryMode` y `Config.luau`; en `ROBLOX` muestra los campos propios de Roblox y oculta `playUrl`), interruptor **Fase Beta (`isBeta`)**, portada (`imageUrl`), edición de **parámetros técnicos globales** por acción y `apiKey`.
     - *Catálogo de Regalos TikTok* (`AdminGiftsPanel.tsx` + `/api/admin/gifts` + `GET /api/gifts/roblox-upload-status`): Selector de país buscable (`CountrySelector`), sincronización oficial, progreso en tiempo real de subida a Roblox Open Cloud y edición manual de `robloxAssetId`.
  4. **Facturación y Planes**:
     - *Planes de Suscripción* (`AdminPlansPage.tsx`): CRUD con precio, descuento `%` con **condición de descuento (`discountCondition`: `ALWAYS` | `FIRST_TIME_USER` | `DATE_RANGE` + rango de fechas)**, días gratis promocionales, **días de prueba gratuita `$0` (`trialDays` + `trialCondition`)** y juegos incluidos.
     - *Formas de Pago* (`AdminPaymentMethodsPage.tsx`): CRUD de métodos (`MANUAL`, `BINANCE_PAY`, `PAYPAL`).
     - *Suscripciones y Pagos* (`AdminSubscriptionsPage.tsx`): Badge de pagos pendientes en el sidebar, revisión de comprobantes, aprobación/rechazo con motivo y cancelación de plan activo.
  5. **Comunidad y Novedades**:
     - *Mejoras y Errores* (`AdminFeedbackPage.tsx`): Badge numérico en tiempo real de reportes `OPEN`, filtros y notas administrativas.
     - *Novedades / Anuncios* (`AdminAnnouncementsPage.tsx`): CRUD completo de publicaciones y changelog.
  6. **Configuración de Plataforma (`AdminPlatformPanel.tsx` dividida en 5 submenús independientes)**:
     - *General y Marca*: Editor Markdown con vista previa de Términos y Condiciones + Redes Sociales Oficiales.
     - *Autenticación y Sesiones*: Interruptores `enableGoogleAuth` / `enableDiscordAuth`, credenciales OAuth 2.0 y configuración de `sessionExpirationMinutes` en minutos u horas con accesos rápidos.
     - *Correo (SMTP y Plantillas)*: Credenciales SMTP, `trialWarningDaysBefore`, prueba de envío y `AdminEmailTemplatesSection.tsx` (10 plantillas editables/activables).
     - *Integración Roblox (Open Cloud)*: `robloxOpenCloudKey`, `robloxCreatorType` y `robloxCreatorId`.
     - *Pasarelas y Webhooks*: Credenciales PayPal / Binance Pay + URLs copiables de webhooks (`/api/webhooks/paypal`, `/api/webhooks/binance-pay`).
- **`/dashboard` (`STREAMER`, accesible también por `ADMIN`)** — renderizado dinámicamente según `user.allowedMenus`, con posicionamiento multi-juego (`WEB` + `ROBLOX`) en textos, tutoriales y traducciones (`es.ts` / `en.ts`), y botón discreto **`? Ver Tutorial`** (`TutorialButton.tsx` + `data/streamerTutorials.ts`) en la cabecera de cada sección:
  - **`dashboard` (Control en Vivo)**: Conectar/Desconectar TikTok Live, Play/Pause/Stop, Limpiar Cola propia, Feed en tiempo real, Simulador y tutorial paso a paso. Cuando el juego activo es `WEB`, oculta cualquier aviso, etiqueta o referencia a Roblox y muestra en su lugar el estado de conexión en tiempo real con el juego web (`webGameConnected` / `webGameConnectedCount` vía Socket.IO) y el botón directo **"Abrir Juego"**.
  - **`games` (Juegos Disponibles)**: Catálogo interactivo con **barra de pestañas de filtro (`Todos` | `Juegos Web` | `Juegos Roblox`)** con contadores, badge discreto por tarjeta (`WEB` / `ROBLOX`), portada `imageUrl`, badge `BETA`, etiqueta de planes incluidos y **botones condicionales por plataforma**: en `WEB` muestra el botón principal **"Abrir Juego"** (`playUrl` en nueva pestaña autenticada con token/usuario) sin ninguna referencia a Roblox; en `ROBLOX` muestra **"Ver en Roblox"** (`game.robloxUrl`) sin botón de juego web; más botón **"Reportar / Sugerir"** (`GameFeedbackModal.tsx`) y tutorial de sección.
  - **`configurator` (Regalos y Reglas)**: Edición en caliente de `sabotageColumnTitle` / `helpColumnTitle`, columnas separadas por bando, catálogo visual y **modal simplificado de Crear / Editar Regla** sin campos técnicos (`Gift ID`, nombre/monedas manuales ni parámetros JSON), con selector visual de regalo oficial (solo lectura), selector visual de acciones agrupado en **Ayudas** y **Sabotajes** (heredando automáticamente los parámetros globales configurados por el Admin), interruptor simple **Activa / Inactiva** y tutorial interactivo.
  - **`profile` (Mi Perfil)**: Alias único, `@usuario_tiktok` con botón **"Sincronizar regalos de mi cuenta TikTok"**, `robloxUsername` marcado explícitamente como **"(Opcional — Solo necesario para juegos de Roblox)"** con verificación y avatar oficial, selector de país buscable (`CountrySelector` con `ALL_COUNTRIES`), tutorial de vinculación y Zona de Peligro (**"Eliminar mi cuenta"**).
  - **`subscriptions` (Suscripción)**: Plan activo o `PRUEBA GRATUITA`, días de prueba `$0`, precios y descuentos condicionados según elegibilidad real del usuario (`isDiscountEligible` + etiquetas *"Descuento 1ra compra"* / *"Oferta por tiempo limitado"*), upgrades con prorrateo, PayPal, Binance Pay, pagos manuales y tutorial interactivo.

## 5.1 Juegos Web Interactivos (`games/web/*`)
- **`Robot Cleaner 2D` (`games/web/robot-cleaner/`, slug `robot-cleaner`, `platform: 'WEB'`)**:
  - Juego web vertical **9:16** a 60 FPS integrado con `@tiksync/web-sdk` y 10 acciones interactivas (5 Sabotajes + 5 Ayudas).
  - **Layout despejado sin superposiciones sobre el tablero**: el lienzo `9:16` (`#stage-frame`) permanece 100% libre de paneles flotantes encima de las baldosas; el panel sincronizado de **Sabotajes y Ayudas** (`#gifts-overlay`) vive en un **panel lateral externo acoplado** a la derecha del lienzo en escritorio/OBS y se transforma en una **barra inferior compacta** en pantallas estrechas/verticales sin invadir el área de movimiento del robot.
- **`Robot Cleaner 3D` (`games/web/robot-cleaner-3d/`, slug `robot-cleaner-3d`, `platform: 'WEB'`, `playUrl` configurable vía `ROBOT_CLEANER_3D_PLAY_URL` o `/play/robot-cleaner-3d/`)**:
  - Juego web en **3D real (`Vite + TypeScript + Three.js`)** adaptable a **Horizontal (`16:9`) y Vertical (`9:16`)** a 60 FPS con cámara dinámica en tercera persona siguiendo al robot por un **mega-escenario procedural ampliado (~3× el área original: `42 × 50`)** con 5 pasillos longitudinales, 4 corredores transversales, plaza central abierta, 10 góndolas de doble cara y estanterías laterales repletas de productos instanciados (`InstancedMesh`), zonas de descanso con sofás 3D, alfombras decorativas caminables, plantas en maceta, pilas de cajas de almacén, ventanales panorámicos con vista al estacionamiento (7 autos, árboles y cielo), 5 cajas registradoras y carteles colgantes en español.
  - **Sistema de Suciedad Dinámica 3D (`DirtSurface3D.ts`)**: cuadrícula `168 × 200` sincronizada con textura `1024 × 1220`, máscara caminable precomputada y soporte para barro, derrames, migajas, pintura brillante, huellas de patas y charcos de aceite, manteniendo exacto el contador gigante verde neón (**`SUCIEDAD RESTANTE: 25,000` → `0`**, meta base configurable de `5,000` a `100,000` desde el Panel Streamer).
  - **Robot Aspiradora 3D (`RobotModels.ts`), Sabotajes Procedurales 3D (`SabotageModels3D.ts`) y Navegación Dual (`RobotCleaner3DEngine.ts`)**: cuerpo cilíndrico brillante, torre LiDAR giratoria, cepillos laterales animados, anillo LED de estado, flecha direccional en el piso, física de patinazo sobre aceite y empuje de viento, cámara con alejamiento cinematográfico automático durante grandes eventos 3D, **Modo Automático inteligente** por pasillos y **Control Manual** (WASD / Flechas / arrastrar ratón o táctil).
  - **HUD 100% en Español, Paneles Sincronizados y Simulador de Pruebas (`localStorage`)**: HUD superior con `NIVEL`, `SUCIEDAD RESTANTE`, `VICTORIAS` y chips de estados activos (`Escudo Activo`, `Turbo`, `Patinando`, `Ratones`, `Camión de Basura`, `Torbellino`, etc.); alertas centrales en español y banners de regalo; Panel Streamer con meta de Victorias (`1–100`), meta de Suciedad Base configurable, nivel inicial/total (y modo infinito), **Simulador de Pruebas** con botones para las 16 acciones, audio sintetizado (Web Audio API) y URL copiable para OBS.
  - **16 Acciones Interactivas (`@tiksync/web-sdk` y `apps/server/prisma/seed.ts`)**:
    - **11 Sabotajes**: 5 clásicos (`MUD_SPLASH`, `SOCK_JAM`, `TRASH_RAIN`, `SHRINK_ROBOT`, `CONFUSE_PATH`) + **6 nuevos eventos 3D animados con limpieza automática**: `MOUSE_INVASION` (5–8 ratones 3D corriendo en zig-zag dejando rastro de manchas/migajas antes de escapar), `GARBAGE_TRUCK` (camión de basura 3D con luces intermitentes que entra, levanta su compuerta trasera y descarga una gran pila de bolsas/cajas con temblor de cámara), `MUD_BUCKETS` (lluvia de botes 3D inclinados que caen, ruedan y derraman charcos brillantes de lodo/pintura), `OIL_SPILL` (bidón que derrama un charco gigante resbaladizo en el centro haciendo patinar al robot al cruzarlo), `MISCHIEVOUS_PET` (perro o gato 3D corriendo a toda velocidad, derrapando, tumbando objetos y dejando huellas de barro) y `DUST_TORNADO` (torbellino grisáceo 3D con basura orbitando que esparce suciedad aleatoria y empuja ligeramente al robot).
    - **5 Ayudas**: `ROBOT_SQUAD` (3 mini-robots 3D autónomos con avatar y `@usuario` del espectador flotando en 3D), `TURBO_BOOST`, `MOP_MODE` (mopa gigante 3D acoplable), `CLEAN_BOMB` (explosión de espuma despejando un pasillo) y `SHIELD_BUBBLE` (cúpula azul 3D que bloquea 2 sabotajes).
- **`Tower Battle VS` (`games/web/tower-battle/`, slug `tower-battle`, `platform: 'WEB'`, `playUrl` configurable vía `TOWER_BATTLE_PLAY_URL` o `/play/tower-battle/`)**:
  - Juego web interactivo **responsive a pantalla completa (`100vw` × `100vh`)** adaptable automáticamente a **Horizontal (`landscape` / 16:9)** y **Vertical (`portrait` / 9:16)** construido con **Vite + TypeScript + HTML5 Canvas 2.5D/3D isométrico** a 60 FPS (`TowerBattleEngine.ts`) y audio sintetizado Web Audio API (`SoundEngine.ts`).
  - **Escenario Espacial Neón Dividido y Torres Dinámicas**: Fondo espacial con estrellas y divisor energético dinámico entre el **Equipo 1 (Izquierdo, rojo neón `"13"`)** y el **Equipo 2 (Derecho, azul neón `"22"`)**; bloques isométricos 2.5D con caída física, rebote elástico, numeración de altura, estela de chispas, avatar + `@usuario` flotando sobre cada bloque y fractura con escombros + temblor de cámara al recibir ataques rivales.
  - **Chat en Vivo + Regalos (`@tiksync/web-sdk` + `game:chat` / `tiktok:chat`)**: Conectado a `@tiksync/web-sdk` para sincronización de reglas en las columnas exteriores izquierda/derecha y ejecución de regalos, además del canal de chat en vivo emitido por `apps/server` (`realtimeHub.emitWebGameChat` desde `tiktokManager.ts` y `eventProcessor.ts`) para sumar puntos configurables (`+4` por defecto) por palabras clave del chat.
  - **Panel de Streamer Configurable (`localStorage`)**: Edición en caliente de nombres/palabras clave y colores de ambos equipos, puntos por comentario, meta de puntos por Copa (ej. `10K = 1 Copa`), meta total de Copas (`1–50`), toggle de overlays y sonido, simulador rápido de chat/regalos sin estar en vivo, reinicio de ronda/copas y copia de URL para OBS.
  - **10 Acciones Interactivas (`apps/server/prisma/seed.ts`)**: 5 para Equipo 1 (`TEAM1_ADD_20`, `TEAM1_ADD_100`, `TEAM1_ADD_500`, `TEAM1_MEGA_2000`, `TEAM1_ATTACK_RIVAL_300`) y 5 para Equipo 2 (`TEAM2_ADD_20`, `TEAM2_ADD_100`, `TEAM2_ADD_500`, `TEAM2_MEGA_2000`, `TEAM2_ATTACK_RIVAL_300`).
- **`Versus Arena TikTok` (`games/web/versus-arena/`, slug `versus-arena`, `platform: 'WEB'`, `playUrl` configurable vía `VERSUS_ARENA_PLAY_URL` o `/play/versus-arena/`)**:
  - Juego web interactivo **1vs1 de tira y afloja** a pantalla completa (`100vw` × `100vh`) adaptable automáticamente a **Horizontal (`16:9`)** y **Vertical (`9:16`)**, construido con **Vite + TypeScript + HTML5 Canvas 2.5D/3D procedural** a 60 FPS (`VersusArenaEngine.ts`, `CharacterRenderer.ts`) y audio sintetizado Web Audio API (`SoundEngine.ts`).
  - **Arena Dividida, Física de Cuerda y Marcador Configurable**: Escenario dividido verticalmente (Equipo 1 Izquierdo vs Equipo 2 Derecho) con reflectores de estadio, multitudes animadas en silueta y banderines de fondo; cuerda/línea de fuerza eléctrica conectando a ambos contendientes con un balón/esfera de energía central desplazado por físicas de resorte según el marcador relativo (`[Score 1] VS [Score 2]`), barra dinámica de empuje hacia la zona extrema de Gol/Win y contador superior `WINS: X - Y`.
  - **Temas y Personajes Intercambiables al Instante (`localStorage`)**: Panel de Configuración del Streamer (ocultable para transmisiones) con edición en tiempo real de nombres/palabras clave, colores, meta de puntos por ronda (`5,000` / `10,000`), meta de Wins (`targetWins`) y 4 temas intercambiables sin recargar: **Fútbol** (Chibi Messi #10 vs Chibi Ronaldo #7 con kits Selecciones/Clubes y balón 3D), **Género** (Chibi Girl vs Chibi Boy), **Banderas / Países** (astas con banderas gigantes ondeando y escudos para VE, CO, AR, BR, MX, ES) y **Anime / Leyendas** (Saiyajin Goku vs Vegeta o Ninjas Rojo vs Azul).
  - **Columnas Externas de Regalos, Chat en Vivo y Bloqueo Estricto por Suscripción (`@tiksync/web-sdk`)**: Columnas compactas exteriores sincronizadas por `game:config` fuera del área de personajes; escucha comentarios del chat en vivo (`sdkClient.onChat`) sumando `+4` pts (configurable) con burbujas de avatar + `@usuario`; al iniciar valida la suscripción activa ocultando por completo el HUD, columnas, controles y panel del streamer detrás del overlay de bloqueo (**"Suscripción Inactiva - Activa un plan que incluya Versus Arena en apptiksync.com"**) con botón **"Verificar Suscripción / Refrescar"** (cooldown anti-spam de 3s) hasta confirmar plan vigente.
  - **10 Acciones Interactivas (`apps/server/prisma/seed.ts` y `webGameBridge.ts`)**: 5 para Equipo 1 (`TEAM1_PUSH_20`, `TEAM1_PUSH_100`, `TEAM1_MEGA_PUSH_500`, `TEAM1_ULTIMATE_2000`, `TEAM1_SABOTAGE_OPPONENT_300`) y 5 para Equipo 2 (`TEAM2_PUSH_20`, `TEAM2_PUSH_100`, `TEAM2_MEGA_PUSH_500`, `TEAM2_ULTIMATE_2000`, `TEAM2_SABOTAGE_OPPONENT_300`).
- **`Territory Clash VS` (`games/web/territory-clash/`, slug `territory-clash`, `platform: 'WEB'`, `playUrl` configurable vía `TERRITORY_CLASH_PLAY_URL` o `/play/territory-clash/`)**:
  - Juego web interactivo de **Conquista de Territorio en pantalla dividida dinámica** a pantalla completa (`100vw` × `100vh`) adaptable automáticamente a **Horizontal (`16:9`)** y **Vertical (`9:16`)**, construido con **Vite + TypeScript + HTML5 Canvas** a 60 FPS (`TerritoryClashEngine.ts`, `CharacterRenderer.ts`) y audio sintetizado Web Audio API (`SoundEngine.ts`).
  - **Bloques de Territorio con Física de Resorte (`spring`), Multitudes y `DOMINATING!!`**: Dos bloques vibrantes (**Equipo Izquierdo** vs. **Equipo Derecho**) separados por una línea central luminosa con rayos y chispas de energía (`50%` vs `50%`); cada comentario o regalo expande su bloque con física de resorte empujando la frontera y escalando dinámicamente a su personaje principal frente a frente mientras retrocede el rival; detrás de cada luchador una multitud animada de fans salta agitando banderas y pancartas personalizadas con el nombre del equipo; al superar `70%` activa badge brillante y aura ardiente **`DOMINATING!!`**; al alcanzar `100%` suma `+1 WIN`, lanza confeti/fanfarria y reinicia la frontera al `50%` hasta la meta de `targetWins`.
  - **HUD Arcade Superior y Personalización Total (`localStorage`)**: Tarjetas arcade (`score | TEAM`, porcentaje y multiplicador activo `X1` / `X4 ⚡` / `X12 ⚡`), contador global `WINS` arriba en el centro y Panel de Streamer ocultable para OBS con edición en vivo de nombres, palabras clave de chat, colores, puntos por comentario (`+1` / `+4`), fuerza de empuje por ronda, meta de Wins (`1–50`), simulador rápido, botón Mute y 4 presets intercambiables de personajes (**Chicas vs. Chicos**, **Fútbol Estrellas** `#10` vs `#7`, **Banderas / Países** con selector independiente por lado, y **Anime Guerreros** Saiyajin vs Ninja).
  - **Columnas Externas de Regalos y Bloqueo Estricto por Suscripción (`@tiksync/web-sdk`)**: Columnas compactas exteriores sincronizadas por `game:config` fuera del duelo central; valida suscripción activa al iniciar bloqueando interacciones, HUD y controles tras el modal **"Suscripción Inactiva — Activa un plan en apptiksync.com"** con botón **"Verificar Suscripción / Refrescar"** (cooldown de 3s).
  - **10 Acciones Interactivas (`apps/server/prisma/seed.ts` y `webGameBridge.ts`)**: 5 para Equipo Izquierdo (`LEFT_PUSH_20`, `LEFT_PUSH_100`, `LEFT_MULTIPLIER_X4`, `LEFT_MEGA_INVASION_1000`, `LEFT_SHRINK_RIVAL_300`) y 5 para Equipo Derecho (`RIGHT_PUSH_20`, `RIGHT_PUSH_100`, `RIGHT_MULTIPLIER_X4`, `RIGHT_MEGA_INVASION_1000`, `RIGHT_SHRINK_RIVAL_300`).
- **`Subway Runner TikTok` (`games/web/subway-runner-tiktok/`, slug `subway-runner-tiktok`, `platform: 'WEB'`, `playUrl` configurable vía `SUBWAY_RUNNER_PLAY_URL` o `/play/subway-runner-tiktok/`)**:
  - Juego web **3D real (`Vite + TypeScript + Three.js`)** de carrera infinita en **3 carriles ferroviarios** a 60 FPS, optimizado para visualización vertical (**`9:16`**) y adaptable automáticamente a horizontal (**`16:9`**) mediante FOV y distancia de cámara dinámicos.
  - **Generador Infinito de Vías y Obstáculos (`MapBuilder.ts`)**: Pool reciclado de 3 vías paralelas con balasto texturizado, durmientes de madera, rieles metálicos, postes eléctricos con catenarias, muros de concreto urbanos con vegetación y arcos de túnel iluminados; oleadas procedurales de trenes azules (estáticos y móviles en sentido contrario con techos caminables), vallas de construcción saltables, barreras altas agachables, bloques de parada, rampas inclinadas y líneas/arcos de monedas doradas.
  - **Motor 3D, Controles y Efectos Anime/Meme (`SubwayRunnerEngine.ts`, `EffectsManager.ts`, `ActionHandlers.ts`, `SoundEngine.ts`)**: Movimiento fluido entre 3 carriles, salto, agachado/fast-fall (teclado `WASD`/flechas/`Espacio`, swipe táctil y piloto automático opcional), 4 skins 3D intercambiables en vivo (`Clásica`, `Futbolista`, `Anime SSJ`, `Cyber Neón`), `CameraShake`, explosiones de partículas y audio sintetizado Web Audio API.
  - **UI Moderna, Overlays Sincronizados y Panel del Streamer (`ClientUI.ts`, `@tiksync/web-sdk`)**: HUD superior con distancia (`distance / targetDistance m`), barra de progreso con corredor, contador `WINS: X / targetWins`, velocidad (`km/h`), monedas y barra de efectos activos con temporizadores; dos columnas laterales semi-transparentes de regalos sincronizados desde `game:config`; banners de alerta diferenciados (`SABOTAJE` rojo / `AYUDA` verde) con `@usuario`; burbujas flotantes con avatares y comentarios del chat en vivo (`sdkClient.onChat`); Panel de Streamer (`localStorage`) con simulador de las 12 acciones + chat, URL OBS copiable y bloqueo estricto por suscripción activa.
  - **12 Acciones Interactivas (`apps/server/prisma/seed.ts` y `webGameBridge.ts`)**: 6 Sabotajes (`SPAWN_TRAIN_BLUE`, `SPAWN_METEOR_MADARA`, `SPAWN_DEIDARA_BOMB`, `SUMMON_HULK_SMASH`, `SPAWN_RHINO_CHARGE`, `TORNADO_WIND`) y 6 Ayudas (`FLYING_NIMBUS`, `INFINITY_SHIELD`, `COIN_MAGNET`, `JETPACK_ROCKET`, `SPEED_BOOST`, `KURAMA_SAVE_HEAL`) con alias retrocompatibles (`METEOR_SHOWER`, `SPAWN_TNT`, `SUPER_SPEED`).

## 6. Reglas de Desarrollo y Calidad
- TypeScript estricto (`strict: true`), sin `any` injustificados.
- Manejo explícito de errores en API y `pcall` en Luau.
- Nunca hardcodear secretos o API keys; usar `.env` con `.env.example` documentado.
- La interfaz web soporta Español (`es`) e Inglés (`en`) mediante `apps/web/src/i18n/` (`es.ts` y `en.ts`); los comentarios técnicos permanecen en español.
- Fase A: Reorganización de monorepo + Capa SaaS completa (Prisma WAL, Backend Auth/Admin/Streamer/Caché/Polling por Lotes, Web por Roles, Seed).
- Fase B: Implementación integral del juego `games/roblox/obby-caotico-tiktok/` usando el SDK compartido (`TikTokBridge.luau`) y los endpoints por lotes:
  - **Mapa Neutro, Galería Lobby y Checkpoints Largos (`MapBuilder.luau`)**: Paleta neutra (`#334155`, `#94A3B8`, madera cálida, `#F1F5F9` y acentos moderados) con iluminación natural; sin panel físico en el Lobby (toda la configuración vive en el Panel de Streamer); galería de los **6 héroes principales** en el Lobby (`Goku`, `Gojo`, `Rengoku`, `Naruto`, `Shinobu`, `Gyomei`) animados en tiempo real por `RigAnimator.luau` con levitación y respiración continua; sistema de **Checkpoints equidistantes** (sin Etapas) con tramos extensos de 3 módulos encadenados, sin `BillboardGui` sobre checkpoints y activación visual/sonora en verde suave + banner animado `CHECKPOINT X / Y`.
  - **Sistema de Wins (`Main.server.luau`)**: `leaderstats.Wins` (sin `Etapa`), contador `WINS: X / Y` en el HUD superior, celebración en la meta con banner especial **"¡META DE WINS COMPLETADA!"** al alcanzar `targetWins` y reinicio automático del recorrido/checkpoints para la siguiente Win.
  - **Catálogo Ampliado de 16 Acciones (`GameAction`) en Seed, Web y Roblox (`apps/server/prisma/seed.ts`, `apps/server/src/routes/roblox.ts`, `MappingsView.tsx`, `ActionHandlers.luau`, `EffectsManager.luau`)**:
    - **8 Sabotajes (Villanos)**: `SUKUNA_SLASH` (*Corte Desmantelar — Sukuna* + `Sukuna aura.rbxm`), `FRIEZA_DEATH_BEAM` (*Rayo Mortal — Golden Frieza*), `MAJIN_EXPLOSION` (*Onda Explosiva — Majin Buu*), `MADARA_METEOR` (*Tengai Shinsei — Madara* + `Meteorito.rbxm`), `DEIDARA_BOMBS` (*Arcilla Explosiva — Deidara*), `DOUMA_ICE_FLOOR` (*Hielo Cristalino — Douma*), `AKAZA_GRAVITY` (*Aguja de Brújula — Akaza*), `DEMON_CURSE_SIZE` (*Maldición Demoníaca — Muzan / Kokushibo*).
    - **8 Ayudas (Héroes)**: `GOKU_KAMEHAMEHA_BRIDGE` (*Puente Kamehameha — Goku* + `Kamekameha.rbxm`), `SUPER_SAIYAN_BOOST` (*Modo Super Saiyajin — Goku* + `Sayayin.rbxm`), `RENGOKU_FLAME_DASH` (*Respiración de la Llama — Rengoku* + `Rengoku efecto.rbxm`), `GOJO_INFINITY_SHIELD` (*Infinito — Gojo* + `Gojo aura.rbxm`), `SHINOBU_HEAL_CHECKPOINT` (*Bendición Mariposa — Shinobu*), `NARUTO_CLONE_RESCUE` (*Rescate Ninja — Naruto*), `GYOMEI_STONE_GUARD` (*Postura de Roca — Gyomei*, inmune a empujes y hielo), `NIMBUS_SKIP_CHECKPOINT` (*Impulso Celestial — Goku / Naruto*).
    - El seed (`apps/server/prisma/seed.ts`) utiliza `upsert` y migra de forma segura cualquier regla previa (`EventMapping`) sin eliminar jamás reglas configuradas por el streamer; `ActionHandlers.luau` mantiene además alias retrocompatibles.
    - La vista `MappingsView.tsx` organiza las 16 acciones en un catálogo interactivo dividido en **Sabotajes** y **Ayudas** y agrupa el selector del modal con `<optgroup>` + descripción en vivo; `LiveDashboard.tsx` separa también el simulador directo por bando.
  - **Animación Procedural Universal (`RigAnimator.luau`) y 21 Modelos 3D `.rbxm` (`assets/CustomModels`)**:
    - Carpeta `games/roblox/obby-caotico-tiktok/assets/CustomModels/` mapeada en `default.project.json` hacia `ReplicatedStorage.CustomModels` con `"$ignoreUnknownInstances": true` sincronizando los **21 archivos `.rbxm`** (15 personajes + 6 efectos: `Kamekameha.rbxm`, `Meteorito.rbxm`, `Gojo aura.rbxm`, `Rengoku efecto.rbxm`, `Sayayin.rbxm`, `Sukuna aura.rbxm`).
    - **`RigAnimator.luau`**: Clona cualquier `.rbxm`, normaliza automáticamente su altura proporcional (~5.6–6.5 studs para personajes), elimina scripts y `Animator` internos del Toolbox, asegura la integridad de piezas sueltas mediante auto-soldadura, aplica `CanCollide = false` / `Massless = true` y ancla **únicamente** `HumanoidRootPart`/`PrimaryPart`.
    - **Animación Híbrida en 60 FPS (`RunService.Heartbeat` + `TweenService`)**: Si el modelo posee `Motor6D` (R15 o R6, con conversión automática de ejes), anima `Motor6D.Transform` en tiempo real (entrada dinámica con destello/humo mirando siempre al jugador con `CFrame.lookAt`, flotación/respiración viva, balanceo de piernas y 9 poses de ataque/bendición: `IDLE`, `KAMEHAMEHA_CHARGE`, `BOTH_ARMS_FORWARD`, `POINT_HAND`, `RAISE_SKY`, `SLASH_WINDUP`, `SLASH_STRIKE`, `GROUND_SLAM`, `CLONE_SEAL`). Si el modelo es una malla soldada sin `Motor6D`, lo anima suavemente con `PivotTo` (levitación, inclinación de carga, embestida y pulsos de escala).
    - **Acoplamiento de Efectos `.rbxm` y Limpieza**: `spawnEffectModel` y `attachEffectToPart` acoplan los 6 efectos `.rbxm` con escala animada (`TweenService`), luces, sonido 3D `pcall`-safe (`CHARACTER_SFX`) y limpieza automática vía `Debris`.
    - Cuando algún `.rbxm` no esté disponible, `RigAnimator.luau` recurre como respaldo a los rigs procedurales R15 de `AnimeRigs.luau`.
  - **Panel de Streamer y Overlay Flotante con Imágenes Automáticas (`ClientUI.client.luau`)**: Controles de `checkpointCount`, `targetWins` y botón **"Sincronizar Web"**; columnas overlay flotantes que muestran arriba la imagen del regalo (`ImageLabel` cargada automáticamente desde `robloxAssetId` con respaldo automático si falta) y debajo una etiqueta llamativa con `actionShortDetail` (efecto/valor de la acción).
