--!strict
--[[
	TikTokBridge.luau — SDK Compartido Multi-Streamer de TikSync para Roblox Studio
	================================================================================
	Maneja la comunicación optimizada entre el backend SaaS de TikSync y cualquier juego de Roblox:
	  - Polling por Lote (POLLING): GET /api/roblox/poll?players=user1,user2,... cada 1.5s
	    (una única petición HTTP para todos los jugadores del servidor, respetando el límite
	    de 500 req/min de HttpService).
	  - Sincronización de Configuración: GET /api/roblox/config?players=user1,user2,... cada 10s
	    y bajo demanda (syncConfigNow), enviando automáticamente a cada cliente vía RemoteEvent
	    sus títulos personalizados (sabotageColumnTitle, helpColumnTitle) y sus regalos/reglas activas.
	  - Enrutamiento estricto por `targetRobloxUsername`: cada acción se despacha únicamente al
	    jugador objetivo (Player) para permitir múltiples streamers simultáneos sin interferirse.
	  - Modo OPEN_CLOUD opcional mediante MessagingService ("TikTokEvents").
	  - Protección total con pcall, backoff exponencial y confirmación opcional (/api/roblox/ack).
]]

local HttpService = game:GetService("HttpService")
local MessagingService = game:GetService("MessagingService")
local Players = game:GetService("Players")

export type DeliveryMode = "POLLING" | "OPEN_CLOUD"

export type BridgeConfig = {
	BASE_URL: string,
	GAME_ID: string,
	API_KEY: string,
	DELIVERY_MODE: DeliveryMode?,
	POLL_INTERVAL_SECONDS: number?,
	CONFIG_SYNC_INTERVAL_SECONDS: number?,
	POLL_BATCH_LIMIT: number?,
	SEND_ACK: boolean?,
	DEBUG: boolean?,
	CONFIG_REMOTE_EVENT: RemoteEvent?,
}

export type EventSource = {
	eventType: string,
	tiktokUser: string,
	tiktokDisplayName: string?,
	giftId: number?,
	giftName: string?,
	giftImageUrl: string?,
	repeatCount: number?,
	coinValue: number?,
	comment: string?,
	likeCount: number?,
	isSimulated: boolean?,
}

export type TikTokEvent = {
	eventId: string,
	gameId: string,
	userId: string?,
	targetRobloxUsername: string?,
	actionKey: string,
	params: { [string]: any },
	priority: number,
	source: EventSource,
	createdAt: string,
}

export type StreamerMappingItem = {
	id: string,
	eventType: string,
	tiktokGiftId: number?,
	tiktokGiftName: string?,
	giftName: string?,
	giftCoinValue: number?,
	giftImageUrl: string?,
	robloxAssetId: string?,
	threshold: number?,
	chatKeyword: string?,
	actionKey: string,
	actionDisplayName: string,
	actionType: string?,
	actionShortDetail: string?,
	category: string,
	params: { [string]: any },
}

export type StreamerConfig = {
	userId: string?,
	robloxUsername: string,
	tiktokUsername: string?,
	hasActiveSubscription: boolean,
	isAuthorized: boolean,
	message: string?,
	sabotageColumnTitle: string,
	helpColumnTitle: string,
	mappings: { StreamerMappingItem },
	rules: { StreamerMappingItem }?,
}

export type ActionHandler = (params: { [string]: any }, event: TikTokEvent, targetPlayer: Player?) -> ()
export type AnyEventListener = (event: TikTokEvent, targetPlayer: Player?) -> ()
export type ConfigUpdateListener = (player: Player, config: StreamerConfig) -> ()

local OPEN_CLOUD_TOPIC = "TikTokEvents"
local MIN_POLL_INTERVAL = 0.75
local DEFAULT_POLL_INTERVAL = 1.5
local MIN_CONFIG_SYNC_INTERVAL = 5.0
local DEFAULT_CONFIG_SYNC_INTERVAL = 10.0
local MAX_BACKOFF_SECONDS = 30
local DEFAULT_BATCH_LIMIT = 30
local DEFAULT_UNAUTHORIZED_MESSAGE = "Sin suscripción activa para este juego. Activa un plan en apptiksync.com"

local TikTokBridge = {}
TikTokBridge.__index = TikTokBridge

export type TikTokBridgeClient = typeof(setmetatable(
	{} :: {
		_config: BridgeConfig,
		_baseUrl: string,
		_deliveryMode: DeliveryMode,
		_pollInterval: number,
		_configSyncInterval: number,
		_batchLimit: number,
		_sendAck: boolean,
		_debug: boolean,
		_running: boolean,
		_consecutiveFailures: number,
		_handlers: { [string]: ActionHandler },
		_anyListeners: { AnyEventListener },
		_configListeners: { ConfigUpdateListener },
		_configRemoteEvent: RemoteEvent?,
		_cachedConfigs: { [string]: StreamerConfig },
		_authorizedPlayers: { [string]: boolean },
		_messagingConnection: RBXScriptConnection?,
		_playerAddedConnection: RBXScriptConnection?,
		_playerRemovingConnection: RBXScriptConnection?,
	},
	TikTokBridge
))

local function trimTrailingSlash(url: string): string
	return (string.gsub(url, "/+$", ""))
end

local function normalizeUsername(raw: string): string
	local noSpaces = string.gsub(raw, "%s+", "")
	return string.lower(noSpaces)
end

local function buildGameIdQuerySuffix(gameId: string?): string
	if type(gameId) ~= "string" or #gameId == 0 then
		return ""
	end
	local ok, encoded = pcall(function()
		return HttpService:UrlEncode(gameId)
	end)
	return "&gameId=" .. (if ok and type(encoded) == "string" then encoded else gameId)
end

local function buildUnauthorizedConfig(robloxUsername: string, message: string?): StreamerConfig
	local resolvedMsg = if type(message) == "string" and #message > 0
		then message
		else DEFAULT_UNAUTHORIZED_MESSAGE
	return {
		userId = nil,
		robloxUsername = robloxUsername,
		tiktokUsername = nil,
		hasActiveSubscription = false,
		isAuthorized = false,
		message = resolvedMsg,
		sabotageColumnTitle = "SABOTAJES",
		helpColumnTitle = "AYUDAS",
		mappings = {},
		rules = {},
	}
end

local function buildPlayersQueryString(playersList: { Player }): string
	local encoded: { string } = {}
	for _, player in ipairs(playersList) do
		local ok, part = pcall(function()
			return HttpService:UrlEncode(player.Name)
		end)
		table.insert(encoded, if ok and type(part) == "string" then part else player.Name)
	end
	return table.concat(encoded, ",")
end

--[[
	Crea una nueva instancia de TikTokBridge con la configuración desacoplada del juego.
]]
function TikTokBridge.new(config: BridgeConfig): TikTokBridgeClient
	assert(type(config) == "table", "[TikTokBridge] Config debe ser una tabla.")
	assert(type(config.BASE_URL) == "string" and #config.BASE_URL > 0, "[TikTokBridge] BASE_URL es obligatorio.")
	assert(type(config.API_KEY) == "string" and #config.API_KEY > 0, "[TikTokBridge] API_KEY es obligatorio.")

	local deliveryMode: DeliveryMode = if config.DELIVERY_MODE == "OPEN_CLOUD"
		then "OPEN_CLOUD"
		else "POLLING"

	local pollInterval = math.max(MIN_POLL_INTERVAL, config.POLL_INTERVAL_SECONDS or DEFAULT_POLL_INTERVAL)
	local configSyncInterval = math.max(
		MIN_CONFIG_SYNC_INTERVAL,
		config.CONFIG_SYNC_INTERVAL_SECONDS or DEFAULT_CONFIG_SYNC_INTERVAL
	)
	local batchLimit = math.clamp(math.floor(config.POLL_BATCH_LIMIT or DEFAULT_BATCH_LIMIT), 1, 100)

	local self = setmetatable({
		_config = config,
		_baseUrl = trimTrailingSlash(config.BASE_URL),
		_deliveryMode = deliveryMode,
		_pollInterval = pollInterval,
		_configSyncInterval = configSyncInterval,
		_batchLimit = batchLimit,
		_sendAck = if config.SEND_ACK == nil then true else config.SEND_ACK,
		_debug = if config.DEBUG == nil then true else config.DEBUG,
		_running = false,
		_consecutiveFailures = 0,
		_handlers = {} :: { [string]: ActionHandler },
		_anyListeners = {} :: { AnyEventListener },
		_configListeners = {} :: { ConfigUpdateListener },
		_configRemoteEvent = config.CONFIG_REMOTE_EVENT,
		_cachedConfigs = {} :: { [string]: StreamerConfig },
		_authorizedPlayers = {} :: { [string]: boolean },
		_messagingConnection = nil :: RBXScriptConnection?,
		_playerAddedConnection = nil :: RBXScriptConnection?,
		_playerRemovingConnection = nil :: RBXScriptConnection?,
	}, TikTokBridge)

	return self
end

function TikTokBridge._log(self: TikTokBridgeClient, message: string): ()
	if self._debug then
		print("[TikTokBridge] " .. message)
	end
end

function TikTokBridge._warn(_self: TikTokBridgeClient, message: string): ()
	warn("[TikTokBridge] " .. message)
end

--[[
	Asigna el RemoteEvent usado para enviar a cada jugador su configuración web sincronizada
	(títulos de bandos y lista de regalos/acciones activas).
]]
function TikTokBridge.setConfigRemoteEvent(self: TikTokBridgeClient, remoteEvent: RemoteEvent): ()
	self._configRemoteEvent = remoteEvent
end

--[[
	Registra un listener del lado del servidor que se ejecuta cada vez que llega la
	configuración actualizada de un streamer.
]]
function TikTokBridge.onConfigUpdated(self: TikTokBridgeClient, listener: ConfigUpdateListener): ()
	table.insert(self._configListeners, listener)
end

--[[
	Devuelve la última configuración sincronizada para un jugador (si existe en caché).
]]
function TikTokBridge.getPlayerConfig(self: TikTokBridgeClient, player: Player): StreamerConfig?
	return self._cachedConfigs[normalizeUsername(player.Name)]
end

--[[
	Indica si un jugador (o nombre de usuario) tiene confirmada una suscripción activa
	para este juego. Por defecto devuelve `false` hasta que el backend confirme acceso.
]]
function TikTokBridge.isPlayerAuthorized(self: TikTokBridgeClient, playerOrUsername: Player | string): boolean
	local rawName = if typeof(playerOrUsername) == "Instance"
		then (playerOrUsername :: Player).Name
		else tostring(playerOrUsername)
	if #rawName == 0 then
		return false
	end
	return self._authorizedPlayers[normalizeUsername(rawName)] == true
end

--[[
	Devuelve el estado actual de suscripción en caché para un jugador.
]]
function TikTokBridge.getPlayerSubscriptionStatus(
	self: TikTokBridgeClient,
	player: Player
): (boolean, string?, StreamerConfig?)
	local normName = normalizeUsername(player.Name)
	local cfg = self._cachedConfigs[normName]
	local authorized = self._authorizedPlayers[normName] == true
	local msg = if cfg then cfg.message else nil
	return authorized, msg, cfg
end

--[[
	Reenvía al cliente su configuración/estado ya almacenado en caché sin hacer una nueva petición HTTP.
	Devuelve `true` si había estado en caché y se envió; `false` si aún no se ha sincronizado.
]]
function TikTokBridge.pushCachedConfigToPlayer(self: TikTokBridgeClient, player: Player): boolean
	local cfg = self._cachedConfigs[normalizeUsername(player.Name)]
	if not cfg or not self._configRemoteEvent or player.Parent ~= Players then
		return false
	end
	local fireOk, fireErr = pcall(function()
		if self._configRemoteEvent then
			self._configRemoteEvent:FireClient(player, {
				type = "CONFIG_SYNC",
				hasActiveSubscription = cfg.hasActiveSubscription == true and cfg.isAuthorized == true,
				isAuthorized = cfg.isAuthorized == true and cfg.hasActiveSubscription == true,
				message = cfg.message,
				config = cfg,
				serverTime = "",
			})
		end
	end)
	if not fireOk then
		self:_warn("Error reenviando config en caché al cliente " .. player.Name .. ": " .. tostring(fireErr))
		return false
	end
	return true
end

--[[
	Consulta al backend de TikSync en tiempo real para verificar la suscripción de un jugador.
	Devuelve: (requestOk, hasActiveSubscription, message, config).
]]
function TikTokBridge.verifyPlayerSubscription(
	self: TikTokBridgeClient,
	player: Player
): (boolean, boolean, string?, StreamerConfig?)
	local ok = self:syncConfigNow(player)
	if not ok then
		local cachedAuth, cachedMsg, cachedCfg = self:getPlayerSubscriptionStatus(player)
		return false, cachedAuth, cachedMsg, cachedCfg
	end
	local authorized, msg, cfg = self:getPlayerSubscriptionStatus(player)
	return true, authorized, msg, cfg
end

--[[
	Resuelve el objeto `Player` conectado cuyo `Name` coincida (insensible a mayúsculas y espacios)
	con `targetRobloxUsername`.
]]
function TikTokBridge.resolveTargetPlayer(_self: TikTokBridgeClient, targetRobloxUsername: string?): Player?
	if type(targetRobloxUsername) ~= "string" or #targetRobloxUsername == 0 then
		return nil
	end
	local needle = normalizeUsername(targetRobloxUsername)
	for _, player in ipairs(Players:GetPlayers()) do
		if normalizeUsername(player.Name) == needle then
			return player
		end
	end
	return nil
end

--[[
	Registra un handler individual para una actionKey específica (ej: "SPAWN_TNT").
]]
function TikTokBridge.registerHandler(self: TikTokBridgeClient, actionKey: string, handler: ActionHandler): ()
	assert(type(actionKey) == "string" and #actionKey > 0, "[TikTokBridge] actionKey inválido.")
	assert(type(handler) == "function", "[TikTokBridge] handler debe ser una función.")
	self._handlers[actionKey] = handler
end

--[[
	Registra una tabla completa de handlers { [actionKey] = fn }.
]]
function TikTokBridge.registerHandlers(self: TikTokBridgeClient, handlersTable: { [string]: ActionHandler }): ()
	for actionKey, handler in pairs(handlersTable) do
		if type(actionKey) == "string" and type(handler) == "function" then
			self._handlers[actionKey] = handler
		end
	end
end

--[[
	Registra un listener global que se invoca cada vez que llega un evento válido
	(recibe el evento y el `targetPlayer` resuelto).
]]
function TikTokBridge.onAnyEvent(self: TikTokBridgeClient, listener: AnyEventListener): ()
	table.insert(self._anyListeners, listener)
end

function TikTokBridge.isRunning(self: TikTokBridgeClient): boolean
	return self._running
end

--[[
	Inicia el puente multi-streamer:
	  1. Polling por lote cada 1.5s (o MessagingService si DELIVERY_MODE == "OPEN_CLOUD").
	  2. Sincronización de configuración por lote cada 10s + al entrar nuevos jugadores.
]]
function TikTokBridge.start(self: TikTokBridgeClient): ()
	if self._running then
		self:_warn("El puente ya se encuentra en ejecución.")
		return
	end

	self._running = true
	self._consecutiveFailures = 0

	-- Sincronizar configuración automáticamente al entrar un jugador nuevo (inicia NO autorizado por defecto)
	self._playerAddedConnection = Players.PlayerAdded:Connect(function(player: Player)
		self._authorizedPlayers[normalizeUsername(player.Name)] = false
		task.defer(function()
			if self._running and player.Parent == Players then
				self:syncConfigNow(player)
			end
		end)
	end)

	self._playerRemovingConnection = Players.PlayerRemoving:Connect(function(player: Player)
		local normName = normalizeUsername(player.Name)
		self._cachedConfigs[normName] = nil
		self._authorizedPlayers[normName] = nil
	end)

	-- Bucle de sincronización de configuración (cada 10s por defecto)
	task.spawn(function()
		self:_configSyncLoop()
	end)

	if self._deliveryMode == "OPEN_CLOUD" then
		self:_log("Iniciando en modo OPEN_CLOUD (MessagingService: " .. OPEN_CLOUD_TOPIC .. ")...")
		self:_startOpenCloudListener()
	else
		self:_log(
			string.format(
				"Iniciando Polling por Lote hacia %s cada %.2fs (config cada %.1fs, lote máx: %d)...",
				self._baseUrl,
				self._pollInterval,
				self._configSyncInterval,
				self._batchLimit
			)
		)
		task.spawn(function()
			self:_pollingLoop()
		end)
	end
end

--[[
	Detiene el polling, la sincronización de configuración y las suscripciones de forma segura.
]]
function TikTokBridge.stop(self: TikTokBridgeClient): ()
	if not self._running then
		return
	end

	self._running = false

	if self._playerAddedConnection then
		self._playerAddedConnection:Disconnect()
		self._playerAddedConnection = nil
	end

	if self._playerRemovingConnection then
		self._playerRemovingConnection:Disconnect()
		self._playerRemovingConnection = nil
	end

	if self._messagingConnection then
		local ok, err = pcall(function()
			if self._messagingConnection then
				self._messagingConnection:Disconnect()
			end
		end)
		if not ok then
			self:_warn("Error al desconectar MessagingService: " .. tostring(err))
		end
		self._messagingConnection = nil
	end

	self:_log("Puente detenido correctamente.")
end

--[[
	Fuerza la sincronización inmediata de configuración (`GET /api/roblox/config?players=...`).
	Si se pasa `specificPlayer`, consulta solo ese jugador; de lo contrario consulta todos los conectados.
]]
function TikTokBridge.syncConfigNow(self: TikTokBridgeClient, specificPlayer: Player?): boolean
	local targetPlayers: { Player } = if specificPlayer
		then { specificPlayer }
		else Players:GetPlayers()

	if #targetPlayers == 0 then
		return true
	end

	local playersParam = buildPlayersQueryString(targetPlayers)
	local url = string.format(
		"%s/api/roblox/config?players=%s%s",
		self._baseUrl,
		playersParam,
		buildGameIdQuerySuffix(self._config.GAME_ID)
	)

	local requestOk, responseOrErr = pcall(function()
		return HttpService:RequestAsync({
			Url = url,
			Method = "GET",
			Headers = {
				["x-game-api-key"] = self._config.API_KEY,
				["Accept"] = "application/json",
			},
		})
	end)

	if not requestOk then
		self:_warn("Error al sincronizar configuración con la web: " .. tostring(responseOrErr))
		return false
	end

	local response = responseOrErr :: {
		Success: boolean,
		StatusCode: number,
		StatusMessage: string,
		Body: string,
	}

	if not response.Success then
		self:_warn(
			string.format(
				"Config sync respondió HTTP %d (%s)",
				response.StatusCode,
				response.StatusMessage
			)
		)
		return false
	end

	local decodeOk, decoded = pcall(function()
		return HttpService:JSONDecode(response.Body)
	end)

	if not decodeOk or type(decoded) ~= "table" then
		self:_warn("No se pudo decodificar JSON de /api/roblox/config.")
		return false
	end

	local payload = decoded :: {
		serverTime: string?,
		streamers: { [string]: StreamerConfig }?,
		hasActiveSubscription: boolean?,
		isAuthorized: boolean?,
		message: string?,
	}

	local streamersMap = if type(payload.streamers) == "table" then payload.streamers else {}

	-- Indexar respuesta en minúsculas sin espacios para empatar de forma estricta e insensible
	local byLower: { [string]: StreamerConfig } = {}
	for keyName, streamerCfg in pairs(streamersMap) do
		if type(streamerCfg) == "table" then
			byLower[normalizeUsername(keyName)] = streamerCfg
			if type(streamerCfg.robloxUsername) == "string" and #streamerCfg.robloxUsername > 0 then
				byLower[normalizeUsername(streamerCfg.robloxUsername)] = streamerCfg
			end
		end
	end

	for _, player in ipairs(targetPlayers) do
		if player.Parent == Players then
			local normName = normalizeUsername(player.Name)
			local rawCfg = byLower[normName]
			local isAuthorized = rawCfg ~= nil
				and rawCfg.hasActiveSubscription == true
				and rawCfg.isAuthorized ~= false

			local effectiveCfg: StreamerConfig
			if isAuthorized and rawCfg then
				local resolvedMappings = if type(rawCfg.mappings) == "table"
					then rawCfg.mappings
					elseif type(rawCfg.rules) == "table" then rawCfg.rules
					else {}
				effectiveCfg = {
					userId = rawCfg.userId,
					robloxUsername = if type(rawCfg.robloxUsername) == "string" and #rawCfg.robloxUsername > 0
						then rawCfg.robloxUsername
						else player.Name,
					tiktokUsername = rawCfg.tiktokUsername,
					hasActiveSubscription = true,
					isAuthorized = true,
					message = rawCfg.message,
					sabotageColumnTitle = if type(rawCfg.sabotageColumnTitle) == "string"
							and #rawCfg.sabotageColumnTitle > 0
						then rawCfg.sabotageColumnTitle
						else "SABOTAJES",
					helpColumnTitle = if type(rawCfg.helpColumnTitle) == "string" and #rawCfg.helpColumnTitle > 0
						then rawCfg.helpColumnTitle
						else "AYUDAS",
					mappings = resolvedMappings,
					rules = resolvedMappings,
				}
				self._authorizedPlayers[normName] = true
			else
				local denyMsg = if rawCfg and type(rawCfg.message) == "string" and #rawCfg.message > 0
					then rawCfg.message
					elseif type(payload.message) == "string" and #payload.message > 0 then payload.message
					else DEFAULT_UNAUTHORIZED_MESSAGE
				effectiveCfg = buildUnauthorizedConfig(player.Name, denyMsg)
				self._authorizedPlayers[normName] = false
			end

			self._cachedConfigs[normName] = effectiveCfg

			-- Enviar siempre el estado real (autorizado o sin suscripción) al cliente vía RemoteEvent
			if self._configRemoteEvent then
				local fireOk, fireErr = pcall(function()
					if self._configRemoteEvent then
						self._configRemoteEvent:FireClient(player, {
							type = "CONFIG_SYNC",
							hasActiveSubscription = effectiveCfg.hasActiveSubscription,
							isAuthorized = effectiveCfg.isAuthorized,
							message = effectiveCfg.message,
							config = effectiveCfg,
							serverTime = payload.serverTime or "",
						})
					end
				end)
				if not fireOk then
					self:_warn("Error enviando config al cliente " .. player.Name .. ": " .. tostring(fireErr))
				end
			end

			-- Notificar listeners de servidor
			for _, listener in ipairs(self._configListeners) do
				local ok, err = pcall(listener, player, effectiveCfg)
				if not ok then
					self:_warn("Error en listener onConfigUpdated: " .. tostring(err))
				end
			end
		end
	end

	return true
end

function TikTokBridge._computeWaitSeconds(self: TikTokBridgeClient): number
	if self._consecutiveFailures <= 0 then
		return self._pollInterval
	end
	local backoff = self._pollInterval * math.pow(2, math.min(self._consecutiveFailures, 5))
	return math.min(backoff, MAX_BACKOFF_SECONDS)
end

function TikTokBridge._configSyncLoop(self: TikTokBridgeClient): ()
	-- Pequeña espera inicial para que los clientes carguen sus LocalScripts
	task.wait(1.5)
	while self._running do
		if #Players:GetPlayers() > 0 then
			self:syncConfigNow(nil)
		end
		if not self._running then
			break
		end
		task.wait(self._configSyncInterval)
	end
end

function TikTokBridge._pollingLoop(self: TikTokBridgeClient): ()
	while self._running do
		self:_pollOnce()
		if not self._running then
			break
		end
		task.wait(self:_computeWaitSeconds())
	end
end

function TikTokBridge._pollOnce(self: TikTokBridgeClient): ()
	local currentPlayers = Players:GetPlayers()
	if #currentPlayers == 0 then
		return
	end

	-- Consultar eventos ÚNICAMENTE para jugadores con suscripción activa verificada
	local authorizedPlayers: { Player } = {}
	for _, player in ipairs(currentPlayers) do
		if self:isPlayerAuthorized(player) then
			table.insert(authorizedPlayers, player)
		end
	end

	if #authorizedPlayers == 0 then
		return
	end

	local playersParam = buildPlayersQueryString(authorizedPlayers)
	local url = string.format(
		"%s/api/roblox/poll?players=%s&limit=%d%s",
		self._baseUrl,
		playersParam,
		self._batchLimit,
		buildGameIdQuerySuffix(self._config.GAME_ID)
	)

	local requestOk, responseOrErr = pcall(function()
		return HttpService:RequestAsync({
			Url = url,
			Method = "GET",
			Headers = {
				["x-game-api-key"] = self._config.API_KEY,
				["Accept"] = "application/json",
			},
		})
	end)

	if not requestOk then
		self._consecutiveFailures += 1
		local errStr = tostring(responseOrErr)
		if string.find(errStr, "Http requests are not enabled", 1, true) then
			self:_warn(
				"HttpService está desactivado. Activa 'Allow HTTP Requests' en Game Settings > Security de Roblox Studio."
			)
		else
			self:_warn(
				string.format(
					"Fallo de red en polling (intento #%d): %s",
					self._consecutiveFailures,
					errStr
				)
			)
		end
		return
	end

	local response = responseOrErr :: {
		Success: boolean,
		StatusCode: number,
		StatusMessage: string,
		Body: string,
	}

	if not response.Success then
		self._consecutiveFailures += 1
		self:_warn(
			string.format(
				"El servidor respondió HTTP %d (%s): %s",
				response.StatusCode,
				response.StatusMessage,
				string.sub(response.Body or "", 1, 200)
			)
		)
		return
	end

	if self._consecutiveFailures > 0 then
		self:_log("Conexión restablecida con el backend de TikSync.")
	end
	self._consecutiveFailures = 0

	local decodeOk, decoded = pcall(function()
		return HttpService:JSONDecode(response.Body)
	end)

	if not decodeOk or type(decoded) ~= "table" then
		self:_warn("No se pudo decodificar la respuesta JSON del polling.")
		return
	end

	local events = (decoded :: { events: { TikTokEvent }? }).events
	if type(events) ~= "table" or #events == 0 then
		return
	end

	for _, event in ipairs(events) do
		if not self._running then
			break
		end
		self:_dispatchEvent(event)
	end
end

function TikTokBridge._startOpenCloudListener(self: TikTokBridgeClient): ()
	task.spawn(function()
		while self._running and self._messagingConnection == nil do
			local ok, result = pcall(function()
				return MessagingService:SubscribeAsync(OPEN_CLOUD_TOPIC, function(message)
					if not self._running then
						return
					end
					local decodeOk, decoded = pcall(function()
						return HttpService:JSONDecode(message.Data)
					end)
					if not decodeOk or type(decoded) ~= "table" then
						self:_warn("Mensaje Open Cloud inválido recibido en " .. OPEN_CLOUD_TOPIC)
						return
					end
					local event = decoded :: TikTokEvent
					if self._config.GAME_ID ~= "" and event.gameId ~= self._config.GAME_ID then
						return
					end
					-- En modo Open Cloud, ignorar eventos cuyo targetRobloxUsername no esté en este servidor
					if type(event.targetRobloxUsername) == "string" and #event.targetRobloxUsername > 0 then
						if not self:resolveTargetPlayer(event.targetRobloxUsername) then
							return
						end
					end
					self:_dispatchEvent(event)
				end)
			end)

			if ok then
				self._messagingConnection = result :: RBXScriptConnection
				self._consecutiveFailures = 0
				self:_log("Suscrito correctamente a MessagingService (" .. OPEN_CLOUD_TOPIC .. ").")
				break
			else
				self._consecutiveFailures += 1
				self:_warn(
					string.format(
						"Error al suscribir MessagingService (intento #%d): %s",
						self._consecutiveFailures,
						tostring(result)
					)
				)
				task.wait(self:_computeWaitSeconds())
			end
		end
	end)
end

function TikTokBridge._dispatchEvent(self: TikTokBridgeClient, event: TikTokEvent): ()
	if type(event) ~= "table" or type(event.actionKey) ~= "string" then
		self:_warn("Evento mal formado recibido; se omite.")
		return
	end

	-- Resolver el jugador objetivo de forma estricta (sin interferir con otros streamers)
	local hasExplicitTarget = type(event.targetRobloxUsername) == "string" and #event.targetRobloxUsername > 0
	local targetPlayer: Player? = if hasExplicitTarget
		then self:resolveTargetPlayer(event.targetRobloxUsername)
		else nil

	if hasExplicitTarget and not targetPlayer then
		local missingPlayerMsg = "Jugador objetivo no conectado en este servidor: "
			.. tostring(event.targetRobloxUsername)
		self:_warn(missingPlayerMsg)
		self:_sendAckAsync(event.eventId, "FAILED", missingPlayerMsg)
		return
	end

	-- Bloqueo estricto en el servidor de Roblox: impedir cualquier evento si el jugador no tiene suscripción activa
	if targetPlayer then
		if not self:isPlayerAuthorized(targetPlayer) then
			local blockedMsg = "Evento bloqueado: "
				.. targetPlayer.Name
				.. " no tiene una suscripción activa para este juego."
			self:_warn(blockedMsg)
			self:_sendAckAsync(event.eventId, "FAILED", blockedMsg)
			return
		end
	else
		local hasAnyAuthorized = false
		for _, player in ipairs(Players:GetPlayers()) do
			if self:isPlayerAuthorized(player) then
				hasAnyAuthorized = true
				break
			end
		end
		if not hasAnyAuthorized then
			local blockedMsg = "Evento bloqueado: no hay jugadores con suscripción activa en este servidor."
			self:_warn(blockedMsg)
			self:_sendAckAsync(event.eventId, "FAILED", blockedMsg)
			return
		end
	end

	-- Notificar listeners globales indicando el jugador objetivo
	for _, listener in ipairs(self._anyListeners) do
		local listenerOk, listenerErr = pcall(listener, event, targetPlayer)
		if not listenerOk then
			self:_warn("Error en listener onAnyEvent: " .. tostring(listenerErr))
		end
	end

	local handler = self._handlers[event.actionKey]
	if not handler then
		local missingMsg = "No hay handler registrado para actionKey: " .. event.actionKey
		self:_warn(missingMsg)
		self:_sendAckAsync(event.eventId, "FAILED", missingMsg)
		return
	end

	local params = if type(event.params) == "table" then event.params else {}
	local execOk, execErr = pcall(handler, params, event, targetPlayer)

	if execOk then
		self:_log(
			string.format(
				"Acción '%s' ejecutada para %s (TikTok @%s, evento %s).",
				event.actionKey,
				if targetPlayer then targetPlayer.Name else "todos",
				event.source and event.source.tiktokUser or "desconocido",
				event.eventId
			)
		)
		self:_sendAckAsync(event.eventId, "EXECUTED", nil)
	else
		local errMessage = tostring(execErr)
		self:_warn(string.format("Error al ejecutar acción '%s': %s", event.actionKey, errMessage))
		self:_sendAckAsync(event.eventId, "FAILED", errMessage)
	end
end

function TikTokBridge._sendAckAsync(
	self: TikTokBridgeClient,
	eventId: string,
	status: "EXECUTED" | "FAILED",
	errorMessage: string?
): ()
	if not self._sendAck or self._deliveryMode ~= "POLLING" then
		return
	end
	if type(eventId) ~= "string" or #eventId == 0 then
		return
	end

	task.spawn(function()
		local payload: { [string]: any } = {
			eventId = eventId,
			status = status,
		}
		if errorMessage then
			payload.errorMessage = string.sub(errorMessage, 1, 450)
		end

		local encodeOk, body = pcall(function()
			return HttpService:JSONEncode(payload)
		end)
		if not encodeOk then
			return
		end

		local ok, err = pcall(function()
			return HttpService:RequestAsync({
				Url = self._baseUrl .. "/api/roblox/ack",
				Method = "POST",
				Headers = {
					["x-game-api-key"] = self._config.API_KEY,
					["Content-Type"] = "application/json",
				},
				Body = body,
			})
		end)

		if not ok then
			self:_warn("No se pudo enviar ACK para " .. eventId .. ": " .. tostring(err))
		end
	end)
end

return TikTokBridge
