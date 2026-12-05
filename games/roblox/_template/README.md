# Juego Plantilla de Roblox (TikSync Template Game)

Proyecto base compatible con **Rojo** listo para sincronizar con **Roblox Studio** y probar de inmediato las interacciones en vivo desde el panel web de TikSync.

## Acciones Interactivas Incluidas (`ActionHandlers.luau`)
| `actionKey` | Efecto en Roblox | Parámetros principales |
|---|---|---|
| `SPAWN_TNT` | Lanza bloques de TNT con mecha y explosión | `amount`, `power`, `fuseSeconds` |
| `PUSH_PLAYER` | Impulso físico aleatorio a los jugadores | `force`, `upwardBoost` |
| `SPEED_BOOST` | Turbo temporal de velocidad + partículas cian | `walkSpeed`, `duration` |
| `CHANGE_GRAVITY` | Cambia temporalmente `workspace.Gravity` | `gravity`, `duration` |
| `ANNOUNCEMENT` | Alerta destacada en la UI de todos los clientes | `title`, `message`, `duration` |
| `RESET_STAGE` | Teletransporta a los jugadores al `SpawnLocation` | `notifyAll` |
| `SPAWN_PART` | Genera lluvia de bloques físicos de colores | `amount`, `duration` |
| `EXPLODE_PLAYER` | Explosión rápida cerca del jugador | `amount`, `power`, `fuseSeconds` |

## Cómo conectar con Roblox Studio usando Rojo

1. **Activar HTTP Requests en Roblox Studio**:
   - Abre tu lugar en Roblox Studio → **Game Settings** → **Security** → activa **Allow HTTP Requests** (`HttpEnabled = true`).
2. **Copiar credenciales desde el panel web**:
   - Levanta el backend (`npm run dev:server`) y la web (`npm run dev:web`).
   - Ve a **Panel Admin → Juegos y Acciones** → **Copiar Config.luau** y pega el contenido en `games/roblox/_template/src/ServerScriptService/Config.luau`.
3. **Sincronizar con Rojo**:
   ```powershell
   rojo serve games/roblox/_template/default.project.json
   ```
   En Roblox Studio, abre el plugin de Rojo y haz clic en **Connect**.
4. **Probar sin un live real**:
   - Presiona **Play (F5)** en Roblox Studio.
   - En el panel web (`http://localhost:5173`), ve a **Control en Vivo** y haz clic en cualquier botón del **Simulador y Pruebas Rápidas** (por ejemplo, *Rosa → Lanzar TNT* o *100 Likes → Turbo de Velocidad*).
   - Verás la alerta animada en pantalla y el efecto ejecutándose en el personaje, y el evento se marcará como `EXECUTED` en la auditoría del backend.
