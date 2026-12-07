--!strict
--[[
	MapBuilder.luau — Generador Procedural con Paleta Neutra, Checkpoints Largos y Galería Lobby
	==============================================================================================
	- Sin panel físico de configuración en el Lobby (toda la configuración vive en el Panel de Streamer).
	- Paleta de colores neutros y agradables a la vista:
	    * Gris pizarra (#334155), concreto suave (#94A3B8), piedra (#64748B),
	      madera cálida (#B48A64), blanco humo (#F1F5F9),
	      peligro moderado (#C85A5A), verde checkpoint (#5E9E7E) y dorado meta (#D4A359).
	- Galería de figuras anime articuladas (Goku, Naruto, Gojo, Madara, Deidara) en el Lobby
	  con animaciones continuas de levitación, respiración y props en órbita.
	- Sistema de Checkpoints equidistantes (sin etapas): cada tramo entre checkpoints encadena
	  3 módulos de obstáculos variados (~150+ studs por tramo) y culmina en la Plaza de Meta.
	- Sin BillboardGui sobre checkpoints; cada checkpoint incluye pad interior coloreable,
	  partículas y sonido de activación.
]]

local Lighting = game:GetService("Lighting")
local Players = game:GetService("Players")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")
local Workspace = game:GetService("Workspace")

local AnimeRigs = require(script.Parent:WaitForChild("AnimeRigs") :: ModuleScript)

local MAP_FOLDER_NAME = "ObbyCaoticoMap"

-- Paleta de colores neutra y armónica
local COLOR_SLATE = Color3.fromRGB(51, 65, 85)         -- #334155
local COLOR_SLATE_DARK = Color3.fromRGB(36, 47, 64)    -- #242F40
local COLOR_STONE = Color3.fromRGB(100, 116, 139)      -- #64748B
local COLOR_CONCRETE = Color3.fromRGB(148, 163, 184)   -- #94A3B8
local COLOR_SMOKE = Color3.fromRGB(241, 245, 249)      -- #F1F5F9
local COLOR_SMOKE_DIM = Color3.fromRGB(220, 226, 234)  -- #DCE2EA
local COLOR_WOOD = Color3.fromRGB(178, 136, 98)        -- Madera cálida
local COLOR_WOOD_DARK = Color3.fromRGB(142, 104, 72)   -- Madera oscura
local COLOR_DANGER = Color3.fromRGB(200, 90, 90)       -- Peligro moderado (terracota)
local COLOR_DANGER_SOFT = Color3.fromRGB(216, 112, 108)
local COLOR_GOAL_GOLD = Color3.fromRGB(212, 163, 89)   -- Dorado champán moderado
local COLOR_CP_ACTIVE = Color3.fromRGB(94, 158, 126)   -- Verde salvia suave
local COLOR_STEEL_ACCENT = Color3.fromRGB(107, 140, 174)

local CHECKPOINT_SOUND_ID = "rbxassetid://12221967"
local VICTORY_SOUND_ID = "rbxassetid://12222253"

type MovingPlatformEntry = {
	part: BasePart,
	origin: CFrame,
	axis: Vector3,
	amplitude: number,
	speed: number,
	phase: number,
}

type ShowcaseEntry = {
	rig: AnimeRigs.RigHandle,
	baseCFrame: CFrame,
	phase: number,
}

type CheckpointCallback = (player: Player, checkpointIndex: number, checkpointCFrame: CFrame) -> ()
type FinishCallback = (player: Player) -> ()

local MapBuilder = {}

local currentCheckpointCount = 5
local currentTargetWins = 3
local checkpointCFrames: { [number]: CFrame } = {}
local checkpointPads: { [number]: BasePart } = {}
local lobbySpawnCFrame = CFrame.new(0, 6.5, 14)
local finishTrophyPart: BasePart? = nil
local welcomeSubLabels: { TextLabel } = {}

local movingPlatforms: { MovingPlatformEntry } = {}
local spinningParts: { BasePart } = {}
local showcaseEntries: { ShowcaseEntry } = {}
local heartbeatConn: RBXScriptConnection? = nil
local elapsedTime = 0

local checkpointListeners: { CheckpointCallback } = {}
local finishListeners: { FinishCallback } = {}

local function createPart(props: {
	Name: string,
	Size: Vector3,
	CFrame: CFrame,
	Color: Color3,
	Material: Enum.Material?,
	Transparency: number?,
	CanCollide: boolean?,
	Anchored: boolean?,
	Shape: Enum.PartType?,
	Parent: Instance,
}): Part
	local part = Instance.new("Part")
	part.Name = props.Name
	part.Size = props.Size
	part.CFrame = props.CFrame
	part.Color = props.Color
	part.Material = props.Material or Enum.Material.SmoothPlastic
	if props.Shape then
		part.Shape = props.Shape
	end
	part.Transparency = props.Transparency or 0
	part.CanCollide = if props.CanCollide == nil then true else props.CanCollide
	part.Anchored = if props.Anchored == nil then true else props.Anchored
	part.TopSurface = Enum.SurfaceType.Smooth
	part.BottomSurface = Enum.SurfaceType.Smooth
	part.Parent = props.Parent
	return part
end

local function addSubtleBorder(basePart: Part, borderColor: Color3, parent: Instance): ()
	local trim = Instance.new("Part")
	trim.Name = basePart.Name .. "_Border"
	trim.Size = Vector3.new(basePart.Size.X + 0.3, 0.28, basePart.Size.Z + 0.3)
	trim.CFrame = basePart.CFrame * CFrame.new(0, -basePart.Size.Y * 0.5 + 0.14, 0)
	trim.Color = borderColor
	trim.Material = Enum.Material.SmoothPlastic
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

local function attachVanishingLogic(tile: Part): ()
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
		local originalMaterial = tile.Material

		tile.Color = COLOR_DANGER_SOFT
		local fadeOut = TweenService:Create(
			tile,
			TweenInfo.new(0.62, Enum.EasingStyle.Quad, Enum.EasingDirection.In),
			{ Transparency = 0.9 }
		)
		fadeOut:Play()
		task.wait(0.65)

		tile.CanCollide = false
		tile.Transparency = 1

		task.wait(2.8)

		tile.Color = originalColor
		tile.Material = originalMaterial
		tile.CanCollide = true
		TweenService:Create(
			tile,
			TweenInfo.new(0.35, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
			{ Transparency = 0 }
		):Play()

		task.wait(0.4)
		busy = false
	end)
end

--[[
	Configura iluminación limpia, natural y neutra (agradable a la vista para streams largos).
]]
function MapBuilder.setupLighting(): ()
	Lighting.ClockTime = 14.4
	Lighting.Brightness = 2.0
	Lighting.Ambient = Color3.fromRGB(126, 134, 146)
	Lighting.OutdoorAmbient = Color3.fromRGB(152, 162, 174)
	Lighting.FogEnd = 2200
	Lighting.GlobalShadows = true

	for _, child in ipairs(Lighting:GetChildren()) do
		if child:GetAttribute("TikSyncManaged") == true then
			child:Destroy()
		end
	end

	local atmosphere = Instance.new("Atmosphere")
	atmosphere.Name = "TikSyncAtmosphere"
	atmosphere.Density = 0.2
	atmosphere.Offset = 0.18
	atmosphere.Color = Color3.fromRGB(204, 213, 224)
	atmosphere.Decay = Color3.fromRGB(148, 162, 178)
	atmosphere.Glare = 0.08
	atmosphere.Haze = 0.9
	atmosphere:SetAttribute("TikSyncManaged", true)
	atmosphere.Parent = Lighting

	local bloom = Instance.new("BloomEffect")
	bloom.Name = "TikSyncBloom"
	bloom.Intensity = 0.22
	bloom.Size = 18
	bloom.Threshold = 1.15
	bloom:SetAttribute("TikSyncManaged", true)
	bloom.Parent = Lighting

	local colorCorrection = Instance.new("ColorCorrectionEffect")
	colorCorrection.Name = "TikSyncColorCorrection"
	colorCorrection.Brightness = 0.02
	colorCorrection.Contrast = 0.05
	colorCorrection.Saturation = -0.05
	colorCorrection:SetAttribute("TikSyncManaged", true)
	colorCorrection.Parent = Lighting
end

local function buildShowcasePedestal(
	parent: Folder,
	characterId: AnimeRigs.CharacterId,
	pedestalPos: Vector3,
	lookTarget: Vector3,
	phase: number
): ()
	local base = createPart({
		Name = "Pedestal_" .. characterId,
		Size = Vector3.new(6.8, 1.4, 6.8),
		CFrame = CFrame.new(pedestalPos),
		Color = COLOR_SLATE,
		Material = Enum.Material.Concrete,
		Parent = parent,
	})
	addSubtleBorder(base, COLOR_WOOD, parent)

	createPart({
		Name = "PedestalTop_" .. characterId,
		Size = Vector3.new(5.2, 0.35, 5.2),
		CFrame = CFrame.new(pedestalPos + Vector3.new(0, 0.85, 0)),
		Color = COLOR_SMOKE_DIM,
		Material = Enum.Material.SmoothPlastic,
		Parent = parent,
	})

	local figPos = pedestalPos + Vector3.new(0, 4.6, 0)
	local flatLook = Vector3.new(lookTarget.X, figPos.Y, lookTarget.Z)
	local figCF = CFrame.lookAt(figPos, flatLook)
	local rig = AnimeRigs.spawn(characterId, figCF, parent, 1.05)

	table.insert(showcaseEntries, {
		rig = rig,
		baseCFrame = figCF,
		phase = phase,
	})
end

local function buildLobby(parent: Folder, checkpointCount: number, targetWins: number): ()
	local lobbyFolder = Instance.new("Folder")
	lobbyFolder.Name = "Lobby"
	lobbyFolder.Parent = parent

	-- Plataforma principal del Lobby en tono gris pizarra y concreto
	local floor = createPart({
		Name = "LobbyFloor",
		Size = Vector3.new(72, 4, 68),
		CFrame = CFrame.new(0, 0, 0),
		Color = COLOR_SLATE,
		Material = Enum.Material.Concrete,
		Parent = lobbyFolder,
	})
	addSubtleBorder(floor, COLOR_CONCRETE, lobbyFolder)

	-- Pasillo central de madera cálida hacia el arco de salida
	createPart({
		Name = "LobbyWalkway",
		Size = Vector3.new(14, 0.25, 56),
		CFrame = CFrame.new(0, 2.1, -4),
		Color = COLOR_WOOD,
		Material = Enum.Material.WoodPlanks,
		Parent = lobbyFolder,
	})

	-- Líneas arquitectónicas sutiles blanco humo
	for _, xSide in ipairs({ -7.5, 7.5 }) do
		createPart({
			Name = "WalkwayTrim",
			Size = Vector3.new(0.45, 0.28, 56),
			CFrame = CFrame.new(xSide, 2.12, -4),
			Color = COLOR_SMOKE,
			Material = Enum.Material.SmoothPlastic,
			CanCollide = false,
			Parent = lobbyFolder,
		})
	end

	-- Barandillas bajas laterales de madera/piedra para delimitar el Lobby
	for _, xEdge in ipairs({ -35.2, 35.2 }) do
		createPart({
			Name = "LobbyRail",
			Size = Vector3.new(1.4, 2.2, 66),
			CFrame = CFrame.new(xEdge, 3.0, 0),
			Color = COLOR_STONE,
			Material = Enum.Material.Concrete,
			Parent = lobbyFolder,
		})
	end
	createPart({
		Name = "LobbyBackRail",
		Size = Vector3.new(72, 2.2, 1.4),
		CFrame = CFrame.new(0, 3.0, 33.2),
		Color = COLOR_STONE,
		Material = Enum.Material.Concrete,
		Parent = lobbyFolder,
	})

	-- SpawnLocation limpio en blanco humo y borde verde suave
	local spawnLoc = Instance.new("SpawnLocation")
	spawnLoc.Name = "LobbySpawn"
	spawnLoc.Size = Vector3.new(12, 0.6, 12)
	spawnLoc.CFrame = CFrame.new(0, 2.4, 14)
	spawnLoc.Color = COLOR_SMOKE
	spawnLoc.Material = Enum.Material.SmoothPlastic
	spawnLoc.Anchored = true
	spawnLoc.CanCollide = true
	spawnLoc.Duration = 0
	spawnLoc.Parent = lobbyFolder
	addSubtleBorder(spawnLoc :: Part, COLOR_STEEL_ACCENT, lobbyFolder)

	lobbySpawnCFrame = CFrame.new(0, 6.5, 14)
	checkpointCFrames[0] = lobbySpawnCFrame

	-- Arco arquitectónico de salida hacia el recorrido (dirección -Z)
	for _, xPillar in ipairs({ -10.5, 10.5 }) do
		createPart({
			Name = "GatePillar",
			Size = Vector3.new(2.4, 17, 2.4),
			CFrame = CFrame.new(xPillar, 10.5, -31),
			Color = COLOR_SLATE_DARK,
			Material = Enum.Material.Concrete,
			Parent = lobbyFolder,
		})
		createPart({
			Name = "GatePillarWoodAccent",
			Size = Vector3.new(2.6, 2.0, 2.6),
			CFrame = CFrame.new(xPillar, 3.2, -31),
			Color = COLOR_WOOD,
			Material = Enum.Material.WoodPlanks,
			Parent = lobbyFolder,
		})
	end

	local bannerBoard = createPart({
		Name = "WelcomeSign",
		Size = Vector3.new(24, 6.2, 1.5),
		CFrame = CFrame.new(0, 19.0, -31),
		Color = COLOR_SLATE_DARK,
		Material = Enum.Material.SmoothPlastic,
		Parent = lobbyFolder,
	})
	addSubtleBorder(bannerBoard, COLOR_GOAL_GOLD, lobbyFolder)

	table.clear(welcomeSubLabels)
	for _, face in ipairs({ Enum.NormalId.Back, Enum.NormalId.Front }) do
		local surfaceGui = Instance.new("SurfaceGui")
		surfaceGui.Name = "WelcomeGui_" .. face.Name
		surfaceGui.Face = face
		surfaceGui.SizingMode = Enum.SurfaceGuiSizingMode.PixelsPerStud
		surfaceGui.PixelsPerStud = 35
		surfaceGui.Parent = bannerBoard

		local bg = Instance.new("Frame")
		bg.Size = UDim2.fromScale(1, 1)
		bg.BackgroundColor3 = Color3.fromRGB(30, 41, 59)
		bg.BorderSizePixel = 0
		bg.Parent = surfaceGui

		local title = Instance.new("TextLabel")
		title.Size = UDim2.new(1, -24, 0.56, 0)
		title.Position = UDim2.fromOffset(12, 10)
		title.BackgroundTransparency = 1
		title.Text = "OBBY CAÓTICO TIKTOK"
		title.TextColor3 = COLOR_SMOKE
		title.Font = Enum.Font.GothamBlack
		title.TextScaled = true
		title.Parent = bg

		local sub = Instance.new("TextLabel")
		sub.Size = UDim2.new(1, -24, 0.34, 0)
		sub.Position = UDim2.new(0, 12, 0.6, 0)
		sub.BackgroundTransparency = 1
		sub.Text = string.format("%d CHECKPOINTS  •  META: %d WINS  •  ¡EL CHAT DECIDE!", checkpointCount, targetWins)
		sub.TextColor3 = COLOR_GOAL_GOLD
		sub.Font = Enum.Font.GothamBold
		sub.TextScaled = true
		sub.Parent = bg
		table.insert(welcomeSubLabels, sub)
	end

	-- Galería de figuras anime articuladas exhibidas en el Lobby con levitación y respiración continua
	local galleryFolder = Instance.new("Folder")
	galleryFolder.Name = "AnimeShowcase"
	galleryFolder.Parent = lobbyFolder

	local centerLook = Vector3.new(0, 6, 4)
	buildShowcasePedestal(galleryFolder, "GOKU", Vector3.new(-22, 2.7, -10), centerLook, 0.0)
	buildShowcasePedestal(galleryFolder, "NARUTO", Vector3.new(-22, 2.7, 10), centerLook, 1.3)
	buildShowcasePedestal(galleryFolder, "GOJO", Vector3.new(22, 2.7, -10), centerLook, 2.6)
	buildShowcasePedestal(galleryFolder, "MADARA", Vector3.new(22, 2.7, 10), centerLook, 3.9)
	buildShowcasePedestal(galleryFolder, "DEIDARA", Vector3.new(0, 2.7, 26), Vector3.new(0, 6, 0), 5.1)
end

--[[
	Crea un Checkpoint limpio SIN textos flotantes (BillboardGui).
	Incluye InnerPad, partículas y sonido para animarse al ser tocado por primera vez.
]]
local function createCheckpointPad(
	parent: Folder,
	checkpointIndex: number,
	center: Vector3
): BasePart
	local cpModel = Instance.new("Model")
	cpModel.Name = "Checkpoint_" .. tostring(checkpointIndex)
	cpModel.Parent = parent

	local base = createPart({
		Name = "BasePad",
		Size = Vector3.new(15, 1.8, 15),
		CFrame = CFrame.new(center),
		Color = COLOR_SLATE,
		Material = Enum.Material.Concrete,
		Parent = cpModel,
	})
	addSubtleBorder(base, COLOR_CONCRETE, cpModel)

	local innerPad = createPart({
		Name = "InnerPad",
		Size = Vector3.new(10.5, 0.35, 10.5),
		CFrame = CFrame.new(center + Vector3.new(0, 0.98, 0)),
		Color = COLOR_SMOKE,
		Material = Enum.Material.SmoothPlastic,
		CanCollide = false,
		Parent = cpModel,
	})
	innerPad:SetAttribute("CheckpointIndex", checkpointIndex)

	local light = Instance.new("PointLight")
	light.Name = "CheckpointLight"
	light.Color = COLOR_SMOKE
	light.Brightness = 0.8
	light.Range = 16
	light.Parent = innerPad

	local burst = Instance.new("ParticleEmitter")
	burst.Name = "CheckpointBurst"
	burst.Color = ColorSequence.new(COLOR_CP_ACTIVE, COLOR_SMOKE)
	burst.Size = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 0.9),
		NumberSequenceKeypoint.new(1, 0),
	})
	burst.Lifetime = NumberRange.new(0.55, 1.05)
	burst.Speed = NumberRange.new(10, 22)
	burst.SpreadAngle = Vector2.new(75, 75)
	burst.Rate = 0
	burst.LightEmission = 0.65
	burst.Parent = innerPad

	local chime = Instance.new("Sound")
	chime.Name = "CheckpointSound"
	chime.SoundId = CHECKPOINT_SOUND_ID
	chime.Volume = 0.7
	chime.PlaybackSpeed = 1.1
	chime.Parent = innerPad

	cpModel.PrimaryPart = base

	local spawnCF = CFrame.new(center + Vector3.new(0, 4.6, 0))
	checkpointCFrames[checkpointIndex] = spawnCF
	checkpointPads[checkpointIndex] = innerPad

	local touchDebounce: { [Player]: number } = {}
	base.Touched:Connect(function(hit: BasePart)
		local character = hit.Parent
		if not character then
			return
		end
		local player = Players:GetPlayerFromCharacter(character)
		if not player then
			return
		end
		local now = os.clock()
		if touchDebounce[player] and now - touchDebounce[player] < 1.0 then
			return
		end
		touchDebounce[player] = now

		for _, cb in ipairs(checkpointListeners) do
			task.spawn(cb, player, checkpointIndex, spawnCF)
		end
	end)

	return innerPad
end

--[[
	Construye un módulo individual de obstáculos (3 módulos se encadenan por cada tramo entre checkpoints).
]]
local function buildObstacleModule(
	parent: Folder,
	archetype: number,
	difficulty: number,
	seed: number,
	startPos: Vector3
): Vector3
	local cursor = startPos

	if archetype == 1 then
		-- 1. Plataformas escalonadas de piedra y madera cálida
		local count = 5 + math.floor(difficulty * 2)
		local platSize = math.max(5.6, 8.2 - difficulty * 2.0)
		local gapZ = 10.2 + difficulty * 1.8

		for i = 1, count do
			local xShift = math.sin(i * 1.25 + seed) * (4.2 + difficulty * 2.4)
			cursor = cursor + Vector3.new(xShift * 0.38, 0.9, -gapZ)
			local isWood = (i % 2 == 0)
			local plat = createPart({
				Name = "StepPlat_" .. tostring(i),
				Size = Vector3.new(platSize, 1.5, platSize),
				CFrame = CFrame.new(cursor),
				Color = if isWood then COLOR_WOOD else COLOR_CONCRETE,
				Material = if isWood then Enum.Material.WoodPlanks else Enum.Material.Concrete,
				Parent = parent,
			})
			addSubtleBorder(plat, COLOR_SLATE, parent)
		end
	elseif archetype == 2 then
		-- 2. Plataformas móviles sincronizadas (gris pizarra y blanco humo)
		local count = 4 + math.floor(difficulty * 1.5)
		local speed = 1.45 + difficulty * 1.1
		for i = 1, count do
			cursor = cursor + Vector3.new(0, 0.95, -13.0)
			local mover = createPart({
				Name = "MovingBlock_" .. tostring(i),
				Size = Vector3.new(8.2, 1.6, 8.2),
				CFrame = CFrame.new(cursor),
				Color = if i % 2 == 0 then COLOR_SMOKE_DIM else COLOR_WOOD,
				Material = if i % 2 == 0 then Enum.Material.SmoothPlastic else Enum.Material.WoodPlanks,
				Parent = parent,
			})
			local axis = if i % 2 == 0 then Vector3.new(1, 0, 0) else Vector3.new(0, 0.4, 0)
			table.insert(movingPlatforms, {
				part = mover,
				origin = mover.CFrame,
				axis = axis,
				amplitude = if i % 2 == 0 then (6.5 + difficulty * 3.5) else 2.8,
				speed = speed + i * 0.18,
				phase = i * 1.25 + seed,
			})
		end
	elseif archetype == 3 then
		-- 3. Puente largo de concreto/madera con vigas de peligro moderado
		local bridgeLength = 48 + math.floor(difficulty * 12)
		local bridgeWidth = math.max(4.0, 6.2 - difficulty * 1.6)
		local bridgeCenter = cursor + Vector3.new(0, 1.6, -(bridgeLength * 0.5 + 8))

		local bridge = createPart({
			Name = "NeutralBridge",
			Size = Vector3.new(bridgeWidth, 1.5, bridgeLength),
			CFrame = CFrame.new(bridgeCenter),
			Color = COLOR_SLATE,
			Material = Enum.Material.Concrete,
			Parent = parent,
		})
		addSubtleBorder(bridge, COLOR_WOOD, parent)

		local beamCount = 4 + math.floor(difficulty * 2)
		for i = 1, beamCount do
			local t = i / (beamCount + 1)
			local zPos = bridgeCenter.Z + bridgeLength * 0.5 - bridgeLength * t
			local killBeam = createPart({
				Name = "DangerBeam_" .. tostring(i),
				Size = Vector3.new(bridgeWidth + 1.6, 1.35, 1.7),
				CFrame = CFrame.new(bridgeCenter.X, bridgeCenter.Y + 1.4, zPos),
				Color = COLOR_DANGER,
				Material = Enum.Material.Neon,
				Parent = parent,
			})
			attachKillLogic(killBeam)
		end

		cursor = Vector3.new(bridgeCenter.X, bridgeCenter.Y + 1.0, bridgeCenter.Z - bridgeLength * 0.5)
	elseif archetype == 4 then
		-- 4. Doble carril de losas que desaparecen al pisarlas
		local rows = 5 + math.floor(difficulty * 2)
		for r = 1, rows do
			cursor = cursor + Vector3.new(0, 0.85, -10.2)
			for _, side in ipairs({ -4.6, 4.6 }) do
				local tile = createPart({
					Name = string.format("VanishTile_%d_%d", r, side),
					Size = Vector3.new(6.8, 1.4, 6.8),
					CFrame = CFrame.new(cursor + Vector3.new(side, 0, 0)),
					Color = COLOR_CONCRETE,
					Material = Enum.Material.Slate,
					Parent = parent,
				})
				attachVanishingLogic(tile)
			end
		end
	elseif archetype == 5 then
		-- 5. Fosa de peligro con pilares de piedra y barra barredora deslizante
		local poolLength = 52
		local poolCenter = cursor + Vector3.new(0, 1.2, -(poolLength * 0.5 + 8))

		local hazardFloor = createPart({
			Name = "HazardPool",
			Size = Vector3.new(20, 1.2, poolLength),
			CFrame = CFrame.new(poolCenter),
			Color = COLOR_DANGER,
			Material = Enum.Material.Neon,
			Parent = parent,
		})
		attachKillLogic(hazardFloor)

		-- Marco de piedra alrededor de la fosa
		for _, xSide in ipairs({ -10.7, 10.7 }) do
			createPart({
				Name = "PoolWall",
				Size = Vector3.new(1.4, 2.0, poolLength + 1.4),
				CFrame = CFrame.new(poolCenter.X + xSide, poolCenter.Y + 0.4, poolCenter.Z),
				Color = COLOR_SLATE,
				Material = Enum.Material.Concrete,
				Parent = parent,
			})
		end

		local islands = 5
		for i = 1, islands do
			local zPos = poolCenter.Z + poolLength * 0.5 - (poolLength / (islands + 1)) * i
			local xPos = poolCenter.X + (if i % 2 == 0 then 4.2 else -4.2)
			local island = createPart({
				Name = "StoneIsland_" .. tostring(i),
				Size = Vector3.new(6.4, 2.6, 6.4),
				CFrame = CFrame.new(xPos, poolCenter.Y + 1.4, zPos),
				Color = COLOR_SMOKE_DIM,
				Material = Enum.Material.Concrete,
				Parent = parent,
			})
			addSubtleBorder(island, COLOR_SLATE, parent)
		end

		local sweeper = createPart({
			Name = "HazardSweeper",
			Size = Vector3.new(18, 1.4, 1.5),
			CFrame = CFrame.new(poolCenter + Vector3.new(0, 3.2, 0)),
			Color = COLOR_DANGER_SOFT,
			Material = Enum.Material.Neon,
			Parent = parent,
		})
		attachKillLogic(sweeper)
		table.insert(movingPlatforms, {
			part = sweeper,
			origin = sweeper.CFrame,
			axis = Vector3.new(0, 0, 1),
			amplitude = 16,
			speed = 1.4 + difficulty * 1.0,
			phase = seed,
		})

		cursor = Vector3.new(poolCenter.X, poolCenter.Y + 2.0, poolCenter.Z - poolLength * 0.5)
	else
		-- 6. Vigas de madera en zig-zag con bloques de descanso
		local beams = 4
		for b = 1, beams do
			local xDir = if b % 2 == 0 then 5.5 else -5.5
			local beamLen = 15
			local beamCenter = cursor + Vector3.new(xDir * 0.5, 0.9, -(beamLen * 0.5 + 5.5))
			local beam = createPart({
				Name = "TimberBeam_" .. tostring(b),
				Size = Vector3.new(3.2, 1.3, beamLen),
				CFrame = CFrame.new(beamCenter),
				Color = COLOR_WOOD_DARK,
				Material = Enum.Material.WoodPlanks,
				Parent = parent,
			})
			addSubtleBorder(beam, COLOR_SLATE, parent)

			local landing = createPart({
				Name = "TimberLanding_" .. tostring(b),
				Size = Vector3.new(7.2, 1.5, 7.2),
				CFrame = CFrame.new(beamCenter.X, beamCenter.Y + 0.3, beamCenter.Z - beamLen * 0.5 - 4.2),
				Color = COLOR_STONE,
				Material = Enum.Material.Concrete,
				Parent = parent,
			})
			cursor = landing.Position
		end
	end

	return cursor
end

--[[
	Construye un tramo largo y completo entre un checkpoint y el siguiente (3 módulos encadenados).
]]
local function buildStretch(
	parent: Folder,
	stretchIndex: number,
	totalStretches: number,
	startPos: Vector3
): Vector3
	local stretchFolder = Instance.new("Folder")
	stretchFolder.Name = "Stretch_" .. tostring(stretchIndex)
	stretchFolder.Parent = parent

	local difficulty = math.clamp(stretchIndex / math.max(totalStretches, 1), 0.12, 1.0)
	local cursor = startPos

	-- Encadenar 3 módulos distintos por tramo para recorridos extensos y entretenidos
	for modIdx = 1, 3 do
		local archetype = ((stretchIndex * 3 + modIdx - 1) % 6) + 1
		cursor = buildObstacleModule(stretchFolder, archetype, difficulty, stretchIndex * 10 + modIdx, cursor)

		-- Pequeña plataforma intermedia de transición entre módulos (no es checkpoint)
		if modIdx < 3 then
			cursor = cursor + Vector3.new(0, 1.0, -10.5)
			local connector = createPart({
				Name = "TransitionPad_" .. tostring(modIdx),
				Size = Vector3.new(10, 1.6, 10),
				CFrame = CFrame.new(cursor),
				Color = COLOR_STONE,
				Material = Enum.Material.Concrete,
				Parent = stretchFolder,
			})
			addSubtleBorder(connector, COLOR_WOOD, stretchFolder)
		end
	end

	return cursor
end

local function buildFinishPlaza(parent: Folder, lastPos: Vector3, checkpointCount: number): ()
	local finishFolder = Instance.new("Folder")
	finishFolder.Name = "FinishPlaza"
	finishFolder.Parent = parent

	local finishCenter = lastPos + Vector3.new(0, 3.0, -24)

	local plaza = createPart({
		Name = "FinishFloor",
		Size = Vector3.new(34, 3, 34),
		CFrame = CFrame.new(finishCenter),
		Color = COLOR_SLATE,
		Material = Enum.Material.Concrete,
		Parent = finishFolder,
	})
	addSubtleBorder(plaza, COLOR_GOAL_GOLD, finishFolder)

	-- Anillo decorativo blanco humo en la plaza
	createPart({
		Name = "FinishDeck",
		Size = Vector3.new(26, 0.35, 26),
		CFrame = CFrame.new(finishCenter + Vector3.new(0, 1.6, 0)),
		Color = COLOR_SMOKE_DIM,
		Material = Enum.Material.SmoothPlastic,
		Parent = finishFolder,
	})

	-- Plataforma dorada de victoria (+1 Win)
	local winPad = createPart({
		Name = "VictoryPad",
		Size = Vector3.new(14, 1.0, 14),
		CFrame = CFrame.new(finishCenter + Vector3.new(0, 2.2, 0)),
		Color = COLOR_GOAL_GOLD,
		Material = Enum.Material.SmoothPlastic,
		Parent = finishFolder,
	})
	addSubtleBorder(winPad, COLOR_SMOKE, finishFolder)

	local trophy = createPart({
		Name = "VictoryTrophy",
		Size = Vector3.new(4.2, 4.2, 4.2),
		CFrame = CFrame.new(finishCenter + Vector3.new(0, 9.2, 0)),
		Color = COLOR_GOAL_GOLD,
		Material = Enum.Material.Neon,
		CanCollide = false,
		Parent = finishFolder,
	})
	finishTrophyPart = trophy
	table.insert(spinningParts, trophy)

	local trophyLight = Instance.new("PointLight")
	trophyLight.Color = COLOR_GOAL_GOLD
	trophyLight.Brightness = 2.4
	trophyLight.Range = 28
	trophyLight.Parent = trophy

	local ambientSparkles = Instance.new("ParticleEmitter")
	ambientSparkles.Name = "AmbientSparkles"
	ambientSparkles.Color = ColorSequence.new(COLOR_GOAL_GOLD, COLOR_SMOKE)
	ambientSparkles.Rate = 16
	ambientSparkles.Lifetime = NumberRange.new(1.2, 2.2)
	ambientSparkles.Speed = NumberRange.new(4, 10)
	ambientSparkles.SpreadAngle = Vector2.new(360, 360)
	ambientSparkles.Size = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 0.55),
		NumberSequenceKeypoint.new(1, 0),
	})
	ambientSparkles.Parent = trophy

	local winBurst = Instance.new("ParticleEmitter")
	winBurst.Name = "WinCelebrationBurst"
	winBurst.Color = ColorSequence.new({
		ColorSequenceKeypoint.new(0, COLOR_GOAL_GOLD),
		ColorSequenceKeypoint.new(0.5, COLOR_CP_ACTIVE),
		ColorSequenceKeypoint.new(1, COLOR_SMOKE),
	})
	winBurst.Rate = 0
	winBurst.Lifetime = NumberRange.new(1.0, 2.0)
	winBurst.Speed = NumberRange.new(16, 36)
	winBurst.SpreadAngle = Vector2.new(360, 360)
	winBurst.Size = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 1.1),
		NumberSequenceKeypoint.new(1, 0),
	})
	winBurst.LightEmission = 0.75
	winBurst.Parent = trophy

	local winSound = Instance.new("Sound")
	winSound.Name = "WinSound"
	winSound.SoundId = VICTORY_SOUND_ID
	winSound.Volume = 0.85
	winSound.Parent = trophy

	-- Guardar posición de llegada a la meta como checkpointCount + 1 (útil para Nube Voladora desde el último checkpoint)
	checkpointCFrames[checkpointCount + 1] = CFrame.new(finishCenter + Vector3.new(0, 5.8, 10))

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
		if finishDebounce[player] and now - finishDebounce[player] < 3.5 then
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
				spinner.CFrame = spinner.CFrame * CFrame.Angles(0, dt * 1.25, dt * 0.55)
			end
		end

		for _, showcase in ipairs(showcaseEntries) do
			AnimeRigs.updateIdle(showcase.rig, showcase.baseCFrame, elapsedTime, showcase.phase)
		end
	end)
end

--[[
	Construye (o regenera en vivo) el mapa completo con `checkpointCount` checkpoints equidistantes.
]]
function MapBuilder.build(requestedCheckpoints: number?, requestedTargetWins: number?): number
	local checkpointCount = math.clamp(math.floor(requestedCheckpoints or 5), 1, 15)
	currentCheckpointCount = checkpointCount
	if type(requestedTargetWins) == "number" then
		currentTargetWins = math.clamp(math.floor(requestedTargetWins), 1, 50)
	end

	if heartbeatConn then
		heartbeatConn:Disconnect()
		heartbeatConn = nil
	end
	table.clear(movingPlatforms)
	table.clear(spinningParts)
	table.clear(showcaseEntries)
	table.clear(checkpointCFrames)
	table.clear(checkpointPads)
	finishTrophyPart = nil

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

	local checkpointsFolder = Instance.new("Folder")
	checkpointsFolder.Name = "Checkpoints"
	checkpointsFolder.Parent = mapFolder

	buildLobby(mapFolder, checkpointCount, currentTargetWins)

	local totalStretches = checkpointCount + 1
	local cursor = Vector3.new(0, 1.5, -35)

	-- Construir `checkpointCount` tramos extensos culminando cada uno en un Checkpoint
	for cpIdx = 1, checkpointCount do
		cursor = buildStretch(mapFolder, cpIdx, totalStretches, cursor)
		local cpCenter = cursor + Vector3.new(0, 1.5, -13)
		createCheckpointPad(checkpointsFolder, cpIdx, cpCenter)
		cursor = cpCenter
	end

	-- Último tramo desde el último checkpoint hasta la Meta Final
	cursor = buildStretch(mapFolder, totalStretches, totalStretches, cursor)
	buildFinishPlaza(mapFolder, cursor, checkpointCount)

	startAnimations()

	print(
		string.format(
			"[MapBuilder] Recorrido neutro generado con %d checkpoints equidistantes (%d tramos largos).",
			checkpointCount,
			totalStretches
		)
	)
	return checkpointCount
end

function MapBuilder.updateWelcomeSign(checkpointCount: number, targetWins: number): ()
	currentTargetWins = math.clamp(math.floor(targetWins), 1, 50)
	for _, lbl in ipairs(welcomeSubLabels) do
		if lbl.Parent then
			lbl.Text = string.format(
				"%d CHECKPOINTS  •  META: %d WINS  •  ¡EL CHAT DECIDE!",
				checkpointCount,
				currentTargetWins
			)
		end
	end
end

function MapBuilder.triggerCheckpointFX(checkpointIndex: number): ()
	local pad = checkpointPads[checkpointIndex]
	if not pad or not pad.Parent then
		return
	end
	local burst = pad:FindFirstChild("CheckpointBurst")
	if burst and burst:IsA("ParticleEmitter") then
		burst:Emit(32)
	end
	local chime = pad:FindFirstChild("CheckpointSound")
	if chime and chime:IsA("Sound") then
		pcall(function()
			chime:Play()
		end)
	end
end

function MapBuilder.triggerFinishFX(): ()
	if not finishTrophyPart or not finishTrophyPart.Parent then
		return
	end
	local burst = finishTrophyPart:FindFirstChild("WinCelebrationBurst")
	if burst and burst:IsA("ParticleEmitter") then
		burst:Emit(65)
	end
	local snd = finishTrophyPart:FindFirstChild("WinSound")
	if snd and snd:IsA("Sound") then
		pcall(function()
			snd:Play()
		end)
	end
end

function MapBuilder.getCheckpointCount(): number
	return currentCheckpointCount
end

function MapBuilder.getLobbySpawnCFrame(): CFrame
	return lobbySpawnCFrame
end

function MapBuilder.getCheckpointCFrame(checkpointIndex: number): CFrame
	return checkpointCFrames[checkpointIndex] or lobbySpawnCFrame
end

function MapBuilder.getFinishCFrame(): CFrame
	return checkpointCFrames[currentCheckpointCount + 1] or lobbySpawnCFrame
end

function MapBuilder.onCheckpointTouched(callback: CheckpointCallback): ()
	table.insert(checkpointListeners, callback)
end

function MapBuilder.onFinishTouched(callback: FinishCallback): ()
	table.insert(finishListeners, callback)
end

return MapBuilder
