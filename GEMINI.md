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
- **Backend (`apps/server`)**: Node.js (v20+), TypeScript estricto, Express, Socket.IO (salas aisladas por `userId` con autenticación JWT), `bcryptjs`, `jsonwebtoken`, `tiktok-live-connector`, Prisma ORM + SQLite con `PRAGMA journal_mode = WAL;` (listo para migrar a PostgreSQL cambiando solo `provider` y `DATABASE_URL`).
- **Frontend (`apps/web`)**: React + Vite + TypeScript, React Router DOM, Tailwind CSS, Lucide Icons, Socket.IO Client, Zustand. Interfaz en modo oscuro pensada para uso durante streams.
- **Roblox (`sdks/roblox-luau` y `games/roblox/*`)**: Luau modular compatible con Rojo (`default.project.json`).
- **Validación (`packages/shared`)**: Zod para validar contratos entre Web, Backend y Roblox.

## 3. Modelo de Datos Prisma (Multi-Streamer + Caché Regional + WAL)
Al iniciar conexión con SQLite se ejecuta automáticamente `PRAGMA journal_mode = WAL;` y `PRAGMA busy_timeout = 5000;` para evitar bloqueos `SQLITE_BUSY` con múltiples streamers concurrentes.

1. **`User`**:
   - `id` (UUID), `name`, `email` (único), `passwordHash` (`bcryptjs`).
   - `role` (`ADMIN` | `STREAMER`).
   - `isActive` (boolean — si es `false`, bloquea login/API y desconecta inmediatamente su sesión de TikTok Live).
   - `tiktokUsername` (nullable), `robloxUsername` (nullable), `countryCode` (nullable, ej. `VE`, `MX`, `CO`, `ES`).
   - `createdAt`, `updatedAt`. *(Preparado para suscripciones futuras sin implementar pagos todavía).*

2. **`Game`**:
   - `id` (UUID), `name`, `slug`, `description`, `thumbnailUrl`.
   - `robloxUniverseId` (opcional, para Open Cloud), `robloxPlaceId`.
   - `apiKey` (secreto único para autenticar las peticiones HTTP del servidor de Roblox).
   - `isActive` (boolean — controla si el juego es visible y utilizable por los streamers).
   - `deliveryMode` (`POLLING` | `OPEN_CLOUD`).

3. **`GameAction`** (Catálogo global de acciones por juego gestionado por `ADMIN`):
   - `id`, `gameId` (FK), `actionKey`, `displayName`, `description`, `category` (ej. `Sabotaje` | `Ayuda`), `defaultParamsJson`.

4. **`StreamerGameConfig`** (Personalización por `userId` + `gameId`):
   - `id`, `userId` (FK), `gameId` (FK).
   - `sabotageColumnTitle` (por defecto `"SABOTAJES"`, editable por el streamer).
   - `helpColumnTitle` (por defecto `"AYUDAS"`, editable por el streamer).

5. **`EventMapping`** (Reglas TikTok -> Acción aisladas por `userId` + `gameId`):
   - `id`, `userId` (FK), `gameId` (FK), `gameActionId` (FK).
   - `eventType` (`GIFT` | `LIKE_THRESHOLD` | `SHARE` | `FOLLOW` | `CHAT_COMMAND` | `JOIN`).
   - `tiktokGiftId`, `tiktokGiftName`, `giftCoinValue`, `giftImageUrl`, `threshold`, `chatKeyword`.
   - `paramsOverrideJson`, `cooldownMs`, `priority`, `isEnabled`, `streakMode` (`ON_REPEAT_END` | `PER_UNIT`).

6. **`GiftCatalog`** (Caché regional de regalos por país):
   - `id`, `giftId`, `name`, `diamondCount`, `imageUrl`, `countryCode`, `isCustom`, `updatedAt`.
   - Índice único `(giftId, countryCode)`. Se refresca automáticamente si supera 24 horas o manualmente vía `POST /api/tiktok/sync-gifts`.

7. **`EventLog`** (Historial y auditoría):
   - `id`, `userId` (nullable), `gameId`, `targetRobloxUsername`, `tiktokUser`, `eventType`, `actionKey`, `payloadJson`, `status` (`QUEUED` | `SENT` | `EXECUTED` | `FAILED` | `IGNORED`), `createdAt`.

## 4. Flujo de Comunicación y Reglas Técnicas Críticas

### A. Autenticación, Roles y Aislamiento Multi-Streamer (`apps/server`)
- **Auth JWT**: `POST /api/auth/register` (siempre crea `STREAMER` activo), `POST /api/auth/login`, `GET /api/auth/me`, `PATCH /api/auth/profile`, `GET /api/auth/roblox-lookup/:username`.
- **Middlewares**: `requireAuth` (valida JWT y verifica `user.isActive === true`) y `requireAdmin`.
- **Admin (`/api/admin/...`)**: Gestión completa de usuarios (crear, editar, cambiar rol `STREAMER` ↔ `ADMIN`, habilitar/inhabilitar desconectando lives activos) y gestión de juegos/acciones/API keys.
- **Sesiones Independientes**: `TikTokManager`, `SessionStateService` y las salas de Socket.IO (`user:<userId>`) están aislados por `userId` para permitir múltiples streamers simultáneos.
- **Caché de Regalos por País**: Al conectar TikTok Live o invocar `POST /api/tiktok/sync-gifts`, consulta los regalos disponibles vía `tiktok-live-connector` (`fetchAvailableGifts()`) si la caché del `countryCode` no existe o tiene más de 24h, con respaldo completo de catálogo LATAM/Venezuela en `packages/shared`.

### B. Puente Multi-Streamer Backend ↔ Roblox (`HttpService` 500 req/min)
- Cada evento en cola incluye `targetRobloxUsername` (el usuario de Roblox del streamer dueño de la regla).
- **Polling por Lote (`GET /api/roblox/poll?players=user1,user2,...`)**: Autenticado con `x-game-api-key`, recibe todos los jugadores conectados en el servidor de Roblox en una sola petición y retorna en un único lote todos los eventos pendientes dirigidos a esos jugadores (marcándolos como `SENT`).
- **Sincronización de Configuración (`GET /api/roblox/config?players=user1,user2,...`)**: Devuelve a Roblox los títulos personalizados (`sabotageColumnTitle`, `helpColumnTitle`) y las reglas/regalos activos de cada streamer conectado.
- **Open Cloud MessagingService (Opcional)**: Soportado vía `RobloxDispatcher` cuando el juego usa `deliveryMode: OPEN_CLOUD`.

## 5. Frontend Web por Roles (`apps/web`)
- Rutas públicas: `/login`, `/register`.
- Botón de **Cerrar Sesión** siempre visible en la navegación autenticada.
- **`/admin` (Solo `ADMIN`)**: Gestión de usuarios (crear, editar, cambiar rol, activar/desactivar) y gestión de juegos, acciones y `apiKey` / snippet `Config.luau`.
- **`/dashboard` (`STREAMER`, accesible también por `ADMIN`)**:
  - **Mi Perfil de Conexión**: Configurar `@usuario_tiktok`, `robloxUsername` (con verificación vía API pública de Roblox para mostrar avatar) y `countryCode`.
  - **Juegos Disponibles**: Lista únicamente juegos con `isActive === true`.
  - **Configurador de Regalos por Juego**: Imágenes visuales con fallback `onError`, sincronización de regalos TikTok, editor visual de parámetros, toggles en caliente y edición de `sabotageColumnTitle` / `helpColumnTitle`.
  - **Control en Vivo**: Conectar/Desconectar TikTok Live, Play/Pause/Stop, Limpiar Cola (propia), Feed en tiempo real aislado y Simulador dirigido al `robloxUsername` del streamer.

## 6. Reglas de Desarrollo y Calidad
- TypeScript estricto (`strict: true`), sin `any` injustificados.
- Manejo explícito de errores en API y `pcall` en Luau.
- Nunca hardcodear secretos o API keys; usar `.env` con `.env.example` documentado.
- Todos los textos de la interfaz web y comentarios técnicos deben estar en español.
- Fase A: Reorganización de monorepo + Capa SaaS completa (Prisma WAL, Backend Auth/Admin/Streamer/Caché/Polling por Lotes, Web por Roles, Seed).
- Fase B (siguiente fase): Implementación completa del juego `games/roblox/obby-caotico-tiktok/` usando el SDK compartido y los endpoints por lotes.
