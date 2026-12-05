--!strict
--[[
	ActionHandlers.luau — Catálogo Completo de las 12 Acciones de "Obby Caótico TikTok"
	====================================================================================
	Cada acción se aplica EXCLUSIVAMENTE al `targetPlayer` resuelto desde `targetRobloxUsername`,
	permitiendo múltiples streamers simultáneos en el mismo servidor sin interferirse.

	6 SABOTAJES:
	  1. SPAWN_TNT           — Sellos/dinamita explosiva con cuenta regresiva y knockback
	  2. METEOR_SHOWER       — Lluvia de meteoritos estilo Madara
	  3. LOW_GRAVITY         — Altera gravedad individual (también soporta HIGH_GRAVITY)
	  4. GIANT_OR_TINY       — Escala temporal del personaje (gigante torpe o miniatura)
	  5. SLIPPERY_FLOOR      — Jutsu de Hielo (plataformas resbalosas bajo el jugador)
	  6. PUSH_BACK           — Goku (Kamehameha) o Naruto (Rasengan) con knockback / retroceso de checkpoint

	6 AYUDAS:
	  7. SPAWN_BRIDGE        — Puente de energía brillante (Susanoo)
	  8. SUPER_SPEED         — Aura Super Saiyajin / Chakra (WalkSpeed + JumpPower)
	  9. GIVE_SHIELD         — Cúpula protectora estilo Gojo
	 10. SKIP_STAGE          — Teletransporte al siguiente checkpoint sobre Nube Voladora
	 11. HEAL_AND_CHECKPOINT — Semilla del Ermitaño (100% vida + guarda posición actual)
	 12. SPAWN_PET_HELPER    — Esfera de chakra Kurama salvavidas de 1 uso
]]

local EffectsManager = require(script.Parent:WaitForChild("EffectsManager") :: ModuleScript)

export type StageController = {
	getPlayerStage: (player: Player) -> number,
	getTotalStages: () -> number,
	getCheckpointCFrame: (stageNumber: number) -> CFrame,
	setPlayerStage: (player: Player, newStage: number) -> (),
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

--[[
	Construye la tabla de handlers vinculada al controlador de etapas del servidor.
]]
function ActionHandlers.create(controller: StageController): { [string]: ActionHandlerFn }
	-- 1. SPAWN_TNT (Sabotaje)
	local function handleSpawnTNT(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		if EffectsManager.tryConsumeShield(targetPlayer, "Sellos Explosivos") then
			return
		end
		local amount = readNumber(params, "amount", 3)
		local power = readNumber(params, "power", 65)
		local fuseSeconds = readNumber(params, "fuseSeconds", 2.0)
		EffectsManager.spawnExplosiveSeals(targetPlayer, amount, power, fuseSeconds)
	end

	-- 2. METEOR_SHOWER (Sabotaje)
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

	-- 3. LOW_GRAVITY / HIGH_GRAVITY (Sabotaje)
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

	-- 4. GIANT_OR_TINY (Sabotaje)
	local function handleGiantOrTiny(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		if EffectsManager.tryConsumeShield(targetPlayer, "Cambio de Tamaño") then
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

	-- 5. SLIPPERY_FLOOR (Sabotaje)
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
		local rollbackStages = readNumber(
			params,
			"rollbackStages",
			if coinValue >= 500 then 1 else 0
		)

		local onHit: (() -> ())? = nil
		if rollbackStages >= 1 then
			onHit = function()
				local currentStage = controller.getPlayerStage(targetPlayer)
				if currentStage > 0 then
					local prevStage = math.max(0, currentStage - math.floor(rollbackStages))
					controller.setPlayerStage(targetPlayer, prevStage)
					local prevCF = controller.getCheckpointCFrame(prevStage)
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

	-- 7. SPAWN_BRIDGE (Ayuda — Puente Susanoo)
	local function handleSpawnBridge(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		local length = readNumber(params, "length", 36)
		local duration = readNumber(params, "duration", 14)
		EffectsManager.spawnSusanooBridge(targetPlayer, length, duration)
	end

	-- 8. SUPER_SPEED (Ayuda — Aura Super Saiyajin / Chakra)
	local function handleSuperSpeed(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		local walkSpeed = readNumber(params, "walkSpeed", 34)
		local jumpPower = readNumber(params, "jumpPower", 76)
		local duration = readNumber(params, "duration", 12)
		EffectsManager.applySuperSpeed(targetPlayer, walkSpeed, jumpPower, duration)
	end

	-- 9. GIVE_SHIELD (Ayuda — Cúpula Protectora de Gojo)
	local function handleGiveShield(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		local duration = readNumber(params, "duration", 20)
		local charges = readNumber(params, "charges", 2)
		EffectsManager.grantGojoShield(targetPlayer, duration, charges)
	end

	-- 10. SKIP_STAGE (Ayuda — Nube Voladora al siguiente checkpoint)
	local function handleSkipStage(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		local stagesToSkip = math.max(1, math.floor(readNumber(params, "stages", 1)))
		local currentStage = controller.getPlayerStage(targetPlayer)
		local maxStages = controller.getTotalStages()
		local nextStage = math.min(maxStages, currentStage + stagesToSkip)
		local destCF = controller.getCheckpointCFrame(nextStage)

		controller.setPlayerStage(targetPlayer, nextStage)
		EffectsManager.flyOnNimbusToCFrame(targetPlayer, destCF)
	end

	-- 11. HEAL_AND_CHECKPOINT (Ayuda — Semilla del Ermitaño)
	local function handleHealAndCheckpoint(_params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		local savedCF = EffectsManager.applySenzuHeal(targetPlayer)
		if savedCF then
			controller.saveCustomCheckpoint(targetPlayer, savedCF)
		end
	end

	-- 12. SPAWN_PET_HELPER (Ayuda — Esfera de Chakra Kurama salvavidas)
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
		-- 6 Sabotajes oficiales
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

		-- 6 Ayudas oficiales
		SPAWN_BRIDGE = handleSpawnBridge,
		SUPER_SPEED = handleSuperSpeed,
		GIVE_SHIELD = handleGiveShield,
		SKIP_STAGE = handleSkipStage,
		HEAL_AND_CHECKPOINT = handleHealAndCheckpoint,
		SPAWN_PET_HELPER = handleSpawnPetHelper,

		-- Alias retrocompatibles con nombres previos del seed de Fase A
		PUSH_PLAYER = handlePushBack,
		SPAWN_BOULDER = handleMeteorShower,
		SPEED_BOOST = handleSuperSpeed,
		SHIELD_INVINCIBLE = handleGiveShield,
		SAFE_PLATFORM = handleSpawnBridge,
	}
end

return ActionHandlers
