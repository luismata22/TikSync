# CustomModels (`ReplicatedStorage.CustomModels`)

Esta carpeta contiene los **21 modelos y efectos 3D reales** en formato `.rbxm` que **Rojo** sincroniza automáticamente hacia `ReplicatedStorage.CustomModels` sin borrar modelos existentes (`$ignoreUnknownInstances: true`), animados en tiempo real por `RigAnimator.luau`.

## Los 21 Modelos `.rbxm` Integrados

### 9 Villanos (8 Sabotajes)
- `Sukuna.rbxm` (`SUKUNA_SLASH` — Corte Desmantelar)
- `Golden Frieza.rbxm` (`FRIEZA_DEATH_BEAM` — Rayo Mortal)
- `Majin Buu.rbxm` (`MAJIN_EXPLOSION` — Onda Explosiva)
- `Madara.rbxm` (`MADARA_METEOR` — Tengai Shinsei)
- `Deidara.rbxm` (`DEIDARA_BOMBS` — Arcilla Explosiva)
- `Douma.rbxm` (`DOUMA_ICE_FLOOR` — Hielo Cristalino)
- `Akaza.rbxm` (`AKAZA_GRAVITY` — Aguja de Brújula)
- `Muzan.rbxm` y `Kokushibo.rbxm` (`DEMON_CURSE_SIZE` — Maldición Demoníaca)

### 6 Héroes (8 Ayudas + Exhibición en Lobby)
- `Goku.rbxm` (`GOKU_KAMEHAMEHA_BRIDGE`, `SUPER_SAIYAN_BOOST`, `NIMBUS_SKIP_CHECKPOINT` + Lobby)
- `Rengoku.rbxm` (`RENGOKU_FLAME_DASH` + Lobby)
- `Gojo.rbxm` (`GOJO_INFINITY_SHIELD` + Lobby)
- `Shinobu.rbxm` (`SHINOBU_HEAL_CHECKPOINT` + Lobby)
- `Naruto.rbxm` (`NARUTO_CLONE_RESCUE`, `NIMBUS_SKIP_CHECKPOINT` + Lobby)
- `Gyomei.rbxm` (`GYOMEI_STONE_GUARD` + Lobby)

### 6 Efectos `.rbxm` Acoplados
- `Kamekameha.rbxm` (Puente Kamehameha de Goku)
- `Meteorito.rbxm` (Lluvia de Meteoros de Madara)
- `Gojo aura.rbxm` (Infinito de Gojo)
- `Rengoku efecto.rbxm` (Respiración de la Llama de Rengoku)
- `Sayayin.rbxm` (Modo Super Saiyajin de Goku)
- `Sukuna aura.rbxm` (Corte Desmantelar de Sukuna)

## Normalización y Animación Universal (`RigAnimator.luau`)
- Normaliza la altura de cada personaje a ~5.6–6.5 studs respetando sus proporciones.
- Elimina scripts, `Animator`, `BodyMover` y `ForceField` heredados del Toolbox.
- Configura `CanCollide = false`, `Massless = true` y ancla **únicamente** `HumanoidRootPart`/`PrimaryPart` (soldando piezas sueltas si hace falta para que nada se desprenda).
- Anima `Motor6D.Transform` en tiempo real para rigs R15 y R6, o `PivotTo` + pulsos de escala para mallas soldadas sin `Motor6D`.
- Limpia todos los clones temporales con `Debris` al concluir cada evento para mantener 60 FPS estables.
