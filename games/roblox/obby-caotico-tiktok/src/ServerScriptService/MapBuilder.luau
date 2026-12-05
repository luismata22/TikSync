--!strict
--[[
	MapBuilder.luau — Generador Procedural Configurable del Mapa "Obby Caótico TikTok"
	===================================================================================
	Genera 100% por código:
	  - Iluminación estilizada anime-neon (Atmosphere, Bloom, ColorCorrection).
	  - Lobby inicial seguro con SpawnLocation, cartel de bienvenida y panel físico interactivo
	    para elegir la cantidad de etapas (10, 15, 25, 50) y regenerar la torre al instante.
	  - Recorrido ascendente de N etapas (15 por defecto) con 5 arquetipos progresivos:
	      1. Plataformas flotantes neon
	      2. Bloques móviles sincronizados por Heartbeat
	      3. Puentes estrechos con vigas de lava
	      4. Piezas que desaparecen al pisarlas
	      5. Islas sobre piso de lava (kill bricks)
	  - Checkpoints automáticos con indicador flotante y Meta Final con trofeo y celebración.
]]

local Lighting = game:GetService("Lighting")
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")
local Workspace = game:GetService("Workspace")

local MAP_FOLDER_NAME = "ObbyCaoticoMap"
local ALLOWED_STAGES = { 10, 15, 25, 50 }

local STAGE_PALETTE = {
	Color3.fromRGB(236, 72, 153),  -- Fucsia Neon
	Color3.fromRGB(34, 211, 238),  -- Cian Eléctrico
	Color3.fromRGB(168, 85, 247),  -- Violeta Chakra
	Color3.fromRGB(250, 204, 21),  -- Dorado Super Saiyajin
	Color3.fromRGB(52, 211, 153),  -- Esmeralda
	Color3.fromRGB(251, 146, 60),  -- Naranja Kurama
}

type MovingPlatformEntry = {
	part: BasePart,
	origin: CFrame,
	axis: Vector3,
	amplitude: number,
	speed: number,
	phase: number,
}

type CheckpointCallback = (player: Player, stageNumber: number, checkpointCFrame: CFrame) -> ()
type FinishCallback = (player: Player) -> ()
type StageOptionCallback = (player: Player, requestedStages: number) -> ()

local MapBuilder = {}

local currentStageCount = 15
local checkpointCFrames: { [number]: CFrame } = {}
local lobbySpawnCFrame = CFrame.new(0, 6, 0)
local movingPlatforms: { MovingPlatformEntry } = {}
local spinningParts: { BasePart } = {}
local heartbeatConn: RBXScriptConnection? = nil
local elapsedTime = 0

local checkpointListeners: { CheckpointCallback } = {}
local finishListeners: { FinishCallback } = {}
local stageSelectListeners: { StageOptionCallback } = {}

-- Helpers de construcción de geometría
local function createPart(props: {
	Name: string,
	Size: Vector3,
	CFrame: CFrame,
	Color: Color3,
	Material: Enum.Material?,
	Transparency: number?,
	CanCollide: boolean?,
	Anchored: boolean?,
	Parent: Instance,
}): Part
	local part = Instance.new("Part")
	part.Name = props.Name
	part.Size = props.Size
	part.CFrame = props.CFrame
	part.Color = props.Color
	part.Material = props.Material or Enum.Material.SmoothPlastic
	part.Transparency = props.Transparency or 0
	part.CanCollide = if props.CanCollide == nil then true else props.CanCollide
	part.Anchored = if props.Anchored == nil then true else props.Anchored
	part.TopSurface = Enum.SurfaceType.Smooth
	part.BottomSurface = Enum.SurfaceType.Smooth
	part.Parent = props.Parent
	return part
end

local function addNeonTrim(basePart: Part, trimColor: Color3, parent: Instance): ()
	local trim = Instance.new("Part")
	trim.Name = basePart.Name .. "_NeonTrim"
	trim.Size = Vector3.new(basePart.Size.X + 0.35, 0.35, basePart.Size.Z + 0.35)
	trim.CFrame = basePart.CFrame * CFrame.new(0, -basePart.Size.Y * 0.5 + 0.15, 0)
	trim.Color = trimColor
	trim.Material = Enum.Material.Neon
	trim.Anchored = true
	trim.CanCollide = false
	trim.Parent = parent
end

local function attachKillLogic(killPart: BasePart): ()
	killPart:SetAttribute("IsKillBrick", true)
	local debounce: { [Player]: number } = {}
	killPart.Touched:Connect(function(hit: BasePart)
		local character = hit.Parent
		if not character then
			return
		end
		local player = Players:GetPlayerFromCharacter(character)
		if not player then
			return
		end
		-- Respetar el Escudo Protector de Gojo
		if player:GetAttribute("HasShield") == true then
			return
		end
		local now = os.clock()
		if debounce[player] and now - debounce[player] < 0.8 then
			return
		end
		debounce[player] = now

		local humanoid = character:FindFirstChildOfClass("Humanoid")
		if humanoid and humanoid.Health > 0 then
			humanoid.Health = 0
		end
	end)
end

local function attachVanishingLogic(tile: Part, accentColor: Color3): ()
	local busy = false
	tile.Touched:Connect(function(hit: BasePart)
		if busy then
			return
		end
		local character = hit.Parent
		if not character or not character:FindFirstChildOfClass("Humanoid") then
			return
		end
		busy = true
		local originalColor = tile.Color
		tile.Color = Color3.fromRGB(244, 63, 94)
		tile.Material = Enum.Material.Neon

		-- Pulso de advertencia antes de desaparecer
		local fadeOut = TweenService:Create(
			tile,
			TweenInfo.new(0.65, Enum.EasingStyle.Quad, Enum.EasingDirection.In),
			{ Transparency = 0.92 }
		)
		fadeOut:Play()
		task.wait(0.68)

		tile.CanCollide = false
		tile.Transparency = 1

		task.wait(3.0)

		tile.Color = originalColor
		tile.Material = Enum.Material.SmoothPlastic
		tile.CanCollide = true
		TweenService:Create(
			tile,
			TweenInfo.new(0.35, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
			{ Transparency = 0 }
		):Play()

		-- Destello breve para anunciar que volvió
		local light = tile:FindFirstChildOfClass("PointLight")
		if light then
			light.Color = accentColor
		end
		task.wait(0.4)
		busy = false
	end)
end

local function addFloatingLabel(
	adornee: BasePart,
	title: string,
	subtitle: string?,
	accentColor: Color3,
	studsOffsetY: number?
): ()
	local gui = Instance.new("BillboardGui")
	gui.Name = "StageBillboard"
	gui.Size = UDim2.fromOffset(190, 62)
	gui.StudsOffset = Vector3.new(0, studsOffsetY or 5.5, 0)
	gui.AlwaysOnTop = false
	gui.MaxDistance = 160
	gui.Adornee = adornee
	gui.Parent = adornee

	local frame = Instance.new("Frame")
	frame.Size = UDim2.fromScale(1, 1)
	frame.BackgroundColor3 = Color3.fromRGB(15, 15, 24)
	frame.BackgroundTransparency = 0.2
	frame.BorderSizePixel = 0
	frame.Parent = gui

	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 10)
	corner.Parent = frame

	local stroke = Instance.new("UIStroke")
	stroke.Color = accentColor
	stroke.Thickness = 2
	stroke.Parent = frame

	local titleLabel = Instance.new("TextLabel")
	titleLabel.Size = UDim2.new(1, -12, 0.58, 0)
	titleLabel.Position = UDim2.fromOffset(6, 4)
	titleLabel.BackgroundTransparency = 1
	titleLabel.Text = title
	titleLabel.TextColor3 = Color3.fromRGB(255, 255, 255)
	titleLabel.Font = Enum.Font.GothamBlack
	titleLabel.TextScaled = true
	titleLabel.Parent = frame

	if subtitle then
		local subLabel = Instance.new("TextLabel")
		subLabel.Size = UDim2.new(1, -12, 0.36, 0)
		subLabel.Position = UDim2.new(0, 6, 0.6, 0)
		subLabel.BackgroundTransparency = 1
		subLabel.Text = subtitle
		subLabel.TextColor3 = accentColor
		subLabel.Font = Enum.Font.GothamBold
		subLabel.TextScaled = true
		subLabel.Parent = frame
	end
end

--[[
	Configura una iluminación estilizada anime/cyber-neon 100% por código.
]]
function MapBuilder.setupLighting(): ()
	Lighting.ClockTime = 18.2
	Lighting.Brightness = 2.4
	Lighting.Ambient = Color3.fromRGB(48, 42, 74)
	Lighting.OutdoorAmbient = Color3.fromRGB(70, 65, 110)
	Lighting.FogEnd = 1600
	Lighting.GlobalShadows = true

	-- Limpiar efectos antiguos creados por TikSync para evitar duplicados
	for _, child in ipairs(Lighting:GetChildren()) do
		if child:GetAttribute("TikSyncManaged") == true then
			child:Destroy()
		end
	end

	local atmosphere = Instance.new("Atmosphere")
	atmosphere.Name = "TikSyncAtmosphere"
	atmosphere.Density = 0.24
	atmosphere.Offset = 0.15
	atmosphere.Color = Color3.fromRGB(85, 75, 145)
	atmosphere.Decay = Color3.fromRGB(30, 22, 58)
	atmosphere.Glare = 0.25
	atmosphere.Haze = 1.4
	atmosphere:SetAttribute("TikSyncManaged", true)
	atmosphere.Parent = Lighting

	local bloom = Instance.new("BloomEffect")
	bloom.Name = "TikSyncBloom"
	bloom.Intensity = 0.7
	bloom.Size = 24
	bloom.Threshold = 0.92
	bloom:SetAttribute("TikSyncManaged", true)
	bloom.Parent = Lighting

	local colorCorrection = Instance.new("ColorCorrectionEffect")
	colorCorrection.Name = "TikSyncColorCorrection"
	colorCorrection.Brightness = 0.04
	colorCorrection.Contrast = 0.12
	colorCorrection.Saturation = 0.22
	colorCorrection:SetAttribute("TikSyncManaged", true)
	colorCorrection.Parent = Lighting
end

local function buildLobby(parent: Folder, stageCount: number): ()
	local lobbyFolder = Instance.new("Folder")
	lobbyFolder.Name = "Lobby"
	lobbyFolder.Parent = parent

	-- Plataforma principal del Lobby
	local floor = createPart({
		Name = "LobbyFloor",
		Size = Vector3.new(66, 4, 66),
		CFrame = CFrame.new(0, 0, 0),
		Color = Color3.fromRGB(22, 24, 38),
		Material = Enum.Material.SmoothPlastic,
		Parent = lobbyFolder,
	})
	addNeonTrim(floor, Color3.fromRGB(34, 211, 238), lobbyFolder)

	-- Cuadrícula decorativa neon en el piso
	for _, offset in ipairs({ -22, 0, 22 }) do
		createPart({
			Name = "LobbyLineX",
			Size = Vector3.new(62, 0.15, 0.45),
			CFrame = CFrame.new(0, 2.08, offset),
			Color = Color3.fromRGB(168, 85, 247),
			Material = Enum.Material.Neon,
			CanCollide = false,
			Parent = lobbyFolder,
		})
		createPart({
			Name = "LobbyLineZ",
			Size = Vector3.new(0.45, 0.15, 62),
			CFrame = CFrame.new(offset, 2.08, 0),
			Color = Color3.fromRGB(34, 211, 238),
			Material = Enum.Material.Neon,
			CanCollide = false,
			Parent = lobbyFolder,
		})
	end

	-- SpawnLocation seguro
	local spawnLoc = Instance.new("SpawnLocation")
	spawnLoc.Name = "LobbySpawn"
	spawnLoc.Size = Vector3.new(12, 1, 12)
	spawnLoc.CFrame = CFrame.new(0, 2.5, 12)
	spawnLoc.Color = Color3.fromRGB(236, 72, 153)
	spawnLoc.Material = Enum.Material.Neon
	spawnLoc.Anchored = true
	spawnLoc.CanCollide = true
	spawnLoc.Duration = 0
	spawnLoc.Parent = lobbyFolder

	lobbySpawnCFrame = CFrame.new(0, 6.5, 12)
	checkpointCFrames[0] = lobbySpawnCFrame

	-- Arco de salida hacia la Etapa 1 (dirección -Z)
	createPart({
		Name = "GatePillarLeft",
		Size = Vector3.new(2.5, 18, 2.5),
		CFrame = CFrame.new(-10, 11, -30),
		Color = Color3.fromRGB(236, 72, 153),
		Material = Enum.Material.Neon,
		Parent = lobbyFolder,
	})
	createPart({
		Name = "GatePillarRight",
		Size = Vector3.new(2.5, 18, 2.5),
		CFrame = CFrame.new(10, 11, -30),
		Color = Color3.fromRGB(34, 211, 238),
		Material = Enum.Material.Neon,
		Parent = lobbyFolder,
	})
	local bannerBoard = createPart({
		Name = "WelcomeSign",
		Size = Vector3.new(24, 6.5, 1.4),
		CFrame = CFrame.new(0, 19.5, -30),
		Color = Color3.fromRGB(16, 16, 28),
		Material = Enum.Material.SmoothPlastic,
		Parent = lobbyFolder,
	})
	addNeonTrim(bannerBoard, Color3.fromRGB(250, 204, 21), lobbyFolder)

	-- SurfaceGui del cartel de bienvenida (ambas caras)
	for _, face in ipairs({ Enum.NormalId.Back, Enum.NormalId.Front }) do
		local surfaceGui = Instance.new("SurfaceGui")
		surfaceGui.Name = "WelcomeGui_" .. face.Name
		surfaceGui.Face = face
		surfaceGui.SizingMode = Enum.SurfaceGuiSizingMode.PixelsPerStud
		surfaceGui.PixelsPerStud = 35
		surfaceGui.Parent = bannerBoard

		local bg = Instance.new("Frame")
		bg.Size = UDim2.fromScale(1, 1)
		bg.BackgroundColor3 = Color3.fromRGB(14, 14, 26)
		bg.BorderSizePixel = 0
		bg.Parent = surfaceGui

		local title = Instance.new("TextLabel")
		title.Size = UDim2.new(1, -24, 0.56, 0)
		title.Position = UDim2.fromOffset(12, 10)
		title.BackgroundTransparency = 1
		title.Text = "OBBY CAÓTICO TIKTOK"
		title.TextColor3 = Color3.fromRGB(250, 204, 21)
		title.Font = Enum.Font.GothamBlack
		title.TextScaled = true
		title.Parent = bg

		local sub = Instance.new("TextLabel")
		sub.Size = UDim2.new(1, -24, 0.34, 0)
		sub.Position = UDim2.new(0, 12, 0.6, 0)
		sub.BackgroundTransparency = 1
		sub.Text = string.format("TORRE ACTUAL: %d ETAPAS  •  ¡EL CHAT DECIDE TU DESTINO!", stageCount)
		sub.TextColor3 = Color3.fromRGB(34, 211, 238)
		sub.Font = Enum.Font.GothamBold
		sub.TextScaled = true
		sub.Parent = bg
	end

	-- Panel interactivo en el Lobby para cambiar la cantidad de etapas (10, 15, 25, 50)
	local selectorBoard = createPart({
		Name = "StageSelectorBoard",
		Size = Vector3.new(2, 9, 26),
		CFrame = CFrame.new(27, 6.5, 0),
		Color = Color3.fromRGB(18, 20, 34),
		Material = Enum.Material.SmoothPlastic,
		Parent = lobbyFolder,
	})
	addNeonTrim(selectorBoard, Color3.fromRGB(168, 85, 247), lobbyFolder)

	local headerGui = Instance.new("SurfaceGui")
	headerGui.Face = Enum.NormalId.Left
	headerGui.SizingMode = Enum.SurfaceGuiSizingMode.PixelsPerStud
	headerGui.PixelsPerStud = 35
	headerGui.Parent = selectorBoard

	local headerLabel = Instance.new("TextLabel")
	headerLabel.Size = UDim2.new(1, -20, 0.4, 0)
	headerLabel.Position = UDim2.fromOffset(10, 12)
	headerLabel.BackgroundTransparency = 1
	headerLabel.Text = "CONFIGURAR TORRE (CLIC EN UN BOTÓN)"
	headerLabel.TextColor3 = Color3.fromRGB(244, 244, 250)
	headerLabel.Font = Enum.Font.GothamBlack
	headerLabel.TextScaled = true
	headerLabel.Parent = headerGui

	for idx, optionCount in ipairs(ALLOWED_STAGES) do
		local zPos = -9 + (idx - 1) * 6
		local isSelected = optionCount == stageCount
		local btnColor = if isSelected
			then Color3.fromRGB(52, 211, 153)
			else Color3.fromRGB(236, 72, 153)

		local pedestal = createPart({
			Name = "StageBtn_" .. tostring(optionCount),
			Size = Vector3.new(3.6, 3.6, 4.2),
			CFrame = CFrame.new(23.5, 3.8, zPos),
			Color = btnColor,
			Material = Enum.Material.Neon,
			Parent = lobbyFolder,
		})

		addFloatingLabel(
			pedestal,
			tostring(optionCount) .. " ETAPAS",
			if isSelected then "ACTIVA" else "CLIC PARA GENERAR",
			btnColor,
			3.2
		)

		local clickDetector = Instance.new("ClickDetector")
		clickDetector.MaxActivationDistance = 28
		clickDetector.Parent = pedestal

		clickDetector.MouseClick:Connect(function(player: Player)
			for _, cb in ipairs(stageSelectListeners) do
				task.spawn(cb, player, optionCount)
			end
		end)
	end
end

local function createCheckpointPad(
	parent: Folder,
	stageNumber: number,
	center: Vector3,
	accentColor: Color3
): Part
	local pad = createPart({
		Name = "Checkpoint_" .. tostring(stageNumber),
		Size = Vector3.new(14, 1.5, 14),
		CFrame = CFrame.new(center),
		Color = Color3.fromRGB(24, 26, 42),
		Material = Enum.Material.SmoothPlastic,
		Parent = parent,
	})
	addNeonTrim(pad, accentColor, parent)

	local ring = createPart({
		Name = "CheckpointGlow_" .. tostring(stageNumber),
		Size = Vector3.new(8, 0.35, 8),
		CFrame = CFrame.new(center + Vector3.new(0, 0.9, 0)),
		Color = accentColor,
		Material = Enum.Material.Neon,
		CanCollide = false,
		Parent = parent,
	})

	local light = Instance.new("PointLight")
	light.Color = accentColor
	light.Brightness = 2.2
	light.Range = 22
	light.Parent = ring

	addFloatingLabel(pad, "ETAPA " .. tostring(stageNumber), "CHECKPOINT", accentColor, 5.2)

	local spawnCF = CFrame.new(center + Vector3.new(0, 4.5, 0))
	checkpointCFrames[stageNumber] = spawnCF

	local touchDebounce: { [Player]: number } = {}
	pad.Touched:Connect(function(hit: BasePart)
		local character = hit.Parent
		if not character then
			return
		end
		local player = Players:GetPlayerFromCharacter(character)
		if not player then
			return
		end
		local now = os.clock()
		if touchDebounce[player] and now - touchDebounce[player] < 1.2 then
			return
		end
		touchDebounce[player] = now

		for _, cb in ipairs(checkpointListeners) do
			task.spawn(cb, player, stageNumber, spawnCF)
		end
	end)

	return pad
end

--[[
	Construye una etapa procedural entre `startPos` y devuelve la posición de su checkpoint final.
	La dirección avanza en espiral/serpenteo suave en -Z y sube en +Y para lucir espectacular.
]]
local function buildStage(
	parent: Folder,
	stageNumber: number,
	totalStages: number,
	startPos: Vector3
): Vector3
	local stageFolder = Instance.new("Folder")
	stageFolder.Name = "Stage_" .. tostring(stageNumber)
	stageFolder.Parent = parent

	local difficulty = math.clamp(stageNumber / math.max(totalStages, 1), 0.1, 1.0)
	local accentColor = STAGE_PALETTE[((stageNumber - 1) % #STAGE_PALETTE) + 1]
	local archetype = ((stageNumber - 1) % 5) + 1

	-- Ligero zig-zag en X para que la torre se vea dinámica
	local lateralOffset = if stageNumber % 2 == 0 then 6 else -6
	local cursor = startPos

	if archetype == 1 then
		-- 1. Plataformas flotantes neon con dificultad progresiva
		local count = 4 + math.floor(difficulty * 2)
		local platSize = math.max(5.5, 9 - difficulty * 2.8)
		local gapZ = 10.5 + difficulty * 2.5

		for i = 1, count do
			local xShift = math.sin(i * 1.4 + stageNumber) * (5 + difficulty * 3)
			cursor = cursor + Vector3.new(xShift * 0.35, 1.15, -gapZ)
			local plat = createPart({
				Name = "FloatPlat_" .. tostring(i),
				Size = Vector3.new(platSize, 1.6, platSize),
				CFrame = CFrame.new(cursor),
				Color = Color3.fromRGB(30, 32, 52),
				Material = Enum.Material.SmoothPlastic,
				Parent = stageFolder,
			})
			addNeonTrim(plat, accentColor, stageFolder)
		end
	elseif archetype == 2 then
		-- 2. Bloques móviles impulsados por Heartbeat
		local count = 3 + math.floor(difficulty * 2)
		local speed = 1.6 + difficulty * 1.4
		for i = 1, count do
			cursor = cursor + Vector3.new(0, 1.2, -13.5)
			local mover = createPart({
				Name = "MovingPlat_" .. tostring(i),
				Size = Vector3.new(8.5, 1.6, 8.5),
				CFrame = CFrame.new(cursor),
				Color = accentColor,
				Material = Enum.Material.Neon,
				Parent = stageFolder,
			})
			local axis = if i % 2 == 0 then Vector3.new(1, 0, 0) else Vector3.new(0, 0.45, 0)
			table.insert(movingPlatforms, {
				part = mover,
				origin = mover.CFrame,
				axis = axis,
				amplitude = if i % 2 == 0 then (7 + difficulty * 4) else 3.2,
				speed = speed + i * 0.25,
				phase = i * 1.3 + stageNumber,
			})
		end
	elseif archetype == 3 then
		-- 3. Puente estrecho con vigas de lava (kill bricks) para saltar
		local bridgeLength = 44 + math.floor(difficulty * 12)
		local bridgeWidth = math.max(3.6, 5.8 - difficulty * 1.8)
		local bridgeCenter = cursor + Vector3.new(lateralOffset * 0.3, 2.0, -(bridgeLength * 0.5 + 8))

		local bridge = createPart({
			Name = "NarrowBridge",
			Size = Vector3.new(bridgeWidth, 1.5, bridgeLength),
			CFrame = CFrame.new(bridgeCenter),
			Color = Color3.fromRGB(26, 28, 46),
			Material = Enum.Material.SmoothPlastic,
			Parent = stageFolder,
		})
		addNeonTrim(bridge, accentColor, stageFolder)

		local beamCount = 3 + math.floor(difficulty * 3)
		for i = 1, beamCount do
			local t = i / (beamCount + 1)
			local zPos = bridgeCenter.Z + bridgeLength * 0.5 - bridgeLength * t
			local killBeam = createPart({
				Name = "LavaBeam_" .. tostring(i),
				Size = Vector3.new(bridgeWidth + 1.8, 1.4, 1.8),
				CFrame = CFrame.new(bridgeCenter.X, bridgeCenter.Y + 1.4, zPos),
				Color = Color3.fromRGB(244, 63, 94),
				Material = Enum.Material.Neon,
				Parent = stageFolder,
			})
			attachKillLogic(killBeam)
		end

		cursor = Vector3.new(bridgeCenter.X, bridgeCenter.Y + 1.2, bridgeCenter.Z - bridgeLength * 0.5)
	elseif archetype == 4 then
		-- 4. Piezas que desaparecen al pisarlas (doble carril para mayor dinamismo)
		local rows = 4 + math.floor(difficulty * 2)
		for r = 1, rows do
			cursor = cursor + Vector3.new(0, 1.0, -10.5)
			for _, side in ipairs({ -4.5, 4.5 }) do
				local tile = createPart({
					Name = string.format("VanishTile_%d_%d", r, side),
					Size = Vector3.new(6.8, 1.4, 6.8),
					CFrame = CFrame.new(cursor + Vector3.new(side, 0, 0)),
					Color = Color3.fromRGB(56, 48, 92),
					Material = Enum.Material.SmoothPlastic,
					Parent = stageFolder,
				})
				local light = Instance.new("PointLight")
				light.Color = accentColor
				light.Brightness = 1.2
				light.Range = 10
				light.Parent = tile
				attachVanishingLogic(tile, accentColor)
			end
		end
	else
		-- 5. Piscina de Lava (Kill Floor) con islas seguras y bloque de lava móvil
		local poolLength = 46
		local poolCenter = cursor + Vector3.new(0, 1.4, -(poolLength * 0.5 + 8))

		local lavaFloor = createPart({
			Name = "LavaFloor",
			Size = Vector3.new(20, 1.2, poolLength),
			CFrame = CFrame.new(poolCenter),
			Color = Color3.fromRGB(239, 68, 68),
			Material = Enum.Material.Neon,
			Parent = stageFolder,
		})
		attachKillLogic(lavaFloor)

		local islands = 4
		for i = 1, islands do
			local zPos = poolCenter.Z + poolLength * 0.5 - (poolLength / (islands + 1)) * i
			local xPos = poolCenter.X + (if i % 2 == 0 then 4.2 else -4.2)
			local island = createPart({
				Name = "SafeIsland_" .. tostring(i),
				Size = Vector3.new(6.5, 2.6, 6.5),
				CFrame = CFrame.new(xPos, poolCenter.Y + 1.4, zPos),
				Color = Color3.fromRGB(28, 30, 48),
				Material = Enum.Material.SmoothPlastic,
				Parent = stageFolder,
			})
			addNeonTrim(island, accentColor, stageFolder)
		end

		-- Barra de lava deslizante extra
		local sweeper = createPart({
			Name = "LavaSweeper",
			Size = Vector3.new(18, 1.5, 1.6),
			CFrame = CFrame.new(poolCenter + Vector3.new(0, 3.3, 0)),
			Color = Color3.fromRGB(251, 113, 133),
			Material = Enum.Material.Neon,
			Parent = stageFolder,
		})
		attachKillLogic(sweeper)
		table.insert(movingPlatforms, {
			part = sweeper,
			origin = sweeper.CFrame,
			axis = Vector3.new(0, 0, 1),
			amplitude = 14,
			speed = 1.5 + difficulty * 1.1,
			phase = stageNumber,
		})

		cursor = Vector3.new(poolCenter.X, poolCenter.Y + 2.2, poolCenter.Z - poolLength * 0.5)
	end

	-- Checkpoint final de esta etapa
	local checkpointCenter = cursor + Vector3.new(0, 1.5, -12)
	createCheckpointPad(stageFolder, stageNumber, checkpointCenter, accentColor)
	return checkpointCenter
end

local function buildFinishPlaza(parent: Folder, stageCount: number, lastCheckpointPos: Vector3): ()
	local finishFolder = Instance.new("Folder")
	finishFolder.Name = "FinishPlaza"
	finishFolder.Parent = parent

	local finishCenter = lastCheckpointPos + Vector3.new(0, 3.5, -24)
	local gold = Color3.fromRGB(250, 204, 21)

	local plaza = createPart({
		Name = "FinishFloor",
		Size = Vector3.new(34, 3, 34),
		CFrame = CFrame.new(finishCenter),
		Color = Color3.fromRGB(30, 26, 46),
		Material = Enum.Material.SmoothPlastic,
		Parent = finishFolder,
	})
	addNeonTrim(plaza, gold, finishFolder)

	-- Plataforma dorada de victoria
	local winPad = createPart({
		Name = "VictoryPad",
		Size = Vector3.new(14, 1.2, 14),
		CFrame = CFrame.new(finishCenter + Vector3.new(0, 2.0, 0)),
		Color = gold,
		Material = Enum.Material.Neon,
		Parent = finishFolder,
	})

	local trophy = createPart({
		Name = "VictoryTrophy",
		Size = Vector3.new(4.5, 4.5, 4.5),
		CFrame = CFrame.new(finishCenter + Vector3.new(0, 9.5, 0)),
		Color = gold,
		Material = Enum.Material.Neon,
		CanCollide = false,
		Parent = finishFolder,
	})
	table.insert(spinningParts, trophy)

	local trophyLight = Instance.new("PointLight")
	trophyLight.Color = gold
	trophyLight.Brightness = 4
	trophyLight.Range = 36
	trophyLight.Parent = trophy

	local particles = Instance.new("ParticleEmitter")
	particles.Color = ColorSequence.new({
		ColorSequenceKeypoint.new(0, gold),
		ColorSequenceKeypoint.new(0.5, Color3.fromRGB(236, 72, 153)),
		ColorSequenceKeypoint.new(1, Color3.fromRGB(34, 211, 238)),
	})
	particles.Rate = 24
	particles.Lifetime = NumberRange.new(1.5, 2.6)
	particles.Speed = NumberRange.new(6, 14)
	particles.SpreadAngle = Vector2.new(360, 360)
	particles.Size = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 0.7),
		NumberSequenceKeypoint.new(1, 0),
	})
	particles.Parent = trophy

	addFloatingLabel(
		winPad,
		"META FINAL (" .. tostring(stageCount) .. " ETAPAS)",
		"¡TOCA PARA GANAR LA PARTIDA!",
		gold,
		10.5
	)

	-- Guardar posición de meta como stageCount + 1 por referencia
	checkpointCFrames[stageCount + 1] = CFrame.new(finishCenter + Vector3.new(0, 5.5, 8))

	local finishDebounce: { [Player]: number } = {}
	winPad.Touched:Connect(function(hit: BasePart)
		local character = hit.Parent
		if not character then
			return
		end
		local player = Players:GetPlayerFromCharacter(character)
		if not player then
			return
		end
		local now = os.clock()
		if finishDebounce[player] and now - finishDebounce[player] < 4.0 then
			return
		end
		finishDebounce[player] = now

		for _, cb in ipairs(finishListeners) do
			task.spawn(cb, player)
		end
	end)
end

local function startAnimations(): ()
	if heartbeatConn then
		heartbeatConn:Disconnect()
		heartbeatConn = nil
	end
	elapsedTime = 0

	heartbeatConn = RunService.Heartbeat:Connect(function(dt: number)
		elapsedTime += dt

		for _, entry in ipairs(movingPlatforms) do
			if entry.part.Parent then
				local offset = math.sin(elapsedTime * entry.speed + entry.phase) * entry.amplitude
				entry.part.CFrame = entry.origin * CFrame.new(entry.axis * offset)
			end
		end

		for _, spinner in ipairs(spinningParts) do
			if spinner.Parent then
				spinner.CFrame = spinner.CFrame * CFrame.Angles(0, dt * 1.4, dt * 0.7)
			end
		end
	end)
end

--[[
	Construye (o regenera en vivo) el mapa completo con la cantidad de etapas indicada.
]]
function MapBuilder.build(requestedStages: number?): number
	local stageCount = math.clamp(math.floor(requestedStages or 15), 5, 60)
	currentStageCount = stageCount

	if heartbeatConn then
		heartbeatConn:Disconnect()
		heartbeatConn = nil
	end
	table.clear(movingPlatforms)
	table.clear(spinningParts)
	table.clear(checkpointCFrames)

	-- Eliminar baseplate genérico de Studio si existe para que el vacío sea parte del reto
	local existingBaseplate = Workspace:FindFirstChild("Baseplate")
	if existingBaseplate and existingBaseplate:IsA("BasePart") then
		existingBaseplate:Destroy()
	end

	local oldMap = Workspace:FindFirstChild(MAP_FOLDER_NAME)
	if oldMap then
		oldMap:Destroy()
	end

	MapBuilder.setupLighting()

	local mapFolder = Instance.new("Folder")
	mapFolder.Name = MAP_FOLDER_NAME
	mapFolder.Parent = Workspace

	buildLobby(mapFolder, stageCount)

	-- Puente de entrada desde el Lobby hacia la Etapa 1
	local startCursor = Vector3.new(0, 1.5, -34)
	for stageNum = 1, stageCount do
		startCursor = buildStage(mapFolder, stageNum, stageCount, startCursor)
	end

	buildFinishPlaza(mapFolder, stageCount, startCursor)
	startAnimations()

	print(string.format("[MapBuilder] Torre Obby Caótico generada con %d etapas.", stageCount))
	return stageCount
end

function MapBuilder.getStageCount(): number
	return currentStageCount
end

function MapBuilder.getLobbySpawnCFrame(): CFrame
	return lobbySpawnCFrame
end

function MapBuilder.getCheckpointCFrame(stageNumber: number): CFrame
	return checkpointCFrames[stageNumber] or lobbySpawnCFrame
end

function MapBuilder.onCheckpointTouched(callback: CheckpointCallback): ()
	table.insert(checkpointListeners, callback)
end

function MapBuilder.onFinishTouched(callback: FinishCallback): ()
	table.insert(finishListeners, callback)
end

function MapBuilder.onStageSelected(callback: StageOptionCallback): ()
	table.insert(stageSelectListeners, callback)
end

return MapBuilder
