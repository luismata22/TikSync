# Subway Runner TikTok — Juego Web 3D Interactivo (TikSync)

Endless Runner 3D en 3 carriles ferroviarios construido con **Vite + TypeScript + Three.js** e integrado en tiempo real con **TikTok Live** mediante `@tiksync/web-sdk`, optimizado para directos verticales (`9:16`) y pantallas horizontales (`16:9`).

## Características Principales
- **Escenario Ferroviario Infinito (`src/MapBuilder.ts`)**: 3 vías paralelas con balasto, durmientes, rieles metálicos, postes eléctricos, catenarias, muros de concreto con vegetación, arcos de túnel, trenes azules estáticos/móviles, vallas saltables, barreras altas agachables, bloques de parada, rampas y monedas doradas.
- **12 Acciones Interactivas Anime / Meme (`src/ActionHandlers.ts` y `src/EffectsManager.ts`)**:
  - **6 Sabotajes**: `SPAWN_TRAIN_BLUE`, `SPAWN_METEOR_MADARA` (`METEOR_SHOWER`), `SPAWN_DEIDARA_BOMB` (`SPAWN_TNT`), `SUMMON_HULK_SMASH`, `SPAWN_RHINO_CHARGE`, `TORNADO_WIND`.
  - **6 Ayudas**: `FLYING_NIMBUS` (`SUPER_SPEED`), `INFINITY_SHIELD`, `COIN_MAGNET`, `JETPACK_ROCKET`, `SPEED_BOOST`, `KURAMA_SAVE_HEAL`.
- **UI Moderna y Panel del Streamer (`src/ClientUI.ts`)**: HUD superior con distancia (`m / targetDistance`), contador `WINS`, velocidad, monedas y barra de efectos activos; columnas laterales semi-transparentes de regalos sincronizados desde TikSync; banners de alerta (`SABOTAJE` rojo / `AYUDA` verde); burbujas flotantes del chat en vivo; selector de 4 skins 3D (`Clásica`, `Futbolista`, `Anime SSJ`, `Cyber Neón`) y copia de URL para OBS.

## Comandos
```bash
npm run dev:subway-runner-tiktok
npm run typecheck --workspace=@tiksync/subway-runner-tiktok
npm run build --workspace=@tiksync/subway-runner-tiktok
```
