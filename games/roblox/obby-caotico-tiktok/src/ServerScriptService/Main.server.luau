--!strict
--[[
	Main.server.luau — Orquestador del Servidor para "Obby Caótico TikTok"
	======================================================================
	- Inicializa los RemoteEvents, el generador procedural neutro del mapa y la iluminación.
	- Administra leaderstats (Wins), Checkpoints equidistantes, Meta de Wins, cronómetro
	  y reinicio automático del recorrido al completar cada Win.
	- Toda la configuración del recorrido (checkpointCount y targetWins) se recibe desde
	  el Panel de Streamer (StreamerControl), sin paneles físicos en el Lobby.
	- Conecta el SDK compartido `TikTokBridge.luau` con Polling por Lote (1.5s) y
	  Sincronización de Configuración (10s + bajo demanda).
]]

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local ServerScriptService = game:GetService("ServerScriptService")

local GameRemotes = require(
	ReplicatedStorage:WaitForChild("TikSyncShared"):WaitForChild("GameRemotes") :: ModuleScript
)
local TikTokBridge = require(
	ServerScriptService:WaitForChild("TikSyncSDK"):WaitForChild("TikTokBridge") :: ModuleScript
)

local Config = require(script.Parent:WaitForChild("Config") :: ModuleScript)
local MapBuilder = require(script.Parent:WaitForChild("MapBuilder") :: ModuleScript)
local EffectsManager = require(script.Parent:WaitForChild("EffectsManager") :: ModuleScript)
local ActionHandlers = require(script.Parent:WaitForChild("ActionHandlers") :: ModuleScript)

local remotes = GameRemotes.get()

local SABOTAGE_ACTIONS: { [string]: boolean } = {
	-- 8 Sabotajes oficiales
	SUKUNA_SLASH = true,
	FRIEZA_DEATH_BEAM = true,
	MAJIN_EXPLOSION = true,
	MADARA_METEOR = true,
	DEIDARA_BOMBS = true,
	DOUMA_ICE_FLOOR = true,
	AKAZA_GRAVITY = true,
	DEMON_CURSE_SIZE = true,
	-- Claves retrocompatibles
	SPAWN_TNT = true,
	METEOR_SHOWER = true,
	LOW_GRAVITY = true,
	HIGH_GRAVITY = true,
	GIANT_OR_TINY = true,
	SLIPPERY_FLOOR = true,
	PUSH_BACK = true,
	PUSH_PLAYER = true,
	SPAWN_BOULDER = true,
}

local ACTION_DISPLAY_NAMES: { [string]: string } = {
	-- 8 Sabotajes (Villanos)
	SUKUNA_SLASH = "Corte Desmantelar — Sukuna",
	FRIEZA_DEATH_BEAM = "Rayo Mortal — Golden Frieza",
	MAJIN_EXPLOSION = "Onda Explosiva — Majin Buu",
	MADARA_METEOR = "Tengai Shinsei — Madara",
	DEIDARA_BOMBS = "Arcilla Explosiva — Deidara",
	DOUMA_ICE_FLOOR = "Hielo Cristalino — Douma",
	AKAZA_GRAVITY = "Aguja de Brújula — Akaza",
	DEMON_CURSE_SIZE = "Maldición Demoníaca — Muzan / Kokushibo",
	-- 8 Ayudas (Héroes)
	GOKU_KAMEHAMEHA_BRIDGE = "Puente Kamehameha — Goku",
	SUPER_SAIYAN_BOOST = "Modo Super Saiyajin — Goku",
	RENGOKU_FLAME_DASH = "Respiración de la Llama — Rengoku",
	GOJO_INFINITY_SHIELD = "Infinito — Gojo",
	SHINOBU_HEAL_CHECKPOINT = "Bendición Mariposa — Shinobu",
	NARUTO_CLONE_RESCUE = "Rescate Ninja — Naruto",
	GYOMEI_STONE_GUARD = "Postura de Roca — Gyomei",
	NIMBUS_SKIP_CHECKPOINT = "Impulso Celestial — Goku / Naruto",
	-- Alias retrocompatibles
	SPAWN_TNT = "Arcilla Explosiva — Deidara",
	METEOR_SHOWER = "Tengai Shinsei — Madara",
	LOW_GRAVITY = "Aguja de Brújula — Akaza",
	HIGH_GRAVITY = "Aguja de Brújula (Pesada) — Akaza",
	GIANT_OR_TINY = "Maldición Demoníaca",
	SLIPPERY_FLOOR = "Hielo Cristalino — Douma",
	PUSH_BACK = "Corte Desmantelar — Sukuna",
	SPAWN_BRIDGE = "Puente Kamehameha — Goku",
	SUPER_SPEED = "Modo Super Saiyajin — Goku",
	GIVE_SHIELD = "Infinito — Gojo",
	SKIP_STAGE = "Impulso Celestial — Goku / Naruto",
	HEAL_AND_CHECKPOINT = "Bendición Mariposa — Shinobu",
	SPAWN_PET_HELPER = "Rescate Ninja — Naruto",
}

type PlayerProgress = {
	checkpoint: number,
	wins: number,
	customSaveCFrame: CFrame?,
	runStartedAt: number,
	sabotageCount: number,
	helpCount: number,
	winsStat: IntValue,
	celebrating: boolean,
}

local progressByPlayer: { [Player]: PlayerProgress } = {}
local lastVerifyByPlayer: { [Player]: number } = {}
local VERIFY_COOLDOWN_SECONDS = 4.0

local initialCheckpoints = if type((Config :: any).DEFAULT_CHECKPOINTS) == "number"
	then (Config :: any).DEFAULT_CHECKPOINTS
	else 5
local targetWins = math.clamp(
	math.floor(if type((Config :: any).DEFAULT_TARGET_WINS) == "number" then (Config :: any).DEFAULT_TARGET_WINS else 3),
	1,
	50
)

local function pushHudUpdate(player: Player, extra: { [string]: any }?): ()
	local prog = progressByPlayer[player]
	if not prog then
		return
	end
	local payload: { [string]: any } = {
		type = "HUD_UPDATE",
		checkpoint = prog.checkpoint,
		totalCheckpoints = MapBuilder.getCheckpointCount(),
		wins = prog.wins,
		targetWins = targetWins,
		elapsedSeconds = math.floor(os.clock() - prog.runStartedAt),
		sabotageCount = prog.sabotageCount,
		helpCount = prog.helpCount,
	}
	if extra then
		for k, v in pairs(extra) do
			payload[k] = v
		end
	end
	pcall(function()
		remotes.HudEvent:FireClient(player, payload)
	end)
end

local function teleportPlayerToCheckpoint(player: Player): ()
	local prog = progressByPlayer[player]
	local char = player.Character
	if not prog or not char then
		return
	end
	local hrp = char:FindFirstChild("HumanoidRootPart")
	if not hrp or not hrp:IsA("BasePart") then
		return
	end
	local destCF = prog.customSaveCFrame or MapBuilder.getCheckpointCFrame(prog.checkpoint)
	hrp.CFrame = destCF
	hrp.AssemblyLinearVelocity = Vector3.zero
end

local function resetPlayerRun(player: Player, keepScores: boolean?, resetWins: boolean?): ()
	local prog = progressByPlayer[player]
	if not prog then
		return
	end
	prog.checkpoint = 0
	prog.customSaveCFrame = nil
	prog.runStartedAt = os.clock()
	prog.celebrating = false
	if resetWins then
		prog.wins = 0
		prog.winsStat.Value = 0
	end
	if not keepScores then
		prog.sabotageCount = 0
		prog.helpCount = 0
	end
	teleportPlayerToCheckpoint(player)
	pushHudUpdate(player, { runReset = true })
end

-- 1. Construir mapa inicial (paleta neutra + checkpoints equidistantes)
MapBuilder.build(initialCheckpoints, targetWins)

local function applyCourseConfigLive(
	requesterName: string,
	newCheckpointCount: number?,
	newTargetWins: number?
): ()
	local currentCount = MapBuilder.getCheckpointCount()
	local desiredCheckpoints = if type(newCheckpointCount) == "number"
		then math.clamp(math.floor(newCheckpointCount), 1, 15)
		else currentCount
	local desiredTargetWins = if type(newTargetWins) == "number"
		then math.clamp(math.floor(newTargetWins), 1, 50)
		else targetWins

	local checkpointsChanged = desiredCheckpoints ~= currentCount
	targetWins = desiredTargetWins

	if checkpointsChanged then
		local actual = MapBuilder.build(desiredCheckpoints, targetWins)
		for _, player in ipairs(Players:GetPlayers()) do
			resetPlayerRun(player, true, false)
			pcall(function()
				remotes.AlertEvent:FireClient(player, {
					type = "SYSTEM_ALERT",
					title = string.format("RECORRIDO ACTUALIZADO (%d CHECKPOINTS)", actual),
					subtitle = string.format(
						"%s ajustó %d checkpoints y meta de %d Wins.",
						requesterName,
						actual,
						targetWins
					),
					category = "INFO",
				})
			end)
		end
	else
		MapBuilder.updateWelcomeSign(currentCount, targetWins)
		for _, player in ipairs(Players:GetPlayers()) do
			pushHudUpdate(player)
			pcall(function()
				remotes.AlertEvent:FireClient(player, {
					type = "SYSTEM_ALERT",
					title = string.format("META ACTUALIZADA: %d WINS", targetWins),
					subtitle = requesterName .. " actualizó la meta de Wins en el Panel de Streamer.",
					category = "INFO",
				})
			end)
		end
	end
end

-- 2. Eventos de Checkpoints y Meta Final (Sistema de Wins)
MapBuilder.onCheckpointTouched(function(player: Player, checkpointIndex: number, _cf: CFrame)
	local prog = progressByPlayer[player]
	if not prog or prog.celebrating then
		return
	end
	if checkpointIndex > prog.checkpoint then
		prog.checkpoint = checkpointIndex
		prog.customSaveCFrame = nil
		MapBuilder.triggerCheckpointFX(checkpointIndex)
		pushHudUpdate(player, { checkpointReached = checkpointIndex })
	end
end)

MapBuilder.onFinishTouched(function(player: Player)
	local prog = progressByPlayer[player]
	if not prog or prog.celebrating then
		return
	end

	prog.celebrating = true
	prog.wins += 1
	prog.winsStat.Value = prog.wins
	local finishSeconds = math.max(1, math.floor(os.clock() - prog.runStartedAt))
	local goalReached = prog.wins >= targetWins

	MapBuilder.triggerFinishFX()

	pushHudUpdate(player, {
		winEarned = true,
		goalCompleted = goalReached,
		finishSeconds = finishSeconds,
	})

	pcall(function()
		if goalReached then
			remotes.AlertEvent:FireClient(player, {
				type = "GOAL_COMPLETED_BANNER",
				title = "¡META DE WINS COMPLETADA!",
				subtitle = string.format(
					"WINS: %d / %d  •  Tiempo: %ds (%d sabotajes vs %d ayudas)",
					prog.wins,
					targetWins,
					finishSeconds,
					prog.sabotageCount,
					prog.helpCount
				),
				category = "GOAL",
			})
		else
			remotes.AlertEvent:FireClient(player, {
				type = "WIN_BANNER",
				title = string.format("¡WIN +1! (%d / %d)", prog.wins, targetWins),
				subtitle = string.format(
					"Recorrido completado en %ds • Volviendo al inicio para la siguiente Win...",
					finishSeconds
				),
				category = "HELP",
			})
		end
	end)

	-- Tras la celebración, devolver al inicio y resetear los checkpoints de la vuelta
	task.delay(3.8, function()
		if player.Parent == Players then
			resetPlayerRun(player, true, false)
		end
	end)
end)

-- 3. Gestión de Jugadores, leaderstats (solo Wins) y respawn rápido ante caídas
local function setupPlayer(player: Player): ()
	local leaderstats = Instance.new("Folder")
	leaderstats.Name = "leaderstats"
	leaderstats.Parent = player

	local winsStat = Instance.new("IntValue")
	winsStat.Name = "Wins"
	winsStat.Value = 0
	winsStat.Parent = leaderstats

	progressByPlayer[player] = {
		checkpoint = 0,
		wins = 0,
		customSaveCFrame = nil,
		runStartedAt = os.clock(),
		sabotageCount = 0,
		helpCount = 0,
		winsStat = winsStat,
		celebrating = false,
	}

	player.CharacterAdded:Connect(function()
		task.wait(0.15)
		teleportPlayerToCheckpoint(player)
		pushHudUpdate(player)
	end)

	if player.Character then
		task.defer(function()
			teleportPlayerToCheckpoint(player)
			pushHudUpdate(player)
		end)
	end
end

Players.PlayerAdded:Connect(setupPlayer)
for _, existingPlayer in ipairs(Players:GetPlayers()) do
	setupPlayer(existingPlayer)
end

Players.PlayerRemoving:Connect(function(player: Player)
	EffectsManager.cleanupPlayer(player)
	progressByPlayer[player] = nil
	lastVerifyByPlayer[player] = nil
end)

-- Vigilancia de caídas al vacío + actualización del cronómetro en HUD
local hudTickAccum = 0
RunService.Heartbeat:Connect(function(dt: number)
	hudTickAccum += dt
	local shouldPushTimer = hudTickAccum >= 1.0
	if shouldPushTimer then
		hudTickAccum = 0
	end

	for player, prog in pairs(progressByPlayer) do
		if player.Parent == Players then
			local char = player.Character
			local hrp = if char then char:FindFirstChild("HumanoidRootPart") else nil
			if hrp and hrp:IsA("BasePart") then
				local refCF = prog.customSaveCFrame or MapBuilder.getCheckpointCFrame(prog.checkpoint)
				if hrp.Position.Y < refCF.Position.Y - 42 then
					teleportPlayerToCheckpoint(player)
				end
			end

			if shouldPushTimer then
				pushHudUpdate(player)
			end
		end
	end
end)

-- 4. Controlador de checkpoints inyectado a ActionHandlers
local courseController = {
	getPlayerCheckpoint = function(player: Player): number
		local prog = progressByPlayer[player]
		return if prog then prog.checkpoint else 0
	end,
	getTotalCheckpoints = function(): number
		return MapBuilder.getCheckpointCount()
	end,
	getCheckpointCFrame = function(checkpointIndex: number): CFrame
		return MapBuilder.getCheckpointCFrame(checkpointIndex)
	end,
	getFinishCFrame = function(): CFrame
		return MapBuilder.getFinishCFrame()
	end,
	setPlayerCheckpoint = function(player: Player, newCheckpoint: number): ()
		local prog = progressByPlayer[player]
		if not prog then
			return
		end
		local clamped = math.clamp(newCheckpoint, 0, MapBuilder.getCheckpointCount())
		local improved = clamped > prog.checkpoint
		prog.checkpoint = clamped
		prog.customSaveCFrame = nil
		if improved and clamped > 0 then
			MapBuilder.triggerCheckpointFX(clamped)
			pushHudUpdate(player, { checkpointReached = clamped })
		else
			pushHudUpdate(player)
		end
	end,
	saveCustomCheckpoint = function(player: Player, cf: CFrame): ()
		local prog = progressByPlayer[player]
		if not prog then
			return
		end
		prog.customSaveCFrame = cf
	end,
	getPlayerSafeY = function(player: Player): number
		local prog = progressByPlayer[player]
		if not prog then
			return 0
		end
		local refCF = prog.customSaveCFrame or MapBuilder.getCheckpointCFrame(prog.checkpoint)
		return refCF.Position.Y
	end,
	getPlayerFallbackCFrame = function(player: Player): CFrame
		local prog = progressByPlayer[player]
		if not prog then
			return MapBuilder.getLobbySpawnCFrame()
		end
		return prog.customSaveCFrame or MapBuilder.getCheckpointCFrame(prog.checkpoint)
	end,
}

-- 5. Inicializar TikTokBridge compartido (Polling por lote 1.5s + Config sync 10s)
local bridge = TikTokBridge.new({
	BASE_URL = Config.BASE_URL,
	GAME_ID = Config.GAME_ID,
	API_KEY = Config.API_KEY,
	DELIVERY_MODE = Config.DELIVERY_MODE,
	POLL_INTERVAL_SECONDS = Config.POLL_INTERVAL_SECONDS or 1.5,
	CONFIG_SYNC_INTERVAL_SECONDS = Config.CONFIG_SYNC_INTERVAL_SECONDS or 10,
	POLL_BATCH_LIMIT = Config.POLL_BATCH_LIMIT or 30,
	SEND_ACK = Config.SEND_ACK,
	DEBUG = Config.DEBUG,
	CONFIG_REMOTE_EVENT = remotes.ConfigSyncEvent,
})

bridge:registerHandlers(ActionHandlers.create(courseController))

bridge:onConfigUpdated(function(player, cfg)
	local authorized = cfg.hasActiveSubscription == true and cfg.isAuthorized == true
	player:SetAttribute("TikSyncAuthorized", authorized)
	if authorized then
		pushHudUpdate(player)
	end
end)

bridge:onAnyEvent(function(event, targetPlayer)
	if not targetPlayer then
		return
	end
	if not bridge:isPlayerAuthorized(targetPlayer) then
		return
	end
	local prog = progressByPlayer[targetPlayer]
	local isSabotage = SABOTAGE_ACTIONS[event.actionKey] == true

	if prog then
		if isSabotage then
			prog.sabotageCount += 1
		else
			prog.helpCount += 1
		end
		pushHudUpdate(targetPlayer)
	end

	local tiktokUser = if event.source and type(event.source.tiktokUser) == "string"
		then event.source.tiktokUser
		else "espectador"
	local giftName = if event.source and type(event.source.giftName) == "string"
		then event.source.giftName
		else nil
	local repeatCount = if event.source and type(event.source.repeatCount) == "number"
		then event.source.repeatCount
		else 1
	local actionName = ACTION_DISPLAY_NAMES[event.actionKey] or event.actionKey

	local triggerText = if giftName
		then string.format(
			"@%s envió %s%s",
			tiktokUser,
			giftName,
			if repeatCount > 1 then (" x" .. tostring(repeatCount)) else ""
		)
		else string.format("@%s activó un evento", tiktokUser)

	pcall(function()
		remotes.AlertEvent:FireClient(targetPlayer, {
			type = "TIKTOK_ACTION",
			title = actionName,
			subtitle = triggerText,
			actionKey = event.actionKey,
			category = if isSabotage then "SABOTAGE" else "HELP",
			sabotageCount = if prog then prog.sabotageCount else 0,
			helpCount = if prog then prog.helpCount else 0,
		})
	end)
end)

-- 6. Verificación de Suscripción en tiempo real (Botón "Verificar Suscripción / Refrescar")
remotes.VerifySubscription.OnServerInvoke = function(player: Player)
	local now = os.clock()
	local lastAttempt = lastVerifyByPlayer[player]
	if lastAttempt and (now - lastAttempt) < VERIFY_COOLDOWN_SECONDS then
		local remaining = math.max(1, math.ceil(VERIFY_COOLDOWN_SECONDS - (now - lastAttempt)))
		local currentlyAuth = bridge:isPlayerAuthorized(player)
		return {
			ok = false,
			rateLimited = true,
			cooldownRemaining = remaining,
			hasActiveSubscription = currentlyAuth,
			isAuthorized = currentlyAuth,
			message = string.format("Espera %ds antes de volver a verificar.", remaining),
		}
	end

	lastVerifyByPlayer[player] = now

	local requestOk, hasActiveSub, backendMsg, cfg = bridge:verifyPlayerSubscription(player)
	if not requestOk then
		return {
			ok = false,
			hasActiveSubscription = false,
			isAuthorized = false,
			message = "No se pudo conectar con TikSync. Intenta de nuevo en unos segundos.",
		}
	end

	if hasActiveSub then
		pushHudUpdate(player)
		return {
			ok = true,
			hasActiveSubscription = true,
			isAuthorized = true,
			message = "Suscripción activa verificada. ¡Herramientas de streamer habilitadas!",
			config = cfg,
		}
	end

	return {
		ok = true,
		hasActiveSubscription = false,
		isAuthorized = false,
		message = "Aún no tienes una suscripción activa para este juego",
		backendMessage = backendMsg,
	}
end

-- 7. Controles en vivo desde el Panel de Streamer (estrictamente bloqueados sin suscripción activa)
remotes.StreamerControl.OnServerEvent:Connect(function(player: Player, payload: any)
	if type(payload) ~= "table" then
		return
	end
	local action = payload.action

	-- Permitir que el cliente recién cargado pida su estado inicial de suscripción sin consumir cooldown manual
	if action == "REQUEST_INITIAL_STATUS" then
		if not bridge:pushCachedConfigToPlayer(player) then
			task.spawn(function()
				if player.Parent == Players then
					bridge:syncConfigNow(player)
				end
			end)
		end
		return
	end

	-- Bloquear estrictamente cualquier herramienta/acción de streamer si no posee suscripción activa
	if not bridge:isPlayerAuthorized(player) then
		if not bridge:pushCachedConfigToPlayer(player) then
			pcall(function()
				remotes.ConfigSyncEvent:FireClient(player, {
					type = "CONFIG_SYNC",
					hasActiveSubscription = false,
					isAuthorized = false,
					message = "Sin suscripción activa para este juego. Activa un plan en apptiksync.com",
					config = {
						hasActiveSubscription = false,
						isAuthorized = false,
						sabotageColumnTitle = "SABOTAJES",
						helpColumnTitle = "AYUDAS",
						mappings = {},
						rules = {},
					},
					serverTime = "",
				})
			end)
		end
		return
	end

	if action == "SET_COURSE_CONFIG" then
		applyCourseConfigLive(player.Name, payload.checkpointCount, payload.targetWins)
	elseif action == "SET_CHECKPOINTS" and type(payload.checkpointCount) == "number" then
		applyCourseConfigLive(player.Name, payload.checkpointCount, nil)
	elseif action == "SET_TARGET_WINS" and type(payload.targetWins) == "number" then
		applyCourseConfigLive(player.Name, nil, payload.targetWins)
	elseif action == "FORCE_SYNC" then
		local ok = bridge:syncConfigNow(player)
		if ok and bridge:isPlayerAuthorized(player) then
			pushHudUpdate(player)
			pcall(function()
				remotes.AlertEvent:FireClient(player, {
					type = "SYSTEM_ALERT",
					title = "Sincronizado con TikSync Web",
					subtitle = "Tus columnas, imágenes de regalos y títulos fueron actualizados.",
					category = "HELP",
				})
			end)
		elseif not ok then
			pcall(function()
				remotes.AlertEvent:FireClient(player, {
					type = "SYSTEM_ALERT",
					title = "No se pudo sincronizar",
					subtitle = "Verifica que el backend esté encendido y tu robloxUsername coincida.",
					category = "SABOTAGE",
				})
			end)
		end
	elseif action == "RESTART_RUN" then
		resetPlayerRun(player, false, payload.resetWins == true)
	end
end)

if Config.API_KEY == "REEMPLAZAR_CON_API_KEY_DEL_PANEL_ADMIN" then
	warn(
		"[ObbyCaotico] Config.luau aún tiene la API_KEY de ejemplo. Copia Config.luau desde /admin -> Juegos y Acciones."
	)
end
bridge:start()
print("[ObbyCaotico] Servidor iniciado: Checkpoints equidistantes, sistema de Wins y rigs anime listos.")
