# TikSync Web SDK (`@tiksync/web-sdk`)

SDK compartido en TypeScript basado en `socket.io-client` para integrar juegos web interactivos (`games/web/*`) con eventos en tiempo real de **TikTok Live** a través de **TikSync**.

## Características
- **Autenticación dual**:
  1. **Lanzamiento directo desde el Panel SaaS**: Lee automáticamente `token` y `gameId` de la URL (`#token=...` / `?token=...`), los guarda en `sessionStorage` para resistir recargas (`F5`) y los limpia de la barra de direcciones para no exponerlos en el stream.
  2. **Conexión directa / OBS Browser Source**: Autenticación con `gameId` (o `gameSlug`), `apiKey` y `userId` (o `tiktokUsername`).
- **Control estricto de suscripción**: Escucha el evento `unauthorized` cuando el usuario no tiene un plan activo para ese juego y detiene la reconexión automática para mostrar la pantalla de bloqueo.
- **Sincronización en vivo (`game:config`)**: Recibe títulos personalizados (`sabotageColumnTitle`, `helpColumnTitle`) y reglas de regalos activas para dibujar overlays dinámicos.
- **Despacho y confirmación (`game:event` -> `game:ack`)**: Registro tipado de acciones (`registerActions`) con confirmación automática `EXECUTED` / `FAILED` hacia `EventLog`.
