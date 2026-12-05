--!strict
--[[
	ActionHandlers.luau — Lógica de acciones interactivas del juego plantilla.
	Mapea cada actionKey configurada en TikSync a efectos reales dentro de Roblox
	y notifica a todos los clientes mediante RemoteEvent para mostrar alertas en pantalla.
]]

local Debris = game:GetService("Debris")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

local TikSyncRemotes = require(
	ReplicatedStorage:WaitForChild("TikSyncShared"):WaitForChild("TikSyncRemotes") :: ModuleScript
)

type EventSource = {
	eventType: string,
	tiktokUser: string,
	tiktokDisplayName: string?,
	giftId: number?,
	giftName: string?,
	repeatCount: number?,
	coinValue: number?,
	comment: string?,
	likeCount: number?,
	isSimulated: boolean?,
}

type TikTokEvent = {
	eventId: string,
	gameId: string,
	actionKey: string,
	params: { [string]: any },
	priority: number,
	source: EventSource,
	createdAt: string,
}

type ActionHandler = (params: { [string]: any }, event: TikTokEvent) -> ()

local DEFAULT_GRAVITY = 196.2
local DEFAULT_WALK_SPEED = 16

local gravityChangeToken = 0

local function getNumberParam(params: { [string]: any }, key: string, defaultValue: number): number
	local raw = params[key]
	if type(raw) == "number" and raw == raw then
		return raw
	end
	return defaultValue
end

local function getStringParam(params: { [string]: any }, key: string, defaultValue: string): string
	local raw = params[key]
	if type(raw) == "string" and #raw > 0 then
		return raw
	end
	return defaultValue
end

local function getBooleanParam(params: { [string]: any }, key: string, defaultValue: boolean): boolean
	local raw = params[key]
	if type(raw) == "boolean" then
		return raw
	end
	return defaultValue
end

local function buildActorLabel(event: TikTokEvent): string
	local source = event.source
	local user = if source and source.tiktokUser then "@" .. source.tiktokUser else "@espectador"
	if source and source.eventType == "GIFT" then
		local giftName = source.giftName or "un regalo"
		local count = source.repeatCount or 1
		if count > 1 then
			return string.format("%s envió %s x%d", user, giftName, count)
		end
		return string.format("%s envió %s", user, giftName)
	elseif source and source.eventType == "LIKE_THRESHOLD" then
		return string.format("%s alcanzó %d likes", user, source.likeCount or 100)
	elseif source and source.eventType == "CHAT_COMMAND" then
		return string.format("%s usó %s", user, source.comment or "comando")
	elseif source and source.eventType == "FOLLOW" then
		return string.format("%s siguió el canal", user)
	elseif source and source.eventType == "SHARE" then
		return string.format("%s compartió el live", user)
	end
	return string.format("%s activó un evento", user)
end

local function broadcastAlert(
	event: TikTokEvent,
	title: string,
	subtitle: string,
	accent: "chaos" | "physics" | "effect" | "world" | "ui",
	duration: number,
	flashScreen: boolean?
): ()
	local remote = TikSyncRemotes.getAlertEvent()
	pcall(function()
		remote:FireAllClients({
			title = title,
			subtitle = subtitle,
			actor = buildActorLabel(event),
			actionKey = event.actionKey,
			accent = accent,
			duration = duration,
			flashScreen = flashScreen == true,
			isSimulated = event.source and event.source.isSimulated == true,
		})
	end)
end

local function getAliveCharacters(): { { player: Player, character: Model, root: BasePart, humanoid: Humanoid } }
	local results = {}
	for _, player in ipairs(Players:GetPlayers()) do
		local character = player.Character
		if character then
			local root = character:FindFirstChild("HumanoidRootPart")
			local humanoid = character:FindFirstChildOfClass("Humanoid")
			if root and root:IsA("BasePart") and humanoid and humanoid.Health > 0 then
				table.insert(results, {
					player = player,
					character = character,
					root = root,
					humanoid = humanoid,
				})
			end
		end
	end
	return results
end

local function findNearestSpawnCFrame(): CFrame
	for _, descendant in ipairs(workspace:GetDescendants()) do
		if descendant:IsA("SpawnLocation") then
			return descendant.CFrame + Vector3.new(0, 5, 0)
		end
	end
	return CFrame.new(0, 10, 0)
end

local ActionHandlers: { [string]: ActionHandler } = {}

--[[
	1. SPAWN_TNT — Genera bloques de TNT con mecha cerca de cada jugador que explotan tras fuseSeconds.
]]
ActionHandlers.SPAWN_TNT = function(params, event)
	local amount = math.clamp(math.floor(getNumberParam(params, "amount", 3)), 1, 15)
	local power = math.clamp(getNumberParam(params, "power", 50), 10, 200)
	local fuseSeconds = math.clamp(getNumberParam(params, "fuseSeconds", 2.5), 0.5, 10)

	broadcastAlert(
		event,
		string.format("Lluvia de TNT (x%d)", amount),
		"¡Cuidado! Bloques explosivos cayendo del cielo.",
		"chaos",
		4,
		true
	)

	for _, entry in ipairs(getAliveCharacters()) do
		for i = 1, amount do
			task.spawn(function()
				local tnt = Instance.new("Part")
				tnt.Name = "TikSyncTNT"
				tnt.Size = Vector3.new(2.5, 2.5, 2.5)
				tnt.Material = Enum.Material.Neon
				tnt.Color = Color3.fromRGB(239, 68, 68)
				tnt.TopSurface = Enum.SurfaceType.Smooth
				tnt.BottomSurface = Enum.SurfaceType.Smooth

				local offset = Vector3.new(math.random(-8, 8), 10 + (i * 2), math.random(-8, 8))
				tnt.Position = entry.root.Position + offset

				local fire = Instance.new("Fire")
				fire.Heat = 6
				fire.Size = 4
				fire.Parent = tnt

				tnt.Parent = workspace

				task.wait(fuseSeconds)

				if tnt.Parent then
					local explosion = Instance.new("Explosion")
					explosion.Position = tnt.Position
					explosion.BlastRadius = math.clamp(power * 0.25, 6, 30)
					explosion.BlastPressure = power * 2500
					explosion.DestroyJointRadiusPercent = 0 -- Empuja sin eliminar instantáneamente todas las piezas
					explosion.Parent = workspace
					tnt:Destroy()
				end
			end)
		end
	end
end

--[[
	2. PUSH_PLAYER — Aplica un impulso físico repentino en dirección aleatoria a los jugadores.
]]
ActionHandlers.PUSH_PLAYER = function(params, event)
	local force = math.clamp(getNumberParam(params, "force", 85), 15, 250)
	local upwardBoost = math.clamp(getNumberParam(params, "upwardBoost", 35), 0, 150)

	broadcastAlert(
		event,
		"¡Empujón Sorpresa!",
		string.format("Fuerza aplicada: %d", math.floor(force)),
		"physics",
		3.5,
		false
	)

	for _, entry in ipairs(getAliveCharacters()) do
		local angle = math.random() * math.pi * 2
		local horizontalDir = Vector3.new(math.cos(angle), 0, math.sin(angle))
		local velocity = horizontalDir * force + Vector3.new(0, upwardBoost, 0)

		pcall(function()
			entry.root.AssemblyLinearVelocity = entry.root.AssemblyLinearVelocity + velocity
		end)

		local sparkles = Instance.new("Sparkles")
		sparkles.SparkleColor = Color3.fromRGB(251, 191, 36)
		sparkles.Parent = entry.root
		Debris:AddItem(sparkles, 1.5)
	end
end

--[[
	3. SPEED_BOOST — Incrementa temporalmente la velocidad de movimiento con efecto visual.
]]
ActionHandlers.SPEED_BOOST = function(params, event)
	local walkSpeed = math.clamp(getNumberParam(params, "walkSpeed", 36), 16, 100)
	local duration = math.clamp(getNumberParam(params, "duration", 8), 1, 60)

	broadcastAlert(
		event,
		"Turbo de Velocidad",
		string.format("Velocidad %d durante %ds", math.floor(walkSpeed), math.floor(duration)),
		"effect",
		4,
		false
	)

	for _, entry in ipairs(getAliveCharacters()) do
		local humanoid = entry.humanoid
		local nextToken = ((humanoid:GetAttribute("TikSyncSpeedToken") :: number?) or 0) + 1
		humanoid:SetAttribute("TikSyncSpeedToken", nextToken)

		if humanoid:GetAttribute("TikSyncBaseWalkSpeed") == nil then
			humanoid:SetAttribute("TikSyncBaseWalkSpeed", humanoid.WalkSpeed)
		end

		humanoid.WalkSpeed = walkSpeed

		local emitter = Instance.new("ParticleEmitter")
		emitter.Name = "TikSyncSpeedEffect"
		emitter.Color = ColorSequence.new(Color3.fromRGB(34, 211, 238))
		emitter.Rate = 35
		emitter.Lifetime = NumberRange.new(0.3, 0.6)
		emitter.Speed = NumberRange.new(2, 5)
		emitter.Parent = entry.root
		Debris:AddItem(emitter, duration)

		task.delay(duration, function()
			if humanoid.Parent and humanoid:GetAttribute("TikSyncSpeedToken") == nextToken then
				local baseSpeed = (humanoid:GetAttribute("TikSyncBaseWalkSpeed") :: number?) or DEFAULT_WALK_SPEED
				humanoid.WalkSpeed = baseSpeed
			end
		end)
	end
end

--[[
	4. CHANGE_GRAVITY — Cambia temporalmente la gravedad del mundo (baja o alta gravedad).
]]
ActionHandlers.CHANGE_GRAVITY = function(params, event)
	local targetGravity = math.clamp(getNumberParam(params, "gravity", 45), 10, 400)
	local duration = math.clamp(getNumberParam(params, "duration", 10), 1, 60)

	gravityChangeToken += 1
	local currentToken = gravityChangeToken
	workspace.Gravity = targetGravity

	local label = if targetGravity < DEFAULT_GRAVITY then "Gravedad Lunar Activada" else "Gravedad Pesada Activada"
	broadcastAlert(
		event,
		label,
		string.format("Gravedad en %d durante %ds", math.floor(targetGravity), math.floor(duration)),
		"world",
		4.5,
		true
	)

	task.delay(duration, function()
		if gravityChangeToken == currentToken then
			workspace.Gravity = DEFAULT_GRAVITY
		end
	end)
end

--[[
	5. ANNOUNCEMENT — Muestra una alerta destacada en la interfaz de todos los jugadores.
]]
ActionHandlers.ANNOUNCEMENT = function(params, event)
	local duration = math.clamp(getNumberParam(params, "duration", 5), 1, 15)
	local title = getStringParam(params, "title", "¡Evento Especial de TikTok Live!")
	local message = getStringParam(params, "message", "Gracias por apoyar la transmisión.")

	broadcastAlert(event, title, message, "ui", duration, false)
end

--[[
	6. RESET_STAGE — Devuelve a los jugadores al SpawnLocation principal del nivel.
]]
ActionHandlers.RESET_STAGE = function(params, event)
	local notifyAll = getBooleanParam(params, "notifyAll", true)
	local spawnCFrame = findNearestSpawnCFrame()

	if notifyAll then
		broadcastAlert(
			event,
			"¡Reinicio de Nivel!",
			"De vuelta al inicio del recorrido por evento de TikTok.",
			"chaos",
			5,
			true
		)
	end

	for _, entry in ipairs(getAliveCharacters()) do
		pcall(function()
			entry.root.AssemblyLinearVelocity = Vector3.zero
			entry.character:PivotTo(spawnCFrame)
		end)
	end
end

--[[
	7. SPAWN_PART — Acción auxiliar de ejemplo (genera bloques físicos de colores).
]]
ActionHandlers.SPAWN_PART = function(params, event)
	local amount = math.clamp(math.floor(getNumberParam(params, "amount", 5)), 1, 25)
	local lifetime = math.clamp(getNumberParam(params, "duration", 12), 2, 60)

	broadcastAlert(
		event,
		string.format("Lluvia de Bloques (x%d)", amount),
		"Objetos físicos invocados desde TikTok Live.",
		"physics",
		3.5,
		false
	)

	for _, entry in ipairs(getAliveCharacters()) do
		for i = 1, amount do
			local part = Instance.new("Part")
			part.Name = "TikSyncPart"
			part.Size = Vector3.new(3, 3, 3)
			part.Material = Enum.Material.SmoothPlastic
			part.Color = Color3.fromHSV(math.random(), 0.8, 1)
			part.Position = entry.root.Position + Vector3.new(math.random(-6, 6), 12 + i * 2, math.random(-6, 6))
			part.Parent = workspace
			Debris:AddItem(part, lifetime)
		end
	end
end

--[[
	8. EXPLODE_PLAYER — Alias compatible para explosión inmediata cerca del jugador.
]]
ActionHandlers.EXPLODE_PLAYER = function(params, event)
	ActionHandlers.SPAWN_TNT({
		amount = getNumberParam(params, "amount", 1),
		power = getNumberParam(params, "power", 75),
		fuseSeconds = getNumberParam(params, "fuseSeconds", 0.6),
	}, event)
end

return ActionHandlers
