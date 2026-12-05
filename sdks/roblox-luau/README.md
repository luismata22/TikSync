# TikTokBridge SDK (Luau + Rojo)

Módulo reutilizable para conectar cualquier juego de **Roblox Studio** con el backend de **TikSync**.

## Características
- **Doble modo de entrega**:
  - `POLLING` (recomendado): consulta `GET /api/roblox/poll` usando `HttpService` en lotes y confirma cada acción vía `POST /api/roblox/ack`.
  - `OPEN_CLOUD`: escucha mensajes en tiempo real desde `MessagingService:SubscribeAsync("TikTokEvents")`.
- **Resiliencia**: todas las llamadas de red, decodificación JSON y ejecución de handlers están protegidas con `pcall`, con reconexión mediante backoff exponencial.
- **API simple**: `TikTokBridge.new(Config)`, `bridge:registerHandlers(ActionHandlers)`, `bridge:onAnyEvent(fn)`, `bridge:start()` y `bridge:stop()`.

## Uso con Rojo
1. Empaquetar como modelo `.rbxm`:
   ```powershell
   rojo build sdks/roblox-luau/default.project.json -o TikSyncSDK.rbxm
   ```
2. O referenciar directamente `../../../sdks/roblox-luau/TikTokBridge.luau` desde el `default.project.json` de cualquier juego dentro de `games/roblox/<nombre-juego>/` (tal como hace `games/roblox/_template`).
