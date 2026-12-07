# Obby Caótico TikTok (Roblox + Rojo — Fase B)

Juego completo, 100% procedural (mapa neutro, iluminación natural, rigs anime articulados con `Motor6D`, coreografías en 2 fases y GUI generados por código Luau) conectado al backend multi-streamer de **TikSync** mediante el SDK compartido [`../../../sdks/roblox-luau/TikTokBridge.luau`](../../../sdks/roblox-luau/TikTokBridge.luau).

## Características Principales
- **Mapa Procedural Neutro y Checkpoints Largos (`MapBuilder.luau`)**:
  - Paleta neutra agradable a la vista: gris pizarra (`#334155`), concreto/piedra suave (`#94A3B8`), madera cálida, blanco humo (`#F1F5F9`) y acentos moderados para peligro, checkpoints y meta, con iluminación natural equilibrada.
  - Lobby sin paneles físicos de configuración (toda la configuración vive en el **Panel de Streamer**) y galería de figuras anime articuladas (`Goku`, `Naruto`, `Gojo`, `Madara`, `Deidara`) con animación continua de levitación, respiración y props en órbita.
  - Sistema de **Checkpoints equidistantes** (sin concepto de Etapas): cada tramo entre checkpoints encadena 3 módulos de obstáculos variados (~150+ studs) y los checkpoints no muestran textos flotantes (`BillboardGui`); al tocarlos por primera vez cambian a verde suave con partículas, sonido y banner animado en pantalla (`CHECKPOINT X / Y`).
- **Sistema de Wins y Loop de Partida (`Main.server.luau`)**:
  - `leaderstats` registra `Wins` (sin `Etapa`) y el HUD superior muestra `WINS: X / Y` según la meta configurada.
  - Al llegar a la Meta Final suma `+1 Win`, dispara celebración visual/sonora (y banner especial **"¡META DE WINS COMPLETADA!"** al alcanzar la meta) y reinicia el recorrido al inicio reseteando los checkpoints de la vuelta.
- **Rigs Articulados y Coreografías Sincronizadas en 2 Fases (`AnimeRigs.luau` + `EffectsManager.luau` + `ActionHandlers.luau`)**:
  - Modelos articulados con `Motor6D` y props icónicos (Esferas del Dragón, Nube Voladora, Pájaro de Arcilla, Clones de Sombra, Espejos de Hielo, Costillas Susanoo, Orbes Limitless, Semilla del Ermitaño) para **todos** los personajes (`Goku`, `Naruto`, `Gojo`, `Madara`, `Deidara`, `Sasuke`, `Haku`, `Krillin`, `Majin Buu`), con soporte automático para modelos propios en `ReplicatedStorage.CustomModels`.
  - Cada acción ejecuta **Fase 1** (aparición + animación articulada del personaje con partículas, luz y sonido) sincronizada con **Fase 2** (impacto/bendición directa sobre el avatar del jugador: knockback con stagger breve, aura envolvente, cúpula adherida al torso, cambio de escala animado o vuelo en Nube Voladora) y limpieza garantizada con `Debris`.
- **Panel de Streamer y Columnas Overlay con Imágenes de Regalos (`ClientUI.client.luau`)**:
  - Panel de Streamer unificado con controles para **Cantidad de Checkpoints (`checkpointCount`)** y **Meta de Wins (`targetWins`)**, títulos locales, sincronización web, visibilidad del overlay y reinicio.
  - Columnas overlay sincronizadas con **imágenes de regalos (`ImageLabel`)** + efecto + costo: carga directa si el regalo trae `rbxassetid://` / `rbxthumb://` / `rbxasset://`, y mapeo automático a íconos/assets de Roblox con respaldo visual si viene una URL web `https://...` o vacía (nunca cuadros vacíos).

## Cómo Conectar con Roblox Studio usando Rojo

1. **Activar HTTP Requests**: En Roblox Studio → **Game Settings** → **Security** → activa **Allow HTTP Requests**.
2. **Pegar credenciales en `Config.luau`**:
   - Entra al Panel Admin (`http://localhost:5173/admin`) → **Juegos y Acciones** → **Obby Caótico TikTok** → **Config.luau** → **Copiar Snippet**.
   - Pega el contenido en `games/roblox/obby-caotico-tiktok/src/ServerScriptService/Config.luau`.
3. **Sincronizar con Rojo**:
   ```powershell
   rojo serve games/roblox/obby-caotico-tiktok/default.project.json
   ```
   En Roblox Studio, abre el plugin de Rojo y pulsa **Connect**.
4. **Vincular tu usuario de Roblox en la Web**:
   - Entra a `http://localhost:5173/dashboard` → **Mi Perfil** → escribe tu **nombre exacto de Roblox** y guarda.
5. **Modelos Personalizados Opcionales**:
   - Si deseas reemplazar algún rig procedural con un modelo propio en Roblox Studio, colócalo dentro de `ReplicatedStorage/CustomModels` con el nombre del personaje (`Goku`, `Naruto`, `Gojo`, `Madara`, `Deidara`, `Sasuke`, `Haku`, `Krillin`, `MajinBuu`); el juego aplicará automáticamente las mismas animaciones `Motor6D` y coreografías.
