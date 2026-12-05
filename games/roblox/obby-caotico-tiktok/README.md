# Obby Caótico TikTok (Roblox + Rojo — Fase B)

Juego completo, 100% procedural (mapa, iluminación, personajes anime, VFX y GUI generados por código Luau sin assets externos privados) conectado al backend multi-streamer de **TikSync** mediante el SDK compartido [`../../../sdks/roblox-luau/TikTokBridge.luau`](../../../sdks/roblox-luau/TikTokBridge.luau).

## Características Principales
- **Mapa Procedural Configurable (`MapBuilder.luau`)**: Lobby seguro con cartel de bienvenida, selector físico de etapas (`10`, `15`, `25`, `50`), 5 arquetipos progresivos (plataformas flotantes, bloques móviles, puentes con lava, piezas que desaparecen, piscina de lava), checkpoints automáticos (`leaderstats`) y meta final con celebración y loop automático.
- **Efectos Anime 100% por Código (`EffectsManager.luau`)**: Goku (Kamehameha), Naruto (Rasengan + clones de sombra), Meteoros de Madara, Cúpula Protectora de Gojo, Aura Super Saiyajin, Puente Susanoo, Nube Voladora, Semilla del Ermitaño, Esfera Kurama salvavidas y física individual por jugador (`VectorForce`).
- **12 Acciones Oficiales (`ActionHandlers.luau`)**: 6 Sabotajes (`SPAWN_TNT`, `METEOR_SHOWER`, `LOW_GRAVITY`/`HIGH_GRAVITY`, `GIANT_OR_TINY`, `SLIPPERY_FLOOR`, `PUSH_BACK`) y 6 Ayudas (`SPAWN_BRIDGE`, `SUPER_SPEED`, `GIVE_SHIELD`, `SKIP_STAGE`, `HEAL_AND_CHECKPOINT`, `SPAWN_PET_HELPER`) dirigidas exclusivamente al `targetRobloxUsername`.
- **Overlay de Stream y Panel Streamer (`ClientUI.client.luau`)**: 2 columnas laterales sincronizadas con los títulos (`sabotageColumnTitle` / `helpColumnTitle`) y regalos de la web, panel desplegable del streamer, banner animado, barra de efectos activos, HUD superior y `CameraShake`.

## Cómo Conectar con Roblox Studio usando Rojo

1. **Activar HTTP Requests**: En Roblox Studio → **Game Settings** → **Security** → activa **Allow HTTP Requests** (si es un lugar nuevo, guárdalo primero en Roblox para habilitar Game Settings).
2. **Pegar credenciales en `Config.luau`**:
   - Entra al Panel Admin (`http://localhost:5173/admin`) → **Juegos y Acciones** → **Obby Caótico TikTok** → **Config.luau** → **Copiar Snippet**.
   - Pega el contenido en `games/roblox/obby-caotico-tiktok/src/ServerScriptService/Config.luau`.
3. **Sincronizar con Rojo**:
   ```powershell
   rojo serve games/roblox/obby-caotico-tiktok/default.project.json
   ```
   En Roblox Studio, abre el plugin de Rojo y pulsa **Connect**.
4. **Vincular tu usuario de Roblox en la Web**:
   - Entra a `http://localhost:5173/dashboard` → **Mi Perfil** → escribe tu **nombre exacto de Roblox** (el mismo que aparece en Studio al dar Play, ej. tu cuenta de Roblox) y guarda.
5. **Probar**:
   - Presiona **Play (F5)** en Roblox Studio. Verás tus columnas laterales sincronizarse automáticamente en ~1–2 segundos con tus títulos y regalos configurados en la web.
   - Usa los botones del **Simulador** en `/dashboard` → **Control en Vivo** (o conecta tu `@usuario_tiktok` en un live real) para disparar Kamehamehas, Meteoros de Madara, Escudo de Gojo, Nube Voladora y más en tiempo real.
