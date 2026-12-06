# GEMINI.md — Plataforma SaaS Interactiva TikTok Live ↔ Multi-Juego (Roblox y Futuros Motores)

## 1. Visión del Proyecto
Construir una plataforma SaaS completa, escalable y **multi-streamer / multi-juego** para conectar eventos en tiempo real de **TikTok Live** (regalos, likes, compartidos, seguidores, comentarios) con acciones dentro de juegos de **Roblox** (y preparada para futuros motores como Unity, Godot o Web), controlada desde una aplicación web interactiva con roles (`ADMIN` y `STREAMER`).

Cada streamer administra su propia vinculación (`@usuario_tiktok` ↔ `robloxUsername`), sus reglas de regalos, parámetros y títulos de bandos personalizados sin interferir con otros streamers, mientras el administrador gestiona usuarios, juegos globales, catálogos de acciones y claves de integración.

## 2. Arquitectura y Stack Tecnológico (Monorepo Escalable)
El proyecto está estructurado como un monorepo con npm workspaces, separando claramente los **SDKs reutilizables** de cada **juego individual por plataforma**:

    /
    ├── apps/
    │   ├── server/          # Backend Node.js + TypeScript (Auth JWT, Admin/Streamer API, TikTok Live, Socket.IO, Puente Roblox)
    │   └── web/             # Panel Web SaaS por Roles (React + Vite + TypeScript + Tailwind + React Router + Zustand)
    ├── packages/
    │   └── shared/          # Tipos TypeScript compartidos, esquemas Zod, contratos de eventos y catálogo base LATAM/VE
    ├── sdks/
    │   └── roblox-luau/     # SDK compartido y desacoplado (TikTokBridge.luau + Rojo)
    ├── games/
    │   └── roblox/
    │       ├── _template/             # Plantilla base mínima para clonar futuros juegos de Roblox
    │       └── obby-caotico-tiktok/   # Juego temático "Obby Caótico TikTok" (lógica de Roblox en Fase B)
    └── GEMINI.md

### Regla de Desacoplamiento de Juegos y SDKs
- Cada juego vive en `games/<plataforma>/<nombre-juego>/` y debe ser autocontenido.
- Los juegos de Roblox importan `sdks/roblox-luau/` mediante rutas relativas en su `default.project.json` (ej. `../../../sdks/roblox-luau/TikTokBridge.luau`) sin modificar el SDK compartido.

### Stack definido
- **Backend (`apps/server`)**: Node.js (v20+), TypeScript estricto, Express (rutas modulares por dominio: `auth.routes.ts`, `oauth.routes.ts`, `admin.routes.ts`, `adminUsers.routes.ts`, `adminGames.routes.ts`, `adminPlatform.routes.ts`, `platform.routes.ts`, `tiktok.routes.ts`, `subscriptions.routes.ts`, `webhooks.routes.ts`), middleware reutilizable `requireGameAccess` (`middlewares/gameAccess.middleware.ts`), servicio desacoplado de pasarelas `PaymentGatewayService` (`services/payment/`), Socket.IO (salas aisladas por `userId` con autenticación JWT), `bcryptjs`, `jsonwebtoken`, `nodemailer` (SMTP con respaldo de consola en desarrollo), `tiktok-live-connector`, Prisma ORM + SQLite con `PRAGMA journal_mode = WAL;` (listo para migrar a PostgreSQL cambiando solo `provider` y `DATABASE_URL`).
- **Frontend (`apps/web`)**: React + Vite + TypeScript, React Router DOM, Tailwind CSS, Lucide Icons, Socket.IO Client, Zustand. Interfaz en modo oscuro con identidad neon/cibernética oficial (`Logo.tsx`), Sidebar lateral fijo y Topbar fija.
- **Roblox (`sdks/roblox-luau` y `games/roblox/*`)**: Luau modular compatible con Rojo (`default.project.json`).
- **Validación (`packages/shared`)**: Zod para validar contratos entre Web, Backend y Roblox (`enums.ts`, `platform.ts`, `entities.ts`, `subscriptions.ts`, `events.ts`, `gifts.ts`).

## 3. Modelo de Datos Prisma (Multi-Streamer + Plataforma + Permisos + WAL)
Al iniciar conexión con SQLite se ejecuta automáticamente `PRAGMA journal_mode = WAL;` y `PRAGMA busy_timeout = 5000;` para evitar bloqueos `SQLITE_BUSY` con múltiples streamers concurrentes.

1. **`User`**:
   - `id` (UUID), `username` (alias único `@username`), `name`, `email` (único), `passwordHash` (`bcryptjs`).
   - `role` (`ADMIN` | `STREAMER`), `isActive` (boolean — si es `false`, bloquea login/API y desconecta inmediatamente su sesión de TikTok Live).
   - Verificación y cumplimiento legal: `emailVerified` (boolean), `emailVerificationCode` (código de 6 dígitos), `emailVerificationExpiresAt` (DateTime), `acceptedTermsAt` (DateTime).
   - OAuth 2.0: `oauthProvider` (`google` | `discord`), `oauthId` (índice único compuesto `(oauthProvider, oauthId)`).
   - Suscripción y permisos granulares: `subscriptionStatus` (`FREE` | `PRO` | `VIP`), `allowedMenus` (JSON string array de claves permitidas: `["dashboard", "games", "configurator", "profile", "subscriptions"]`).
   - Vinculación de stream: `tiktokUsername` (nullable), `robloxUsername` (nullable), `countryCode` (nullable, ej. `VE`, `MX`, `CO`, `ES`).
   - `createdAt`, `updatedAt`.

2. **`PlatformSetting`** (Configuración global de la plataforma gestionada por `ADMIN`, fila singleton `id = "default"`):
   - `id` (`"default"`), `termsAndConditions` (texto/Markdown legal vigente), `termsUpdatedAt` (DateTime), `socialLinksJson` (JSON con enlaces, estado activo/inactivo y bandera `showComingSoon` para TikTok, Discord, YouTube, Instagram y X), `createdAt`, `updatedAt`.

3. **`Game`**:
   - `id` (UUID), `name`, `slug`, `description`, `thumbnailUrl`, `imageUrl` (portada para tarjetas), `isBeta` (boolean — marca juegos en Fase Beta).
   - `robloxUniverseId` (opcional, para Open Cloud), `robloxPlaceId`.
   - `apiKey` (secreto único para autenticar las peticiones HTTP del servidor de Roblox).
   - `isActive` (boolean — controla si el juego es visible y utilizable por los streamers).
   - `deliveryMode` (`POLLING` | `OPEN_CLOUD`).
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
   - `tiktokGiftId`, `tiktokGiftName`, `giftCoinValue`, `giftImageUrl`, `threshold`, `chatKeyword`.
   - `paramsOverrideJson`, `cooldownMs`, `priority`, `isEnabled`, `streakMode` (`ON_REPEAT_END` | `PER_UNIT`).

7. **`GiftCatalog`** (Caché regional de regalos por país):
   - `id`, `giftId`, `name`, `diamondCount`, `imageUrl`, `countryCode`, `isCustom`, `updatedAt`.
   - Índice único `(giftId, countryCode)`. Se refresca automáticamente si supera 24 horas o manualmente vía `POST /api/tiktok/sync-gifts`.

8. **`EventLog`** (Historial y auditoría):
   - `id`, `userId` (nullable), `gameId`, `targetRobloxUsername`, `tiktokUser`, `eventType`, `actionKey`, `payloadJson`, `status` (`QUEUED` | `SENT` | `EXECUTED` | `FAILED` | `IGNORED`), `createdAt`.

9. **`SubscriptionPlan`** (Planes de Suscripción configurables por `ADMIN`):
   - `id` (UUID), `name` (único), `description`, `price` (Float USD), `discountPercent` (Int `0..100`), `durationDays` (Int).
   - **Días Gratuitos Promocionales**: `freeDays` (Int), `freeDaysCondition` (`NONE` | `FIRST_PURCHASE` | `DATE_RANGE` | `ALWAYS`), `freeDaysStartDate` (DateTime nullable), `freeDaysEndDate` (DateTime nullable).
   - `isActive` (boolean), `externalPayPalPlanId` (nullable, enlace futuro con PayPal).
   - Relación muchos-a-muchos `planGames` con `Game`: define qué juegos exactos desbloquea el plan.

10. **`PaymentMethod`** (Formas de Pago configurables por `ADMIN`):
    - `id` (UUID), `name` (único), `providerType` (`MANUAL` | `BINANCE_PAY` | `PAYPAL`), `details` (instrucciones/datos de cuenta), `iconType`, `isActive` (boolean).

11. **`UserSubscription`** (Suscripciones y pagos de usuarios):
    - `id` (UUID), `userId` (FK), `planId` (FK), `paymentMethodId` (FK nullable).
    - `status` (`PENDING` | `ACTIVE` | `EXPIRED` | `REJECTED`), `paymentReference` (comprobante manual).
    - Campos de pasarelas automáticas: `externalTransactionId`, `externalSubscriptionId`, `gatewayMetadataJson`.
    - `amountPaid` (Float final con descuento), `bonusDaysGranted` (Int días promocionales otorgados), `startsAt`, `expiresAt`, `createdAt`.

## 4. Flujo de Comunicación y Reglas Técnicas Críticas

### A. Autenticación, OAuth 2.0, Verificación de Correo y Plataforma (`apps/server`)
- **Auth JWT y Verificación (`src/routes/auth.routes.ts`)**:
  - `GET /api/auth/check-username?username=...`: verifica disponibilidad del alias único en tiempo real.
  - `POST /api/auth/register`: crea cuenta `STREAMER` validando alias único y `acceptTerms: true` (registra `acceptedTermsAt`), genera código numérico de 6 dígitos (`emailService.ts` vía `nodemailer` SMTP o consola en desarrollo).
  - `POST /api/auth/verify-email` y `POST /api/auth/resend-verification`: valida/reenvía el código de 6 dígitos y entrega JWT al confirmar.
  - `POST /api/auth/login` (valida credenciales, `isActive === true` y `emailVerified === true`), `GET /api/auth/me`, `PATCH /api/auth/profile`, `GET /api/auth/roblox-lookup/:username`.
- **OAuth 2.0 Google & Discord (`src/routes/oauth.routes.ts`, `src/services/oauthService.ts`)**:
  - `GET /api/auth/oauth/providers`: informa disponibilidad de Google y Discord según `.env` (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`).
  - `GET /api/auth/oauth/:provider` y `GET /api/auth/oauth/:provider/callback`: flujo OAuth 2.0 completo con estado anti-CSRF y creación/vinculación de cuenta con alias único.
- **Plataforma Pública y Admin (`src/routes/platform.routes.ts`, `src/routes/adminPlatform.routes.ts`)**:
  - `GET /api/platform/public`: entrega Términos y Condiciones vigentes y redes sociales activas al Registro y al Sidebar.
  - `GET /api/admin/platform` y `PUT /api/admin/platform` (`requireAdmin`): edición en caliente de Términos y Condiciones y redes sociales oficiales.
- **Admin (`/api/admin/...` — `admin.routes.ts`, `adminUsers.routes.ts`, `adminGames.routes.ts`)**:
  - Gestión completa de usuarios (crear, editar, alias único, rol `STREAMER` ↔ `ADMIN`, suscripción, verificación de correo, **permisos granulares `allowedMenus`**, habilitar/inhabilitar desconectando lives activos) y gestión de juegos/acciones/API keys.
- **Sesiones Independientes**: `TikTokManager`, `SessionStateService` y las salas de Socket.IO (`user:<userId>`) están aislados por `userId` para permitir múltiples streamers simultáneos.
- **Caché de Regalos por País (`src/routes/tiktok.routes.ts`, `src/services/giftCatalogService.ts`)**:
  - Al invocar `POST /api/tiktok/sync-gifts`, primero verifica si `@username` está en vivo resolviendo su `roomId` mediante `fetchRoomInfo()` (evitando el error `[fetchRoomGiftsRoute] Missing roomId`).
  - Si la cuenta no está en vivo, nunca devuelve error: intenta aprovechar una sala activa de la misma región o sincroniza desde la caché regional (`GiftCatalog`) / catálogo de respaldo LATAM/VE en `packages/shared`, devolviendo un mensaje amigable.

### B. Suscripciones, Días Gratuitos Promocionales, Formas de Pago y Control de Acceso (`apps/server`)
- **Evaluación Automática de Días Gratuitos (`src/services/subscriptionService.ts`)**:
  - Calcula automáticamente `bonusDaysGranted` según `freeDaysCondition`: `ALWAYS`, `FIRST_PURCHASE` (sin suscripciones previas `ACTIVE` o `EXPIRED`) o `DATE_RANGE` (fecha actual dentro de `[freeDaysStartDate, freeDaysEndDate]`).
  - Al activar una suscripción (`activateSubscription`), calcula `expiresAt = startsAt + durationDays + bonusDaysGranted`, sincroniza vencimientos (`syncExpiredSubscriptions`) y actualiza `User.subscriptionStatus`.
- **Middleware `requireGameAccess` (`src/middlewares/gameAccess.middleware.ts`)**:
  - Protege las rutas de configuración de reglas (`/api/games/:gameId`, `/api/games/:gameId/config`, `/api/games/:gameId/mappings*`), conexión/selección en vivo (`/api/live/active-game`, `/api/live/connect`) y simulación (`/api/simulate`).
  - Verifica que el usuario posea una `UserSubscription` en estado `ACTIVE` (no expirada) cuyo plan incluya el `gameId` solicitado; los usuarios `ADMIN` siempre tienen acceso total.
- **Rutas de Suscripciones (`src/routes/subscriptions.routes.ts`)**:
  - Streamer (`/api/subscriptions`): `GET /plans` (con elegibilidad de días gratis), `GET /payment-methods`, `GET /me`, `POST /request` (bloquea solicitudes duplicadas con `409 PENDING_SUBSCRIPTION_EXISTS` si ya existe una en estado `PENDING`; activa de inmediato si el monto final es `$0`).
  - Admin (`/api/admin/plans`, `/api/admin/payment-methods`, `/api/admin/subscriptions`): CRUD de planes y formas de pago, listado/filtro de pagos, `POST /:id/approve`, `POST /:id/reject` y `POST /assign` (asignación manual).
- **Servicio Desacoplado de Pasarelas y Webhooks (`src/services/payment/`, `src/routes/webhooks.routes.ts`)**:
  - Interfaz común `PaymentGatewayProvider` (`createCheckout`, `verifyWebhook`) implementada para `MANUAL`, `BINANCE_PAY` y `PAYPAL`.
  - Endpoints base `POST /api/webhooks/binance-pay` (firma HMAC-SHA512 con `rawBody`) y `POST /api/webhooks/paypal` (verificación OAuth/Webhook ID) listos para activar automáticamente `UserSubscription` por `externalTransactionId` / `externalSubscriptionId`. Variables documentadas en `.env.example`: `BINANCE_PAY_API_KEY`, `BINANCE_PAY_SECRET_KEY`, `PAYPAL_CLIENT_ID`, `PAYPAL_CLIENT_SECRET`, `PAYPAL_WEBHOOK_ID`.

### C. Puente Multi-Streamer Backend ↔ Roblox (`HttpService` 500 req/min)
- Cada evento en cola incluye `targetRobloxUsername` (el usuario de Roblox del streamer dueño de la regla).
- **Polling por Lote (`GET /api/roblox/poll?players=user1,user2,...`)**: Autenticado con `x-game-api-key`, recibe todos los jugadores conectados en el servidor de Roblox en una sola petición y retorna en un único lote todos los eventos pendientes dirigidos a esos jugadores (marcándolos como `SENT`).
- **Sincronización de Configuración (`GET /api/roblox/config?players=user1,user2,...`)**: Devuelve a Roblox los títulos personalizados (`sabotageColumnTitle`, `helpColumnTitle`) y las reglas/regalos activos de cada streamer conectado.
- **Open Cloud MessagingService (Opcional)**: Soportado vía `RobloxDispatcher` cuando el juego usa `deliveryMode: OPEN_CLOUD`.

## 5. Frontend Web por Roles, Identidad y Layout Fijo (`apps/web`)
- **Identidad Oficial**: Logo SVG vectorial neon (`components/Logo.tsx`) + Favicon (`public/favicon.svg`) en tonos cian, violeta y magenta.
- **Rutas públicas (`/login`, `/register`, `/verify-email`)**:
  - Fondo cibernético/neon animado (`AuthBackground.tsx`), logo protagonista, botones de Google y Discord (`OAuthButtons.tsx`) con aviso claro si no hay credenciales en `.env`.
  - Registro sin campos de TikTok/Roblox, con validación de alias único en vivo, casilla obligatoria con modal dinámico de Términos y Condiciones (`TermsModal.tsx`) y pantalla de confirmación de correo por código de 6 dígitos (`VerifyEmailPage.tsx`).
- **Layout Fijo (`AppShell.tsx`)**:
  - **Sidebar Lateral Fijo (`fixed`)**: Logo grande arriba, navegación dinámica filtrada por permisos en medio y sección de **Redes Sociales Oficiales de TikSync** (`SocialLinksBar.tsx`) abajo.
  - **Topbar Fija (`sticky`)**: Datos del usuario (avatar con iniciales, `@username`, rol y estado de suscripción) + botón **Cerrar Sesión** siempre visible en la esquina superior derecha.
- **`/admin` (Solo `ADMIN`)**:
  - **Usuarios y Permisos**: CRUD completo + modal **"Permisos de Acceso al Menú"** (`UserMenuPermissionsModal.tsx`) + asignación manual de plan de suscripción.
  - **Juegos y Acciones**: Catálogo global, interruptor **Fase Beta (`isBeta`)**, portada (`imageUrl`), acciones, `apiKey` y snippet `Config.luau`.
  - **Planes de Suscripción** (`AdminPlansPage.tsx`): CRUD completo con precio base, descuento `%`, días gratis promocionales (`NONE` / `FIRST_PURCHASE` / `DATE_RANGE` / `ALWAYS`), checkboxes de juegos desbloqueados y `externalPayPalPlanId`.
  - **Formas de Pago** (`AdminPaymentMethodsPage.tsx`): CRUD de métodos (`MANUAL`, `BINANCE_PAY`, `PAYPAL`) con datos/instrucciones detalladas.
  - **Suscripciones y Pagos** (`AdminSubscriptionsPage.tsx`): Revisión de solicitudes `PENDING`, verificación de comprobantes y días gratis, botones **"Aprobar y Activar"** / **"Rechazar"** y asignación manual.
  - **Configuración de Plataforma** (`AdminPlatformPanel.tsx`): Editor Markdown con vista previa de Términos y Condiciones y gestor de enlaces/visibilidad de redes sociales.
- **`/dashboard` (`STREAMER`, accesible también por `ADMIN`)** — renderizado dinámicamente según `user.allowedMenus` (sin duplicar menús; `games` y `subscriptions` habilitados por defecto para `STREAMER`):
  - **`dashboard` (Control en Vivo)**: Conectar/Desconectar TikTok Live, Play/Pause/Stop, Limpiar Cola propia, Feed en tiempo real y Simulador (restringido a juegos desbloqueados).
  - **`games` (Juegos Disponibles)**: Catálogo interactivo con portada `imageUrl` (fallback a ícono neon), badge `BETA`, etiqueta de planes incluidos y botones **"Usar en Vivo" / "Reglas"** si tiene acceso o **"Suscribirme"** (redirige a `subscriptions` preseleccionando el plan) si está bloqueado.
  - **`configurator` (Regalos y Reglas)**: Edición en caliente de `sabotageColumnTitle` / `helpColumnTitle`, columnas separadas por bando con botón **"+ Nueva Regla"** directamente debajo de cada título, catálogo visual y editor de parámetros.
  - **`profile` (Mi Perfil)**: Alias único, campo `"Usuario de TikTok Live"` con el botón **"Sincronizar regalos de mi cuenta TikTok"** justo al lado, `robloxUsername` con verificación y avatar oficial, y país.
  - **`subscriptions` (Suscripción)**: Estado actual (plan activo, vencimiento, días gratis recibidos, juegos desbloqueados), aviso bloqueante *"Tienes un pago en revisión"* si hay solicitud `PENDING`, tarjetas de planes activos con descuentos y badges promocionales de días gratis, y modal de checkout con formas de pago y referencia.

## 6. Reglas de Desarrollo y Calidad
- TypeScript estricto (`strict: true`), sin `any` injustificados.
- Manejo explícito de errores en API y `pcall` en Luau.
- Nunca hardcodear secretos o API keys; usar `.env` con `.env.example` documentado.
- Todos los textos de la interfaz web y comentarios técnicos deben estar en español.
- Fase A: Reorganización de monorepo + Capa SaaS completa (Prisma WAL, Backend Auth/Admin/Streamer/Caché/Polling por Lotes, Web por Roles, Seed).
- Fase B (siguiente fase): Implementación completa del juego `games/roblox/obby-caotico-tiktok/` usando el SDK compartido y los endpoints por lotes.
