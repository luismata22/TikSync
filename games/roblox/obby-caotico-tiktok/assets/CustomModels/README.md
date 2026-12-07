# CustomModels (`ReplicatedStorage.CustomModels`)

Coloca aquí tus modelos 3D reales de Roblox en formato `.rbxm` o `.rbxmx` para que **Rojo** los sincronice automáticamente dentro de `ReplicatedStorage.CustomModels` sin borrar los modelos existentes (`$ignoreUnknownInstances: true`).

## Nombres Soportados Automáticamente

### Personajes (Rigs Articulados)
- `Goku.rbxm` (Kamehameha, Aura Super Saiyajin, Nube Voladora)
- `Naruto.rbxm` (Rasengan, Clones de Sombra, Esfera Kurama)
- `Gojo.rbxm` (Cúpula Infinito, Gravedad Alterada)
- `Madara.rbxm` (Lluvia de Meteoros Tengai Shinsei)
- `Deidara.rbxm` (Bombas de Arcilla / TNT)
- `Sasuke.rbxm` (Puente Susanoo)
- `Haku.rbxm` (Jutsu de Hielo)
- `Krillin.rbxm` (Semilla del Ermitaño)
- `Majin Buu.rbxm` o `MajinBuu.rbxm` (Rayo Gigante / Miniatura)

### Efectos / Props Opcionales
- `Meteorito.rbxm` (proyectil de lluvia de meteoros de Madara)
- `Kamekameha.rbxm` (efecto opcional de disparo de Goku)
- `Sayayin.rbxm` (aura opcional Super Saiyajin)
- `Gojo aura.rbxm` (efecto opcional de Infinito de Gojo)

## Seguridad al Clonar
Al invocar cualquier modelo desde `ReplicatedStorage.CustomModels`, `EffectsManager.luau` y `AnimeRigs.luau` sanitizan automáticamente cada clon:
- Eliminan cualquier `Script` o `LocalScript` heredado del Toolbox.
- Configuran `CanCollide = false` y `Massless = true` en todas sus piezas (`BasePart`).
- Anclan únicamente `PrimaryPart` / `HumanoidRootPart`, dejando libres las extremidades (`Motor6D`) para animar.
- Si un personaje aún no tiene `.rbxm`, el juego genera un rig de respaldo estilizado con proporciones R15, `SpecialMesh` y luces.
