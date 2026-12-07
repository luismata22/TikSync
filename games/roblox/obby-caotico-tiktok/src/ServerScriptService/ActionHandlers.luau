--!strict
--[[
	ActionHandlers.luau — Catálogo Completo de las 12 Acciones de "Obby Caótico TikTok"
	====================================================================================
	Cada acción se aplica EXCLUSIVAMENTE al `targetPlayer` resuelto desde `targetRobloxUsername`,
	disparando la coreografía sincronizada en 2 fases en `EffectsManager.luau`.

	6 SABOTAJES:
	  1. SPAWN_TNT           — Deidara sobre Pájaro de Arcilla + bombas explosivas
	  2. METEOR_SHOWER       — Madara invocando lluvia de meteoritos (Tengai Shinsei)
	  3. LOW_GRAVITY         — Gojo Infinito Azul / Rojo (también soporta HIGH_GRAVITY)
	  4. GIANT_OR_TINY       — Majin Buu rayo de transformación con escala suavizada
	  5. SLIPPERY_FLOOR      — Haku Espejos y Jutsu de Hielo
	  6. PUSH_BACK           — Goku (Kamehameha) o Naruto (Rasengan + Clones)

	6 AYUDAS:
	  7. SPAWN_BRIDGE        — Sasuke Puente de energía Susanoo
	  8. SUPER_SPEED         — Goku Aura Super Saiyajin (WalkSpeed + JumpPower)
	  9. GIVE_SHIELD         — Gojo Cúpula protectora Infinito
	 10. SKIP_STAGE          — Goku + Nube Voladora hacia el siguiente Checkpoint (o Meta)
	 11. HEAL_AND_CHECKPOINT — Krillin Semilla del Ermitaño (100% vida + guarda posición)
	 12. SPAWN_PET_HELPER    — Naruto invoca Esfera Kurama salvavidas de 1 uso
]]

local EffectsManager = require(script.Parent:WaitForChild("EffectsManager") :: ModuleScript)

export type CourseController = {
	getPlayerCheckpoint: (player: Player) -> number,
	getTotalCheckpoints: () -> number,
	getCheckpointCFrame: (checkpointIndex: number) -> CFrame,
	getFinishCFrame: () -> CFrame,
	setPlayerCheckpoint: (player: Player, newCheckpoint: number) -> (),
	saveCustomCheckpoint: (player: Player, cf: CFrame) -> (),
	getPlayerSafeY: (player: Player) -> number,
	getPlayerFallbackCFrame: (player: Player) -> CFrame,
}

export type ActionHandlerFn = (params: { [string]: any }, event: any, targetPlayer: Player?) -> ()

local function readNumber(params: { [string]: any }, key: string, fallback: number): number
	local raw = params[key]
	if type(raw) == "number" and raw == raw then
		return raw
	end
	if type(raw) == "string" then
		local parsed = tonumber(raw)
		if parsed then
			return parsed
		end
	end
	return fallback
end

local function readString(params: { [string]: any }, key: string, fallback: string): string
	local raw = params[key]
	if type(raw) == "string" and #raw > 0 then
		return raw
	end
	return fallback
end

local ActionHandlers = {}

function ActionHandlers.create(controller: CourseController): { [string]: ActionHandlerFn }
	-- 1. SPAWN_TNT (Sabotaje — Deidara)
	local function handleSpawnTNT(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		if EffectsManager.tryConsumeShield(targetPlayer, "Bombas de Deidara") then
			return
		end
		local amount = readNumber(params, "amount", 3)
		local power = readNumber(params, "power", 65)
		local fuseSeconds = readNumber(params, "fuseSeconds", 2.0)
		EffectsManager.spawnExplosiveSeals(targetPlayer, amount, power, fuseSeconds)
	end

	-- 2. METEOR_SHOWER (Sabotaje — Madara)
	local function handleMeteorShower(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		if EffectsManager.tryConsumeShield(targetPlayer, "Meteoros de Madara") then
			return
		end
		local duration = readNumber(params, "duration", 7)
		local meteorCount = readNumber(params, "meteorCount", 7)
		EffectsManager.spawnMadaraMeteorShower(targetPlayer, duration, meteorCount)
	end

	-- 3. LOW_GRAVITY / HIGH_GRAVITY (Sabotaje — Gojo Infinito Azul / Rojo)
	local function handleGravity(
		defaultMode: "low" | "high",
		params: { [string]: any },
		_event: any,
		targetPlayer: Player?
	): ()
		if not targetPlayer then
			return
		end
		local mode = string.lower(readString(params, "mode", defaultMode))
		local isHigh = mode == "high"
		local defaultScale = if isHigh then 1.85 else 0.35
		local gravityScale = readNumber(params, "gravityScale", defaultScale)
		local duration = readNumber(params, "duration", 10)

		if EffectsManager.tryConsumeShield(
			targetPlayer,
			if isHigh then "Gravedad Pesada" else "Gravedad Alterada"
		) then
			return
		end

		EffectsManager.applyIndividualGravity(targetPlayer, gravityScale, duration)
	end

	-- 4. GIANT_OR_TINY (Sabotaje — Majin Buu)
	local function handleGiantOrTiny(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		if EffectsManager.tryConsumeShield(targetPlayer, "Rayo Majin") then
			return
		end
		local mode = string.lower(readString(params, "mode", "random"))
		local scale = readNumber(params, "scale", 0)
		if scale <= 0 then
			if mode == "giant" then
				scale = 1.95
			elseif mode == "tiny" then
				scale = 0.52
			else
				scale = if math.random(1, 2) == 1 then 1.95 else 0.52
			end
		end
		local duration = readNumber(params, "duration", 12)
		EffectsManager.applyCharacterScale(targetPlayer, scale, duration)
	end

	-- 5. SLIPPERY_FLOOR (Sabotaje — Haku)
	local function handleSlipperyFloor(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		if EffectsManager.tryConsumeShield(targetPlayer, "Jutsu de Hielo") then
			return
		end
		local duration = readNumber(params, "duration", 10)
		EffectsManager.applySlipperyFloor(targetPlayer, duration)
	end

	-- 6. PUSH_BACK (Sabotaje — Goku Kamehameha o Naruto Rasengan)
	local function handlePushBack(params: { [string]: any }, event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		if EffectsManager.tryConsumeShield(targetPlayer, "Ataque Anime (Empujón)") then
			return
		end

		local characterChoice = string.lower(readString(params, "character", "random"))
		if characterChoice ~= "goku" and characterChoice ~= "naruto" then
			characterChoice = if math.random(1, 2) == 1 then "goku" else "naruto"
		end

		local force = readNumber(params, "force", 95)
		local coinValue = if type(event) == "table" and type(event.source) == "table"
			then tonumber(event.source.coinValue) or 0
			else 0
		local rollbackCheckpoints = readNumber(
			params,
			"rollbackStages",
			if coinValue >= 500 then 1 else 0
		)

		local onHit: (() -> ())? = nil
		if rollbackCheckpoints >= 1 then
			onHit = function()
				local currentCp = controller.getPlayerCheckpoint(targetPlayer)
				if currentCp > 0 then
					local prevCp = math.max(0, currentCp - math.floor(rollbackCheckpoints))
					controller.setPlayerCheckpoint(targetPlayer, prevCp)
					local prevCF = controller.getCheckpointCFrame(prevCp)
					local char = targetPlayer.Character
					local hrp = if char then char:FindFirstChild("HumanoidRootPart") else nil
					if hrp and hrp:IsA("BasePart") then
						hrp.CFrame = prevCF
						hrp.AssemblyLinearVelocity = Vector3.zero
					end
				end
			end
		end

		if characterChoice == "goku" then
			EffectsManager.spawnGokuKamehameha(targetPlayer, force, onHit)
		else
			EffectsManager.spawnNarutoRasengan(targetPlayer, force, onHit)
		end
	end

	-- 7. SPAWN_BRIDGE (Ayuda — Sasuke Puente Susanoo)
	local function handleSpawnBridge(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		local length = readNumber(params, "length", 38)
		local duration = readNumber(params, "duration", 14)
		EffectsManager.spawnSusanooBridge(targetPlayer, length, duration)
	end

	-- 8. SUPER_SPEED (Ayuda — Goku Aura Super Saiyajin)
	local function handleSuperSpeed(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		local walkSpeed = readNumber(params, "walkSpeed", 34)
		local jumpPower = readNumber(params, "jumpPower", 76)
		local duration = readNumber(params, "duration", 12)
		EffectsManager.applySuperSpeed(targetPlayer, walkSpeed, jumpPower, duration)
	end

	-- 9. GIVE_SHIELD (Ayuda — Gojo Cúpula Protectora Infinito)
	local function handleGiveShield(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		local duration = readNumber(params, "duration", 20)
		local charges = readNumber(params, "charges", 2)
		EffectsManager.grantGojoShield(targetPlayer, duration, charges)
	end

	-- 10. SKIP_STAGE (Ayuda — Goku + Nube Voladora al siguiente Checkpoint o Meta)
	local function handleSkipStage(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		local skips = math.max(1, math.floor(readNumber(params, "stages", 1)))
		local currentCp = controller.getPlayerCheckpoint(targetPlayer)
		local totalCheckpoints = controller.getTotalCheckpoints()
		local nextCp = currentCp + skips

		if nextCp > totalCheckpoints then
			local finishCF = controller.getFinishCFrame()
			EffectsManager.flyOnNimbusToCFrame(targetPlayer, finishCF)
		else
			local destCF = controller.getCheckpointCFrame(nextCp)
			controller.setPlayerCheckpoint(targetPlayer, nextCp)
			EffectsManager.flyOnNimbusToCFrame(targetPlayer, destCF)
		end
	end

	-- 11. HEAL_AND_CHECKPOINT (Ayuda — Krillin Semilla del Ermitaño)
	local function handleHealAndCheckpoint(_params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		local savedCF = EffectsManager.applySenzuHeal(targetPlayer)
		if savedCF then
			controller.saveCustomCheckpoint(targetPlayer, savedCF)
		end
	end

	-- 12. SPAWN_PET_HELPER (Ayuda — Naruto + Esfera Kurama salvavidas)
	local function handleSpawnPetHelper(_params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		EffectsManager.grantKuramaHelper(
			targetPlayer,
			function()
				return controller.getPlayerSafeY(targetPlayer)
			end,
			function()
				return controller.getPlayerFallbackCFrame(targetPlayer)
			end
		)
	end

	-- Registro oficial de las 12 acciones + HIGH_GRAVITY y alias retrocompatibles
	return {
		SPAWN_TNT = handleSpawnTNT,
		METEOR_SHOWER = handleMeteorShower,
		LOW_GRAVITY = function(params, event, targetPlayer)
			handleGravity("low", params, event, targetPlayer)
		end,
		HIGH_GRAVITY = function(params, event, targetPlayer)
			handleGravity("high", params, event, targetPlayer)
		end,
		GIANT_OR_TINY = handleGiantOrTiny,
		SLIPPERY_FLOOR = handleSlipperyFloor,
		PUSH_BACK = handlePushBack,

		SPAWN_BRIDGE = handleSpawnBridge,
		SUPER_SPEED = handleSuperSpeed,
		GIVE_SHIELD = handleGiveShield,
		SKIP_STAGE = handleSkipStage,
		HEAL_AND_CHECKPOINT = handleHealAndCheckpoint,
		SPAWN_PET_HELPER = handleSpawnPetHelper,

		-- Alias retrocompatibles
		PUSH_PLAYER = handlePushBack,
		SPAWN_BOULDER = handleMeteorShower,
		SPEED_BOOST = handleSuperSpeed,
		SHIELD_INVINCIBLE = handleGiveShield,
		SAFE_PLATFORM = handleSpawnBridge,
	}
end

return ActionHandlers
