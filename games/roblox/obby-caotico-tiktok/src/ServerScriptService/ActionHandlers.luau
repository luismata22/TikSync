--!strict
--[[
	ActionHandlers.luau — Catálogo Completo de las 16 Acciones de "Obby Caótico TikTok"
	====================================================================================
	Cada acción se aplica EXCLUSIVAMENTE al `targetPlayer` resuelto desde `targetRobloxUsername`,
	disparando las coreografías con modelos `.rbxm` animados en `RigAnimator.luau` y `EffectsManager.luau`.

	8 SABOTAJES (VILLANOS):
	  1. SUKUNA_SLASH            — Sukuna + Sukuna aura.rbxm (Corte Desmantelar con retroceso)
	  2. FRIEZA_DEATH_BEAM       — Golden Frieza (Rayo Mortal con knockback fuerte)
	  3. MAJIN_EXPLOSION         — Majin Buu (Onda Explosiva rosa que lanza por los aires)
	  4. MADARA_METEOR           — Madara + Meteorito.rbxm (Tengai Shinsei + temblor)
	  5. DEIDARA_BOMBS           — Deidara (Arcilla Explosiva con mecha y detonación)
	  6. DOUMA_ICE_FLOOR         — Douma (Hielo Cristalino resbaladizo temporal)
	  7. AKAZA_GRAVITY           — Akaza (Aguja de Brújula: gravedad lunar o pesada)
	  8. DEMON_CURSE_SIZE        — Muzan / Kokushibo (Gigante o Miniatura temporal)

	8 AYUDAS (HÉROES):
	  9. GOKU_KAMEHAMEHA_BRIDGE  — Goku + Kamekameha.rbxm (Puente sólido de energía azul)
	 10. SUPER_SAIYAN_BOOST      — Goku + Sayayin.rbxm (Súper velocidad y súper salto)
	 11. RENGOKU_FLAME_DASH      — Rengoku + Rengoku efecto.rbxm (Impulso veloz y resistencia)
	 12. GOJO_INFINITY_SHIELD    — Gojo + Gojo aura.rbxm (Inmunidad a próximos sabotajes)
	 13. SHINOBU_HEAL_CHECKPOINT — Shinobu (Curación 100% + guarda checkpoint actual)
	 14. NARUTO_CLONE_RESCUE     — Naruto (Acompañante salvavidas de 1 uso ante caídas)
	 15. GYOMEI_STONE_GUARD      — Gyomei (Inmunidad a empujes/retroceso y al hielo)
	 16. NIMBUS_SKIP_CHECKPOINT  — Goku / Naruto (Impulso celestial al siguiente checkpoint)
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
	local function buildRollbackCallback(
		targetPlayer: Player,
		params: { [string]: any },
		event: any
	): (() -> ())?
		local coinValue = if type(event) == "table" and type(event.source) == "table"
			then tonumber(event.source.coinValue) or 0
			else 0
		local rollbackCheckpoints = readNumber(
			params,
			"rollbackStages",
			if coinValue >= 500 then 1 else 0
		)
		if rollbackCheckpoints < 1 then
			return nil
		end
		return function()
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

	-- ========================================================================
	-- 8 SABOTAJES (VILLANOS)
	-- ========================================================================

	-- 1. SUKUNA_SLASH (Corte Desmantelar — Sukuna)
	local function handleSukunaSlash(params: { [string]: any }, event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		if EffectsManager.tryConsumeShield(targetPlayer, "Corte Desmantelar de Sukuna") then
			return
		end
		local force = readNumber(params, "force", 95)
		local onHit = buildRollbackCallback(targetPlayer, params, event)
		EffectsManager.spawnSukunaSlash(targetPlayer, force, onHit)
	end

	-- 2. FRIEZA_DEATH_BEAM (Rayo Mortal — Golden Frieza)
	local function handleFriezaDeathBeam(params: { [string]: any }, event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		if EffectsManager.tryConsumeShield(targetPlayer, "Rayo Mortal de Golden Frieza") then
			return
		end
		local force = readNumber(params, "force", 110)
		local onHit = buildRollbackCallback(targetPlayer, params, event)
		EffectsManager.spawnFriezaDeathBeam(targetPlayer, force, onHit)
	end

	-- 3. MAJIN_EXPLOSION (Onda Explosiva — Majin Buu)
	local function handleMajinExplosion(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		if EffectsManager.tryConsumeShield(targetPlayer, "Onda Explosiva de Majin Buu") then
			return
		end
		local force = readNumber(params, "force", 105)
		local liftForce = readNumber(params, "liftForce", 72)
		EffectsManager.spawnMajinExplosion(targetPlayer, force, liftForce)
	end

	-- 4. MADARA_METEOR (Tengai Shinsei — Madara)
	local function handleMadaraMeteor(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		if EffectsManager.tryConsumeShield(targetPlayer, "Tengai Shinsei de Madara") then
			return
		end
		local duration = readNumber(params, "duration", 7)
		local meteorCount = readNumber(params, "meteorCount", 7)
		EffectsManager.spawnMadaraMeteorShower(targetPlayer, duration, meteorCount)
	end

	-- 5. DEIDARA_BOMBS (Arcilla Explosiva — Deidara)
	local function handleDeidaraBombs(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		if EffectsManager.tryConsumeShield(targetPlayer, "Arcilla Explosiva de Deidara") then
			return
		end
		local amount = readNumber(params, "amount", 3)
		local power = readNumber(params, "power", 68)
		local fuseSeconds = readNumber(params, "fuseSeconds", 2.0)
		EffectsManager.spawnExplosiveSeals(targetPlayer, amount, power, fuseSeconds)
	end

	-- 6. DOUMA_ICE_FLOOR (Hielo Cristalino — Douma)
	local function handleDoumaIceFloor(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		if EffectsManager.tryConsumeShield(targetPlayer, "Hielo Cristalino de Douma") then
			return
		end
		local duration = readNumber(params, "duration", 10)
		EffectsManager.applySlipperyFloor(targetPlayer, duration)
	end

	-- 7. AKAZA_GRAVITY (Aguja de Brújula — Akaza)
	local function handleAkazaGravity(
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
			if isHigh then "Aguja de Brújula (Gravedad Pesada)" else "Aguja de Brújula (Gravedad Lunar)"
		) then
			return
		end

		EffectsManager.applyIndividualGravity(targetPlayer, gravityScale, duration)
	end

	-- 8. DEMON_CURSE_SIZE (Maldición Demoníaca — Muzan / Kokushibo)
	local function handleDemonCurseSize(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		if EffectsManager.tryConsumeShield(targetPlayer, "Maldición Demoníaca") then
			return
		end
		local mode = string.lower(readString(params, "mode", "random"))
		local character = readString(params, "character", "random")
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
		EffectsManager.applyDemonCurseSize(targetPlayer, scale, duration, character)
	end

	-- ========================================================================
	-- 8 AYUDAS (HÉROES)
	-- ========================================================================

	-- 9. GOKU_KAMEHAMEHA_BRIDGE (Puente Kamehameha — Goku)
	local function handleKamehamehaBridge(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		local length = readNumber(params, "length", 40)
		local duration = readNumber(params, "duration", 14)
		EffectsManager.spawnKamehamehaBridge(targetPlayer, length, duration)
	end

	-- 10. SUPER_SAIYAN_BOOST (Modo Super Saiyajin — Goku)
	local function handleSuperSaiyanBoost(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		local walkSpeed = readNumber(params, "walkSpeed", 34)
		local jumpPower = readNumber(params, "jumpPower", 76)
		local duration = readNumber(params, "duration", 12)
		EffectsManager.applySuperSpeed(targetPlayer, walkSpeed, jumpPower, duration)
	end

	-- 11. RENGOKU_FLAME_DASH (Respiración de la Llama — Rengoku)
	local function handleRengokuFlameDash(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		local walkSpeed = readNumber(params, "walkSpeed", 38)
		local dashForce = readNumber(params, "dashForce", 85)
		local duration = readNumber(params, "duration", 10)
		EffectsManager.applyRengokuFlameDash(targetPlayer, walkSpeed, dashForce, duration)
	end

	-- 12. GOJO_INFINITY_SHIELD (Infinito — Gojo)
	local function handleGojoInfinityShield(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		local duration = readNumber(params, "duration", 20)
		local charges = readNumber(params, "charges", 2)
		EffectsManager.grantGojoShield(targetPlayer, duration, charges)
	end

	-- 13. SHINOBU_HEAL_CHECKPOINT (Bendición Mariposa — Shinobu)
	local function handleShinobuHealCheckpoint(_params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		local savedCF = EffectsManager.applyShinobuHealCheckpoint(targetPlayer)
		if savedCF then
			controller.saveCustomCheckpoint(targetPlayer, savedCF)
		end
	end

	-- 14. NARUTO_CLONE_RESCUE (Rescate Ninja — Naruto)
	local function handleNarutoCloneRescue(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		local duration = readNumber(params, "duration", 120)
		EffectsManager.grantNarutoCloneRescue(
			targetPlayer,
			duration,
			function()
				return controller.getPlayerSafeY(targetPlayer)
			end,
			function()
				return controller.getPlayerFallbackCFrame(targetPlayer)
			end
		)
	end

	-- 15. GYOMEI_STONE_GUARD (Postura de Roca — Gyomei)
	local function handleGyomeiStoneGuard(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		local duration = readNumber(params, "duration", 14)
		EffectsManager.grantGyomeiStoneGuard(targetPlayer, duration)
	end

	-- 16. NIMBUS_SKIP_CHECKPOINT (Impulso Celestial — Goku / Naruto)
	local function handleNimbusSkipCheckpoint(params: { [string]: any }, _event: any, targetPlayer: Player?): ()
		if not targetPlayer then
			return
		end
		local skips = math.max(1, math.floor(readNumber(params, "stages", 1)))
		local heroChoice = readString(params, "character", "random")
		local currentCp = controller.getPlayerCheckpoint(targetPlayer)
		local totalCheckpoints = controller.getTotalCheckpoints()
		local nextCp = currentCp + skips

		if nextCp > totalCheckpoints then
			local finishCF = controller.getFinishCFrame()
			EffectsManager.flyOnNimbusToCFrame(targetPlayer, finishCF, heroChoice)
		else
			local destCF = controller.getCheckpointCFrame(nextCp)
			controller.setPlayerCheckpoint(targetPlayer, nextCp)
			EffectsManager.flyOnNimbusToCFrame(targetPlayer, destCF, heroChoice)
		end
	end

	-- Registro oficial de las 16 acciones + alias retrocompatibles para reglas previas
	return {
		-- 8 Sabotajes oficiales
		SUKUNA_SLASH = handleSukunaSlash,
		FRIEZA_DEATH_BEAM = handleFriezaDeathBeam,
		MAJIN_EXPLOSION = handleMajinExplosion,
		MADARA_METEOR = handleMadaraMeteor,
		DEIDARA_BOMBS = handleDeidaraBombs,
		DOUMA_ICE_FLOOR = handleDoumaIceFloor,
		AKAZA_GRAVITY = function(params, event, targetPlayer)
			handleAkazaGravity("low", params, event, targetPlayer)
		end,
		DEMON_CURSE_SIZE = handleDemonCurseSize,

		-- 8 Ayudas oficiales
		GOKU_KAMEHAMEHA_BRIDGE = handleKamehamehaBridge,
		SUPER_SAIYAN_BOOST = handleSuperSaiyanBoost,
		RENGOKU_FLAME_DASH = handleRengokuFlameDash,
		GOJO_INFINITY_SHIELD = handleGojoInfinityShield,
		SHINOBU_HEAL_CHECKPOINT = handleShinobuHealCheckpoint,
		NARUTO_CLONE_RESCUE = handleNarutoCloneRescue,
		GYOMEI_STONE_GUARD = handleGyomeiStoneGuard,
		NIMBUS_SKIP_CHECKPOINT = handleNimbusSkipCheckpoint,

		-- Alias retrocompatibles (para eventos en cola o configuraciones previas)
		SPAWN_TNT = handleDeidaraBombs,
		METEOR_SHOWER = handleMadaraMeteor,
		LOW_GRAVITY = function(params, event, targetPlayer)
			handleAkazaGravity("low", params, event, targetPlayer)
		end,
		HIGH_GRAVITY = function(params, event, targetPlayer)
			handleAkazaGravity("high", params, event, targetPlayer)
		end,
		GIANT_OR_TINY = handleDemonCurseSize,
		SLIPPERY_FLOOR = handleDoumaIceFloor,
		PUSH_BACK = handleSukunaSlash,
		PUSH_PLAYER = handleSukunaSlash,
		SPAWN_BOULDER = handleMadaraMeteor,
		SPAWN_BRIDGE = handleKamehamehaBridge,
		SUPER_SPEED = handleSuperSaiyanBoost,
		SPEED_BOOST = handleSuperSaiyanBoost,
		GIVE_SHIELD = handleGojoInfinityShield,
		SHIELD_INVINCIBLE = handleGojoInfinityShield,
		SKIP_STAGE = handleNimbusSkipCheckpoint,
		HEAL_AND_CHECKPOINT = handleShinobuHealCheckpoint,
		SPAWN_PET_HELPER = handleNarutoCloneRescue,
		SAFE_PLATFORM = handleKamehamehaBridge,
	}
end

return ActionHandlers
