--!strict
--[[
	AnimeRigs.luau — Fábrica de Rigs Articulados (Motor6D) y Props Icónicos Anime
	==============================================================================
	- Si existe un modelo personalizado en `ReplicatedStorage.CustomModels` con el nombre
	  del personaje (ej: "Goku", "Naruto", "Gojo", "Madara", "Deidara", "Sasuke",
	  "Haku", "Krillin", "MajinBuu"), lo clona y adapta sus Motor6D para reutilizar
	  exactamente las mismas coreografías y animaciones.
	- Si no existe, construye un rig estilizado y articulado con `Motor6D` (cuello, torso,
	  hombros, codos y caderas), prendas características, accesorios soldados con
	  `WeldConstraint`, auras con `ParticleEmitter` y props icónicos (Esferas del Dragón,
	  Nube Voladora, Pájaro de Arcilla, Anillo Infinito, Espejos de Hielo, Costillas Susanoo).
]]

local ReplicatedStorage = game:GetService("ReplicatedStorage")
local TweenService = game:GetService("TweenService")

export type CharacterId =
	"GOKU"
	| "NARUTO"
	| "GOJO"
	| "MADARA"
	| "DEIDARA"
	| "SASUKE"
	| "HAKU"
	| "KRILLIN"
	| "MAJIN_BUU"

export type JointMap = {
	Root: Motor6D?,
	Neck: Motor6D?,
	LeftShoulder: Motor6D?,
	RightShoulder: Motor6D?,
	LeftElbow: Motor6D?,
	RightElbow: Motor6D?,
	LeftHip: Motor6D?,
	RightHip: Motor6D?,
}

export type RigHandle = {
	characterId: CharacterId,
	model: Model,
	root: BasePart,
	torso: BasePart,
	head: BasePart?,
	rightHand: BasePart?,
	leftHand: BasePart?,
	joints: JointMap,
	baseC0: { [string]: CFrame },
	orbitProps: { { part: BasePart, radius: number, height: number, speed: number, phase: number } },
	isCustom: boolean,
	accentColor: Color3,
}

export type PoseTargets = {
	Root: CFrame?,
	Neck: CFrame?,
	LeftShoulder: CFrame?,
	RightShoulder: CFrame?,
	LeftElbow: CFrame?,
	RightElbow: CFrame?,
	LeftHip: CFrame?,
	RightHip: CFrame?,
}

type CharacterPalette = {
	displayName: string,
	customNames: { string },
	skin: Color3,
	torso: Color3,
	accent: Color3,
	secondary: Color3,
	pants: Color3,
	hair: Color3,
	hairStyle: "SPIKY_UP" | "SPIKY_NARUTO" | "GOJO_UP" | "LONG_BACK" | "DEIDARA" | "SASUKE" | "HAKU" | "BALD_DOTS" | "BUU_ANTENNA",
	auraA: Color3,
	auraB: Color3,
	eyeColor: Color3,
}

local PALETTES: { [CharacterId]: CharacterPalette } = {
	GOKU = {
		displayName = "Goku",
		customNames = { "Goku", "GOKU", "SonGoku" },
		skin = Color3.fromRGB(248, 212, 180),
		torso = Color3.fromRGB(228, 114, 42),
		accent = Color3.fromRGB(234, 185, 72),
		secondary = Color3.fromRGB(46, 88, 168),
		pants = Color3.fromRGB(218, 106, 38),
		hair = Color3.fromRGB(242, 202, 82),
		hairStyle = "SPIKY_UP",
		auraA = Color3.fromRGB(242, 202, 82),
		auraB = Color3.fromRGB(110, 198, 238),
		eyeColor = Color3.fromRGB(56, 178, 172),
	},
	NARUTO = {
		displayName = "Naruto",
		customNames = { "Naruto", "NARUTO", "NarutoUzumaki" },
		skin = Color3.fromRGB(248, 214, 182),
		torso = Color3.fromRGB(230, 128, 56),
		accent = Color3.fromRGB(88, 162, 232),
		secondary = Color3.fromRGB(42, 48, 60),
		pants = Color3.fromRGB(218, 118, 50),
		hair = Color3.fromRGB(240, 204, 86),
		hairStyle = "SPIKY_NARUTO",
		auraA = Color3.fromRGB(238, 138, 58),
		auraB = Color3.fromRGB(98, 170, 238),
		eyeColor = Color3.fromRGB(64, 145, 226),
	},
	GOJO = {
		displayName = "Gojo",
		customNames = { "Gojo", "GOJO", "SatoruGojo", "GojoSatoru" },
		skin = Color3.fromRGB(246, 224, 208),
		torso = Color3.fromRGB(34, 41, 56),
		accent = Color3.fromRGB(96, 182, 228),
		secondary = Color3.fromRGB(122, 108, 196),
		pants = Color3.fromRGB(28, 34, 48),
		hair = Color3.fromRGB(234, 240, 248),
		hairStyle = "GOJO_UP",
		auraA = Color3.fromRGB(96, 182, 228),
		auraB = Color3.fromRGB(134, 116, 206),
		eyeColor = Color3.fromRGB(125, 211, 252),
	},
	MADARA = {
		displayName = "Madara",
		customNames = { "Madara", "MADARA", "MadaraUchiha" },
		skin = Color3.fromRGB(235, 214, 198),
		torso = Color3.fromRGB(148, 46, 52),
		accent = Color3.fromRGB(148, 102, 196),
		secondary = Color3.fromRGB(38, 42, 54),
		pants = Color3.fromRGB(36, 40, 52),
		hair = Color3.fromRGB(32, 35, 44),
		hairStyle = "LONG_BACK",
		auraA = Color3.fromRGB(148, 102, 196),
		auraB = Color3.fromRGB(218, 108, 62),
		eyeColor = Color3.fromRGB(206, 72, 82),
	},
	DEIDARA = {
		displayName = "Deidara",
		customNames = { "Deidara", "DEIDARA" },
		skin = Color3.fromRGB(246, 218, 196),
		torso = Color3.fromRGB(34, 36, 44),
		accent = Color3.fromRGB(214, 92, 76),
		secondary = Color3.fromRGB(192, 64, 64),
		pants = Color3.fromRGB(44, 48, 58),
		hair = Color3.fromRGB(236, 204, 98),
		hairStyle = "DEIDARA",
		auraA = Color3.fromRGB(224, 128, 72),
		auraB = Color3.fromRGB(238, 234, 224),
		eyeColor = Color3.fromRGB(82, 156, 212),
	},
	SASUKE = {
		displayName = "Sasuke",
		customNames = { "Sasuke", "SASUKE", "SasukeUchiha" },
		skin = Color3.fromRGB(244, 220, 202),
		torso = Color3.fromRGB(224, 228, 236),
		accent = Color3.fromRGB(138, 106, 204),
		secondary = Color3.fromRGB(78, 72, 128),
		pants = Color3.fromRGB(42, 48, 64),
		hair = Color3.fromRGB(30, 34, 46),
		hairStyle = "SASUKE",
		auraA = Color3.fromRGB(138, 106, 204),
		auraB = Color3.fromRGB(98, 152, 222),
		eyeColor = Color3.fromRGB(188, 66, 76),
	},
	HAKU = {
		displayName = "Haku",
		customNames = { "Haku", "HAKU", "Todoroki", "IceMaster" },
		skin = Color3.fromRGB(246, 224, 212),
		torso = Color3.fromRGB(116, 152, 178),
		accent = Color3.fromRGB(142, 202, 228),
		secondary = Color3.fromRGB(226, 236, 244),
		pants = Color3.fromRGB(68, 86, 108),
		hair = Color3.fromRGB(38, 44, 58),
		hairStyle = "HAKU",
		auraA = Color3.fromRGB(162, 214, 236),
		auraB = Color3.fromRGB(236, 244, 250),
		eyeColor = Color3.fromRGB(120, 188, 224),
	},
	KRILLIN = {
		displayName = "Krillin",
		customNames = { "Krillin", "KRILLIN", "Korin", "Piccolo" },
		skin = Color3.fromRGB(248, 214, 182),
		torso = Color3.fromRGB(224, 118, 48),
		accent = Color3.fromRGB(94, 172, 128),
		secondary = Color3.fromRGB(48, 72, 124),
		pants = Color3.fromRGB(214, 108, 42),
		hair = Color3.fromRGB(248, 214, 182),
		hairStyle = "BALD_DOTS",
		auraA = Color3.fromRGB(94, 172, 128),
		auraB = Color3.fromRGB(192, 238, 208),
		eyeColor = Color3.fromRGB(38, 42, 52),
	},
	MAJIN_BUU = {
		displayName = "Majin Buu",
		customNames = { "MajinBuu", "MAJIN_BUU", "Buu" },
		skin = Color3.fromRGB(236, 158, 178),
		torso = Color3.fromRGB(44, 46, 56),
		accent = Color3.fromRGB(212, 122, 168),
		secondary = Color3.fromRGB(146, 98, 178),
		pants = Color3.fromRGB(236, 238, 242),
		hair = Color3.fromRGB(236, 158, 178),
		hairStyle = "BUU_ANTENNA",
		auraA = Color3.fromRGB(218, 134, 176),
		auraB = Color3.fromRGB(154, 114, 198),
		eyeColor = Color3.fromRGB(48, 42, 54),
	},
}

local AnimeRigs = {}

local function makeBodyPart(
	parent: Instance,
	name: string,
	size: Vector3,
	color: Color3,
	material: Enum.Material?,
	shape: Enum.PartType?
): Part
	local part = Instance.new("Part")
	part.Name = name
	part.Size = size
	part.Color = color
	part.Material = material or Enum.Material.SmoothPlastic
	if shape then
		part.Shape = shape
	end
	part.Anchored = false
	part.CanCollide = false
	part.Massless = true
	part.TopSurface = Enum.SurfaceType.Smooth
	part.BottomSurface = Enum.SurfaceType.Smooth
	part.Parent = parent
	return part
end

local function weldPart(base: BasePart, detail: BasePart, offset: CFrame): WeldConstraint
	detail.CFrame = base.CFrame * offset
	local weld = Instance.new("WeldConstraint")
	weld.Part0 = base
	weld.Part1 = detail
	weld.Parent = detail
	return weld
end

local function createMotor(
	name: string,
	part0: BasePart,
	part1: BasePart,
	c0: CFrame,
	c1: CFrame
): Motor6D
	local m = Instance.new("Motor6D")
	m.Name = name
	m.Part0 = part0
	m.Part1 = part1
	m.C0 = c0
	m.C1 = c1
	m.Parent = part0
	return m
end

local function normalizeModelName(raw: string): string
	return (string.gsub(string.lower(raw), "[%s_%-%./]+", ""))
end

local function applySpecialMesh(
	part: BasePart,
	meshType: Enum.MeshType,
	scale: Vector3?
): SpecialMesh
	local mesh = Instance.new("SpecialMesh")
	mesh.MeshType = meshType
	if scale then
		mesh.Scale = scale
	end
	mesh.Parent = part
	return mesh
end

local function findCustomModelTemplate(characterId: CharacterId): Instance?
	local customFolder = ReplicatedStorage:FindFirstChild("CustomModels")
	if not customFolder then
		return nil
	end
	local palette = PALETTES[characterId]
	local lookup: { [string]: boolean } = {
		[normalizeModelName(characterId)] = true,
		[normalizeModelName(palette.displayName)] = true,
	}
	for _, candidate in ipairs(palette.customNames) do
		lookup[normalizeModelName(candidate)] = true
	end

	for _, child in ipairs(customFolder:GetChildren()) do
		if (child:IsA("Model") or child:IsA("BasePart")) and lookup[normalizeModelName(child.Name)] then
			return child
		end
	end
	return nil
end

--[[
	Clona y prepara de forma segura un modelo de `ReplicatedStorage.CustomModels`:
	  1. Elimina cualquier `Script` o `LocalScript` interno proveniente del Toolbox.
	  2. Aplica `CanCollide = false` y `Massless = true` en todos los `BasePart`.
	  3. Ancla únicamente `PrimaryPart` / `HumanoidRootPart`, dejando libres las
	     extremidades articuladas para animar con `Motor6D`.
]]
function AnimeRigs.prepareSafeCustomClone(
	template: Instance,
	originCFrame: CFrame,
	parent: Instance,
	scaleMultiplier: number?,
	cloneName: string?
): (Model?, BasePart?)
	local rawClone = template:Clone()
	local clonedModel: Model
	if rawClone:IsA("Model") then
		clonedModel = rawClone
	elseif rawClone:IsA("BasePart") then
		clonedModel = Instance.new("Model")
		rawClone.Parent = clonedModel
		clonedModel.PrimaryPart = rawClone
	else
		rawClone:Destroy()
		return nil, nil
	end

	if cloneName then
		clonedModel.Name = cloneName
	end

	-- 1. Eliminar cualquier Script o LocalScript interno del Toolbox
	for _, desc in ipairs(clonedModel:GetDescendants()) do
		if desc:IsA("Script") or desc:IsA("LocalScript") then
			desc:Destroy()
		end
	end

	-- 2. Resolver PrimaryPart / HumanoidRootPart
	local rootPart: BasePart? = clonedModel.PrimaryPart
		or (clonedModel:FindFirstChild("HumanoidRootPart", true) :: BasePart?)
		or (clonedModel:FindFirstChild("UpperTorso", true) :: BasePart?)
		or (clonedModel:FindFirstChild("Torso", true) :: BasePart?)

	if rootPart and not rootPart:IsA("BasePart") then
		rootPart = nil
	end
	if not rootPart then
		for _, desc in ipairs(clonedModel:GetDescendants()) do
			if desc:IsA("BasePart") then
				rootPart = desc
				break
			end
		end
	end

	if not rootPart then
		clonedModel:Destroy()
		return nil, nil
	end

	clonedModel.PrimaryPart = rootPart

	-- 3. Configurar física segura: CanCollide = false, Massless = true, solo root anclado
	for _, desc in ipairs(clonedModel:GetDescendants()) do
		if desc:IsA("BasePart") then
			desc.CanCollide = false
			desc.Massless = true
			desc.Anchored = (desc == rootPart)
		end
	end

	clonedModel:PivotTo(originCFrame)
	if scaleMultiplier and scaleMultiplier ~= 1 then
		pcall(function()
			clonedModel:ScaleTo(scaleMultiplier)
		end)
	end
	clonedModel.Parent = parent

	return clonedModel, rootPart
end

local function discoverJointsFromModel(model: Model): (JointMap, { [string]: CFrame })
	local joints: JointMap = {}
	local baseC0: { [string]: CFrame } = {}

	local function register(slot: string, m: Motor6D)
		if slot == "Root" and not joints.Root then
			joints.Root = m
			baseC0.Root = m.C0
		elseif slot == "Neck" and not joints.Neck then
			joints.Neck = m
			baseC0.Neck = m.C0
		elseif slot == "LeftShoulder" and not joints.LeftShoulder then
			joints.LeftShoulder = m
			baseC0.LeftShoulder = m.C0
		elseif slot == "RightShoulder" and not joints.RightShoulder then
			joints.RightShoulder = m
			baseC0.RightShoulder = m.C0
		elseif slot == "LeftElbow" and not joints.LeftElbow then
			joints.LeftElbow = m
			baseC0.LeftElbow = m.C0
		elseif slot == "RightElbow" and not joints.RightElbow then
			joints.RightElbow = m
			baseC0.RightElbow = m.C0
		elseif slot == "LeftHip" and not joints.LeftHip then
			joints.LeftHip = m
			baseC0.LeftHip = m.C0
		elseif slot == "RightHip" and not joints.RightHip then
			joints.RightHip = m
			baseC0.RightHip = m.C0
		end
	end

	for _, desc in ipairs(model:GetDescendants()) do
		if desc:IsA("Motor6D") then
			local n = string.lower(desc.Name)
			if n == "rootjoint" or n == "root" or n == "waist" then
				register("Root", desc)
			elseif n == "neck" then
				register("Neck", desc)
			elseif n == "leftshoulder" or n == "left shoulder" then
				register("LeftShoulder", desc)
			elseif n == "rightshoulder" or n == "right shoulder" then
				register("RightShoulder", desc)
			elseif n == "leftelbow" or n == "left elbow" then
				register("LeftElbow", desc)
			elseif n == "rightelbow" or n == "right elbow" then
				register("RightElbow", desc)
			elseif n == "lefthip" or n == "left hip" then
				register("LeftHip", desc)
			elseif n == "righthip" or n == "right hip" then
				register("RightHip", desc)
			end
		end
	end

	return joints, baseC0
end

local function attachAura(target: BasePart, colorA: Color3, colorB: Color3, rate: number): ()
	local aura = Instance.new("ParticleEmitter")
	aura.Name = "AnimeRigAura"
	aura.Color = ColorSequence.new(colorA, colorB)
	aura.Size = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 1.1),
		NumberSequenceKeypoint.new(0.6, 0.7),
		NumberSequenceKeypoint.new(1, 0),
	})
	aura.Transparency = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 0.35),
		NumberSequenceKeypoint.new(1, 1),
	})
	aura.Rate = rate
	aura.Lifetime = NumberRange.new(0.45, 0.85)
	aura.Speed = NumberRange.new(2.5, 6.5)
	aura.SpreadAngle = Vector2.new(32, 32)
	aura.LightEmission = 0.75
	aura.Parent = target

	local light = Instance.new("PointLight")
	light.Name = "AnimeRigLight"
	light.Color = colorA
	light.Brightness = 1.8
	light.Range = 18
	light.Parent = target
end

local function addHairAndFaceDetails(
	model: Model,
	head: BasePart,
	palette: CharacterPalette,
	characterId: CharacterId
): ()
	-- Ojos expresivos (o venda de Gojo)
	if characterId == "GOJO" then
		local blindfold = makeBodyPart(
			model,
			"Blindfold",
			Vector3.new(1.52, 0.48, 1.52),
			Color3.fromRGB(22, 26, 36),
			Enum.Material.Fabric
		)
		weldPart(head, blindfold, CFrame.new(0, 0.1, -0.04))
	else
		for _, xSide in ipairs({ -0.32, 0.32 }) do
			local eye = makeBodyPart(
				model,
				"Eye",
				Vector3.new(0.24, 0.2, 0.12),
				palette.eyeColor,
				if characterId == "MADARA" or characterId == "SASUKE"
					then Enum.Material.Neon
					else Enum.Material.SmoothPlastic
			)
			weldPart(head, eye, CFrame.new(xSide, 0.08, -0.72))
		end
	end

	-- Accesorios faciales específicos
	if characterId == "NARUTO" then
		-- Banda ninja de Konoha
		local band = makeBodyPart(
			model,
			"Headband",
			Vector3.new(1.52, 0.34, 1.52),
			Color3.fromRGB(46, 58, 86),
			Enum.Material.Fabric
		)
		weldPart(head, band, CFrame.new(0, 0.44, 0))
		local plate = makeBodyPart(
			model,
			"HeadbandPlate",
			Vector3.new(0.86, 0.28, 0.14),
			Color3.fromRGB(186, 196, 208),
			Enum.Material.Metal
		)
		weldPart(head, plate, CFrame.new(0, 0.44, -0.74))
	elseif characterId == "DEIDARA" then
		-- Monóculo / visor en el ojo izquierdo
		local scope = makeBodyPart(
			model,
			"EyeScope",
			Vector3.new(0.42, 0.34, 0.22),
			Color3.fromRGB(108, 118, 134),
			Enum.Material.Metal
		)
		weldPart(head, scope, CFrame.new(-0.34, 0.08, -0.76))
	elseif characterId == "HAKU" then
		-- Máscara cazador ANBU de la Niebla
		local mask = makeBodyPart(
			model,
			"AnbuMask",
			Vector3.new(1.18, 1.12, 0.24),
			Color3.fromRGB(238, 242, 248),
			Enum.Material.SmoothPlastic
		)
		weldPart(head, mask, CFrame.new(0, 0.04, -0.68))
		local stripe = makeBodyPart(
			model,
			"MaskStripe",
			Vector3.new(0.92, 0.14, 0.1),
			Color3.fromRGB(116, 158, 188),
			Enum.Material.SmoothPlastic
		)
		weldPart(head, stripe, CFrame.new(0, 0.32, -0.78))
	end

	-- Cabello según estilo del personaje
	local style = palette.hairStyle
	if style == "SPIKY_UP" or style == "GOJO_UP" then
		local hairMat = if characterId == "GOKU" then Enum.Material.Neon else Enum.Material.SmoothPlastic
		for i = -2, 2 do
			local spike = makeBodyPart(
				model,
				"HairSpike_" .. tostring(i),
				Vector3.new(0.56, 1.25 + (if i == 0 then 0.28 else 0), 0.58),
				palette.hair,
				hairMat
			)
			weldPart(
				head,
				spike,
				CFrame.new(i * 0.32, 0.85, 0.06) * CFrame.Angles(math.rad(-14), 0, math.rad(-i * 18))
			)
		end
		local backCap = makeBodyPart(model, "HairBack", Vector3.new(1.45, 1.05, 0.72), palette.hair, hairMat)
		weldPart(head, backCap, CFrame.new(0, 0.25, 0.45))
	elseif style == "SPIKY_NARUTO" then
		for i = -2, 2 do
			local spike = makeBodyPart(
				model,
				"NarutoSpike_" .. tostring(i),
				Vector3.new(0.54, 0.95, 0.56),
				palette.hair
			)
			weldPart(
				head,
				spike,
				CFrame.new(i * 0.34, 0.82, 0.02) * CFrame.Angles(math.rad(-22), 0, math.rad(-i * 22))
			)
		end
	elseif style == "LONG_BACK" then
		-- Cabello largo y puntiagudo hacia atrás (Madara)
		local crown = makeBodyPart(model, "HairCrown", Vector3.new(1.62, 0.78, 1.56), palette.hair)
		weldPart(head, crown, CFrame.new(0, 0.58, 0.12))
		for i = -2, 2 do
			local lock = makeBodyPart(model, "MadaraLock_" .. tostring(i), Vector3.new(0.52, 2.25, 0.56), palette.hair)
			weldPart(
				head,
				lock,
				CFrame.new(i * 0.34, -0.35, 0.68) * CFrame.Angles(math.rad(16), 0, math.rad(-i * 10))
			)
		end
	elseif style == "DEIDARA" then
		local topHair = makeBodyPart(model, "DeidaraTop", Vector3.new(1.56, 0.74, 1.52), palette.hair)
		weldPart(head, topHair, CFrame.new(0, 0.56, 0.06))
		local bangs = makeBodyPart(model, "DeidaraBangs", Vector3.new(0.7, 1.05, 0.34), palette.hair)
		weldPart(head, bangs, CFrame.new(0.36, 0.1, -0.68) * CFrame.Angles(0, 0, math.rad(-14)))
		local ponytail = makeBodyPart(model, "DeidaraPonytail", Vector3.new(0.58, 1.85, 0.58), palette.hair)
		weldPart(head, ponytail, CFrame.new(0, 0.9, 0.72) * CFrame.Angles(math.rad(-35), 0, 0))
	elseif style == "SASUKE" then
		local topCap = makeBodyPart(model, "SasukeCap", Vector3.new(1.52, 0.72, 1.48), palette.hair)
		weldPart(head, topCap, CFrame.new(0, 0.55, 0.08))
		for i = -1, 1 do
			local backSpike = makeBodyPart(model, "SasukeSpike_" .. tostring(i), Vector3.new(0.56, 0.95, 0.72), palette.hair)
			weldPart(
				head,
				backSpike,
				CFrame.new(i * 0.42, 0.35, 0.78) * CFrame.Angles(math.rad(42), 0, math.rad(-i * 18))
			)
		end
	elseif style == "HAKU" then
		local topCap = makeBodyPart(model, "HakuHair", Vector3.new(1.56, 0.85, 1.56), palette.hair)
		weldPart(head, topCap, CFrame.new(0, 0.5, 0.1))
		local bun = makeBodyPart(model, "HakuBun", Vector3.new(0.75, 0.75, 0.75), palette.hair, nil, Enum.PartType.Ball)
		weldPart(head, bun, CFrame.new(0, 0.95, 0.45))
	elseif style == "BALD_DOTS" then
		-- 6 puntos clásicos en la frente de Krillin
		for row = 0, 1 do
			for col = -1, 1 do
				local dot = makeBodyPart(model, "Dot", Vector3.new(0.11, 0.11, 0.08), Color3.fromRGB(122, 82, 58))
				weldPart(head, dot, CFrame.new(col * 0.22, 0.36 + row * 0.2, -0.74))
			end
		end
	elseif style == "BUU_ANTENNA" then
		local antennaBase = makeBodyPart(model, "BuuAntenna1", Vector3.new(0.42, 0.9, 0.42), palette.hair)
		weldPart(head, antennaBase, CFrame.new(0, 0.95, 0.15) * CFrame.Angles(math.rad(-25), 0, 0))
		local antennaTip = makeBodyPart(model, "BuuAntenna2", Vector3.new(0.32, 0.85, 0.32), palette.hair)
		weldPart(head, antennaTip, CFrame.new(0, 1.25, 0.58) * CFrame.Angles(math.rad(-75), 0, 0))
	end
end

local function addOutfitAndProps(
	model: Model,
	root: BasePart,
	torso: BasePart,
	palette: CharacterPalette,
	characterId: CharacterId,
	orbitProps: { { part: BasePart, radius: number, height: number, speed: number, phase: number } }
): ()
	-- Cinturón / faja base
	local belt = makeBodyPart(model, "Belt", Vector3.new(2.26, 0.45, 1.26), palette.secondary)
	weldPart(torso, belt, CFrame.new(0, -0.95, 0))

	if characterId == "GOKU" then
		-- Cuello azul clásico de Goku + 7 Esferas del Dragón orbitando
		local collar = makeBodyPart(model, "UnderShirt", Vector3.new(1.5, 0.45, 1.2), palette.secondary)
		weldPart(torso, collar, CFrame.new(0, 1.1, 0))

		for i = 1, 7 do
			local ball = Instance.new("Part")
			ball.Name = "DragonBall_" .. tostring(i)
			ball.Shape = Enum.PartType.Ball
			ball.Size = Vector3.new(0.85, 0.85, 0.85)
			ball.Color = Color3.fromRGB(238, 152, 46)
			ball.Material = Enum.Material.Neon
			ball.Transparency = 0.12
			ball.Anchored = true
			ball.CanCollide = false
			ball.CFrame = root.CFrame * CFrame.new(3.2, 0, 0)
			ball.Parent = model

			local starCore = Instance.new("Part")
			starCore.Name = "StarCore"
			starCore.Shape = Enum.PartType.Ball
			starCore.Size = Vector3.new(0.32, 0.32, 0.32)
			starCore.Color = Color3.fromRGB(214, 62, 54)
			starCore.Material = Enum.Material.Neon
			starCore.Anchored = false
			starCore.CanCollide = false
			starCore.Massless = true
			starCore.Parent = model
			weldPart(ball, starCore, CFrame.new(0, 0, 0))

			table.insert(orbitProps, {
				part = ball,
				radius = 3.6,
				height = 0.6 + ((i % 3) - 1) * 0.45,
				speed = 1.6,
				phase = (math.pi * 2 / 7) * i,
			})
		end
	elseif characterId == "NARUTO" then
		local shoulderAccent = makeBodyPart(model, "JacketTop", Vector3.new(2.26, 0.72, 1.24), palette.secondary)
		weldPart(torso, shoulderAccent, CFrame.new(0, 0.92, 0))
		local spiralBack = makeBodyPart(
			model,
			"UzumakiCrest",
			Vector3.new(0.85, 0.85, 0.14),
			Color3.fromRGB(214, 72, 66),
			Enum.Material.SmoothPlastic,
			Enum.PartType.Cylinder
		)
		weldPart(torso, spiralBack, CFrame.new(0, 0.1, 0.62) * CFrame.Angles(0, math.rad(90), 0))
	elseif characterId == "GOJO" then
		local highCollar = makeBodyPart(model, "HighCollar", Vector3.new(1.75, 0.55, 1.32), palette.torso)
		weldPart(torso, highCollar, CFrame.new(0, 1.25, 0))

		-- Dos orbes Rojo/Azul (Limitless) orbitando
		for idx, orbColor in ipairs({ Color3.fromRGB(96, 182, 228), Color3.fromRGB(208, 92, 102) }) do
			local orb = Instance.new("Part")
			orb.Name = "LimitlessOrb_" .. tostring(idx)
			orb.Shape = Enum.PartType.Ball
			orb.Size = Vector3.new(0.72, 0.72, 0.72)
			orb.Color = orbColor
			orb.Material = Enum.Material.Neon
			orb.Anchored = true
			orb.CanCollide = false
			orb.CFrame = root.CFrame * CFrame.new(2.8, 1.2, 0)
			orb.Parent = model

			table.insert(orbitProps, {
				part = orb,
				radius = 2.9,
				height = 1.0,
				speed = 2.1,
				phase = idx * math.pi,
			})
		end
	elseif characterId == "MADARA" then
		-- Hombreras y placas de armadura samurái carmesí
		for _, side in ipairs({ -1.35, 1.35 }) do
			local pauldron = makeBodyPart(model, "ArmorPauldron", Vector3.new(0.95, 0.35, 1.35), palette.torso, Enum.Material.Metal)
			weldPart(torso, pauldron, CFrame.new(side, 1.05, 0) * CFrame.Angles(0, 0, math.rad(side * -14)))
		end
		-- Costillas translúcidas de Susanoo
		for _, side in ipairs({ -1.75, 1.75 }) do
			local rib = makeBodyPart(model, "SusanooRib", Vector3.new(0.32, 3.2, 0.45), palette.accent, Enum.Material.Neon)
			rib.Transparency = 0.45
			weldPart(torso, rib, CFrame.new(side, 0.2, 0.35) * CFrame.Angles(0, 0, math.rad(side * 12)))
		end
	elseif characterId == "DEIDARA" then
		-- Nubes rojas de Akatsuki sobre la capa
		local collar = makeBodyPart(model, "AkatsukiCollar", Vector3.new(2.0, 0.65, 1.45), palette.torso)
		weldPart(torso, collar, CFrame.new(0, 1.22, 0.08))
		local cloudFront = makeBodyPart(model, "AkatsukiCloud", Vector3.new(0.75, 0.42, 0.14), palette.secondary)
		weldPart(torso, cloudFront, CFrame.new(-0.45, 0.15, -0.62))
		local pouch = makeBodyPart(model, "ClayPouch", Vector3.new(0.55, 0.65, 0.55), Color3.fromRGB(168, 140, 108))
		weldPart(torso, pouch, CFrame.new(1.18, -0.9, 0.15))
	elseif characterId == "SASUKE" then
		local rope = makeBodyPart(model, "PurpleRope", Vector3.new(2.42, 0.55, 1.38), palette.secondary)
		weldPart(torso, rope, CFrame.new(0, -0.9, 0))
		for _, side in ipairs({ -1.65, 1.65 }) do
			local rib = makeBodyPart(model, "SasukeSusanooRib", Vector3.new(0.28, 2.8, 0.42), palette.accent, Enum.Material.Neon)
			rib.Transparency = 0.48
			weldPart(torso, rib, CFrame.new(side, 0.15, 0.35) * CFrame.Angles(0, 0, math.rad(side * 10)))
		end
	elseif characterId == "HAKU" then
		-- Espejos de hielo cristalinos flotando en órbita
		for i = 1, 3 do
			local mirror = Instance.new("Part")
			mirror.Name = "IceMirror_" .. tostring(i)
			mirror.Size = Vector3.new(1.3, 2.1, 0.18)
			mirror.Color = Color3.fromRGB(178, 224, 244)
			mirror.Material = Enum.Material.Glass
			mirror.Transparency = 0.32
			mirror.Anchored = true
			mirror.CanCollide = false
			mirror.CFrame = root.CFrame * CFrame.new(0, 1.2, 2.8)
			mirror.Parent = model

			table.insert(orbitProps, {
				part = mirror,
				radius = 3.1,
				height = 0.9,
				speed = 1.15,
				phase = (math.pi * 2 / 3) * i,
			})
		end
	elseif characterId == "MAJIN_BUU" then
		local cape = makeBodyPart(model, "BuuCape", Vector3.new(2.4, 2.8, 0.22), palette.secondary, Enum.Material.Fabric)
		weldPart(torso, cape, CFrame.new(0, -0.15, 0.72) * CFrame.Angles(math.rad(12), 0, 0))
		local buckle = makeBodyPart(model, "MajinBuckle", Vector3.new(0.7, 0.52, 0.2), Color3.fromRGB(224, 186, 78), Enum.Material.Metal)
		weldPart(torso, buckle, CFrame.new(0, -0.95, -0.62))
	end
end

--[[
	Construye (o clona desde ReplicatedStorage.CustomModels) un rig articulado con Motor6D.
]]
function AnimeRigs.spawn(
	characterId: CharacterId,
	originCFrame: CFrame,
	parent: Instance,
	scaleMultiplier: number?
): RigHandle
	local palette = PALETTES[characterId]
	local customTemplate = findCustomModelTemplate(characterId)

	if customTemplate then
		local cloned, rootPart = AnimeRigs.prepareSafeCustomClone(
			customTemplate,
			originCFrame,
			parent,
			scaleMultiplier,
			"AnimeRig_" .. characterId
		)

		if cloned and rootPart then
			local joints, baseC0 = discoverJointsFromModel(cloned)
			local torsoPart = (cloned:FindFirstChild("UpperTorso", true)
				or cloned:FindFirstChild("Torso", true)
				or rootPart) :: BasePart
			local headPart = cloned:FindFirstChild("Head", true)
			local rightHand = cloned:FindFirstChild("RightHand", true) or cloned:FindFirstChild("Right Arm", true)
			local leftHand = cloned:FindFirstChild("LeftHand", true) or cloned:FindFirstChild("Left Arm", true)

			attachAura(torsoPart, palette.auraA, palette.auraB, 22)

			return {
				characterId = characterId,
				model = cloned,
				root = rootPart,
				torso = torsoPart,
				head = if headPart and headPart:IsA("BasePart") then headPart else nil,
				rightHand = if rightHand and rightHand:IsA("BasePart") then rightHand else nil,
				leftHand = if leftHand and leftHand:IsA("BasePart") then leftHand else nil,
				joints = joints,
				baseC0 = baseC0,
				orbitProps = {},
				isCustom = true,
				accentColor = palette.accent,
			}
		end
	end

	-- Rig procedural de respaldo estilizado con proporciones R15, SpecialMesh y luces
	local model = Instance.new("Model")
	model.Name = "AnimeRig_" .. characterId

	local root = Instance.new("Part")
	root.Name = "HumanoidRootPart"
	root.Size = Vector3.new(2, 2, 1)
	root.CFrame = originCFrame
	root.Transparency = 1
	root.Anchored = true
	root.CanCollide = false
	root.Massless = true
	root.Parent = model

	-- Torso R15 (UpperTorso + LowerTorso con SpecialMesh estilizado)
	local torso = makeBodyPart(model, "UpperTorso", Vector3.new(2.05, 1.75, 1.12), palette.torso)
	torso.CFrame = originCFrame * CFrame.new(0, 0.35, 0)
	applySpecialMesh(torso, Enum.MeshType.Torso, Vector3.new(1.04, 1.02, 1.0))

	local lowerTorso = makeBodyPart(model, "LowerTorso", Vector3.new(1.9, 0.78, 1.05), palette.pants)
	weldPart(torso, lowerTorso, CFrame.new(0, -1.18, 0))
	applySpecialMesh(lowerTorso, Enum.MeshType.Brick, Vector3.new(1.0, 1.0, 1.0))

	-- Cabeza estilizada R15 con SpecialMesh tipo Head + iluminación suave de acento
	local head = makeBodyPart(model, "Head", Vector3.new(1.38, 1.38, 1.38), palette.skin)
	head.CFrame = originCFrame * CFrame.new(0, 2.08, 0)
	applySpecialMesh(head, Enum.MeshType.Head, Vector3.new(1.14, 1.12, 1.14))

	local headRimLight = Instance.new("PointLight")
	headRimLight.Name = "RigRimLight"
	headRimLight.Color = palette.accent
	headRimLight.Brightness = 1.4
	headRimLight.Range = 12
	headRimLight.Parent = head

	local armColor = if characterId == "GOKU" or characterId == "KRILLIN" or characterId == "MAJIN_BUU"
		then palette.skin
		else palette.torso

	-- Brazos R15 (UpperArm + LowerArm redondeados con SpecialMesh)
	local leftUpper = makeBodyPart(model, "LeftUpperArm", Vector3.new(0.72, 1.18, 0.72), armColor)
	applySpecialMesh(leftUpper, Enum.MeshType.Cylinder, Vector3.new(1.0, 1.0, 1.0))
	local leftLower = makeBodyPart(model, "LeftLowerArm", Vector3.new(0.64, 1.12, 0.64), palette.skin)
	applySpecialMesh(leftLower, Enum.MeshType.Head, Vector3.new(1.0, 1.06, 1.0))

	local rightUpper = makeBodyPart(model, "RightUpperArm", Vector3.new(0.72, 1.18, 0.72), armColor)
	applySpecialMesh(rightUpper, Enum.MeshType.Cylinder, Vector3.new(1.0, 1.0, 1.0))
	local rightLower = makeBodyPart(model, "RightLowerArm", Vector3.new(0.64, 1.12, 0.64), palette.skin)
	applySpecialMesh(rightLower, Enum.MeshType.Head, Vector3.new(1.0, 1.06, 1.0))

	-- Muñequeras características
	if characterId == "GOKU" or characterId == "KRILLIN" or characterId == "GOJO" then
		local lWrist = makeBodyPart(model, "LeftWrist", Vector3.new(0.72, 0.34, 0.72), palette.secondary)
		applySpecialMesh(lWrist, Enum.MeshType.Head, Vector3.new(1.06, 1.0, 1.06))
		weldPart(leftLower, lWrist, CFrame.new(0, -0.35, 0))
		local rWrist = makeBodyPart(model, "RightWrist", Vector3.new(0.72, 0.34, 0.72), palette.secondary)
		applySpecialMesh(rWrist, Enum.MeshType.Head, Vector3.new(1.06, 1.0, 1.06))
		weldPart(rightLower, rWrist, CFrame.new(0, -0.35, 0))
	end

	-- Piernas R15 (UpperLeg + LowerLeg estilizadas con SpecialMesh)
	local leftLeg = makeBodyPart(model, "LeftUpperLeg", Vector3.new(0.84, 1.25, 0.84), palette.pants)
	applySpecialMesh(leftLeg, Enum.MeshType.Head, Vector3.new(1.04, 1.04, 1.04))
	local leftLowerLeg = makeBodyPart(model, "LeftLowerLeg", Vector3.new(0.76, 1.15, 0.76), palette.pants)
	applySpecialMesh(leftLowerLeg, Enum.MeshType.Head, Vector3.new(1.0, 1.04, 1.0))
	weldPart(leftLeg, leftLowerLeg, CFrame.new(0, -1.08, 0))

	local rightLeg = makeBodyPart(model, "RightUpperLeg", Vector3.new(0.84, 1.25, 0.84), palette.pants)
	applySpecialMesh(rightLeg, Enum.MeshType.Head, Vector3.new(1.04, 1.04, 1.04))
	local rightLowerLeg = makeBodyPart(model, "RightLowerLeg", Vector3.new(0.76, 1.15, 0.76), palette.pants)
	applySpecialMesh(rightLowerLeg, Enum.MeshType.Head, Vector3.new(1.0, 1.04, 1.0))
	weldPart(rightLeg, rightLowerLeg, CFrame.new(0, -1.08, 0))

	-- Botas estilizadas
	local bootColor = if characterId == "GOKU" then palette.secondary else Color3.fromRGB(38, 42, 52)
	local lBoot = makeBodyPart(model, "LeftFoot", Vector3.new(0.88, 0.58, 1.12), bootColor)
	applySpecialMesh(lBoot, Enum.MeshType.Head, Vector3.new(1.05, 1.0, 1.08))
	weldPart(leftLowerLeg, lBoot, CFrame.new(0, -0.62, -0.1))
	local rBoot = makeBodyPart(model, "RightFoot", Vector3.new(0.88, 0.58, 1.12), bootColor)
	applySpecialMesh(rBoot, Enum.MeshType.Head, Vector3.new(1.05, 1.0, 1.08))
	weldPart(rightLowerLeg, rBoot, CFrame.new(0, -0.62, -0.1))

	-- Articulaciones Motor6D (proporciones R15 precisas)
	local rootJoint = createMotor("RootJoint", root, torso, CFrame.new(0, 0.35, 0), CFrame.new(0, 0, 0))
	local neck = createMotor("Neck", torso, head, CFrame.new(0, 0.92, 0), CFrame.new(0, -0.72, 0))

	local leftShoulder = createMotor(
		"LeftShoulder",
		torso,
		leftUpper,
		CFrame.new(-1.38, 0.62, 0),
		CFrame.new(0, 0.48, 0)
	)
	local leftElbow = createMotor(
		"LeftElbow",
		leftUpper,
		leftLower,
		CFrame.new(0, -0.54, 0),
		CFrame.new(0, 0.48, 0)
	)

	local rightShoulder = createMotor(
		"RightShoulder",
		torso,
		rightUpper,
		CFrame.new(1.38, 0.62, 0),
		CFrame.new(0, 0.48, 0)
	)
	local rightElbow = createMotor(
		"RightElbow",
		rightUpper,
		rightLower,
		CFrame.new(0, -0.54, 0),
		CFrame.new(0, 0.48, 0)
	)

	local leftHip = createMotor("LeftHip", torso, leftLeg, CFrame.new(-0.52, -1.52, 0), CFrame.new(0, 0.58, 0))
	local rightHip = createMotor("RightHip", torso, rightLeg, CFrame.new(0.52, -1.52, 0), CFrame.new(0, 0.58, 0))

	local orbitProps: { { part: BasePart, radius: number, height: number, speed: number, phase: number } } = {}

	addHairAndFaceDetails(model, head, palette, characterId)
	addOutfitAndProps(model, root, torso, palette, characterId, orbitProps)
	attachAura(torso, palette.auraA, palette.auraB, 22)

	model.PrimaryPart = root
	model.Parent = parent

	if scaleMultiplier and scaleMultiplier ~= 1 then
		pcall(function()
			model:ScaleTo(scaleMultiplier)
		end)
	end

	local joints: JointMap = {
		Root = rootJoint,
		Neck = neck,
		LeftShoulder = leftShoulder,
		RightShoulder = rightShoulder,
		LeftElbow = leftElbow,
		RightElbow = rightElbow,
		LeftHip = leftHip,
		RightHip = rightHip,
	}

	local baseC0: { [string]: CFrame } = {
		Root = rootJoint.C0,
		Neck = neck.C0,
		LeftShoulder = leftShoulder.C0,
		RightShoulder = rightShoulder.C0,
		LeftElbow = leftElbow.C0,
		RightElbow = rightElbow.C0,
		LeftHip = leftHip.C0,
		RightHip = rightHip.C0,
	}

	return {
		characterId = characterId,
		model = model,
		root = root,
		torso = torso,
		head = head,
		rightHand = rightLower,
		leftHand = leftLower,
		joints = joints,
		baseC0 = baseC0,
		orbitProps = orbitProps,
		isCustom = false,
		accentColor = palette.accent,
	}
end

--[[
	Anima suavemente los Motor6D del rig aplicando offsets relativos a su C0 original.
]]
function AnimeRigs.tweenPose(
	rig: RigHandle,
	targets: PoseTargets,
	duration: number,
	style: Enum.EasingStyle?,
	direction: Enum.EasingDirection?
): ()
	local info = TweenInfo.new(
		duration,
		style or Enum.EasingStyle.Quad,
		direction or Enum.EasingDirection.Out
	)

	local function applyJoint(slotName: string, motor: Motor6D?, deltaCF: CFrame?)
		if not motor or not deltaCF or not motor.Parent then
			return
		end
		local originC0 = rig.baseC0[slotName] or motor.C0
		TweenService:Create(motor, info, { C0 = originC0 * deltaCF }):Play()
	end

	applyJoint("Root", rig.joints.Root, targets.Root)
	applyJoint("Neck", rig.joints.Neck, targets.Neck)
	applyJoint("LeftShoulder", rig.joints.LeftShoulder, targets.LeftShoulder)
	applyJoint("RightShoulder", rig.joints.RightShoulder, targets.RightShoulder)
	applyJoint("LeftElbow", rig.joints.LeftElbow, targets.LeftElbow)
	applyJoint("RightElbow", rig.joints.RightElbow, targets.RightElbow)
	applyJoint("LeftHip", rig.joints.LeftHip, targets.LeftHip)
	applyJoint("RightHip", rig.joints.RightHip, targets.RightHip)
end

--[[
	Actualiza la animación continua de levitación, respiración suave y props en órbita
	(usado tanto para figuras exhibidas en el Lobby como durante efectos activos).
]]
function AnimeRigs.updateIdle(rig: RigHandle, baseCFrame: CFrame, t: number, phaseOffset: number): ()
	if not rig.model.Parent or not rig.root.Parent then
		return
	end

	local bobY = math.sin(t * 2.1 + phaseOffset) * 0.55
	local yawSway = math.sin(t * 0.9 + phaseOffset) * math.rad(7)
	local currentRootCF = baseCFrame * CFrame.new(0, bobY, 0) * CFrame.Angles(0, yawSway, 0)
	rig.root.CFrame = currentRootCF

	-- Respiración y balanceo suave en articulaciones Motor6D
	local breathe = math.sin(t * 2.6 + phaseOffset)
	if rig.joints.LeftShoulder and rig.baseC0.LeftShoulder then
		rig.joints.LeftShoulder.C0 = rig.baseC0.LeftShoulder
			* CFrame.Angles(math.rad(6 + breathe * 5), 0, math.rad(-10 - breathe * 4))
	end
	if rig.joints.RightShoulder and rig.baseC0.RightShoulder then
		rig.joints.RightShoulder.C0 = rig.baseC0.RightShoulder
			* CFrame.Angles(math.rad(6 - breathe * 5), 0, math.rad(10 + breathe * 4))
	end
	if rig.joints.Neck and rig.baseC0.Neck then
		rig.joints.Neck.C0 = rig.baseC0.Neck * CFrame.Angles(math.rad(breathe * 4), math.rad(math.sin(t * 1.1 + phaseOffset) * 8), 0)
	end
	if rig.joints.LeftHip and rig.baseC0.LeftHip then
		rig.joints.LeftHip.C0 = rig.baseC0.LeftHip * CFrame.Angles(math.rad(-8 + breathe * 4), 0, math.rad(-4))
	end
	if rig.joints.RightHip and rig.baseC0.RightHip then
		rig.joints.RightHip.C0 = rig.baseC0.RightHip * CFrame.Angles(math.rad(8 - breathe * 4), 0, math.rad(4))
	end

	-- Órbita suave de props icónicos (Esferas del Dragón, Orbes de Gojo, Espejos de Hielo)
	for _, prop in ipairs(rig.orbitProps) do
		if prop.part.Parent then
			local a = t * prop.speed + prop.phase
			local offset = Vector3.new(
				math.cos(a) * prop.radius,
				prop.height + math.sin(a * 1.8) * 0.35,
				math.sin(a) * prop.radius
			)
			prop.part.CFrame = CFrame.new(currentRootCF.Position + offset) * CFrame.Angles(0, -a, 0)
		end
	end
end

--[[
	Construye una Nube Voladora (Kinto-Un) estilizada de múltiples puffs dorados.
]]
function AnimeRigs.buildNimbusCloud(position: Vector3, parent: Instance): (Model, BasePart)
	local cloudModel = Instance.new("Model")
	cloudModel.Name = "KintoUnCloud"

	local core = Instance.new("Part")
	core.Name = "CloudCore"
	core.Shape = Enum.PartType.Ball
	core.Size = Vector3.new(6.2, 2.4, 6.2)
	core.CFrame = CFrame.new(position)
	core.Color = Color3.fromRGB(242, 202, 82)
	core.Material = Enum.Material.SmoothPlastic
	core.Anchored = true
	core.CanCollide = false
	core.Parent = cloudModel

	local puffs = {
		{ offset = Vector3.new(-2.4, 0.2, 0.6), size = Vector3.new(3.6, 2.0, 3.6) },
		{ offset = Vector3.new(2.4, 0.2, 0.6), size = Vector3.new(3.6, 2.0, 3.6) },
		{ offset = Vector3.new(0, 0.35, -2.2), size = Vector3.new(4.2, 2.1, 4.2) },
		{ offset = Vector3.new(0, 0.1, 2.6), size = Vector3.new(3.2, 1.6, 4.4) },
	}
	for idx, p in ipairs(puffs) do
		local puff = makeBodyPart(
			cloudModel,
			"Puff_" .. tostring(idx),
			p.size,
			Color3.fromRGB(248, 218, 114),
			Enum.Material.SmoothPlastic,
			Enum.PartType.Ball
		)
		weldPart(core, puff, CFrame.new(p.offset))
	end

	local trail = Instance.new("ParticleEmitter")
	trail.Color = ColorSequence.new(Color3.fromRGB(242, 202, 82), Color3.fromRGB(248, 250, 252))
	trail.Rate = 38
	trail.Lifetime = NumberRange.new(0.4, 0.8)
	trail.Speed = NumberRange.new(1, 3)
	trail.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 1.2), NumberSequenceKeypoint.new(1, 0) })
	trail.LightEmission = 0.7
	trail.Parent = core

	cloudModel.PrimaryPart = core
	cloudModel.Parent = parent
	return cloudModel, core
end

--[[
	Construye el Pájaro de Arcilla Blanca de Deidara.
]]
function AnimeRigs.buildClayBird(originCF: CFrame, parent: Instance): (Model, BasePart)
	local bird = Instance.new("Model")
	bird.Name = "DeidaraClayBird"

	local body = Instance.new("Part")
	body.Name = "BirdBody"
	body.Size = Vector3.new(3.2, 1.1, 6.4)
	body.CFrame = originCF
	body.Color = Color3.fromRGB(238, 236, 230)
	body.Material = Enum.Material.SmoothPlastic
	body.Anchored = true
	body.CanCollide = false
	body.Parent = bird

	local leftWing = makeBodyPart(bird, "LeftWing", Vector3.new(5.2, 0.35, 2.6), Color3.fromRGB(242, 240, 235))
	weldPart(body, leftWing, CFrame.new(-3.8, 0.25, 0) * CFrame.Angles(0, math.rad(12), math.rad(10)))

	local rightWing = makeBodyPart(bird, "RightWing", Vector3.new(5.2, 0.35, 2.6), Color3.fromRGB(242, 240, 235))
	weldPart(body, rightWing, CFrame.new(3.8, 0.25, 0) * CFrame.Angles(0, math.rad(-12), math.rad(-10)))

	local beak = makeBodyPart(bird, "Beak", Vector3.new(1.1, 0.7, 1.8), Color3.fromRGB(224, 222, 214))
	weldPart(body, beak, CFrame.new(0, 0.2, -3.7))

	bird.PrimaryPart = body
	bird.Parent = parent
	return bird, body
end

function AnimeRigs.getDisplayName(characterId: CharacterId): string
	return PALETTES[characterId].displayName
end

return AnimeRigs
