--!strict
--[[
	Main.server.luau — Orquestador del Servidor para "Obby Caótico TikTok"
	======================================================================
	- Inicializa los RemoteEvents, el generador procedural del mapa y la iluminación.
	- Administra leaderstats (Etapa, Victorias), Checkpoints, cronómetro y loop de victoria.
	- Conecta el SDK compartido `TikTokBridge.luau` con Polling por Lote (1.5s) y
	  Sincronización de Configuración (10s + bajo demanda vía StreamerControl).
	- Enruta cada evento exclusivamente al jugador `targetRobloxUsername` y actualiza
	  el marcador Sabotajes vs Ayudas + Banner animado en vivo.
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
	SPAWN_TNT = "Sellos Explosivos (TNT)",
	METEOR_SHOWER = "Meteoros de Madara",
	LOW_GRAVITY = "Gravedad Alterada",
	HIGH_GRAVITY = "Gravedad Pesada",
	GIANT_OR_TINY = "Gigante o Miniatura",
	SLIPPERY_FLOOR = "Jutsu de Hielo",
	PUSH_BACK = "Ataque Goku / Naruto",
	SPAWN_BRIDGE = "Puente Susanoo",
	SUPER_SPEED = "Aura Super Saiyajin",
	GIVE_SHIELD = "Escudo de Gojo",
	SKIP_STAGE = "Nube Voladora (+1 Etapa)",
	HEAL_AND_CHECKPOINT = "Semilla del Ermitaño",
	SPAWN_PET_HELPER = "Esfera Kurama Salvavidas",
}

type PlayerProgress = {
	stage: number,
	wins: number,
	customSaveCFrame: CFrame?,
	runStartedAt: number,
	sabotageCount: number,
	helpCount: number,
	stageStat: IntValue,
	winsStat: IntValue,
	celebrating: boolean,
}

local progressByPlayer: { [Player]: PlayerProgress } = {}

local function pushHudUpdate(player: Player, extra: { [string]: any }?): ()
	local prog = progressByPlayer[player]
	if not prog then
		return
	end
	local payload: { [string]: any } = {
		type = "HUD_UPDATE",
		stage = prog.stage,
		totalStages = MapBuilder.getStageCount(),
		wins = prog.wins,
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
	local destCF = prog.customSaveCFrame or MapBuilder.getCheckpointCFrame(prog.stage)
	hrp.CFrame = destCF
	hrp.AssemblyLinearVelocity = Vector3.zero
end

local function resetPlayerRun(player: Player, keepScores: boolean?): ()
	local prog = progressByPlayer[player]
	if not prog then
		return
	end
	prog.stage = 0
	prog.customSaveCFrame = nil
	prog.runStartedAt = os.clock()
	prog.celebrating = false
	prog.stageStat.Value = 0
	if not keepScores then
		prog.sabotageCount = 0
		prog.helpCount = 0
	end
	teleportPlayerToCheckpoint(player)
	pushHudUpdate(player)
end

-- 1. Construir mapa inicial (15 etapas por defecto)
local initialStages = if type(Config.DEFAULT_STAGES) == "number" then Config.DEFAULT_STAGES else 15
MapBuilder.build(initialStages)

local function rebuildTowerLive(requesterName: string, stageCount: number): ()
	local safeCount = math.clamp(math.floor(stageCount), 5, 60)
	local actual = MapBuilder.build(safeCount)

	for _, player in ipairs(Players:GetPlayers()) do
		resetPlayerRun(player, false)
		pcall(function()
			remotes.AlertEvent:FireClient(player, {
				type = "SYSTEM_ALERT",
				title = string.format("¡TORRE REGENERADA: %d ETAPAS!", actual),
				subtitle = requesterName .. " actualizó el recorrido del obby.",
				category = "INFO",
			})
		end)
	end
end

-- 2. Eventos de Lobby (Selector físico de etapas), Checkpoints y Meta Final
MapBuilder.onStageSelected(function(player: Player, requestedStages: number)
	rebuildTowerLive(player.Name, requestedStages)
end)

MapBuilder.onCheckpointTouched(function(player: Player, stageNumber: number, _cf: CFrame)
	local prog = progressByPlayer[player]
	if not prog then
		return
	end
	if stageNumber > prog.stage then
		prog.stage = stageNumber
		prog.customSaveCFrame = nil
		prog.stageStat.Value = stageNumber
		pushHudUpdate(player, { checkpointReached = stageNumber })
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

	pushHudUpdate(player, {
		victory = true,
		finishSeconds = finishSeconds,
	})

	pcall(function()
		remotes.AlertEvent:FireClient(player, {
			type = "VICTORY_BANNER",
			title = string.format("¡VICTORIA EN %ds!", finishSeconds),
			subtitle = string.format(
				"Completaste las %d etapas (%d sabotajes vs %d ayudas). Reiniciando en 5s...",
				MapBuilder.getStageCount(),
				prog.sabotageCount,
				prog.helpCount
			),
			category = "HELP",
		})
	end)

	-- Loop continuo para streams: tras celebrar 5s, reinicia la partida automáticamente
	task.delay(5, function()
		if player.Parent == Players then
			resetPlayerRun(player, false)
		end
	end)
end)

-- 3. Gestión de Jugadores, leaderstats y respawn rápido ante caídas al vacío
local function setupPlayer(player: Player): ()
	local leaderstats = Instance.new("Folder")
	leaderstats.Name = "leaderstats"
	leaderstats.Parent = player

	local stageStat = Instance.new("IntValue")
	stageStat.Name = "Etapa"
	stageStat.Value = 0
	stageStat.Parent = leaderstats

	local winsStat = Instance.new("IntValue")
	winsStat.Name = "Victorias"
	winsStat.Value = 0
	winsStat.Parent = leaderstats

	progressByPlayer[player] = {
		stage = 0,
		wins = 0,
		customSaveCFrame = nil,
		runStartedAt = os.clock(),
		sabotageCount = 0,
		helpCount = 0,
		stageStat = stageStat,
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
				local refCF = prog.customSaveCFrame or MapBuilder.getCheckpointCFrame(prog.stage)
				if hrp.Position.Y < refCF.Position.Y - 38 then
					teleportPlayerToCheckpoint(player)
				end
			end

			if shouldPushTimer then
				pushHudUpdate(player)
			end
		end
	end
end)

-- 4. Controlador de etapas inyectado a ActionHandlers
local stageController = {
	getPlayerStage = function(player: Player): number
		local prog = progressByPlayer[player]
		return if prog then prog.stage else 0
	end,
	getTotalStages = function(): number
		return MapBuilder.getStageCount()
	end,
	getCheckpointCFrame = function(stageNumber: number): CFrame
		return MapBuilder.getCheckpointCFrame(stageNumber)
	end,
	setPlayerStage = function(player: Player, newStage: number): ()
		local prog = progressByPlayer[player]
		if not prog then
			return
		end
		prog.stage = math.clamp(newStage, 0, MapBuilder.getStageCount())
		prog.customSaveCFrame = nil
		prog.stageStat.Value = prog.stage
		pushHudUpdate(player)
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
		local refCF = prog.customSaveCFrame or MapBuilder.getCheckpointCFrame(prog.stage)
		return refCF.Position.Y
	end,
	getPlayerFallbackCFrame = function(player: Player): CFrame
		local prog = progressByPlayer[player]
		if not prog then
			return MapBuilder.getLobbySpawnCFrame()
		end
		return prog.customSaveCFrame or MapBuilder.getCheckpointCFrame(prog.stage)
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

bridge:registerHandlers(ActionHandlers.create(stageController))

bridge:onAnyEvent(function(event, targetPlayer)
	if not targetPlayer then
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

-- 6. Controles en vivo desde la UI del Streamer
remotes.StreamerControl.OnServerEvent:Connect(function(player: Player, payload: any)
	if type(payload) ~= "table" then
		return
	end
	local action = payload.action
	if action == "SET_STAGES" and type(payload.stages) == "number" then
		rebuildTowerLive(player.Name, payload.stages)
	elseif action == "FORCE_SYNC" then
		local ok = bridge:syncConfigNow(player)
		pcall(function()
			remotes.AlertEvent:FireClient(player, {
				type = "SYSTEM_ALERT",
				title = if ok then "Sincronizado con TikSync Web" else "No se pudo sincronizar",
				subtitle = if ok
					then "Tus títulos de bandos y regalos activos fueron actualizados."
					else "Verifica que el backend esté encendido y tu robloxUsername coincida.",
				category = if ok then "HELP" else "SABOTAGE",
			})
		end)
	elseif action == "RESTART_RUN" then
		resetPlayerRun(player, false)
	end
end)

-- Arrancar puente solo si API_KEY ya fue configurada (aunque igual intenta y advierte con pcall)
if Config.API_KEY == "REEMPLAZAR_CON_API_KEY_DEL_PANEL_ADMIN" then
	warn(
		"[ObbyCaotico] Config.luau aún tiene la API_KEY de ejemplo. Copia Config.luau desde /admin -> Juegos y Acciones."
	)
end
bridge:start()
print("[ObbyCaotico] Servidor iniciado y listo para recibir eventos multi-streamer de TikSync.")
