--!strict
--[[
	RigAnimator.luau — Controlador Universal de Animación Procedural para los 21 Modelos `.rbxm`
	==============================================================================================
	Normaliza, prepara y anima en tiempo real (`RunService.Heartbeat` + `TweenService`) todos
	los personajes y efectos `.rbxm` almacenados en `ReplicatedStorage.CustomModels`:

	  - 15 Personajes: Sukuna, Golden Frieza, Majin Buu, Madara, Deidara, Douma, Akaza,
	    Muzan, Kokushibo, Goku, Rengoku, Gojo, Shinobu, Naruto y Gyomei.
	  - 6 Efectos `.rbxm`: Kamekameha, Meteorito, Gojo aura, Rengoku efecto, Sayayin, Sukuna aura.

	Capacidades clave:
	  1. Normalización automática de altura (~5.5 a 6.5 studs para personajes) respetando
	     proporciones originales, limpieza de scripts/animadores internos del Toolbox,
	     `CanCollide = false`, `Massless = true` y anclaje exclusivo de `HumanoidRootPart`/`PrimaryPart`.
	  2. Soporte universal de esqueletos:
	     - Rigs con `Motor6D` (R15 y R6): anima `Motor6D.Transform` en tiempo real con
	       respiración, balanceo de brazos/piernas en levitación y poses de ataque/bendición.
	     - Mallas soldadas sin `Motor6D`: asegura soldadura completa a `PrimaryPart` y anima
	       mediante `PivotTo` (levitación, inclinación de carga, embestida, giro de tajo y pulso).
	  3. Seguimiento fluido mirando siempre al jugador objetivo (`CFrame.lookAt`), entrada
	     dinámica con destello/humo y limpieza garantizada con `Debris` para mantener 60 FPS.
]]

local Debris = game:GetService("Debris")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")
local Workspace = game:GetService("Workspace")

local AnimeRigs = require(script.Parent:WaitForChild("AnimeRigs") :: ModuleScript)

export type HeroOrVillainId =
	"SUKUNA"
	| "GOLDEN_FRIEZA"
	| "MAJIN_BUU"
	| "MADARA"
	| "DEIDARA"
	| "DOUMA"
	| "AKAZA"
	| "MUZAN"
	| "KOKUSHIBO"
	| "GOKU"
	| "RENGOKU"
	| "GOJO"
	| "SHINOBU"
	| "NARUTO"
	| "GYOMEI"

export type EffectModelId =
	"KAMEHAMEHA"
	| "METEORITO"
	| "GOJO_AURA"
	| "RENGOKU_EFECTO"
	| "SAYAYIN"
	| "SUKUNA_AURA"

export type PoseName =
	"IDLE"
	| "KAMEHAMEHA_CHARGE"
	| "BOTH_ARMS_FORWARD"
	| "POINT_HAND"
	| "RAISE_SKY"
	| "SLASH_WINDUP"
	| "SLASH_STRIKE"
	| "GROUND_SLAM"
	| "CLONE_SEAL"

type JointSlot =
	"Root"
	| "Waist"
	| "Neck"
	| "LeftShoulder"
	| "RightShoulder"
	| "LeftElbow"
	| "RightElbow"
	| "LeftHip"
	| "RightHip"
	| "LeftKnee"
	| "RightKnee"

type JointTable = { [JointSlot]: Motor6D? }

-- Ángulos semánticos en grados (pitch X, yaw Y, roll Z) en espacio de personaje estándar (R15)
type SemanticAngles = { number } -- { pitchDeg, yawDeg, rollDeg }
type SemanticPose = { [JointSlot]: SemanticAngles }

type CharacterSpec = {
	displayName: string,
	aliases: { string },
	targetHeight: number,
	accentColor: Color3,
	secondaryColor: Color3,
	fallbackId: AnimeRigs.CharacterId,
}

type EffectSpec = {
	aliases: { string },
	defaultHeight: number,
	accentColor: Color3,
}

export type AnimatedRig = {
	id: HeroOrVillainId,
	model: Model,
	root: BasePart,
	torso: BasePart,
	hasMotor6D: boolean,
	isR6: boolean,
	joints: JointTable,
	accentColor: Color3,
	secondaryColor: Color3,
	baseScale: number,
	currentScale: number,
	-- Estado dinámico de movimiento y pose
	anchorCFrame: CFrame,
	targetCFrame: CFrame,
	lookTarget: (() -> Vector3?)?,
	poseName: PoseName,
	poseBlendStart: number,
	poseBlendDuration: number,
	fromTransforms: { [JointSlot]: CFrame },
	currentTransforms: { [JointSlot]: CFrame },
	meshOffset: CFrame,
	targetMeshOffset: CFrame,
	bobAmplitude: number,
	bobSpeed: number,
	phase: number,
	bornAt: number,
	expiresAt: number?, -- nil para exhibición permanente en Lobby
	destroyed: boolean,
}

type AttachedEffectEntry = {
	model: Model,
	targetPart: BasePart,
	offset: CFrame,
	spinSpeed: number,
	pulseAmp: number,
	baseScale: number,
	bornAt: number,
	expiresAt: number,
}

local CHARACTER_SPECS: { [HeroOrVillainId]: CharacterSpec } = {
	-- 8 Villanos (Sabotajes)
	SUKUNA = {
		displayName = "Sukuna",
		aliases = { "Sukuna", "RyomenSukuna", "SUKUNA" },
		targetHeight = 6.1,
		accentColor = Color3.fromRGB(214, 58, 76),
		secondaryColor = Color3.fromRGB(48, 22, 34),
		fallbackId = "MADARA",
	},
	GOLDEN_FRIEZA = {
		displayName = "Golden Frieza",
		aliases = { "Golden Frieza", "GoldenFrieza", "Frieza", "Freezer" },
		targetHeight = 5.7,
		accentColor = Color3.fromRGB(242, 198, 66),
		secondaryColor = Color3.fromRGB(148, 86, 206),
		fallbackId = "MAJIN_BUU",
	},
	MAJIN_BUU = {
		displayName = "Majin Buu",
		aliases = { "Majin Buu", "MajinBuu", "Buu", "MAJIN_BUU" },
		targetHeight = 6.2,
		accentColor = Color3.fromRGB(238, 128, 178),
		secondaryColor = Color3.fromRGB(168, 92, 198),
		fallbackId = "MAJIN_BUU",
	},
	MADARA = {
		displayName = "Madara",
		aliases = { "Madara", "MadaraUchiha", "MADARA" },
		targetHeight = 6.2,
		accentColor = Color3.fromRGB(162, 92, 212),
		secondaryColor = Color3.fromRGB(218, 92, 64),
		fallbackId = "MADARA",
	},
	DEIDARA = {
		displayName = "Deidara",
		aliases = { "Deidara", "DEIDARA" },
		targetHeight = 5.9,
		accentColor = Color3.fromRGB(232, 128, 66),
		secondaryColor = Color3.fromRGB(238, 232, 218),
		fallbackId = "DEIDARA",
	},
	DOUMA = {
		displayName = "Douma",
		aliases = { "Douma", "Doma", "DOUMA" },
		targetHeight = 6.1,
		accentColor = Color3.fromRGB(132, 212, 244),
		secondaryColor = Color3.fromRGB(224, 244, 255),
		fallbackId = "HAKU",
	},
	AKAZA = {
		displayName = "Akaza",
		aliases = { "Akaza", "AKAZA" },
		targetHeight = 6.0,
		accentColor = Color3.fromRGB(92, 168, 242),
		secondaryColor = Color3.fromRGB(228, 92, 148),
		fallbackId = "GOJO",
	},
	MUZAN = {
		displayName = "Muzan",
		aliases = { "Muzan", "MuzanKibutsuji", "MUZAN" },
		targetHeight = 6.3,
		accentColor = Color3.fromRGB(192, 48, 86),
		secondaryColor = Color3.fromRGB(72, 28, 56),
		fallbackId = "MADARA",
	},
	KOKUSHIBO = {
		displayName = "Kokushibo",
		aliases = { "Kokushibo", "KOKUSHIBO" },
		targetHeight = 6.4,
		accentColor = Color3.fromRGB(178, 72, 168),
		secondaryColor = Color3.fromRGB(242, 198, 102),
		fallbackId = "SASUKE",
	},

	-- 6 Héroes (Ayudas y Exhibición en Lobby)
	GOKU = {
		displayName = "Goku",
		aliases = { "Goku", "SonGoku", "GOKU" },
		targetHeight = 6.1,
		accentColor = Color3.fromRGB(244, 202, 74),
		secondaryColor = Color3.fromRGB(82, 196, 244),
		fallbackId = "GOKU",
	},
	RENGOKU = {
		displayName = "Rengoku",
		aliases = { "Rengoku", "KyojuroRengoku", "RENGOKU" },
		targetHeight = 6.1,
		accentColor = Color3.fromRGB(244, 128, 48),
		secondaryColor = Color3.fromRGB(252, 212, 78),
		fallbackId = "GOKU",
	},
	GOJO = {
		displayName = "Gojo",
		aliases = { "Gojo", "SatoruGojo", "GojoSatoru", "GOJO" },
		targetHeight = 6.2,
		accentColor = Color3.fromRGB(96, 194, 244),
		secondaryColor = Color3.fromRGB(148, 118, 232),
		fallbackId = "GOJO",
	},
	SHINOBU = {
		displayName = "Shinobu",
		aliases = { "Shinobu", "ShinobuKocho", "SHINOBU" },
		targetHeight = 5.6,
		accentColor = Color3.fromRGB(168, 122, 238),
		secondaryColor = Color3.fromRGB(112, 218, 186),
		fallbackId = "KRILLIN",
	},
	NARUTO = {
		displayName = "Naruto",
		aliases = { "Naruto", "NarutoUzumaki", "NARUTO" },
		targetHeight = 5.9,
		accentColor = Color3.fromRGB(242, 142, 54),
		secondaryColor = Color3.fromRGB(92, 178, 242),
		fallbackId = "NARUTO",
	},
	GYOMEI = {
		displayName = "Gyomei",
		aliases = { "Gyomei", "GyomeiHimejima", "GYOMEI" },
		targetHeight = 6.5,
		accentColor = Color3.fromRGB(148, 176, 128),
		secondaryColor = Color3.fromRGB(214, 182, 112),
		fallbackId = "KRILLIN",
	},
}

local EFFECT_SPECS: { [EffectModelId]: EffectSpec } = {
	KAMEHAMEHA = {
		aliases = { "Kamekameha", "Kamehameha", "KamehamehaBeam" },
		defaultHeight = 6.5,
		accentColor = Color3.fromRGB(82, 198, 248),
	},
	METEORITO = {
		aliases = { "Meteorito", "Meteor", "MadaraMeteor" },
		defaultHeight = 9.5,
		accentColor = Color3.fromRGB(228, 118, 58),
	},
	GOJO_AURA = {
		aliases = { "Gojo aura", "GojoAura", "Gojo_aura" },
		defaultHeight = 8.5,
		accentColor = Color3.fromRGB(96, 194, 244),
	},
	RENGOKU_EFECTO = {
		aliases = { "Rengoku efecto", "RengokuEfecto", "Rengoku_efecto" },
		defaultHeight = 7.8,
		accentColor = Color3.fromRGB(246, 122, 42),
	},
	SAYAYIN = {
		aliases = { "Sayayin", "Saiyajin", "SuperSaiyan", "SSJ" },
		defaultHeight = 8.2,
		accentColor = Color3.fromRGB(248, 206, 68),
	},
	SUKUNA_AURA = {
		aliases = { "Sukuna aura", "SukunaAura", "Sukuna_aura" },
		defaultHeight = 8.2,
		accentColor = Color3.fromRGB(214, 48, 72),
	},
}

local ALL_SLOTS: { JointSlot } = {
	"Root",
	"Waist",
	"Neck",
	"LeftShoulder",
	"RightShoulder",
	"LeftElbow",
	"RightElbow",
	"LeftHip",
	"RightHip",
	"LeftKnee",
	"RightKnee",
}

-- Biblioteca de poses expresivas (ángulos en grados R15 -> convertidos automáticamente para R6)
local POSE_LIBRARY: { [PoseName]: SemanticPose } = {
	IDLE = {
		Root = { 0, 0, 0 },
		Waist = { 2, 0, 0 },
		Neck = { 0, 0, 0 },
		LeftShoulder = { 6, 0, -10 },
		RightShoulder = { 6, 0, 10 },
		LeftElbow = { 12, 0, 0 },
		RightElbow = { 12, 0, 0 },
		LeftHip = { -8, 0, -4 },
		RightHip = { 8, 0, 4 },
		LeftKnee = { -12, 0, 0 },
		RightKnee = { -16, 0, 0 },
	},
	KAMEHAMEHA_CHARGE = {
		Root = { 6, -34, 0 },
		Waist = { 8, -14, 0 },
		Neck = { -4, 38, 0 },
		LeftShoulder = { 54, -42, 26 },
		RightShoulder = { 40, 26, -24 },
		LeftElbow = { 48, 0, 0 },
		RightElbow = { 44, 0, 0 },
		LeftHip = { 14, 0, -12 },
		RightHip = { -16, 0, 12 },
		LeftKnee = { -22, 0, 0 },
		RightKnee = { -18, 0, 0 },
	},
	BOTH_ARMS_FORWARD = {
		Root = { 12, 0, 0 },
		Waist = { 10, 0, 0 },
		Neck = { -8, 0, 0 },
		LeftShoulder = { 94, 0, 14 },
		RightShoulder = { 94, 0, -14 },
		LeftElbow = { 4, 0, 0 },
		RightElbow = { 4, 0, 0 },
		LeftHip = { 16, 0, -8 },
		RightHip = { -14, 0, 8 },
		LeftKnee = { -14, 0, 0 },
		RightKnee = { -12, 0, 0 },
	},
	POINT_HAND = {
		Root = { 4, -18, 0 },
		Waist = { 4, -8, 0 },
		Neck = { -4, 20, 0 },
		RightShoulder = { 96, 8, -6 },
		RightElbow = { 6, 0, 0 },
		LeftShoulder = { -14, 0, -16 },
		LeftElbow = { 18, 0, 0 },
		LeftHip = { -10, 0, -5 },
		RightHip = { 10, 0, 5 },
		LeftKnee = { -14, 0, 0 },
		RightKnee = { -10, 0, 0 },
	},
	RAISE_SKY = {
		Root = { -8, 0, 0 },
		Waist = { -10, 0, 0 },
		Neck = { -18, 0, 0 },
		LeftShoulder = { 152, 0, -24 },
		RightShoulder = { 152, 0, 24 },
		LeftElbow = { 16, 0, 0 },
		RightElbow = { 16, 0, 0 },
		LeftHip = { -12, 0, -8 },
		RightHip = { -12, 0, 8 },
		LeftKnee = { -20, 0, 0 },
		RightKnee = { -20, 0, 0 },
	},
	SLASH_WINDUP = {
		Root = { -6, -38, 0 },
		Waist = { -4, -22, 0 },
		Neck = { 0, 42, 0 },
		RightShoulder = { 142, 18, 28 },
		RightElbow = { 32, 0, 0 },
		LeftShoulder = { 42, -18, -14 },
		LeftElbow = { 28, 0, 0 },
		LeftHip = { 16, 0, -10 },
		RightHip = { -14, 0, 10 },
		LeftKnee = { -20, 0, 0 },
		RightKnee = { -14, 0, 0 },
	},
	SLASH_STRIKE = {
		Root = { 14, 34, 0 },
		Waist = { 12, 24, 0 },
		Neck = { -6, -34, 0 },
		RightShoulder = { 34, -36, -24 },
		RightElbow = { 8, 0, 0 },
		LeftShoulder = { -28, 0, -24 },
		LeftElbow = { 22, 0, 0 },
		LeftHip = { -16, 0, -8 },
		RightHip = { 20, 0, 8 },
		LeftKnee = { -18, 0, 0 },
		RightKnee = { -24, 0, 0 },
	},
	GROUND_SLAM = {
		Root = { 26, 0, 0 },
		Waist = { 22, 0, 0 },
		Neck = { -16, 0, 0 },
		RightShoulder = { 55, -18, -14 },
		LeftShoulder = { 55, 18, 14 },
		RightElbow = { 26, 0, 0 },
		LeftElbow = { 26, 0, 0 },
		LeftHip = { 36, 0, -12 },
		RightHip = { -22, 0, 12 },
		LeftKnee = { -44, 0, 0 },
		RightKnee = { -32, 0, 0 },
	},
	CLONE_SEAL = {
		Root = { 4, 0, 0 },
		Waist = { 4, 0, 0 },
		Neck = { 2, 0, 0 },
		LeftShoulder = { 66, -36, 22 },
		RightShoulder = { 66, 36, -22 },
		LeftElbow = { 54, 0, 0 },
		RightElbow = { 54, 0, 0 },
		LeftHip = { -8, 0, -6 },
		RightHip = { 8, 0, 6 },
		LeftKnee = { -14, 0, 0 },
		RightKnee = { -14, 0, 0 },
	},
}

-- Offsets equivalentes para mallas soldadas sin Motor6D (levitación, inclinación y embestida)
local MESH_POSE_OFFSETS: { [PoseName]: CFrame } = {
	IDLE = CFrame.new(),
	KAMEHAMEHA_CHARGE = CFrame.new(0, 0.25, 1.0) * CFrame.Angles(math.rad(-10), math.rad(-26), math.rad(-6)),
	BOTH_ARMS_FORWARD = CFrame.new(0, 0.1, -2.2) * CFrame.Angles(math.rad(14), 0, 0),
	POINT_HAND = CFrame.new(0, 0.35, -1.3) * CFrame.Angles(math.rad(8), math.rad(-14), 0),
	RAISE_SKY = CFrame.new(0, 1.8, 0.4) * CFrame.Angles(math.rad(-14), 0, 0),
	SLASH_WINDUP = CFrame.new(0.8, 0.5, 1.2) * CFrame.Angles(math.rad(-12), math.rad(-34), math.rad(-10)),
	SLASH_STRIKE = CFrame.new(-0.8, -0.2, -3.4) * CFrame.Angles(math.rad(18), math.rad(38), math.rad(12)),
	GROUND_SLAM = CFrame.new(0, -1.6, -1.4) * CFrame.Angles(math.rad(24), 0, 0),
	CLONE_SEAL = CFrame.new(0, 0.3, -0.4) * CFrame.Angles(math.rad(5), 0, 0),
}

local RigAnimator = {}

local activeRigs: { AnimatedRig } = {}
local attachedEffects: { AttachedEffectEntry } = {}
local heartbeatConn: RBXScriptConnection? = nil

-- ============================================================================
-- Utilidades de Búsqueda, Limpieza, Escalado y Detección de Articulaciones
-- ============================================================================

local function normalizeKey(raw: string): string
	return (string.gsub(string.lower(raw), "[%s_%-%./]+", ""))
end

local function findTemplateByAliases(aliases: { string }): Instance?
	local customFolder = ReplicatedStorage:FindFirstChild("CustomModels")
	if not customFolder then
		return nil
	end

	local lookup: { [string]: boolean } = {}
	for _, alias in ipairs(aliases) do
		lookup[normalizeKey(alias)] = true
	end

	for _, child in ipairs(customFolder:GetChildren()) do
		if (child:IsA("Model") or child:IsA("BasePart")) and lookup[normalizeKey(child.Name)] then
			return child
		end
	end
	return nil
end

local function semanticToJointCFrame(slot: JointSlot, anglesDeg: SemanticAngles, isR6: boolean): CFrame
	local rx = math.rad(anglesDeg[1] or 0)
	local ry = math.rad(anglesDeg[2] or 0)
	local rz = math.rad(anglesDeg[3] or 0)

	if not isR6 then
		return CFrame.Angles(rx, ry, rz)
	end

	-- Conversión precisa de ejes para esqueletos clásicos R6
	if slot == "RightShoulder" then
		return CFrame.Angles(rz, ry, rx)
	elseif slot == "LeftShoulder" then
		return CFrame.Angles(-rz, ry, -rx)
	elseif slot == "RightHip" then
		return CFrame.Angles(rz, ry, rx)
	elseif slot == "LeftHip" then
		return CFrame.Angles(-rz, ry, -rx)
	elseif slot == "Root" then
		return CFrame.Angles(-rx, -rz, ry)
	elseif slot == "Neck" then
		return CFrame.Angles(-rx, -rz, ry)
	end

	return CFrame.Angles(rx, ry, rz)
end

local function discoverJoints(model: Model): (JointTable, boolean, boolean)
	local joints: JointTable = {}
	local motorCount = 0

	local function register(slot: JointSlot, motor: Motor6D)
		if not joints[slot] then
			joints[slot] = motor
			motorCount += 1
		end
	end

	for _, desc in ipairs(model:GetDescendants()) do
		if desc:IsA("Motor6D") then
			local n = normalizeKey(desc.Name)
			if n == "rootjoint" or n == "root" then
				register("Root", desc)
			elseif n == "waist" then
				register("Waist", desc)
			elseif n == "neck" then
				register("Neck", desc)
			elseif n == "leftshoulder" then
				register("LeftShoulder", desc)
			elseif n == "rightshoulder" then
				register("RightShoulder", desc)
			elseif n == "leftelbow" then
				register("LeftElbow", desc)
			elseif n == "rightelbow" then
				register("RightElbow", desc)
			elseif n == "lefthip" then
				register("LeftHip", desc)
			elseif n == "righthip" then
				register("RightHip", desc)
			elseif n == "leftknee" then
				register("LeftKnee", desc)
			elseif n == "rightknee" then
				register("RightKnee", desc)
			end
		end
	end

	local hasUpperTorso = model:FindFirstChild("UpperTorso", true) ~= nil
	local hasR6Torso = model:FindFirstChild("Torso", true) ~= nil
		and (model:FindFirstChild("Right Arm", true) ~= nil or model:FindFirstChild("Left Arm", true) ~= nil)
	local isR6 = (not hasUpperTorso) and hasR6Torso

	return joints, motorCount > 0, isR6
end

--[[
	Garantiza que ninguna pieza de un modelo `.rbxm` se desprenda al desanclar las partes secundarias:
	si alguna pieza no está conectada directa o indirectamente al `rootPart` mediante un `Motor6D`,
	`Weld` o `WeldConstraint`, la suelda automáticamente al `rootPart`.
]]
local function ensureConnectedAssembly(model: Model, rootPart: BasePart): ()
	local adjacency: { [BasePart]: { BasePart } } = {}
	local function link(a: BasePart?, b: BasePart?)
		if not a or not b or a == b then
			return
		end
		if not adjacency[a] then
			adjacency[a] = {}
		end
		if not adjacency[b] then
			adjacency[b] = {}
		end
		table.insert(adjacency[a], b)
		table.insert(adjacency[b], a)
	end

	for _, desc in ipairs(model:GetDescendants()) do
		if desc:IsA("JointInstance") then
			link(desc.Part0, desc.Part1)
		elseif desc:IsA("WeldConstraint") then
			link(desc.Part0, desc.Part1)
		end
	end

	-- BFS desde rootPart para detectar partes ya conectadas
	local visited: { [BasePart]: boolean } = { [rootPart] = true }
	local queue: { BasePart } = { rootPart }
	local headIdx = 1
	while headIdx <= #queue do
		local curr = queue[headIdx]
		headIdx += 1
		local neighbors = adjacency[curr]
		if neighbors then
			for _, nxt in ipairs(neighbors) do
				if not visited[nxt] then
					visited[nxt] = true
					table.insert(queue, nxt)
				end
			end
		end
	end

	-- Soldar cualquier pieza huérfana al rootPart para que siga el PivotTo sin caerse
	for _, desc in ipairs(model:GetDescendants()) do
		if desc:IsA("BasePart") and not visited[desc] then
			local weld = Instance.new("WeldConstraint")
			weld.Name = "TikSyncAutoWeld"
			weld.Part0 = rootPart
			weld.Part1 = desc
			weld.Parent = desc
			visited[desc] = true
		end
	end
end

--[[
	Clona, limpia, normaliza la altura y prepara de forma segura cualquier modelo `.rbxm`
	(personaje o efecto) desde `ReplicatedStorage.CustomModels`.
]]
local function cloneAndNormalizeTemplate(
	template: Instance,
	originCFrame: CFrame,
	parent: Instance,
	targetHeight: number?,
	cloneName: string
): (Model?, BasePart?, number)
	local rawClone = template:Clone()
	local model: Model
	if rawClone:IsA("Model") then
		model = rawClone
	elseif rawClone:IsA("BasePart") then
		model = Instance.new("Model")
		rawClone.Parent = model
		model.PrimaryPart = rawClone
	else
		rawClone:Destroy()
		return nil, nil, 1
	end

	model.Name = cloneName

	-- 1. Limpiar scripts, animadores del Toolbox y configuraciones conflictivas
	for _, desc in ipairs(model:GetDescendants()) do
		if
			desc:IsA("Script")
			or desc:IsA("LocalScript")
			or desc:IsA("Animator")
			or desc:IsA("BodyMover")
			or desc:IsA("ForceField")
		then
			desc:Destroy()
		elseif desc:IsA("Humanoid") then
			desc.DisplayDistanceType = Enum.HumanoidDisplayDistanceType.None
			desc.HealthDisplayType = Enum.HumanoidHealthDisplayType.AlwaysOff
			pcall(function()
				desc.EvaluateStateMachine = false
			end)
		end
	end

	-- 2. Resolver PrimaryPart / HumanoidRootPart
	local rootPart: BasePart? = model.PrimaryPart
	if rootPart and not rootPart:IsA("BasePart") then
		rootPart = nil
	end
	if not rootPart then
		local candidate = model:FindFirstChild("HumanoidRootPart", true)
			or model:FindFirstChild("UpperTorso", true)
			or model:FindFirstChild("Torso", true)
			or model:FindFirstChild("PrimaryPart", true)
		if candidate and candidate:IsA("BasePart") then
			rootPart = candidate
		end
	end
	if not rootPart then
		for _, desc in ipairs(model:GetDescendants()) do
			if desc:IsA("BasePart") then
				rootPart = desc
				break
			end
		end
	end

	if not rootPart then
		model:Destroy()
		return nil, nil, 1
	end

	model.PrimaryPart = rootPart

	-- 3. Asegurar integridad estructural antes de desanclar extremidades/sub-mallas
	ensureConnectedAssembly(model, rootPart)

	-- 4. Configurar física segura: CanCollide = false, Massless = true, SOLO rootPart anclado
	for _, desc in ipairs(model:GetDescendants()) do
		if desc:IsA("BasePart") then
			desc.CanCollide = false
			desc.CanTouch = false
			desc.CanQuery = false
			desc.Massless = true
			desc.Anchored = (desc == rootPart)
		end
	end

	-- 5. Normalizar escala según altura objetivo (~5.5 a 6.5 studs para personajes)
	local appliedScale = 1
	if targetHeight and targetHeight > 0 then
		local okBounds, _, boundsSize = pcall(function()
			return model:GetBoundingBox()
		end)
		if okBounds and typeof(boundsSize) == "Vector3" then
			local currentHeight = boundsSize.Y
			if currentHeight > 0.25 then
				local ratio = math.clamp(targetHeight / currentHeight, 0.12, 8.0)
				if math.abs(ratio - 1) > 0.06 then
					local scaledOk = pcall(function()
						model:ScaleTo(ratio)
					end)
					if scaledOk then
						appliedScale = ratio
					end
				end
			end
		end
	end

	model:PivotTo(originCFrame)
	model.Parent = parent

	return model, rootPart, appliedScale
end

local function computeLivePoseTransform(
	rig: AnimatedRig,
	slot: JointSlot,
	poseName: PoseName,
	t: number
): CFrame
	local pose = POSE_LIBRARY[poseName] or POSE_LIBRARY.IDLE
	local baseAngles = pose[slot] or { 0, 0, 0 }

	-- Respiración viva y balanceo orgánico sobre la pose base
	local breathe = math.sin(t * 2.5 + rig.phase)
	local sway = math.sin(t * 1.45 + rig.phase * 1.3)
	local p = baseAngles[1] or 0
	local y = baseAngles[2] or 0
	local r = baseAngles[3] or 0

	if slot == "Waist" or slot == "Root" then
		p += breathe * 2.4
		y += sway * 2.8
	elseif slot == "Neck" then
		p += breathe * 3.0
		y += math.sin(t * 1.15 + rig.phase) * 5.5
	elseif slot == "LeftShoulder" then
		p += breathe * 4.2
		r -= breathe * 3.2
	elseif slot == "RightShoulder" then
		p -= breathe * 4.2
		r += breathe * 3.2
	elseif slot == "LeftHip" then
		p += math.sin(t * 2.2 + rig.phase) * 6.5
	elseif slot == "RightHip" then
		p -= math.sin(t * 2.2 + rig.phase) * 6.5
	elseif slot == "LeftKnee" then
		p += math.sin(t * 2.2 + rig.phase + 0.6) * 4.5
	elseif slot == "RightKnee" then
		p -= math.sin(t * 2.2 + rig.phase + 0.6) * 4.5
	end

	return semanticToJointCFrame(slot, { p, y, r }, rig.isR6)
end

-- ============================================================================
-- Bucle Centralizado en `RunService.Heartbeat` (60 FPS, Limpieza Automática)
-- ============================================================================

local function ensureHeartbeatRunning(): ()
	if heartbeatConn then
		return
	end

	heartbeatConn = RunService.Heartbeat:Connect(function(dt: number)
		local now = os.clock()

		-- 1. Actualizar todos los personajes animados (rigs de acción + héroes del Lobby)
		for idx = #activeRigs, 1, -1 do
			local rig = activeRigs[idx]
			if
				rig.destroyed
				or not rig.model.Parent
				or not rig.root.Parent
				or (rig.expiresAt and now >= rig.expiresAt)
			then
				rig.destroyed = true
				table.remove(activeRigs, idx)
			else
				local lerpAlpha = math.min(1, dt * 8.5)

				-- Suavizar desplazamiento hacia targetCFrame y orientar mirando al jugador objetivo
				if rig.lookTarget then
					local lookPos = rig.lookTarget()
					if lookPos then
						local curPos = rig.targetCFrame.Position
						local flatLook = Vector3.new(lookPos.X, curPos.Y, lookPos.Z)
						if (flatLook - curPos).Magnitude > 0.2 then
							rig.targetCFrame = CFrame.lookAt(curPos, flatLook)
						end
					end
				end

				rig.anchorCFrame = rig.anchorCFrame:Lerp(rig.targetCFrame, lerpAlpha)

				-- Levitación vertical continua y balanceo suave
				local bobY = math.sin(now * rig.bobSpeed + rig.phase) * rig.bobAmplitude
				local yawBreath = math.sin(now * 0.95 + rig.phase) * math.rad(4.5)
				local liveRootCF = rig.anchorCFrame
					* CFrame.new(0, bobY, 0)
					* CFrame.Angles(0, yawBreath, 0)

				if rig.hasMotor6D then
					rig.root.CFrame = liveRootCF

					-- Interpolar suavemente hacia la pose objetivo en `Motor6D.Transform`
					local blendRaw = if rig.poseBlendDuration > 0.001
						then math.clamp((now - rig.poseBlendStart) / rig.poseBlendDuration, 0, 1)
						else 1
					-- Suavizado cúbico easeOutCubic
					local blend = 1 - (1 - blendRaw) ^ 3

					for _, slot in ipairs(ALL_SLOTS) do
						local motor = rig.joints[slot]
						if motor and motor.Parent then
							local targetTransform = computeLivePoseTransform(rig, slot, rig.poseName, now)
							local startTransform = rig.fromTransforms[slot] or CFrame.new()
							local applied = if blend < 1
								then startTransform:Lerp(targetTransform, blend)
								else targetTransform
							rig.currentTransforms[slot] = applied
							motor.Transform = applied
						end
					end
				else
					-- Modo malla soldada sin Motor6D: animación completa vía PivotTo (levitación + inclinación + embestida)
					rig.meshOffset = rig.meshOffset:Lerp(rig.targetMeshOffset, math.min(1, dt * 10))
					local breathePitch = math.sin(now * 2.4 + rig.phase) * math.rad(3.5)
					local breatheRoll = math.cos(now * 1.7 + rig.phase) * math.rad(2.5)
					local finalCF = liveRootCF
						* rig.meshOffset
						* CFrame.Angles(breathePitch, 0, breatheRoll)
					rig.model:PivotTo(finalCF)
				end
			end
		end

		-- 2. Actualizar efectos `.rbxm` adheridos al avatar del jugador (Gojo aura, Sayayin, Rengoku efecto, Sukuna aura)
		for idx = #attachedEffects, 1, -1 do
			local fx = attachedEffects[idx]
			if not fx.model.Parent or not fx.targetPart.Parent or now >= fx.expiresAt then
				if fx.model.Parent then
					fx.model:Destroy()
				end
				table.remove(attachedEffects, idx)
			else
				local elapsed = now - fx.bornAt
				local spinAngle = elapsed * fx.spinSpeed
				local hoverY = math.sin(elapsed * 3.4) * 0.25
				local targetCF = CFrame.new(fx.targetPart.Position + Vector3.new(0, hoverY, 0))
					* fx.offset
					* CFrame.Angles(0, spinAngle, 0)
				fx.model:PivotTo(targetCF)
			end
		end

		if #activeRigs == 0 and #attachedEffects == 0 and heartbeatConn then
			heartbeatConn:Disconnect()
			heartbeatConn = nil
		end
	end)
end

-- ============================================================================
-- Efectos Visuales de Entrada y Pulso de Escala
-- ============================================================================

local function spawnEntranceVFX(position: Vector3, colorA: Color3, colorB: Color3): ()
	local anchor = Instance.new("Part")
	anchor.Name = "TikSyncRigEntranceFX"
	anchor.Size = Vector3.new(1, 1, 1)
	anchor.CFrame = CFrame.new(position)
	anchor.Anchored = true
	anchor.CanCollide = false
	anchor.Transparency = 1
	anchor.Parent = Workspace

	local smoke = Instance.new("ParticleEmitter")
	smoke.Color = ColorSequence.new(colorA, colorB)
	smoke.Size = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 1.5),
		NumberSequenceKeypoint.new(1, 0),
	})
	smoke.Transparency = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 0.25),
		NumberSequenceKeypoint.new(1, 1),
	})
	smoke.Lifetime = NumberRange.new(0.38, 0.78)
	smoke.Speed = NumberRange.new(10, 26)
	smoke.SpreadAngle = Vector2.new(360, 360)
	smoke.Rate = 0
	smoke.LightEmission = 0.78
	smoke.Parent = anchor
	smoke:Emit(24)

	local flash = Instance.new("PointLight")
	flash.Color = colorA
	flash.Brightness = 3.2
	flash.Range = 22
	flash.Parent = anchor
	TweenService:Create(flash, TweenInfo.new(0.45, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
		Brightness = 0,
	}):Play()

	local ring = Instance.new("Part")
	ring.Name = "RigEntranceRing"
	ring.Shape = Enum.PartType.Cylinder
	ring.Size = Vector3.new(0.45, 2.2, 2.2)
	ring.CFrame = CFrame.new(position - Vector3.new(0, 2.2, 0)) * CFrame.Angles(0, 0, math.rad(90))
	ring.Color = colorA
	ring.Material = Enum.Material.Neon
	ring.Transparency = 0.22
	ring.Anchored = true
	ring.CanCollide = false
	ring.Parent = Workspace
	TweenService:Create(ring, TweenInfo.new(0.48, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
		Size = Vector3.new(0.3, 14, 14),
		Transparency = 1,
	}):Play()

	Debris:AddItem(anchor, 0.95)
	Debris:AddItem(ring, 0.55)
end

local function attachSubtleRigGlow(torso: BasePart, colorA: Color3, colorB: Color3, rate: number): ()
	if torso:FindFirstChild("RigAnimatorGlow") then
		return
	end

	local light = Instance.new("PointLight")
	light.Name = "RigAnimatorGlow"
	light.Color = colorA
	light.Brightness = 1.65
	light.Range = 16
	light.Parent = torso

	local aura = Instance.new("ParticleEmitter")
	aura.Name = "RigAnimatorAura"
	aura.Color = ColorSequence.new(colorA, colorB)
	aura.Size = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 0.95),
		NumberSequenceKeypoint.new(1, 0),
	})
	aura.Transparency = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 0.42),
		NumberSequenceKeypoint.new(1, 1),
	})
	aura.Rate = rate
	aura.Lifetime = NumberRange.new(0.45, 0.85)
	aura.Speed = NumberRange.new(2, 5.5)
	aura.SpreadAngle = Vector2.new(34, 34)
	aura.LightEmission = 0.72
	aura.Parent = torso
end

--[[
	Anima suavemente la escala de un modelo `.rbxm` con `TweenService` (usando NumberValue)
	para entradas dramáticas o pulsos de ataque/energía.
]]
function RigAnimator.tweenModelScale(
	model: Model,
	fromScale: number,
	toScale: number,
	duration: number,
	style: Enum.EasingStyle?,
	direction: Enum.EasingDirection?
): ()
	local safeFrom = math.clamp(fromScale, 0.05, 12)
	local safeTo = math.clamp(toScale, 0.05, 12)

	pcall(function()
		model:ScaleTo(safeFrom)
	end)

	local driver = Instance.new("NumberValue")
	driver.Name = "TikSyncScaleDriver"
	driver.Value = safeFrom
	driver.Parent = model

	local conn = driver:GetPropertyChangedSignal("Value"):Connect(function()
		if model.Parent then
			pcall(function()
				model:ScaleTo(driver.Value)
			end)
		end
	end)

	local tween = TweenService:Create(
		driver,
		TweenInfo.new(
			math.max(0.05, duration),
			style or Enum.EasingStyle.Back,
			direction or Enum.EasingDirection.Out
		),
		{ Value = safeTo }
	)
	tween.Completed:Connect(function()
		conn:Disconnect()
		if driver.Parent then
			driver:Destroy()
		end
	end)
	tween:Play()
end

-- ============================================================================
-- API Pública: Personajes Animados (Eventos + Exhibición en Lobby)
-- ============================================================================

export type SpawnCharacterOptions = {
	parent: Instance?,
	targetHeight: number?,
	lifetime: number?, -- nil = permanente (ej. Lobby)
	entranceOffset: Vector3?, -- desplazamiento de entrada dinámica
	lookTarget: (() -> Vector3?)?,
	initialPose: PoseName?,
	bobAmplitude: number?,
	bobSpeed: number?,
	phase: number?,
	skipEntranceVFX: boolean?,
	auraRate: number?,
}

function RigAnimator.spawnCharacter(
	characterId: HeroOrVillainId,
	targetCFrame: CFrame,
	options: SpawnCharacterOptions?
): AnimatedRig
	local spec = CHARACTER_SPECS[characterId]
	local opts = options or ({} :: SpawnCharacterOptions)
	local parent = opts.parent or Workspace
	local desiredHeight = opts.targetHeight or spec.targetHeight
	local entranceOffset = opts.entranceOffset or Vector3.new(0, 4.2, 2.8)
	local startCF = targetCFrame * CFrame.new(entranceOffset)

	local model: Model? = nil
	local rootPart: BasePart? = nil
	local baseScale = 1

	local template = findTemplateByAliases(spec.aliases)
	if template then
		model, rootPart, baseScale = cloneAndNormalizeTemplate(
			template,
			startCF,
			parent,
			desiredHeight,
			"HeroRig_" .. characterId
		)
	end

	-- Respaldo procedural si por alguna razón el `.rbxm` no está presente en Studio
	if not model or not rootPart then
		local fallback = AnimeRigs.spawn(spec.fallbackId, startCF, parent, 1.0)
		model = fallback.model
		rootPart = fallback.root
		baseScale = 1
	end

	local finalModel = model :: Model
	local finalRoot = rootPart :: BasePart
	local torsoCandidate = finalModel:FindFirstChild("UpperTorso", true)
		or finalModel:FindFirstChild("Torso", true)
		or finalRoot
	local torsoPart: BasePart = if torsoCandidate and torsoCandidate:IsA("BasePart")
		then torsoCandidate
		else finalRoot

	local joints, hasMotor6D, isR6 = discoverJoints(finalModel)

	attachSubtleRigGlow(torsoPart, spec.accentColor, spec.secondaryColor, opts.auraRate or 16)

	if not opts.skipEntranceVFX then
		spawnEntranceVFX(targetCFrame.Position, spec.accentColor, spec.secondaryColor)
	end

	local now = os.clock()
	local initialPose: PoseName = opts.initialPose or "IDLE"
	local initialTransforms: { [JointSlot]: CFrame } = {}
	for _, slot in ipairs(ALL_SLOTS) do
		initialTransforms[slot] = CFrame.new()
	end

	local rig: AnimatedRig = {
		id = characterId,
		model = finalModel,
		root = finalRoot,
		torso = torsoPart,
		hasMotor6D = hasMotor6D,
		isR6 = isR6,
		joints = joints,
		accentColor = spec.accentColor,
		secondaryColor = spec.secondaryColor,
		baseScale = baseScale,
		currentScale = baseScale,
		anchorCFrame = startCF,
		targetCFrame = targetCFrame,
		lookTarget = opts.lookTarget,
		poseName = initialPose,
		poseBlendStart = now,
		poseBlendDuration = 0.25,
		fromTransforms = initialTransforms,
		currentTransforms = table.clone(initialTransforms),
		meshOffset = CFrame.new(),
		targetMeshOffset = MESH_POSE_OFFSETS[initialPose] or CFrame.new(),
		bobAmplitude = opts.bobAmplitude or 0.42,
		bobSpeed = opts.bobSpeed or 2.25,
		phase = opts.phase or (math.random() * math.pi * 2),
		bornAt = now,
		expiresAt = if opts.lifetime then (now + opts.lifetime) else nil,
		destroyed = false,
	}

	if opts.lifetime then
		Debris:AddItem(finalModel, opts.lifetime + 0.08)
	end

	table.insert(activeRigs, rig)
	ensureHeartbeatRunning()
	return rig
end

--[[
	Cambia la pose del personaje con transición suave (`Motor6D.Transform` o `PivotTo` + pulso).
]]
function RigAnimator.setPose(rig: AnimatedRig, poseName: PoseName, blendDuration: number?): ()
	if rig.destroyed or not rig.model.Parent then
		return
	end
	local now = os.clock()
	for _, slot in ipairs(ALL_SLOTS) do
		rig.fromTransforms[slot] = rig.currentTransforms[slot] or CFrame.new()
	end
	rig.poseName = poseName
	rig.poseBlendStart = now
	rig.poseBlendDuration = blendDuration or 0.24
	rig.targetMeshOffset = MESH_POSE_OFFSETS[poseName] or CFrame.new()

	-- Pulso sutil de escala al disparar ataque en mallas soldadas sin Motor6D
	if not rig.hasMotor6D and poseName ~= "IDLE" then
		local boostScale = rig.baseScale * 1.12
		RigAnimator.tweenModelScale(rig.model, rig.baseScale, boostScale, 0.14, Enum.EasingStyle.Quad, Enum.EasingDirection.Out)
		task.delay(0.18, function()
			if not rig.destroyed and rig.model.Parent then
				RigAnimator.tweenModelScale(rig.model, boostScale, rig.baseScale, 0.22, Enum.EasingStyle.Quad, Enum.EasingDirection.Out)
			end
		end)
	end
end

--[[
	Desplaza dinámicamente al personaje hacia un nuevo CFrame (ej. embestida o retirada).
]]
function RigAnimator.moveTo(rig: AnimatedRig, nextCFrame: CFrame): ()
	if rig.destroyed then
		return
	end
	rig.targetCFrame = nextCFrame
end

--[[
	Detiene y elimina un rig animado (usado al reconstruir el mapa o limpiar sesiones).
]]
function RigAnimator.destroyRig(rig: AnimatedRig): ()
	rig.destroyed = true
	if rig.model.Parent then
		rig.model:Destroy()
	end
end

--[[
	Atajo limpio para exhibir héroes principales en el Lobby con levitación y respiración continua.
]]
function RigAnimator.spawnLobbyHero(
	characterId: HeroOrVillainId,
	pedestalCFrame: CFrame,
	parent: Instance,
	phase: number
): AnimatedRig
	return RigAnimator.spawnCharacter(characterId, pedestalCFrame, {
		parent = parent,
		lifetime = nil,
		entranceOffset = Vector3.zero,
		initialPose = "IDLE",
		bobAmplitude = 0.45,
		bobSpeed = 2.0,
		phase = phase,
		skipEntranceVFX = true,
		auraRate = 12,
	})
end

-- ============================================================================
-- API Pública: Efectos `.rbxm` (Kamekameha, Meteorito, Gojo aura, Rengoku efecto, Sayayin, Sukuna aura)
-- ============================================================================

--[[
	Clona, normaliza y posiciona uno de los 6 efectos `.rbxm` de `ReplicatedStorage.CustomModels`,
	añadiendo iluminación y animación de entrada de escala con `TweenService`.
]]
function RigAnimator.spawnEffectModel(
	effectId: EffectModelId,
	originCFrame: CFrame,
	parent: Instance?,
	targetHeight: number?,
	lifetime: number?,
	animatePopIn: boolean?
): (Model?, BasePart?, number)
	local spec = EFFECT_SPECS[effectId]
	local template = findTemplateByAliases(spec.aliases)
	if not template then
		return nil, nil, 1
	end

	local desiredHeight = targetHeight or spec.defaultHeight
	local model, rootPart, baseScale = cloneAndNormalizeTemplate(
		template,
		originCFrame,
		parent or Workspace,
		desiredHeight,
		"Effect_" .. effectId
	)
	if not model or not rootPart then
		return nil, nil, 1
	end

	local glow = Instance.new("PointLight")
	glow.Name = "EffectModelGlow"
	glow.Color = spec.accentColor
	glow.Brightness = 2.4
	glow.Range = 22
	glow.Parent = rootPart

	if animatePopIn ~= false then
		RigAnimator.tweenModelScale(
			model,
			math.max(0.08, baseScale * 0.22),
			baseScale,
			0.28,
			Enum.EasingStyle.Back,
			Enum.EasingDirection.Out
		)
	end

	if lifetime and lifetime > 0 then
		Debris:AddItem(model, lifetime)
	end

	return model, rootPart, baseScale
end

--[[
	Adhiere un efecto `.rbxm` (ej. `Gojo aura`, `Sayayin`, `Rengoku efecto`, `Sukuna aura`)
	siguiendo suavemente a un `BasePart` (HumanoidRootPart del jugador o del personaje invocado)
	con rotación ambiental, escala animada y limpieza automática vía `Debris`.
]]
function RigAnimator.attachEffectToPart(
	effectId: EffectModelId,
	targetPart: BasePart,
	duration: number,
	options: { targetHeight: number?, offset: CFrame?, spinSpeed: number? }?
): Model?
	if not targetPart.Parent then
		return nil
	end
	local opts = options or {}
	local offset = opts.offset or CFrame.new(0, -0.5, 0)
	local spinSpeed = opts.spinSpeed or 1.4
	local model, _, baseScale = RigAnimator.spawnEffectModel(
		effectId,
		CFrame.new(targetPart.Position) * offset,
		Workspace,
		opts.targetHeight,
		duration + 0.15,
		true
	)
	if not model then
		return nil
	end

	local now = os.clock()
	table.insert(attachedEffects, {
		model = model,
		targetPart = targetPart,
		offset = offset,
		spinSpeed = spinSpeed,
		pulseAmp = 0.06,
		baseScale = baseScale,
		bornAt = now,
		expiresAt = now + duration,
	})
	ensureHeartbeatRunning()
	return model
end

function RigAnimator.getCharacterDisplayName(characterId: HeroOrVillainId): string
	return CHARACTER_SPECS[characterId].displayName
end

function RigAnimator.getCharacterAccent(characterId: HeroOrVillainId): Color3
	return CHARACTER_SPECS[characterId].accentColor
end

return RigAnimator
