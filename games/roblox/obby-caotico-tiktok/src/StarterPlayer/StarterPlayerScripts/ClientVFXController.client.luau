--!strict
--[[
	ClientVFXController.client.luau — Motor Cinematográfico a 60 FPS en el Cliente
	===============================================================================
	Gestiona el 100% de la puesta en escena visual y sonora de "Obby Caótico TikTok"
	en el Cliente a 60 FPS (`RunService.RenderStepped` + `RunService.Stepped` + `TweenService`):

	  1. Desbloqueo Total de los 21 modelos `.rbxm` de `ReplicatedStorage.CustomModels`:
	     - Elimina `Script`, `LocalScript`, `Animator`, `AnimationController`, `BodyMover`, `ForceField`.
	     - Desactiva estado del `Humanoid` conservando `Shirt`/`Pants`/`BodyColors`.
	     - `CanCollide = false`, `Massless = true` en todos los `BasePart`.
	     - Si tiene `Motor6D` (R6 o R15): ancla ÚNICAMENTE `HumanoidRootPart`/`PrimaryPart` y deja
	       libres las extremidades para animar `Motor6D.Transform` a 60 FPS.
	     - Normaliza escala automáticamente entre 6.0 y 7.0 studs de altura mirando siempre al jugador.

	  2. Coreografía Cinematográfica en 3 Fases para cada personaje:
	     - Fase 1 (0.0s - 0.4s): Entrada dramática con escala 0.1 -> 1.0 (`EasingStyle.Back`),
	       destello `PointLight`, partículas de aura, desplazamiento hacia el jugador y sonido de carga.
	     - Fase 2 (0.4s - 1.3s): Levitación viva (`math.sin`) + poses articuladas por estilo
	       (Kamehameha/Energía doble, Mano Extendida, Invocación Celestial, Corte/Impacto Marcial;
	       o retroceso/embestida/inclinación dinámica vía `PivotTo` en mallas estáticas sin `Motor6D`).
	     - Fase 3 (1.3s - 2.5s): Clímax con efectos `.rbxm` (`Kamekameha`, `Meteorito`, `Gojo aura`,
	       `Rengoku efecto`, `Sayayin`, `Sukuna aura`), Camera Shake suave, flash de
	       `ColorCorrectionEffect` acorde al color del personaje, sonido de impacto y salida limpia.

	  3. Galería de Héroes del Lobby animada localmente a 60 FPS sin carga para el servidor.
]]

local Debris = game:GetService("Debris")
local Lighting = game:GetService("Lighting")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")
local Workspace = game:GetService("Workspace")

local localPlayer = Players.LocalPlayer

local sharedFolder = ReplicatedStorage:WaitForChild("TikSyncShared")
local GameRemotes = require(sharedFolder:WaitForChild("GameRemotes") :: ModuleScript)
local SoundConfig = require(sharedFolder:WaitForChild("SoundConfig") :: ModuleScript)
local remotes = GameRemotes.get()

-- Carpeta local en Workspace para mantener ordenada toda la escenografía cliente
local vfxFolder = Workspace:FindFirstChild("TikSyncClientVFX")
if not vfxFolder then
	local f = Instance.new("Folder")
	f.Name = "TikSyncClientVFX"
	f.Parent = Workspace
	vfxFolder = f
end
local VFX_ROOT = vfxFolder :: Folder

-- ============================================================================
-- Tipos y Especificaciones de los 15 Personajes y 6 Efectos `.rbxm`
-- ============================================================================

type CharacterId =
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

type EffectModelId =
	"KAMEHAMEHA"
	| "METEORITO"
	| "GOJO_AURA"
	| "RENGOKU_EFECTO"
	| "SAYAYIN"
	| "SUKUNA_AURA"

type CombatStyle = "KAMEHAMEHA" | "EXTENDED_HAND" | "CELESTIAL_SUMMON" | "MARTIAL_STRIKE"

type PoseName =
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
type SemanticAngles = { number } -- { pitchDeg, yawDeg, rollDeg }
type SemanticPose = { [JointSlot]: SemanticAngles }

type CharacterSpec = {
	displayName: string,
	aliases: { string },
	targetHeight: number, -- siempre entre 6.0 y 7.0 studs
	combatStyle: CombatStyle,
	accentColor: Color3,
	secondaryColor: Color3,
	flashTint: Color3,
	flashContrast: number,
}

type EffectSpec = {
	aliases: { string },
	defaultHeight: number,
	accentColor: Color3,
}

type ClientRig = {
	id: CharacterId,
	model: Model,
	root: BasePart,
	torso: BasePart,
	hasMotor6D: boolean,
	isR6: boolean,
	joints: JointTable,
	accentColor: Color3,
	secondaryColor: Color3,
	baseScale: number,
	-- Posición y seguimiento
	anchorCFrame: CFrame,
	targetCFrame: CFrame,
	lookTarget: (() -> Vector3?)?,
	extraRiseY: number,
	targetExtraRiseY: number,
	-- Animación articulada / malla estática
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
	expiresAt: number?,
	destroyed: boolean,
}

type AttachedEffectEntry = {
	key: string,
	ownerUserId: number,
	model: Model?,
	auxParts: { Instance },
	targetPart: BasePart,
	offset: CFrame,
	spinSpeed: number,
	bornAt: number,
	expiresAt: number,
}

type OrbitCompanionEntry = {
	ownerUserId: number,
	rig: ClientRig,
	angle: number,
	expiresAt: number,
}

local CHARACTER_SPECS: { [CharacterId]: CharacterSpec } = {
	-- 9 Villanos (Sabotajes)
	SUKUNA = {
		displayName = "Sukuna",
		aliases = { "Sukuna", "RyomenSukuna", "SUKUNA" },
		targetHeight = 6.5,
		combatStyle = "EXTENDED_HAND",
		accentColor = Color3.fromRGB(224, 42, 68),
		secondaryColor = Color3.fromRGB(36, 14, 24),
		flashTint = Color3.fromRGB(255, 118, 134),
		flashContrast = 0.24,
	},
	GOLDEN_FRIEZA = {
		displayName = "Golden Frieza",
		aliases = { "Golden Frieza", "GoldenFrieza", "Frieza", "Freezer" },
		targetHeight = 6.2,
		combatStyle = "EXTENDED_HAND",
		accentColor = Color3.fromRGB(246, 202, 68),
		secondaryColor = Color3.fromRGB(162, 82, 224),
		flashTint = Color3.fromRGB(255, 228, 138),
		flashContrast = 0.16,
	},
	MAJIN_BUU = {
		displayName = "Majin Buu",
		aliases = { "Majin Buu", "MajinBuu", "Buu", "MAJIN_BUU" },
		targetHeight = 6.6,
		combatStyle = "KAMEHAMEHA",
		accentColor = Color3.fromRGB(246, 118, 188),
		secondaryColor = Color3.fromRGB(178, 92, 214),
		flashTint = Color3.fromRGB(255, 168, 216),
		flashContrast = 0.18,
	},
	MADARA = {
		displayName = "Madara",
		aliases = { "Madara", "MadaraUchiha", "MADARA" },
		targetHeight = 6.6,
		combatStyle = "CELESTIAL_SUMMON",
		accentColor = Color3.fromRGB(168, 92, 232),
		secondaryColor = Color3.fromRGB(232, 108, 56),
		flashTint = Color3.fromRGB(224, 156, 255),
		flashContrast = 0.22,
	},
	DEIDARA = {
		displayName = "Deidara",
		aliases = { "Deidara", "DEIDARA" },
		targetHeight = 6.3,
		combatStyle = "CELESTIAL_SUMMON",
		accentColor = Color3.fromRGB(242, 132, 62),
		secondaryColor = Color3.fromRGB(242, 238, 226),
		flashTint = Color3.fromRGB(255, 198, 132),
		flashContrast = 0.16,
	},
	DOUMA = {
		displayName = "Douma",
		aliases = { "Douma", "Doma", "DOUMA" },
		targetHeight = 6.4,
		combatStyle = "MARTIAL_STRIKE",
		accentColor = Color3.fromRGB(118, 224, 255),
		secondaryColor = Color3.fromRGB(228, 248, 255),
		flashTint = Color3.fromRGB(154, 236, 255),
		flashContrast = 0.12,
	},
	AKAZA = {
		displayName = "Akaza",
		aliases = { "Akaza", "AKAZA" },
		targetHeight = 6.4,
		combatStyle = "MARTIAL_STRIKE",
		accentColor = Color3.fromRGB(88, 178, 252),
		secondaryColor = Color3.fromRGB(236, 86, 148),
		flashTint = Color3.fromRGB(156, 212, 255),
		flashContrast = 0.16,
	},
	MUZAN = {
		displayName = "Muzan",
		aliases = { "Muzan", "MuzanKibutsuji", "MUZAN" },
		targetHeight = 6.7,
		combatStyle = "EXTENDED_HAND",
		accentColor = Color3.fromRGB(204, 44, 88),
		secondaryColor = Color3.fromRGB(58, 18, 42),
		flashTint = Color3.fromRGB(240, 114, 148),
		flashContrast = 0.24,
	},
	KOKUSHIBO = {
		displayName = "Kokushibo",
		aliases = { "Kokushibo", "KOKUSHIBO" },
		targetHeight = 6.8,
		combatStyle = "MARTIAL_STRIKE",
		accentColor = Color3.fromRGB(186, 72, 182),
		secondaryColor = Color3.fromRGB(246, 204, 102),
		flashTint = Color3.fromRGB(224, 144, 240),
		flashContrast = 0.2,
	},

	-- 6 Héroes (Ayudas + Galería del Lobby)
	GOKU = {
		displayName = "Goku",
		aliases = { "Goku", "SonGoku", "GOKU" },
		targetHeight = 6.5,
		combatStyle = "KAMEHAMEHA",
		accentColor = Color3.fromRGB(72, 198, 255),
		secondaryColor = Color3.fromRGB(248, 210, 74),
		flashTint = Color3.fromRGB(142, 218, 255),
		flashContrast = 0.14,
	},
	RENGOKU = {
		displayName = "Rengoku",
		aliases = { "Rengoku", "KyojuroRengoku", "RENGOKU" },
		targetHeight = 6.5,
		combatStyle = "MARTIAL_STRIKE",
		accentColor = Color3.fromRGB(252, 128, 42),
		secondaryColor = Color3.fromRGB(255, 218, 76),
		flashTint = Color3.fromRGB(255, 214, 128),
		flashContrast = 0.16,
	},
	GOJO = {
		displayName = "Gojo",
		aliases = { "Gojo", "SatoruGojo", "GojoSatoru", "GOJO" },
		targetHeight = 6.6,
		combatStyle = "EXTENDED_HAND",
		accentColor = Color3.fromRGB(128, 178, 255),
		secondaryColor = Color3.fromRGB(172, 118, 255),
		flashTint = Color3.fromRGB(192, 162, 255),
		flashContrast = 0.14,
	},
	SHINOBU = {
		displayName = "Shinobu",
		aliases = { "Shinobu", "ShinobuKocho", "SHINOBU" },
		targetHeight = 6.1,
		combatStyle = "MARTIAL_STRIKE",
		accentColor = Color3.fromRGB(176, 128, 248),
		secondaryColor = Color3.fromRGB(112, 232, 192),
		flashTint = Color3.fromRGB(208, 176, 255),
		flashContrast = 0.1,
	},
	NARUTO = {
		displayName = "Naruto",
		aliases = { "Naruto", "NarutoUzumaki", "NARUTO" },
		targetHeight = 6.3,
		combatStyle = "MARTIAL_STRIKE",
		accentColor = Color3.fromRGB(248, 148, 52),
		secondaryColor = Color3.fromRGB(98, 184, 248),
		flashTint = Color3.fromRGB(255, 206, 138),
		flashContrast = 0.12,
	},
	GYOMEI = {
		displayName = "Gyomei",
		aliases = { "Gyomei", "GyomeiHimejima", "GYOMEI" },
		targetHeight = 7.0,
		combatStyle = "MARTIAL_STRIKE",
		accentColor = Color3.fromRGB(148, 196, 134),
		secondaryColor = Color3.fromRGB(224, 192, 114),
		flashTint = Color3.fromRGB(188, 232, 176),
		flashContrast = 0.14,
	},
}

local EFFECT_SPECS: { [EffectModelId]: EffectSpec } = {
	KAMEHAMEHA = {
		aliases = { "Kamekameha", "Kamehameha", "KamehamehaBeam" },
		defaultHeight = 6.8,
		accentColor = Color3.fromRGB(72, 198, 255),
	},
	METEORITO = {
		aliases = { "Meteorito", "Meteor", "MadaraMeteor" },
		defaultHeight = 9.8,
		accentColor = Color3.fromRGB(238, 118, 52),
	},
	GOJO_AURA = {
		aliases = { "Gojo aura", "GojoAura", "Gojo_aura" },
		defaultHeight = 8.6,
		accentColor = Color3.fromRGB(148, 132, 255),
	},
	RENGOKU_EFECTO = {
		aliases = { "Rengoku efecto", "RengokuEfecto", "Rengoku_efecto" },
		defaultHeight = 8.2,
		accentColor = Color3.fromRGB(252, 128, 42),
	},
	SAYAYIN = {
		aliases = { "Sayayin", "Saiyajin", "SuperSaiyan", "SSJ" },
		defaultHeight = 8.4,
		accentColor = Color3.fromRGB(252, 212, 68),
	},
	SUKUNA_AURA = {
		aliases = { "Sukuna aura", "SukunaAura", "Sukuna_aura" },
		defaultHeight = 8.5,
		accentColor = Color3.fromRGB(224, 42, 68),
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

-- Biblioteca de poses cinematográficas (ángulos en grados R15 -> convertidos automáticamente para R6)
local POSE_LIBRARY: { [PoseName]: SemanticPose } = {
	IDLE = {
		Root = { 0, 0, 0 },
		Waist = { 2, 0, 0 },
		Neck = { 0, 0, 0 },
		LeftShoulder = { 8, 0, -12 },
		RightShoulder = { 8, 0, 12 },
		LeftElbow = { 16, 0, 0 },
		RightElbow = { 16, 0, 0 },
		LeftHip = { -10, 0, -5 },
		RightHip = { 10, 0, 5 },
		LeftKnee = { -14, 0, 0 },
		RightKnee = { -18, 0, 0 },
	},
	KAMEHAMEHA_CHARGE = {
		Root = { 8, -42, 0 },
		Waist = { 10, -18, 0 },
		Neck = { -6, 46, 0 },
		LeftShoulder = { 62, -48, 30 },
		RightShoulder = { 46, 32, -26 },
		LeftElbow = { 56, 0, 0 },
		RightElbow = { 52, 0, 0 },
		LeftHip = { 18, 0, -14 },
		RightHip = { -18, 0, 14 },
		LeftKnee = { -26, 0, 0 },
		RightKnee = { -22, 0, 0 },
	},
	BOTH_ARMS_FORWARD = {
		Root = { 16, 0, 0 },
		Waist = { 14, 0, 0 },
		Neck = { -10, 0, 0 },
		LeftShoulder = { 98, 0, 16 },
		RightShoulder = { 98, 0, -16 },
		LeftElbow = { 4, 0, 0 },
		RightElbow = { 4, 0, 0 },
		LeftHip = { 18, 0, -10 },
		RightHip = { -16, 0, 10 },
		LeftKnee = { -18, 0, 0 },
		RightKnee = { -14, 0, 0 },
	},
	POINT_HAND = {
		Root = { 5, -22, 0 },
		Waist = { 6, -12, 0 },
		Neck = { -4, 24, 0 },
		RightShoulder = { 102, 10, -8 },
		RightElbow = { 4, 0, 0 },
		LeftShoulder = { -18, 0, -18 },
		LeftElbow = { 22, 0, 0 },
		LeftHip = { -12, 0, -6 },
		RightHip = { 12, 0, 6 },
		LeftKnee = { -16, 0, 0 },
		RightKnee = { -12, 0, 0 },
	},
	RAISE_SKY = {
		Root = { -10, 0, 0 },
		Waist = { -12, 0, 0 },
		Neck = { -22, 0, 0 },
		LeftShoulder = { 158, 0, -22 },
		RightShoulder = { 158, 0, 22 },
		LeftElbow = { 14, 0, 0 },
		RightElbow = { 14, 0, 0 },
		LeftHip = { -14, 0, -8 },
		RightHip = { -14, 0, 8 },
		LeftKnee = { -24, 0, 0 },
		RightKnee = { -24, 0, 0 },
	},
	SLASH_WINDUP = {
		Root = { -8, -46, 0 },
		Waist = { -6, -26, 0 },
		Neck = { 0, 50, 0 },
		RightShoulder = { 148, 22, 32 },
		RightElbow = { 38, 0, 0 },
		LeftShoulder = { 46, -22, -16 },
		LeftElbow = { 32, 0, 0 },
		LeftHip = { 20, 0, -12 },
		RightHip = { -16, 0, 12 },
		LeftKnee = { -24, 0, 0 },
		RightKnee = { -18, 0, 0 },
	},
	SLASH_STRIKE = {
		Root = { 18, 42, 0 },
		Waist = { 16, 28, 0 },
		Neck = { -8, -42, 0 },
		RightShoulder = { 28, -44, -28 },
		RightElbow = { 6, 0, 0 },
		LeftShoulder = { -34, 0, -26 },
		LeftElbow = { 24, 0, 0 },
		LeftHip = { -20, 0, -10 },
		RightHip = { 24, 0, 10 },
		LeftKnee = { -22, 0, 0 },
		RightKnee = { -28, 0, 0 },
	},
	GROUND_SLAM = {
		Root = { 28, 0, 0 },
		Waist = { 24, 0, 0 },
		Neck = { -18, 0, 0 },
		RightShoulder = { 62, -20, -16 },
		LeftShoulder = { 62, 20, 16 },
		RightElbow = { 28, 0, 0 },
		LeftElbow = { 28, 0, 0 },
		LeftHip = { 38, 0, -14 },
		RightHip = { -24, 0, 14 },
		LeftKnee = { -46, 0, 0 },
		RightKnee = { -34, 0, 0 },
	},
	CLONE_SEAL = {
		Root = { 4, 0, 0 },
		Waist = { 4, 0, 0 },
		Neck = { 2, 0, 0 },
		LeftShoulder = { 70, -40, 24 },
		RightShoulder = { 70, 40, -24 },
		LeftElbow = { 58, 0, 0 },
		RightElbow = { 58, 0, 0 },
		LeftHip = { -10, 0, -6 },
		RightHip = { 10, 0, 6 },
		LeftKnee = { -16, 0, 0 },
		RightKnee = { -16, 0, 0 },
	},
}

-- Offsets dinámicos de retroceso, embestida e inclinación para mallas estáticas sin Motor6D
local MESH_POSE_OFFSETS: { [PoseName]: CFrame } = {
	IDLE = CFrame.new(),
	KAMEHAMEHA_CHARGE = CFrame.new(0.4, 0.35, 1.8) * CFrame.Angles(math.rad(-14), math.rad(-32), math.rad(-8)),
	BOTH_ARMS_FORWARD = CFrame.new(0, 0.15, -3.4) * CFrame.Angles(math.rad(18), 0, 0),
	POINT_HAND = CFrame.new(0, 0.45, -1.8) * CFrame.Angles(math.rad(10), math.rad(-16), math.rad(-4)),
	RAISE_SKY = CFrame.new(0, 2.6, 0.6) * CFrame.Angles(math.rad(-18), 0, 0),
	SLASH_WINDUP = CFrame.new(1.2, 0.7, 2.2) * CFrame.Angles(math.rad(-16), math.rad(-42), math.rad(-14)),
	SLASH_STRIKE = CFrame.new(-1.1, -0.25, -4.6) * CFrame.Angles(math.rad(22), math.rad(46), math.rad(16)),
	GROUND_SLAM = CFrame.new(0, -1.8, -2.0) * CFrame.Angles(math.rad(26), 0, 0),
	CLONE_SEAL = CFrame.new(0, 0.4, -0.6) * CFrame.Angles(math.rad(6), 0, 0),
}

-- Estado vivo a 60 FPS en el Cliente
local activeRigs: { ClientRig } = {}
local lobbyRigs: { ClientRig } = {}
local attachedEffects: { AttachedEffectEntry } = {}
local orbitCompanions: { [number]: OrbitCompanionEntry } = {}

-- Estado de Camera Shake suave
local shakeEndClock = 0
local shakeStartClock = 0
local shakeIntensity = 0
local shakeFrequency = 26

-- ColorCorrectionEffect dedicado exclusivamente a los flashes de impacto del cliente
local vfxColorCorrection: ColorCorrectionEffect = (function()
	local existing = Lighting:FindFirstChild("TikSyncVFXFlash")
	if existing and existing:IsA("ColorCorrectionEffect") then
		return existing
	end
	local cc = Instance.new("ColorCorrectionEffect")
	cc.Name = "TikSyncVFXFlash"
	cc.Brightness = 0
	cc.Contrast = 0
	cc.Saturation = 0
	cc.TintColor = Color3.fromRGB(255, 255, 255)
	cc.Enabled = true
	cc.Parent = Lighting
	return cc
end)()

local activeFlashTween: Tween? = nil

-- ============================================================================
-- Utilidades de Jugador, Cámara, Flash ColorCorrection y Sonido
-- ============================================================================

local function getPlayerByUserId(userId: number?): Player?
	if type(userId) ~= "number" then
		return localPlayer
	end
	for _, p in ipairs(Players:GetPlayers()) do
		if p.UserId == userId then
			return p
		end
	end
	return nil
end

local function getPlayerHRP(player: Player?): BasePart?
	if not player then
		return nil
	end
	local char = player.Character
	if not char then
		return nil
	end
	local hrp = char:FindFirstChild("HumanoidRootPart")
	if hrp and hrp:IsA("BasePart") then
		return hrp
	end
	return nil
end

local function getAudioAttenuation(targetPlayer: Player?): number
	if not targetPlayer or targetPlayer == localPlayer then
		return 1.0
	end
	local myHrp = getPlayerHRP(localPlayer)
	local otherHrp = getPlayerHRP(targetPlayer)
	if not myHrp or not otherHrp then
		return 0.35
	end
	local dist = (myHrp.Position - otherHrp.Position).Magnitude
	if dist <= 25 then
		return 0.72
	elseif dist <= 80 then
		return 0.42
	end
	return 0.2
end

local function triggerCameraShake(intensity: number, duration: number, targetPlayer: Player?): ()
	local scale = if (not targetPlayer or targetPlayer == localPlayer) then 1.0 else 0.0
	if scale == 0 then
		local myHrp = getPlayerHRP(localPlayer)
		local otherHrp = getPlayerHRP(targetPlayer)
		if myHrp and otherHrp and (myHrp.Position - otherHrp.Position).Magnitude < 32 then
			scale = 0.28
		end
	end
	if scale <= 0 then
		return
	end

	local now = os.clock()
	local scaledIntensity = intensity * scale
	if scaledIntensity >= shakeIntensity or now >= shakeEndClock then
		shakeIntensity = scaledIntensity
		shakeStartClock = now
		shakeEndClock = now + math.max(0.18, duration)
	end
end

local function triggerColorCorrectionFlash(
	tint: Color3,
	contrastBoost: number,
	duration: number,
	targetPlayer: Player?
): ()
	if targetPlayer and targetPlayer ~= localPlayer then
		return
	end

	if activeFlashTween then
		pcall(function()
			activeFlashTween:Cancel()
		end)
		activeFlashTween = nil
	end

	vfxColorCorrection.TintColor = tint
	vfxColorCorrection.Brightness = 0.14
	vfxColorCorrection.Contrast = math.clamp(contrastBoost, 0.05, 0.32)
	vfxColorCorrection.Saturation = 0.14

	local tween = TweenService:Create(
		vfxColorCorrection,
		TweenInfo.new(math.max(0.28, duration), Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
		{
			TintColor = Color3.fromRGB(255, 255, 255),
			Brightness = 0,
			Contrast = 0,
			Saturation = 0,
		}
	)
	activeFlashTween = tween
	tween:Play()
end

local function computeStageCFrame(
	hrp: BasePart,
	forwardDist: number,
	sideDist: number,
	heightOffset: number
): CFrame
	local lookFlat = Vector3.new(hrp.CFrame.LookVector.X, 0, hrp.CFrame.LookVector.Z)
	if lookFlat.Magnitude < 0.05 then
		lookFlat = Vector3.new(0, 0, -1)
	else
		lookFlat = lookFlat.Unit
	end
	local rightFlat = lookFlat:Cross(Vector3.new(0, 1, 0)).Unit
	local pos = hrp.Position + lookFlat * forwardDist + rightFlat * sideDist + Vector3.new(0, heightOffset, 0)
	local flatPlayer = Vector3.new(hrp.Position.X, pos.Y, hrp.Position.Z)
	if (flatPlayer - pos).Magnitude > 0.15 then
		return CFrame.lookAt(pos, flatPlayer)
	end
	return CFrame.new(pos)
end

-- ============================================================================
-- 1. Desbloqueo Total de Modelos `.rbxm` (`ReplicatedStorage.CustomModels`)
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
			local p1 = if desc.Part1 then normalizeKey(desc.Part1.Name) else ""

			if n == "rootjoint" or n == "root" or p1 == "lowertorso" then
				register("Root", desc)
			elseif n == "waist" or p1 == "uppertorso" then
				register("Waist", desc)
			elseif n == "neck" or p1 == "head" then
				register("Neck", desc)
			elseif n == "leftshoulder" or p1 == "leftupperarm" or p1 == "leftarm" then
				register("LeftShoulder", desc)
			elseif n == "rightshoulder" or p1 == "rightupperarm" or p1 == "rightarm" then
				register("RightShoulder", desc)
			elseif n == "leftelbow" or p1 == "leftlowerarm" then
				register("LeftElbow", desc)
			elseif n == "rightelbow" or p1 == "rightlowerarm" then
				register("RightElbow", desc)
			elseif n == "lefthip" or p1 == "leftupperleg" or p1 == "leftleg" then
				register("LeftHip", desc)
			elseif n == "righthip" or p1 == "rightupperleg" or p1 == "rightleg" then
				register("RightHip", desc)
			elseif n == "leftknee" or p1 == "leftlowerleg" then
				register("LeftKnee", desc)
			elseif n == "rightknee" or p1 == "rightlowerleg" then
				register("RightKnee", desc)
			end
		end
	end

	local hasUpperTorso = model:FindFirstChild("UpperTorso", true) ~= nil
	local hasR6Limb = model:FindFirstChild("Right Arm", true) ~= nil
		or model:FindFirstChild("Left Arm", true) ~= nil
		or (model:FindFirstChild("Torso", true) ~= nil and not hasUpperTorso)
	local isR6 = (not hasUpperTorso) and hasR6Limb

	return joints, motorCount > 0, isR6
end

--[[
	Suelda únicamente piezas realmente huérfanas al `rootPart` sin tocar los `Motor6D`,
	evitando que accesorios o mallas sueltas del Toolbox caigan al vacío al desanclar.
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

local function measureVisualHeight(model: Model): number
	local minY = math.huge
	local maxY = -math.huge
	local foundVisible = false

	for _, desc in ipairs(model:GetDescendants()) do
		if desc:IsA("BasePart") and desc.Transparency < 0.98 and desc.Name ~= "HumanoidRootPart" then
			local pos = desc.Position
			local halfY = desc.Size.Y * 0.5
			if pos.Y - halfY < minY then
				minY = pos.Y - halfY
			end
			if pos.Y + halfY > maxY then
				maxY = pos.Y + halfY
			end
			foundVisible = true
		end
	end

	if foundVisible and (maxY - minY) > 0.3 then
		return maxY - minY
	end

	local ok, _, size = pcall(function()
		return model:GetBoundingBox()
	end)
	if ok and typeof(size) == "Vector3" and size.Y > 0.2 then
		return size.Y
	end
	return 6.0
end

local function tweenModelScale(
	model: Model,
	fromScale: number,
	toScale: number,
	duration: number,
	style: Enum.EasingStyle?,
	direction: Enum.EasingDirection?
): ()
	local safeFrom = math.clamp(fromScale, 0.04, 16)
	local safeTo = math.clamp(toScale, 0.04, 16)

	pcall(function()
		model:ScaleTo(safeFrom)
	end)

	local driver = Instance.new("NumberValue")
	driver.Name = "TikSyncClientScaleDriver"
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

--[[
	Desbloquea por completo cualquier `.rbxm` clonado desde `ReplicatedStorage.CustomModels`:
	- Destruye Script, LocalScript, Animator, AnimationController, BodyMover y ForceField.
	- CanCollide = false, Massless = true en todas las piezas.
	- Ancla ÚNICAMENTE HumanoidRootPart / PrimaryPart, dejando brazos, cabeza y piernas libres.
	- Normaliza altura automáticamente (6.0 a 7.0 studs para personajes).
]]
local function cloneUnlockedModel(
	template: Instance,
	originCFrame: CFrame,
	targetHeight: number?,
	cloneName: string,
	preferHumanoidRoot: boolean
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

	-- 1. Eliminar scripts, animadores y controladores internos que congelan las extremidades
	for _, desc in ipairs(model:GetDescendants()) do
		if
			desc:IsA("Script")
			or desc:IsA("LocalScript")
			or desc:IsA("Animator")
			or desc:IsA("AnimationController")
			or desc:IsA("BodyMover")
			or desc:IsA("ForceField")
		then
			desc:Destroy()
		elseif desc:IsA("Humanoid") then
			desc.DisplayDistanceType = Enum.HumanoidDisplayDistanceType.None
			desc.HealthDisplayType = Enum.HumanoidHealthDisplayType.AlwaysOff
			desc.PlatformStand = true
			pcall(function()
				desc.EvaluateStateMachine = false
			end)
		end
	end

	-- 2. Resolver el root correcto (priorizar HumanoidRootPart en personajes para Motor6D)
	local rootPart: BasePart? = nil
	if preferHumanoidRoot then
		local hrp = model:FindFirstChild("HumanoidRootPart", true)
		if hrp and hrp:IsA("BasePart") then
			rootPart = hrp
		end
	end
	if not rootPart and model.PrimaryPart and model.PrimaryPart:IsA("BasePart") then
		rootPart = model.PrimaryPart
	end
	if not rootPart then
		local candidate = model:FindFirstChild("HumanoidRootPart", true)
			or model:FindFirstChild("LowerTorso", true)
			or model:FindFirstChild("UpperTorso", true)
			or model:FindFirstChild("Torso", true)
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

	-- 3. Garantizar ensamblado conectado sin bloquear Motor6D existentes
	ensureConnectedAssembly(model, rootPart)

	-- 4. Desanclar todas las extremidades y dejar ÚNICAMENTE rootPart anclado
	for _, desc in ipairs(model:GetDescendants()) do
		if desc:IsA("BasePart") then
			desc.CanCollide = false
			desc.CanTouch = false
			desc.CanQuery = false
			desc.Massless = true
			desc.Anchored = (desc == rootPart)
		end
	end

	-- 5. Normalizar escala automáticamente para que todos los personajes midan entre 6 y 7 studs
	local baseScale = 1
	if targetHeight and targetHeight > 0 then
		local currentHeight = measureVisualHeight(model)
		if currentHeight > 0.25 then
			local ratio = math.clamp(targetHeight / currentHeight, 0.1, 10.0)
			if math.abs(ratio - 1) > 0.04 then
				local ok = pcall(function()
					model:ScaleTo(ratio)
				end)
				if ok then
					baseScale = ratio
				end
			end
		end
	end

	model:PivotTo(originCFrame)
	model.Parent = VFX_ROOT

	return model, rootPart, baseScale
end

-- Respaldo procedural limpio en caso extremo de que falte algún `.rbxm`
local function buildFallbackCharacterModel(
	spec: CharacterSpec,
	originCFrame: CFrame
): (Model, BasePart)
	local model = Instance.new("Model")
	model.Name = "FallbackRig_" .. spec.displayName

	local root = Instance.new("Part")
	root.Name = "HumanoidRootPart"
	root.Size = Vector3.new(2, 2, 1)
	root.Transparency = 1
	root.Anchored = true
	root.CanCollide = false
	root.Massless = true
	root.CFrame = originCFrame
	root.Parent = model

	local function mkPart(name: string, size: Vector3, color: Color3): Part
		local p = Instance.new("Part")
		p.Name = name
		p.Size = size
		p.Color = color
		p.Material = Enum.Material.SmoothPlastic
		p.Anchored = false
		p.CanCollide = false
		p.Massless = true
		p.Parent = model
		return p
	end

	local function mkMotor(name: string, p0: BasePart, p1: BasePart, c0: CFrame, c1: CFrame): Motor6D
		local m = Instance.new("Motor6D")
		m.Name = name
		m.Part0 = p0
		m.Part1 = p1
		m.C0 = c0
		m.C1 = c1
		m.Parent = p0
		return m
	end

	local torso = mkPart("UpperTorso", Vector3.new(2.1, 2.2, 1.1), spec.secondaryColor)
	local head = mkPart("Head", Vector3.new(1.4, 1.4, 1.4), Color3.fromRGB(246, 218, 194))
	local lArm = mkPart("LeftUpperArm", Vector3.new(0.8, 2.1, 0.8), spec.accentColor)
	local rArm = mkPart("RightUpperArm", Vector3.new(0.8, 2.1, 0.8), spec.accentColor)
	local lLeg = mkPart("LeftUpperLeg", Vector3.new(0.9, 2.1, 0.9), spec.secondaryColor)
	local rLeg = mkPart("RightUpperLeg", Vector3.new(0.9, 2.1, 0.9), spec.secondaryColor)

	mkMotor("RootJoint", root, torso, CFrame.new(0, 0.2, 0), CFrame.new())
	mkMotor("Neck", torso, head, CFrame.new(0, 1.1, 0), CFrame.new(0, -0.7, 0))
	mkMotor("LeftShoulder", torso, lArm, CFrame.new(-1.45, 0.75, 0), CFrame.new(0, 0.75, 0))
	mkMotor("RightShoulder", torso, rArm, CFrame.new(1.45, 0.75, 0), CFrame.new(0, 0.75, 0))
	mkMotor("LeftHip", torso, lLeg, CFrame.new(-0.52, -1.1, 0), CFrame.new(0, 0.95, 0))
	mkMotor("RightHip", torso, rLeg, CFrame.new(0.52, -1.1, 0), CFrame.new(0, 0.95, 0))

	model.PrimaryPart = root
	model:PivotTo(originCFrame)
	model.Parent = VFX_ROOT
	return model, root
end

-- ============================================================================
-- Utilidades Visuales Cinematográficas en el Cliente (60 FPS)
-- ============================================================================

local function spawnShockwaveRing(position: Vector3, color: Color3, maxDiameter: number, duration: number?): ()
	local ring = Instance.new("Part")
	ring.Name = "ClientShockwave"
	ring.Shape = Enum.PartType.Cylinder
	ring.Size = Vector3.new(0.4, 2.2, 2.2)
	ring.CFrame = CFrame.new(position) * CFrame.Angles(0, 0, math.rad(90))
	ring.Color = color
	ring.Material = Enum.Material.Neon
	ring.Transparency = 0.2
	ring.Anchored = true
	ring.CanCollide = false
	ring.CanTouch = false
	ring.CanQuery = false
	ring.Parent = VFX_ROOT

	local dur = duration or 0.52
	TweenService:Create(ring, TweenInfo.new(dur, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
		Size = Vector3.new(0.25, maxDiameter, maxDiameter),
		Transparency = 1,
	}):Play()
	Debris:AddItem(ring, dur + 0.1)
end

local function spawnBurstParticles(
	position: Vector3,
	colorA: Color3,
	colorB: Color3,
	count: number,
	lifetime: number,
	lightBrightness: number?
): ()
	local anchor = Instance.new("Part")
	anchor.Name = "ClientBurstVFX"
	anchor.Size = Vector3.new(0.6, 0.6, 0.6)
	anchor.CFrame = CFrame.new(position)
	anchor.Anchored = true
	anchor.CanCollide = false
	anchor.CanTouch = false
	anchor.CanQuery = false
	anchor.Transparency = 1
	anchor.Parent = VFX_ROOT

	local emitter = Instance.new("ParticleEmitter")
	emitter.Color = ColorSequence.new(colorA, colorB)
	emitter.Size = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 1.4),
		NumberSequenceKeypoint.new(0.5, 0.8),
		NumberSequenceKeypoint.new(1, 0),
	})
	emitter.Transparency = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 0.15),
		NumberSequenceKeypoint.new(1, 1),
	})
	emitter.Lifetime = NumberRange.new(0.35, 0.78)
	emitter.Speed = NumberRange.new(14, 34)
	emitter.SpreadAngle = Vector2.new(360, 360)
	emitter.Rate = 0
	emitter.LightEmission = 0.85
	emitter.Parent = anchor

	local light = Instance.new("PointLight")
	light.Color = colorA
	light.Brightness = lightBrightness or 4.0
	light.Range = 26
	light.Parent = anchor

	TweenService:Create(light, TweenInfo.new(0.45, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
		Brightness = 0,
	}):Play()

	emitter:Emit(count)
	Debris:AddItem(anchor, lifetime)
end

local function attachRigAuraAndLight(torso: BasePart, colorA: Color3, colorB: Color3, rate: number): ()
	local light = Instance.new("PointLight")
	light.Name = "ClientRigLight"
	light.Color = colorA
	light.Brightness = 3.8
	light.Range = 22
	light.Parent = torso
	TweenService:Create(light, TweenInfo.new(0.42, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
		Brightness = 1.8,
	}):Play()

	local aura = Instance.new("ParticleEmitter")
	aura.Name = "ClientRigAura"
	aura.Color = ColorSequence.new(colorA, colorB)
	aura.Size = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 1.15),
		NumberSequenceKeypoint.new(0.6, 0.65),
		NumberSequenceKeypoint.new(1, 0),
	})
	aura.Transparency = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 0.3),
		NumberSequenceKeypoint.new(1, 1),
	})
	aura.Rate = rate
	aura.Lifetime = NumberRange.new(0.4, 0.8)
	aura.Speed = NumberRange.new(3, 8)
	aura.SpreadAngle = Vector2.new(36, 36)
	aura.LightEmission = 0.82
	aura.Parent = torso
end

local function spawnClientEffectModel(
	effectId: EffectModelId,
	originCFrame: CFrame,
	targetHeight: number?,
	lifetime: number,
	growFromRatio: number?
): (Model?, BasePart?, number)
	local spec = EFFECT_SPECS[effectId]
	local template = findTemplateByAliases(spec.aliases)
	if not template then
		return nil, nil, 1
	end

	local desiredHeight = targetHeight or spec.defaultHeight
	local model, rootPart, baseScale = cloneUnlockedModel(
		template,
		originCFrame,
		desiredHeight,
		"ClientFX_" .. effectId,
		false
	)
	if not model or not rootPart then
		return nil, nil, 1
	end

	local glow = Instance.new("PointLight")
	glow.Name = "EffectGlow"
	glow.Color = spec.accentColor
	glow.Brightness = 3.0
	glow.Range = 24
	glow.Parent = rootPart

	local startRatio = growFromRatio or 0.16
	tweenModelScale(
		model,
		math.max(0.05, baseScale * startRatio),
		baseScale,
		0.32,
		Enum.EasingStyle.Back,
		Enum.EasingDirection.Out
	)

	Debris:AddItem(model, lifetime)
	return model, rootPart, baseScale
end

local function clearAttachedEffect(ownerUserId: number, key: string): ()
	for idx = #attachedEffects, 1, -1 do
		local entry = attachedEffects[idx]
		if entry.ownerUserId == ownerUserId and entry.key == key then
			if entry.model and entry.model.Parent then
				entry.model:Destroy()
			end
			for _, aux in ipairs(entry.auxParts) do
				if aux.Parent then
					aux:Destroy()
				end
			end
			table.remove(attachedEffects, idx)
		end
	end
end

local function attachPersistentEffectToPlayer(
	ownerUserId: number,
	key: string,
	targetPart: BasePart,
	effectId: EffectModelId?,
	duration: number,
	options: {
		targetHeight: number?,
		offset: CFrame?,
		spinSpeed: number?,
		auxParts: { Instance }?,
	}?
): ()
	clearAttachedEffect(ownerUserId, key)
	local opts = options or {}
	local offset = opts.offset or CFrame.new(0, -0.4, 0)

	local fxModel: Model? = nil
	if effectId then
		local spawned = spawnClientEffectModel(
			effectId,
			CFrame.new(targetPart.Position) * offset,
			opts.targetHeight,
			duration + 0.15,
			0.15
		)
		fxModel = spawned
	end

	local now = os.clock()
	table.insert(attachedEffects, {
		key = key,
		ownerUserId = ownerUserId,
		model = fxModel,
		auxParts = opts.auxParts or {},
		targetPart = targetPart,
		offset = offset,
		spinSpeed = opts.spinSpeed or 1.8,
		bornAt = now,
		expiresAt = now + duration,
	})
end

local function buildClientNimbusCloud(position: Vector3): (Model, BasePart)
	local cloud = Instance.new("Model")
	cloud.Name = "ClientNimbusCloud"

	local core = Instance.new("Part")
	core.Name = "CloudCore"
	core.Shape = Enum.PartType.Ball
	core.Size = Vector3.new(6.4, 2.2, 6.4)
	core.CFrame = CFrame.new(position)
	core.Color = Color3.fromRGB(252, 212, 82)
	core.Material = Enum.Material.SmoothPlastic
	core.Anchored = true
	core.CanCollide = false
	core.CanTouch = false
	core.CanQuery = false
	core.Parent = cloud

	local puffs = {
		{ offset = Vector3.new(-2.4, 0.2, 0.6), size = Vector3.new(3.6, 1.9, 3.6) },
		{ offset = Vector3.new(2.4, 0.2, 0.6), size = Vector3.new(3.6, 1.9, 3.6) },
		{ offset = Vector3.new(0, 0.35, -2.3), size = Vector3.new(4.2, 2.0, 4.2) },
		{ offset = Vector3.new(0, 0.1, 2.6), size = Vector3.new(3.2, 1.6, 4.2) },
	}
	for idx, p in ipairs(puffs) do
		local puff = Instance.new("Part")
		puff.Name = "Puff_" .. tostring(idx)
		puff.Shape = Enum.PartType.Ball
		puff.Size = p.size
		puff.CFrame = core.CFrame * CFrame.new(p.offset)
		puff.Color = Color3.fromRGB(255, 228, 128)
		puff.Material = Enum.Material.SmoothPlastic
		puff.Anchored = false
		puff.CanCollide = false
		puff.Massless = true
		puff.Parent = cloud
		local w = Instance.new("WeldConstraint")
		w.Part0 = core
		w.Part1 = puff
		w.Parent = puff
	end

	local trail = Instance.new("ParticleEmitter")
	trail.Color = ColorSequence.new(Color3.fromRGB(252, 212, 82), Color3.fromRGB(255, 250, 232))
	trail.Rate = 45
	trail.Lifetime = NumberRange.new(0.4, 0.8)
	trail.Speed = NumberRange.new(2, 6)
	trail.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 1.2), NumberSequenceKeypoint.new(1, 0) })
	trail.LightEmission = 0.78
	trail.Parent = core

	local light = Instance.new("PointLight")
	light.Color = Color3.fromRGB(252, 212, 82)
	light.Brightness = 2.2
	light.Range = 22
	light.Parent = core

	cloud.PrimaryPart = core
	cloud.Parent = VFX_ROOT
	return cloud, core
end

local function buildClientClayBird(originCF: CFrame): (Model, BasePart)
	local bird = Instance.new("Model")
	bird.Name = "ClientDeidaraClayBird"

	local body = Instance.new("Part")
	body.Name = "BirdBody"
	body.Size = Vector3.new(3.2, 1.1, 6.4)
	body.CFrame = originCF
	body.Color = Color3.fromRGB(242, 240, 234)
	body.Material = Enum.Material.SmoothPlastic
	body.Anchored = true
	body.CanCollide = false
	body.Parent = bird

	local function addWing(name: string, size: Vector3, offset: CFrame, color: Color3)
		local p = Instance.new("Part")
		p.Name = name
		p.Size = size
		p.Color = color
		p.Material = Enum.Material.SmoothPlastic
		p.Anchored = false
		p.CanCollide = false
		p.Massless = true
		p.CFrame = originCF * offset
		p.Parent = bird
		local w = Instance.new("WeldConstraint")
		w.Part0 = body
		w.Part1 = p
		w.Parent = p
	end

	addWing("LeftWing", Vector3.new(5.4, 0.35, 2.7), CFrame.new(-3.8, 0.25, 0) * CFrame.Angles(0, math.rad(12), math.rad(10)), Color3.fromRGB(246, 244, 238))
	addWing("RightWing", Vector3.new(5.4, 0.35, 2.7), CFrame.new(3.8, 0.25, 0) * CFrame.Angles(0, math.rad(-12), math.rad(-10)), Color3.fromRGB(246, 244, 238))
	addWing("Beak", Vector3.new(1.1, 0.7, 1.9), CFrame.new(0, 0.2, -3.7), Color3.fromRGB(228, 224, 214))

	bird.PrimaryPart = body
	bird.Parent = VFX_ROOT
	return bird, body
end

-- ============================================================================
-- Gestión de Rigs Animados a 60 FPS (Creación, Pose y Salida Limpia)
-- ============================================================================

local function setRigPose(rig: ClientRig, poseName: PoseName, blendDuration: number?): ()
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

	-- Pulso sutil de impacto en mallas estáticas sin Motor6D
	if not rig.hasMotor6D and (poseName == "SLASH_STRIKE" or poseName == "BOTH_ARMS_FORWARD" or poseName == "GROUND_SLAM") then
		local boostScale = rig.baseScale * 1.14
		tweenModelScale(rig.model, rig.baseScale, boostScale, 0.14, Enum.EasingStyle.Back, Enum.EasingDirection.Out)
		task.delay(0.18, function()
			if not rig.destroyed and rig.model.Parent then
				tweenModelScale(rig.model, boostScale, rig.baseScale, 0.22, Enum.EasingStyle.Quad, Enum.EasingDirection.Out)
			end
		end)
	end
end

local function spawnClientCharacter(
	characterId: CharacterId,
	targetCFrame: CFrame,
	options: {
		entranceOffset: Vector3?,
		lookTarget: (() -> Vector3?)?,
		initialPose: PoseName?,
		lifetime: number?,
		targetHeight: number?,
		bobAmplitude: number?,
		bobSpeed: number?,
		phase: number?,
		isLobby: boolean?,
	}?
): ClientRig
	local spec = CHARACTER_SPECS[characterId]
	local opts = options or {}
	local desiredHeight = opts.targetHeight or spec.targetHeight
	local entranceOffset = opts.entranceOffset or Vector3.new(3.5, 2.2, 4.5)
	local startCF = targetCFrame * CFrame.new(entranceOffset)

	local model: Model? = nil
	local rootPart: BasePart? = nil
	local baseScale = 1

	local template = findTemplateByAliases(spec.aliases)
	if template then
		model, rootPart, baseScale = cloneUnlockedModel(
			template,
			startCF,
			desiredHeight,
			"ClientHero_" .. characterId,
			true
		)
	end

	if not model or not rootPart then
		model, rootPart = buildFallbackCharacterModel(spec, startCF)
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

	attachRigAuraAndLight(torsoPart, spec.accentColor, spec.secondaryColor, if opts.isLobby then 12 else 26)

	if not opts.isLobby then
		-- FASE 1 (0.0s a 0.4s): Entrada dramática con escala desde 0.1 hasta su tamaño real (EasingStyle.Back)
		tweenModelScale(
			finalModel,
			math.max(0.05, baseScale * 0.1),
			baseScale,
			0.4,
			Enum.EasingStyle.Back,
			Enum.EasingDirection.Out
		)
		spawnBurstParticles(targetCFrame.Position, spec.accentColor, spec.secondaryColor, 28, 0.95, 4.5)
		spawnShockwaveRing(targetCFrame.Position - Vector3.new(0, 2.2, 0), spec.accentColor, 15, 0.45)
	end

	local now = os.clock()
	local initialPose: PoseName = opts.initialPose or "IDLE"
	local initialTransforms: { [JointSlot]: CFrame } = {}
	for _, slot in ipairs(ALL_SLOTS) do
		initialTransforms[slot] = CFrame.new()
	end

	local rig: ClientRig = {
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
		anchorCFrame = startCF,
		targetCFrame = targetCFrame,
		lookTarget = opts.lookTarget,
		extraRiseY = 0,
		targetExtraRiseY = 0,
		poseName = initialPose,
		poseBlendStart = now,
		poseBlendDuration = 0.28,
		fromTransforms = initialTransforms,
		currentTransforms = table.clone(initialTransforms),
		meshOffset = CFrame.new(),
		targetMeshOffset = MESH_POSE_OFFSETS[initialPose] or CFrame.new(),
		bobAmplitude = opts.bobAmplitude or 0.42,
		bobSpeed = opts.bobSpeed or 2.5,
		phase = opts.phase or (math.random() * math.pi * 2),
		bornAt = now,
		expiresAt = if opts.lifetime then (now + opts.lifetime) else nil,
		destroyed = false,
	}

	if opts.lifetime then
		Debris:AddItem(finalModel, opts.lifetime + 0.25)
	end

	if opts.isLobby then
		table.insert(lobbyRigs, rig)
	else
		table.insert(activeRigs, rig)
	end

	return rig
end

local function dismissRigCleanly(rig: ClientRig): ()
	if rig.destroyed or not rig.model.Parent then
		return
	end
	rig.targetExtraRiseY += 2.2
	spawnBurstParticles(rig.root.Position, rig.accentColor, rig.secondaryColor, 18, 0.65, 2.2)
	tweenModelScale(
		rig.model,
		rig.baseScale,
		math.max(0.04, rig.baseScale * 0.08),
		0.38,
		Enum.EasingStyle.Quad,
		Enum.EasingDirection.In
	)
	task.delay(0.42, function()
		rig.destroyed = true
		if rig.model.Parent then
			rig.model:Destroy()
		end
	end)
end

-- ============================================================================
-- Bucle Centralizado a 60 FPS (`RenderStepped` + `Stepped`)
-- ============================================================================

local function computeLivePoseTransform(rig: ClientRig, slot: JointSlot, poseName: PoseName, t: number): CFrame
	local pose = POSE_LIBRARY[poseName] or POSE_LIBRARY.IDLE
	local baseAngles = pose[slot] or { 0, 0, 0 }

	local breathe = math.sin(t * 2.8 + rig.phase)
	local sway = math.sin(t * 1.55 + rig.phase * 1.3)
	local p = baseAngles[1] or 0
	local y = baseAngles[2] or 0
	local r = baseAngles[3] or 0

	if slot == "Waist" or slot == "Root" then
		p += breathe * 2.6
		y += sway * 3.0
	elseif slot == "Neck" then
		p += breathe * 3.2
		y += math.sin(t * 1.2 + rig.phase) * 5.2
	elseif slot == "LeftShoulder" then
		p += breathe * 4.5
		r -= breathe * 3.2
	elseif slot == "RightShoulder" then
		p -= breathe * 4.5
		r += breathe * 3.2
	elseif slot == "LeftHip" then
		p += math.sin(t * 2.4 + rig.phase) * 7.0
	elseif slot == "RightHip" then
		p -= math.sin(t * 2.4 + rig.phase) * 7.0
	elseif slot == "LeftKnee" then
		p += math.sin(t * 2.4 + rig.phase + 0.6) * 5.0
	elseif slot == "RightKnee" then
		p -= math.sin(t * 2.4 + rig.phase + 0.6) * 5.0
	end

	return semanticToJointCFrame(slot, { p, y, r }, rig.isR6)
end

local function updateRigList(list: { ClientRig }, dt: number, now: number): ()
	local moveAlpha = math.min(1, dt * 10.5)
	local meshAlpha = math.min(1, dt * 12.0)

	for idx = #list, 1, -1 do
		local rig = list[idx]
		if
			rig.destroyed
			or not rig.model.Parent
			or not rig.root.Parent
			or (rig.expiresAt and now >= rig.expiresAt)
		then
			rig.destroyed = true
			table.remove(list, idx)
		else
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

			rig.anchorCFrame = rig.anchorCFrame:Lerp(rig.targetCFrame, moveAlpha)
			rig.extraRiseY += (rig.targetExtraRiseY - rig.extraRiseY) * math.min(1, dt * 6.5)

			local bobY = math.sin(now * rig.bobSpeed + rig.phase) * rig.bobAmplitude
			local yawBreath = math.sin(now * 1.1 + rig.phase) * math.rad(4.2)
			local liveRootCF = rig.anchorCFrame
				* CFrame.new(0, bobY + rig.extraRiseY, 0)
				* CFrame.Angles(0, yawBreath, 0)

			if rig.hasMotor6D then
				rig.root.CFrame = liveRootCF

				local blendRaw = if rig.poseBlendDuration > 0.001
					then math.clamp((now - rig.poseBlendStart) / rig.poseBlendDuration, 0, 1)
					else 1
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
				-- Malla estática sin Motor6D: retroceso, embestida, inclinación y respiración vía PivotTo
				rig.meshOffset = rig.meshOffset:Lerp(rig.targetMeshOffset, meshAlpha)
				local breathePitch = math.sin(now * 2.6 + rig.phase) * math.rad(3.8)
				local breatheRoll = math.cos(now * 1.85 + rig.phase) * math.rad(2.8)
				local finalCF = liveRootCF
					* rig.meshOffset
					* CFrame.Angles(breathePitch, 0, breatheRoll)
				rig.model:PivotTo(finalCF)
			end
		end
	end
end

RunService.RenderStepped:Connect(function(dt: number)
	local now = os.clock()

	-- 1. Actualizar personajes de eventos y galería del Lobby a 60 FPS
	updateRigList(activeRigs, dt, now)
	updateRigList(lobbyRigs, dt, now)

	-- 2. Actualizar acompañantes en órbita (Clon de Naruto)
	for userId, companion in pairs(orbitCompanions) do
		local ownerPlayer = getPlayerByUserId(userId)
		if not ownerPlayer or companion.rig.destroyed or not companion.rig.model.Parent or now >= companion.expiresAt then
			dismissRigCleanly(companion.rig)
			orbitCompanions[userId] = nil
		else
			local ownerHrp = getPlayerHRP(ownerPlayer)
			if ownerHrp then
				companion.angle += dt * 1.55
				local orbitPos = ownerHrp.Position + Vector3.new(
					math.cos(companion.angle) * 5.2,
					2.8 + math.sin(companion.angle * 2.2) * 0.45,
					math.sin(companion.angle) * 5.2
				)
				local lookPt = Vector3.new(ownerHrp.Position.X, orbitPos.Y, ownerHrp.Position.Z)
				companion.rig.targetCFrame = CFrame.lookAt(orbitPos, lookPt)
			end
		end
	end

	-- 3. Actualizar efectos `.rbxm` adheridos al jugador (Gojo aura, Sayayin, Rengoku efecto, Sukuna aura)
	for idx = #attachedEffects, 1, -1 do
		local fx = attachedEffects[idx]
		if not fx.targetPart.Parent or now >= fx.expiresAt then
			if fx.model and fx.model.Parent then
				fx.model:Destroy()
			end
			for _, aux in ipairs(fx.auxParts) do
				if aux.Parent then
					aux:Destroy()
				end
			end
			table.remove(attachedEffects, idx)
		else
			local elapsed = now - fx.bornAt
			local spin = elapsed * fx.spinSpeed
			local hoverY = math.sin(elapsed * 3.2) * 0.25
			if fx.model and fx.model.Parent then
				local targetCF = CFrame.new(fx.targetPart.Position + Vector3.new(0, hoverY, 0))
					* fx.offset
					* CFrame.Angles(0, spin, 0)
				fx.model:PivotTo(targetCF)
			end
		end
	end

	-- 4. Camera Shake suave amortiguado con onda orgánica
	local char = localPlayer.Character
	local hum = if char then char:FindFirstChildOfClass("Humanoid") else nil
	if hum then
		if now < shakeEndClock and shakeIntensity > 0.001 then
			local totalDur = math.max(0.05, shakeEndClock - shakeStartClock)
			local remainingFrac = math.clamp((shakeEndClock - now) / totalDur, 0, 1)
			local damp = remainingFrac * remainingFrac
			local amp = shakeIntensity * damp
			local t = (now - shakeStartClock) * shakeFrequency
			hum.CameraOffset = Vector3.new(
				(math.sin(t * 1.3) * 0.65 + (math.random() - 0.5) * 0.35) * amp,
				(math.cos(t * 1.7) * 0.65 + (math.random() - 0.5) * 0.35) * amp,
				math.sin(t * 0.9) * amp * 0.3
			)
		elseif hum.CameraOffset.Magnitude > 0.001 then
			hum.CameraOffset = hum.CameraOffset:Lerp(Vector3.zero, math.min(1, dt * 18))
			if hum.CameraOffset.Magnitude < 0.005 then
				hum.CameraOffset = Vector3.zero
			end
		end
	end
end)

-- Reafirmar Motor6D.Transform en `Stepped` (justo antes del paso de física) para fluidez absoluta
RunService.Stepped:Connect(function()
	for _, list in ipairs({ activeRigs, lobbyRigs }) do
		for _, rig in ipairs(list) do
			if not rig.destroyed and rig.hasMotor6D and rig.model.Parent then
				for _, slot in ipairs(ALL_SLOTS) do
					local motor = rig.joints[slot]
					local tr = rig.currentTransforms[slot]
					if motor and tr and motor.Parent then
						motor.Transform = tr
					end
				end
			end
		end
	end
end)

-- ============================================================================
-- 2. Orquestador de Coreografía Cinematográfica en 3 Fases (0.0s -> 2.5s)
-- ============================================================================

local function runThreePhaseChoreography(
	actionKey: string,
	characterId: CharacterId,
	targetPlayer: Player,
	stageOffset: { forward: number, side: number, height: number },
	entranceOffset: Vector3,
	options: {
		durationOverride: number?,
		flashTintOverride: Color3?,
		shakeIntensity: number?,
		shakeDuration: number?,
		skipClimaxImpactSound: boolean?,
		onPhase2Start: ((rig: ClientRig) -> ())?,
		onClimax: ((rig: ClientRig, targetHrp: BasePart) -> ())?,
	}
): ()
	local hrp = getPlayerHRP(targetPlayer)
	if not hrp then
		return
	end

	local spec = CHARACTER_SPECS[characterId]
	local attenuation = getAudioAttenuation(targetPlayer)
	local stageCF = computeStageCFrame(hrp, stageOffset.forward, stageOffset.side, stageOffset.height)

	local lookFn = function(): Vector3?
		local liveHrp = getPlayerHRP(targetPlayer)
		return if liveHrp then (liveHrp.Position + Vector3.new(0, 1.0, 0)) else nil
	end

	-- FASE 1 — Entrada Dramática (0.0s a 0.4s)
	local totalLifetime = options.durationOverride or 2.65
	local rig = spawnClientCharacter(characterId, stageCF, {
		entranceOffset = entranceOffset,
		lookTarget = lookFn,
		initialPose = "IDLE",
		lifetime = totalLifetime + 0.5,
	})
	SoundConfig.playActionPhase(actionKey, "charge", attenuation)

	local chargeOrb: Part? = nil

	-- FASE 2 — Pose de Carga y Movimiento Articulado (0.4s a 1.3s)
	task.delay(0.4, function()
		if rig.destroyed or not rig.model.Parent then
			return
		end

		local style = spec.combatStyle
		if style == "KAMEHAMEHA" then
			setRigPose(rig, "KAMEHAMEHA_CHARGE", 0.25)

			-- Esfera de energía brillante que crece entre las manos durante la carga
			local orb = Instance.new("Part")
			orb.Name = "ClientChargeOrb"
			orb.Shape = Enum.PartType.Ball
			orb.Size = Vector3.new(0.45, 0.45, 0.45)
			orb.Color = spec.accentColor
			orb.Material = Enum.Material.Neon
			orb.Anchored = true
			orb.CanCollide = false
			orb.CFrame = rig.root.CFrame * CFrame.new(-1.1, 0.3, -1.6)
			orb.Parent = VFX_ROOT
			chargeOrb = orb

			local orbLight = Instance.new("PointLight")
			orbLight.Color = spec.accentColor
			orbLight.Brightness = 3.5
			orbLight.Range = 20
			orbLight.Parent = orb

			local orbSparks = Instance.new("ParticleEmitter")
			orbSparks.Color = ColorSequence.new(Color3.fromRGB(255, 255, 255), spec.accentColor)
			orbSparks.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.65), NumberSequenceKeypoint.new(1, 0) })
			orbSparks.Rate = 48
			orbSparks.Lifetime = NumberRange.new(0.25, 0.55)
			orbSparks.Speed = NumberRange.new(4, 10)
			orbSparks.LightEmission = 0.9
			orbSparks.Parent = orb

			TweenService:Create(orb, TweenInfo.new(0.65, Enum.EasingStyle.Sine, Enum.EasingDirection.Out), {
				Size = Vector3.new(2.8, 2.8, 2.8),
			}):Play()
			Debris:AddItem(orb, 1.05)

			-- Seguir la posición frente al personaje mientras carga
			task.spawn(function()
				local followStart = os.clock()
				while orb.Parent and not rig.destroyed and (os.clock() - followStart) < 0.85 do
					local tAlpha = math.clamp((os.clock() - followStart) / 0.65, 0, 1)
					local offset = Vector3.new(-1.1 * (1 - tAlpha), 0.35, -1.6 - tAlpha * 0.9)
					orb.CFrame = rig.root.CFrame * CFrame.new(offset)
					RunService.RenderStepped:Wait()
				end
			end)

			-- Extender ambos brazos al frente justo antes del clímax (1.08s)
			task.delay(0.68, function()
				if not rig.destroyed and rig.model.Parent then
					setRigPose(rig, "BOTH_ARMS_FORWARD", 0.16)
				end
			end)
		elseif style == "EXTENDED_HAND" then
			setRigPose(rig, "POINT_HAND", 0.26)
			spawnShockwaveRing(rig.root.Position, spec.accentColor, 16, 0.65)
			local handOrb = Instance.new("Part")
			handOrb.Name = "ClientHandChargeOrb"
			handOrb.Shape = Enum.PartType.Ball
			handOrb.Size = Vector3.new(0.4, 0.4, 0.4)
			handOrb.Color = spec.accentColor
			handOrb.Material = Enum.Material.Neon
			handOrb.Anchored = true
			handOrb.CanCollide = false
			handOrb.CFrame = rig.root.CFrame * CFrame.new(1.1, 0.9, -2.5)
			handOrb.Parent = VFX_ROOT
			chargeOrb = handOrb
			TweenService:Create(handOrb, TweenInfo.new(0.8, Enum.EasingStyle.Back, Enum.EasingDirection.Out), {
				Size = Vector3.new(2.1, 2.1, 2.1),
			}):Play()
			Debris:AddItem(handOrb, 0.95)
		elseif style == "CELESTIAL_SUMMON" then
			setRigPose(rig, "RAISE_SKY", 0.32)
			rig.targetExtraRiseY = 3.8
			spawnShockwaveRing(rig.root.Position + Vector3.new(0, 4.0, 0), spec.accentColor, 22, 0.75)
		else
			-- MARTIAL_STRIKE: prepara brazo/arma hacia atrás y ejecuta tajo veloz hacia adelante
			setRigPose(rig, if characterId == "NARUTO" then "CLONE_SEAL" else "SLASH_WINDUP", 0.24)
			task.delay(0.66, function()
				if not rig.destroyed and rig.model.Parent then
					local strikePose: PoseName = if (characterId == "AKAZA" or characterId == "GYOMEI")
						then "GROUND_SLAM"
						else "SLASH_STRIKE"
					setRigPose(rig, strikePose, 0.14)
				end
			end)
		end

		if options.onPhase2Start then
			options.onPhase2Start(rig)
		end
	end)

	-- FASE 3 — Clímax, Impacto en el Jugador y Salida (1.3s a 2.5s)
	task.delay(1.3, function()
		if chargeOrb and chargeOrb.Parent then
			chargeOrb:Destroy()
		end

		local liveHrp = getPlayerHRP(targetPlayer)
		if not options.skipClimaxImpactSound then
			SoundConfig.playActionPhase(actionKey, "impact", attenuation)
		end
		triggerCameraShake(options.shakeIntensity or 1.35, options.shakeDuration or 0.5, targetPlayer)
		triggerColorCorrectionFlash(
			options.flashTintOverride or spec.flashTint,
			spec.flashContrast,
			0.48,
			targetPlayer
		)

		if liveHrp and options.onClimax then
			options.onClimax(rig, liveHrp)
		end
	end)

	-- Salida limpia (2.05s a 2.5s, o tras duración extendida)
	local exitAt = math.max(2.05, totalLifetime - 0.45)
	task.delay(exitAt, function()
		dismissRigCleanly(rig)
	end)
end

-- ============================================================================
-- Escenografía de Clímax Específica por Acción (Las 16 Acciones Oficiales)
-- ============================================================================

local function handleVFXAction(payload: { [string]: any }): ()
	local eventKind = tostring(payload.kind or "ACTION")
	local targetUserId = tonumber(payload.targetUserId)
	local targetPlayer = getPlayerByUserId(targetUserId)
	local attenuation = getAudioAttenuation(targetPlayer)

	-- Eventos auxiliares puntuales enviados por el servidor
	if eventKind == "DISMISS_ATTACHED" then
		if targetUserId and type(payload.key) == "string" then
			clearAttachedEffect(targetUserId, payload.key)
		end
		return
	elseif eventKind == "SHIELD_BLOCK" then
		local hrp = getPlayerHRP(targetPlayer)
		if hrp then
			local colorArr = payload.color
			local c = if type(colorArr) == "table" and #colorArr >= 3
				then Color3.fromRGB(colorArr[1], colorArr[2], colorArr[3])
				else Color3.fromRGB(128, 178, 255)
			spawnShockwaveRing(hrp.Position, c, 20, 0.48)
			spawnBurstParticles(hrp.Position, c, Color3.fromRGB(255, 255, 255), 32, 0.9, 3.6)
			SoundConfig.playExtra("SHIELD_BLOCK", nil, attenuation)
			triggerCameraShake(0.65, 0.25, targetPlayer)
			triggerColorCorrectionFlash(c, 0.1, 0.32, targetPlayer)
		end
		return
	elseif eventKind == "METEOR_DROP" then
		local startPos = payload.startPos
		local targetPos = payload.targetPos
		local fallTime = tonumber(payload.fallTime) or 0.72
		if typeof(startPos) == "Vector3" and typeof(targetPos) == "Vector3" then
			local meteorModel, meteorRoot = spawnClientEffectModel(
				"METEORITO",
				CFrame.new(startPos),
				9.6,
				fallTime + 0.35,
				0.4
			)
			local hostPart: BasePart
			local meteorInst: Instance
			if meteorModel and meteorRoot then
				meteorInst = meteorModel
				hostPart = meteorRoot
			else
				local fallback = Instance.new("Part")
				fallback.Shape = Enum.PartType.Ball
				fallback.Size = Vector3.new(8.4, 8.4, 8.4)
				fallback.CFrame = CFrame.new(startPos)
				fallback.Color = Color3.fromRGB(86, 46, 40)
				fallback.Material = Enum.Material.CrackedLava
				fallback.Anchored = true
				fallback.CanCollide = false
				fallback.Parent = VFX_ROOT
				Debris:AddItem(fallback, fallTime + 0.25)
				meteorInst = fallback
				hostPart = fallback
			end

			local fire = Instance.new("ParticleEmitter")
			fire.Color = ColorSequence.new(Color3.fromRGB(252, 148, 62), Color3.fromRGB(214, 58, 48))
			fire.Rate = 60
			fire.Lifetime = NumberRange.new(0.35, 0.75)
			fire.Speed = NumberRange.new(5, 14)
			fire.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 3.0), NumberSequenceKeypoint.new(1, 0) })
			fire.LightEmission = 0.88
			fire.Parent = hostPart

			local t0 = os.clock()
			local conn: RBXScriptConnection
			conn = RunService.RenderStepped:Connect(function()
				local alpha = math.clamp((os.clock() - t0) / fallTime, 0, 1)
				local eased = alpha * alpha
				local pos = startPos:Lerp(targetPos, eased)
				local cf = CFrame.new(pos) * CFrame.Angles(alpha * 6.0, alpha * 3.8, alpha * 2.4)
				if meteorInst:IsA("Model") and meteorInst.Parent then
					meteorInst:PivotTo(cf)
				elseif hostPart.Parent then
					hostPart.CFrame = cf
				else
					conn:Disconnect()
					return
				end
				if alpha >= 1 then
					conn:Disconnect()
				end
			end)

			task.delay(fallTime, function()
				if meteorInst.Parent then
					meteorInst:Destroy()
				end
				spawnShockwaveRing(targetPos, Color3.fromRGB(238, 118, 56), 28, 0.55)
				spawnBurstParticles(targetPos, Color3.fromRGB(252, 148, 62), Color3.fromRGB(214, 58, 48), 44, 1.15, 4.8)
				SoundConfig.playActionPhase("MADARA_METEOR", "impact", attenuation)
				triggerCameraShake(1.4, 0.42, targetPlayer)
				triggerColorCorrectionFlash(Color3.fromRGB(255, 178, 128), 0.16, 0.36, targetPlayer)
			end)
		end
		return
	elseif eventKind == "DEIDARA_THROW_BOMBS" then
		local origin = payload.origin
		local positions = payload.positions
		local fuse = tonumber(payload.fuseSeconds) or 2.0
		if typeof(origin) == "Vector3" and type(positions) == "table" then
			for i, landPos in ipairs(positions) do
				if typeof(landPos) == "Vector3" then
					local bomb = Instance.new("Part")
					bomb.Name = "ClientDeidaraBomb"
					bomb.Shape = Enum.PartType.Ball
					bomb.Size = Vector3.new(2.1, 2.1, 2.1)
					bomb.CFrame = CFrame.new(origin)
					bomb.Color = Color3.fromRGB(242, 240, 234)
					bomb.Material = Enum.Material.SmoothPlastic
					bomb.Anchored = true
					bomb.CanCollide = false
					bomb.Parent = VFX_ROOT

					local glow = Instance.new("PointLight")
					glow.Color = Color3.fromRGB(242, 102, 72)
					glow.Brightness = 2.6
					glow.Range = 14
					glow.Parent = bomb

					TweenService:Create(bomb, TweenInfo.new(0.42, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
						CFrame = CFrame.new(landPos),
					}):Play()

					task.delay(0.42, function()
						if bomb.Parent then
							bomb.Color = Color3.fromRGB(224, 72, 62)
							bomb.Material = Enum.Material.Neon
							TweenService:Create(
								bomb,
								TweenInfo.new(math.max(0.25, fuse - 0.45), Enum.EasingStyle.Sine, Enum.EasingDirection.InOut),
								{ Size = Vector3.new(3.1, 3.1, 3.1) }
							):Play()

							if i == 1 then
								task.spawn(function()
									local remain = math.max(0.2, fuse - 0.45)
									local elapsed = 0
									local step = 0
									while bomb.Parent and elapsed < remain - 0.08 do
										step += 1
										SoundConfig.playExtra("DEIDARA_FUSE_TICK", 1.2 + step * 0.14, attenuation)
										local waitStep = math.max(0.14, 0.34 - step * 0.04)
										task.wait(waitStep)
										elapsed += waitStep
									end
								end)
							end
						end
					end)

					task.delay(fuse, function()
						if bomb.Parent then
							bomb:Destroy()
						end
						spawnShockwaveRing(landPos, Color3.fromRGB(242, 128, 66), 22, 0.5)
						spawnBurstParticles(landPos, Color3.fromRGB(242, 92, 68), Color3.fromRGB(255, 212, 92), 38, 1.1, 4.4)
						if i == 1 then
							SoundConfig.playActionPhase("DEIDARA_BOMBS", "impact", attenuation)
							triggerCameraShake(1.3, 0.46, targetPlayer)
							triggerColorCorrectionFlash(Color3.fromRGB(255, 198, 132), 0.18, 0.4, targetPlayer)
						end
					end)
				end
			end
		end
		return
	elseif eventKind == "NARUTO_RESCUE_TRIGGER" then
		if targetUserId then
			local comp = orbitCompanions[targetUserId]
			if comp then
				setRigPose(comp.rig, "RAISE_SKY", 0.12)
				task.delay(0.45, function()
					dismissRigCleanly(comp.rig)
				end)
				orbitCompanions[targetUserId] = nil
			end
		end
		local destPos = payload.position
		if typeof(destPos) == "Vector3" then
			spawnShockwaveRing(destPos, Color3.fromRGB(248, 148, 52), 24, 0.55)
			spawnBurstParticles(destPos, Color3.fromRGB(248, 148, 52), Color3.fromRGB(255, 224, 108), 46, 1.2, 4.2)
			SoundConfig.playExtra("NARUTO_RESCUE_TRIGGER", nil, attenuation)
			triggerCameraShake(0.9, 0.35, targetPlayer)
			triggerColorCorrectionFlash(Color3.fromRGB(255, 214, 148), 0.14, 0.42, targetPlayer)
		end
		return
	elseif eventKind == "NIMBUS_FLIGHT" then
		local flightTime = tonumber(payload.flightTime) or 1.25
		local destPos = payload.destPos
		local hrp = getPlayerHRP(targetPlayer)
		if hrp then
			local cloud, cloudCore = buildClientNimbusCloud(hrp.Position - Vector3.new(0, 3.2, 0))
			local t0 = os.clock()
			local conn: RBXScriptConnection
			conn = RunService.RenderStepped:Connect(function()
				local elapsed = os.clock() - t0
				local liveHrp = getPlayerHRP(targetPlayer)
				if not liveHrp or not cloudCore.Parent or elapsed >= flightTime then
					conn:Disconnect()
					if typeof(destPos) == "Vector3" then
						spawnShockwaveRing(destPos, Color3.fromRGB(252, 212, 82), 20, 0.5)
						spawnBurstParticles(destPos, Color3.fromRGB(252, 212, 82), Color3.fromRGB(255, 255, 255), 36, 1.0, 3.8)
					end
					Debris:AddItem(cloud, 0.35)
					return
				end
				cloudCore.CFrame = CFrame.new(liveHrp.Position - Vector3.new(0, 3.2, 0))
			end)
		end
		return
	end

	-- Coreografías principales de las 16 acciones
	if not targetPlayer then
		return
	end
	local actionKey = tostring(payload.actionKey or "")
	local duration = tonumber(payload.duration) or 10

	-- 1. SUKUNA_SLASH (Sukuna + Sukuna aura.rbxm)
	if actionKey == "SUKUNA_SLASH" then
		runThreePhaseChoreography(actionKey, "SUKUNA", targetPlayer, { forward = 13.0, side = 0, height = 2.0 }, Vector3.new(0, 3.2, 4.5), {
			shakeIntensity = 1.75,
			shakeDuration = 0.55,
			onPhase2Start = function(rig)
				spawnClientEffectModel("SUKUNA_AURA", rig.root.CFrame * CFrame.new(0, -0.4, 0), 8.6, 1.9, 0.12)
			end,
			onClimax = function(rig, hitHrp)
				setRigPose(rig, "SLASH_STRIKE", 0.12)
				local startPos = rig.root.Position + Vector3.new(0, 0.8, 0)
				local endPos = hitHrp.Position
				local dir = (endPos - startPos)
				local unitDir = if dir.Magnitude > 0.1 then dir.Unit else Vector3.new(0, 0, 1)

				for _, rollDeg in ipairs({ -34, 34 }) do
					local slash = Instance.new("Part")
					slash.Size = Vector3.new(11.5, 0.52, 2.2)
					slash.CFrame = CFrame.lookAt(startPos, endPos) * CFrame.Angles(0, 0, math.rad(rollDeg))
					slash.Color = Color3.fromRGB(224, 34, 62)
					slash.Material = Enum.Material.Neon
					slash.Anchored = true
					slash.CanCollide = false
					slash.Parent = VFX_ROOT

					local darkCore = Instance.new("Part")
					darkCore.Size = Vector3.new(12.2, 0.22, 1.0)
					darkCore.CFrame = slash.CFrame
					darkCore.Color = Color3.fromRGB(16, 10, 20)
					darkCore.Material = Enum.Material.Neon
					darkCore.Anchored = true
					darkCore.CanCollide = false
					darkCore.Parent = VFX_ROOT

					local endCF = CFrame.lookAt(endPos + unitDir * 4, endPos + unitDir * 12) * CFrame.Angles(0, 0, math.rad(rollDeg))
					TweenService:Create(slash, TweenInfo.new(0.24, Enum.EasingStyle.Quad, Enum.EasingDirection.In), {
						CFrame = endCF,
						Size = Vector3.new(15.0, 0.3, 3.0),
						Transparency = 0.95,
					}):Play()
					TweenService:Create(darkCore, TweenInfo.new(0.24, Enum.EasingStyle.Quad, Enum.EasingDirection.In), {
						CFrame = endCF,
						Transparency = 1,
					}):Play()
					Debris:AddItem(slash, 0.32)
					Debris:AddItem(darkCore, 0.32)
				end

				attachPersistentEffectToPlayer(targetPlayer.UserId, "SUKUNA_HIT_AURA", hitHrp, "SUKUNA_AURA", 1.0, {
					targetHeight = 7.4,
					spinSpeed = 4.4,
				})
				spawnShockwaveRing(hitHrp.Position, Color3.fromRGB(224, 38, 66), 25, 0.5)
				spawnBurstParticles(hitHrp.Position, Color3.fromRGB(224, 38, 66), Color3.fromRGB(24, 12, 28), 46, 1.1, 4.5)
			end,
		})

	-- 2. FRIEZA_DEATH_BEAM (Golden Frieza)
	elseif actionKey == "FRIEZA_DEATH_BEAM" then
		runThreePhaseChoreography(actionKey, "GOLDEN_FRIEZA", targetPlayer, { forward = 16.0, side = 2.8, height = 4.5 }, Vector3.new(3.5, 5.5, 3.0), {
			shakeIntensity = 1.7,
			shakeDuration = 0.55,
			onClimax = function(rig, hitHrp)
				local startPt = rig.root.Position + Vector3.new(0, 0.8, 0)
				local endPt = hitHrp.Position
				local diff = endPt - startPt
				local dist = math.max(diff.Magnitude, 8)
				local midPt = startPt + diff * 0.5

				local outer = Instance.new("Part")
				outer.Shape = Enum.PartType.Cylinder
				outer.Size = Vector3.new(dist + 10, 3.0, 3.0)
				outer.CFrame = CFrame.lookAt(midPt, endPt) * CFrame.Angles(0, math.rad(90), 0)
				outer.Color = Color3.fromRGB(178, 68, 238)
				outer.Material = Enum.Material.Neon
				outer.Anchored = true
				outer.CanCollide = false
				outer.Parent = VFX_ROOT

				local core = Instance.new("Part")
				core.Shape = Enum.PartType.Cylinder
				core.Size = Vector3.new(dist + 10, 1.3, 1.3)
				core.CFrame = outer.CFrame
				core.Color = Color3.fromRGB(255, 228, 102)
				core.Material = Enum.Material.Neon
				core.Anchored = true
				core.CanCollide = false
				core.Parent = VFX_ROOT

				TweenService:Create(outer, TweenInfo.new(0.45, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
					Size = Vector3.new(dist + 10, 0.2, 0.2),
					Transparency = 1,
				}):Play()
				TweenService:Create(core, TweenInfo.new(0.38, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
					Transparency = 1,
				}):Play()
				Debris:AddItem(outer, 0.52)
				Debris:AddItem(core, 0.45)

				spawnShockwaveRing(endPt, Color3.fromRGB(246, 202, 68), 26, 0.5)
				spawnBurstParticles(endPt, Color3.fromRGB(246, 202, 68), Color3.fromRGB(178, 68, 238), 46, 1.15, 4.8)
			end,
		})

	-- 3. MAJIN_EXPLOSION (Majin Buu)
	elseif actionKey == "MAJIN_EXPLOSION" then
		runThreePhaseChoreography(actionKey, "MAJIN_BUU", targetPlayer, { forward = 10.0, side = -2.4, height = 1.8 }, Vector3.new(-3.8, 3.0, 3.2), {
			shakeIntensity = 1.9,
			shakeDuration = 0.65,
			onClimax = function(rig, hitHrp)
				local blastOrigin = rig.root.Position
				local dome = Instance.new("Part")
				dome.Shape = Enum.PartType.Ball
				dome.Size = Vector3.new(3, 3, 3)
				dome.CFrame = CFrame.new(blastOrigin)
				dome.Color = Color3.fromRGB(246, 118, 188)
				dome.Material = Enum.Material.Neon
				dome.Transparency = 0.22
				dome.Anchored = true
				dome.CanCollide = false
				dome.Parent = VFX_ROOT

				TweenService:Create(dome, TweenInfo.new(0.55, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
					Size = Vector3.new(38, 38, 38),
					Transparency = 1,
				}):Play()
				Debris:AddItem(dome, 0.62)

				spawnShockwaveRing(blastOrigin, Color3.fromRGB(246, 118, 188), 36, 0.58)
				spawnShockwaveRing(hitHrp.Position, Color3.fromRGB(255, 176, 224), 24, 0.48)
				spawnBurstParticles(blastOrigin, Color3.fromRGB(246, 118, 188), Color3.fromRGB(172, 92, 218), 54, 1.3, 5.0)
			end,
		})

	-- 4. MADARA_METEOR (Madara + Meteorito.rbxm)
	elseif actionKey == "MADARA_METEOR" then
		local portal: Part? = nil
		runThreePhaseChoreography(actionKey, "MADARA", targetPlayer, { forward = 20.0, side = 0, height = 14.0 }, Vector3.new(0, 8.0, 4.0), {
			durationOverride = math.max(3.0, duration + 2.2),
			shakeIntensity = 0.9,
			shakeDuration = 0.4,
			skipClimaxImpactSound = true,
			onPhase2Start = function(_rig)
				local liveHrp = getPlayerHRP(targetPlayer)
				if not liveHrp then
					return
				end
				local p = Instance.new("Part")
				p.Name = "ClientMadaraPortal"
				p.Shape = Enum.PartType.Cylinder
				p.Size = Vector3.new(0.6, 2, 2)
				p.CFrame = CFrame.new(liveHrp.Position + Vector3.new(0, 46, 0)) * CFrame.Angles(0, 0, math.rad(90))
				p.Color = Color3.fromRGB(168, 92, 232)
				p.Material = Enum.Material.Neon
				p.Transparency = 0.32
				p.Anchored = true
				p.CanCollide = false
				p.Parent = VFX_ROOT
				portal = p

				TweenService:Create(p, TweenInfo.new(0.65, Enum.EasingStyle.Back, Enum.EasingDirection.Out), {
					Size = Vector3.new(0.6, 38, 38),
				}):Play()
				Debris:AddItem(p, duration + 2.4)
			end,
			onClimax = function(_rig, hitHrp)
				if portal and portal.Parent then
					portal.CFrame = CFrame.new(hitHrp.Position + Vector3.new(0, 46, 0)) * CFrame.Angles(0, 0, math.rad(90))
				end
				spawnShockwaveRing(hitHrp.Position + Vector3.new(0, 44, 0), Color3.fromRGB(238, 118, 56), 34, 0.65)
			end,
		})

	-- 5. DEIDARA_BOMBS (Deidara + Pájaro de Arcilla)
	elseif actionKey == "DEIDARA_BOMBS" then
		local fuse = tonumber(payload.fuseSeconds) or 2.0
		local birdModel: Model? = nil
		runThreePhaseChoreography(actionKey, "DEIDARA", targetPlayer, { forward = 14.5, side = 5.5, height = 9.0 }, Vector3.new(5.0, 5.5, 4.0), {
			durationOverride = math.max(2.8, fuse + 2.2),
			shakeIntensity = 0.55,
			shakeDuration = 0.25,
			skipClimaxImpactSound = true,
			onPhase2Start = function(rig)
				local bird, _ = buildClientClayBird(rig.targetCFrame * CFrame.new(0, -3.2, 0))
				birdModel = bird
				Debris:AddItem(bird, fuse + 2.4)
			end,
			onClimax = function(rig, _hitHrp)
				setRigPose(rig, "SLASH_STRIKE", 0.16)
				spawnBurstParticles(rig.root.Position, Color3.fromRGB(242, 132, 62), Color3.fromRGB(246, 244, 238), 26, 0.85, 3.0)
				if birdModel and birdModel.Parent then
					Debris:AddItem(birdModel, fuse + 0.8)
				end
			end,
		})

	-- 6. DOUMA_ICE_FLOOR (Douma)
	elseif actionKey == "DOUMA_ICE_FLOOR" then
		runThreePhaseChoreography(actionKey, "DOUMA", targetPlayer, { forward = 11.0, side = -4.2, height = 1.8 }, Vector3.new(-4.5, 2.5, 3.5), {
			shakeIntensity = 1.0,
			shakeDuration = 0.35,
			onClimax = function(_rig, hitHrp)
				spawnShockwaveRing(hitHrp.Position - Vector3.new(0, 2.4, 0), Color3.fromRGB(118, 224, 255), 28, 0.58)
				spawnBurstParticles(hitHrp.Position, Color3.fromRGB(204, 244, 255), Color3.fromRGB(108, 206, 252), 42, 1.1, 3.6)

				local frost = Instance.new("ParticleEmitter")
				frost.Name = "ClientDoumaFrost"
				frost.Color = ColorSequence.new(Color3.fromRGB(224, 248, 255), Color3.fromRGB(112, 208, 252))
				frost.Rate = 38
				frost.Lifetime = NumberRange.new(0.4, 0.85)
				frost.Speed = NumberRange.new(2, 7)
				frost.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.85), NumberSequenceKeypoint.new(1, 0) })
				frost.LightEmission = 0.72
				frost.Parent = hitHrp

				attachPersistentEffectToPlayer(targetPlayer.UserId, "DOUMA_ICE_FLOOR", hitHrp, nil, duration, {
					auxParts = { frost },
				})
			end,
		})

	-- 7. AKAZA_GRAVITY (Akaza)
	elseif actionKey == "AKAZA_GRAVITY" then
		local isLow = payload.isLow ~= false
		local effectColor = if isLow then Color3.fromRGB(88, 178, 252) else Color3.fromRGB(236, 86, 148)
		runThreePhaseChoreography(actionKey, "AKAZA", targetPlayer, { forward = 10.5, side = -4.2, height = 2.0 }, Vector3.new(-4.2, 2.6, 3.5), {
			flashTintOverride = if isLow then Color3.fromRGB(154, 218, 255) else Color3.fromRGB(255, 148, 188),
			shakeIntensity = 1.45,
			shakeDuration = 0.45,
			onClimax = function(rig, hitHrp)
				spawnShockwaveRing(rig.root.Position - Vector3.new(0, 2.5, 0), effectColor, 26, 0.55)
				spawnShockwaveRing(hitHrp.Position - Vector3.new(0, 2.5, 0), effectColor, 24, 0.55)
				spawnBurstParticles(hitHrp.Position, effectColor, Color3.fromRGB(248, 250, 255), 38, 1.0, 3.8)

				local gravAura = Instance.new("ParticleEmitter")
				gravAura.Color = ColorSequence.new(effectColor, Color3.fromRGB(248, 250, 255))
				gravAura.Rate = 34
				gravAura.Lifetime = NumberRange.new(0.35, 0.75)
				gravAura.Speed = NumberRange.new(3, 9)
				gravAura.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 1.0), NumberSequenceKeypoint.new(1, 0) })
				gravAura.LightEmission = 0.85
				gravAura.Parent = hitHrp

				attachPersistentEffectToPlayer(targetPlayer.UserId, "AKAZA_GRAVITY", hitHrp, nil, duration, {
					auxParts = { gravAura },
				})
			end,
		})

	-- 8. DEMON_CURSE_SIZE (Muzan / Kokushibo)
	elseif actionKey == "DEMON_CURSE_SIZE" then
		local charChoice = if tostring(payload.characterId) == "KOKUSHIBO" then "KOKUSHIBO" else "MUZAN"
		local curseColor = CHARACTER_SPECS[charChoice :: CharacterId].accentColor
		runThreePhaseChoreography(actionKey, charChoice :: CharacterId, targetPlayer, { forward = 11.5, side = 4.0, height = 2.0 }, Vector3.new(4.2, 2.8, 3.8), {
			shakeIntensity = 1.3,
			shakeDuration = 0.42,
			onClimax = function(rig, hitHrp)
				local startPt = rig.root.Position + Vector3.new(0, 1.2, 0)
				local endPt = hitHrp.Position
				local diff = endPt - startPt
				local dist = math.max(diff.Magnitude, 5)

				local ray = Instance.new("Part")
				ray.Shape = Enum.PartType.Cylinder
				ray.Size = Vector3.new(dist, 2.0, 2.0)
				ray.CFrame = CFrame.lookAt(startPt + diff * 0.5, endPt) * CFrame.Angles(0, math.rad(90), 0)
				ray.Color = curseColor
				ray.Material = Enum.Material.Neon
				ray.Anchored = true
				ray.CanCollide = false
				ray.Parent = VFX_ROOT

				TweenService:Create(ray, TweenInfo.new(0.45, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
					Size = Vector3.new(dist, 0.15, 0.15),
					Transparency = 1,
				}):Play()
				Debris:AddItem(ray, 0.5)

				spawnShockwaveRing(endPt, curseColor, 22, 0.5)
				spawnBurstParticles(endPt, curseColor, Color3.fromRGB(48, 16, 44), 40, 1.1, 4.0)
			end,
		})

	-- 9. GOKU_KAMEHAMEHA_BRIDGE (Goku + Kamekameha.rbxm)
	elseif actionKey == "GOKU_KAMEHAMEHA_BRIDGE" then
		local length = tonumber(payload.length) or 40
		runThreePhaseChoreography(actionKey, "GOKU", targetPlayer, { forward = 3.5, side = 5.4, height = 1.6 }, Vector3.new(5.0, 3.2, -2.0), {
			flashTintOverride = Color3.fromRGB(132, 214, 255),
			shakeIntensity = 1.35,
			shakeDuration = 0.5,
			onClimax = function(rig, hitHrp)
				local liveForward = Vector3.new(hitHrp.CFrame.LookVector.X, 0, hitHrp.CFrame.LookVector.Z)
				if liveForward.Magnitude < 0.1 then
					liveForward = Vector3.new(0, 0, -1)
				else
					liveForward = liveForward.Unit
				end

				local startPos = rig.root.Position + liveForward * 3.5
				local destPos = hitHrp.Position + liveForward * (length * 0.65)
				local kameCF = CFrame.lookAt(startPos, startPos + liveForward * 20)
				local kameModel = spawnClientEffectModel("KAMEHAMEHA", kameCF, 6.2, 1.35, 0.18)

				if kameModel then
					local t0 = os.clock()
					local conn: RBXScriptConnection
					conn = RunService.RenderStepped:Connect(function()
						local a = math.clamp((os.clock() - t0) / 0.62, 0, 1)
						if not kameModel.Parent or a >= 1 then
							conn:Disconnect()
							return
						end
						local p = startPos:Lerp(destPos, a)
						kameModel:PivotTo(CFrame.lookAt(p, p + liveForward))
					end)
				end

				spawnShockwaveRing(hitHrp.Position + liveForward * 3, Color3.fromRGB(72, 198, 255), 22, 0.5)
				spawnBurstParticles(startPos, Color3.fromRGB(72, 198, 255), Color3.fromRGB(232, 248, 255), 40, 1.0, 4.4)
			end,
		})

	-- 10. SUPER_SAIYAN_BOOST (Goku + Sayayin.rbxm)
	elseif actionKey == "SUPER_SAIYAN_BOOST" then
		runThreePhaseChoreography(actionKey, "GOKU", targetPlayer, { forward = 8.0, side = -4.8, height = 1.8 }, Vector3.new(-4.5, 3.5, 2.5), {
			flashTintOverride = Color3.fromRGB(255, 226, 118),
			shakeIntensity = 1.25,
			shakeDuration = 0.45,
			onClimax = function(_rig, hitHrp)
				local ssjLight = Instance.new("PointLight")
				ssjLight.Color = Color3.fromRGB(252, 212, 68)
				ssjLight.Brightness = 2.8
				ssjLight.Range = 22
				ssjLight.Parent = hitHrp

				local ssjAura = Instance.new("ParticleEmitter")
				ssjAura.Color = ColorSequence.new(Color3.fromRGB(252, 212, 68), Color3.fromRGB(255, 246, 188))
				ssjAura.Rate = 48
				ssjAura.Lifetime = NumberRange.new(0.35, 0.72)
				ssjAura.Speed = NumberRange.new(4, 12)
				ssjAura.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 1.4), NumberSequenceKeypoint.new(1, 0) })
				ssjAura.LightEmission = 0.9
				ssjAura.Parent = hitHrp

				attachPersistentEffectToPlayer(targetPlayer.UserId, "SUPER_SAIYAN", hitHrp, "SAYAYIN", duration, {
					targetHeight = 8.4,
					offset = CFrame.new(0, -0.5, 0),
					spinSpeed = 2.0,
					auxParts = { ssjLight, ssjAura },
				})

				spawnShockwaveRing(hitHrp.Position, Color3.fromRGB(252, 212, 68), 24, 0.5)
				spawnBurstParticles(hitHrp.Position, Color3.fromRGB(252, 212, 68), Color3.fromRGB(255, 250, 210), 46, 1.1, 4.6)
			end,
		})

	-- 11. RENGOKU_FLAME_DASH (Rengoku + Rengoku efecto.rbxm)
	elseif actionKey == "RENGOKU_FLAME_DASH" then
		runThreePhaseChoreography(actionKey, "RENGOKU", targetPlayer, { forward = 8.2, side = 4.6, height = 1.6 }, Vector3.new(4.8, 2.8, 3.0), {
			flashTintOverride = Color3.fromRGB(255, 212, 124),
			shakeIntensity = 1.35,
			shakeDuration = 0.45,
			onClimax = function(_rig, hitHrp)
				local flameAura = Instance.new("ParticleEmitter")
				flameAura.Color = ColorSequence.new(Color3.fromRGB(252, 128, 42), Color3.fromRGB(255, 224, 86))
				flameAura.Rate = 50
				flameAura.Lifetime = NumberRange.new(0.35, 0.72)
				flameAura.Speed = NumberRange.new(5, 13)
				flameAura.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 1.45), NumberSequenceKeypoint.new(1, 0) })
				flameAura.LightEmission = 0.9
				flameAura.Parent = hitHrp

				attachPersistentEffectToPlayer(targetPlayer.UserId, "RENGOKU_FLAME", hitHrp, "RENGOKU_EFECTO", duration, {
					targetHeight = 8.2,
					offset = CFrame.new(0, -0.4, 0),
					spinSpeed = 2.8,
					auxParts = { flameAura },
				})

				spawnShockwaveRing(hitHrp.Position, Color3.fromRGB(252, 128, 42), 24, 0.5)
				spawnBurstParticles(hitHrp.Position, Color3.fromRGB(252, 128, 42), Color3.fromRGB(255, 224, 86), 46, 1.1, 4.6)
			end,
		})

	-- 12. GOJO_INFINITY_SHIELD (Gojo + Gojo aura.rbxm)
	elseif actionKey == "GOJO_INFINITY_SHIELD" then
		runThreePhaseChoreography(actionKey, "GOJO", targetPlayer, { forward = 9.5, side = 4.5, height = 2.0 }, Vector3.new(4.5, 3.2, 3.2), {
			flashTintOverride = Color3.fromRGB(192, 162, 255),
			shakeIntensity = 1.0,
			shakeDuration = 0.38,
			onClimax = function(_rig, hitHrp)
				local dome = Instance.new("Part")
				dome.Name = "ClientGojoDome"
				dome.Shape = Enum.PartType.Ball
				dome.Size = Vector3.new(1.5, 1.5, 1.5)
				dome.Color = Color3.fromRGB(132, 184, 255)
				dome.Material = Enum.Material.ForceField
				dome.Transparency = 0.28
				dome.CanCollide = false
				dome.CanTouch = false
				dome.CanQuery = false
				dome.Massless = true
				dome.CFrame = hitHrp.CFrame
				dome.Parent = VFX_ROOT

				local weld = Instance.new("WeldConstraint")
				weld.Part0 = hitHrp
				weld.Part1 = dome
				weld.Parent = dome

				TweenService:Create(dome, TweenInfo.new(0.42, Enum.EasingStyle.Back, Enum.EasingDirection.Out), {
					Size = Vector3.new(9.6, 9.6, 9.6),
				}):Play()

				local light = Instance.new("PointLight")
				light.Color = Color3.fromRGB(156, 142, 255)
				light.Brightness = 2.2
				light.Range = 20
				light.Parent = dome

				attachPersistentEffectToPlayer(targetPlayer.UserId, "GOJO_SHIELD", hitHrp, "GOJO_AURA", duration, {
					targetHeight = 8.6,
					offset = CFrame.new(0, -0.4, 0),
					spinSpeed = 1.6,
					auxParts = { dome },
				})

				spawnShockwaveRing(hitHrp.Position, Color3.fromRGB(156, 142, 255), 22, 0.5)
				spawnBurstParticles(hitHrp.Position, Color3.fromRGB(128, 198, 255), Color3.fromRGB(178, 128, 255), 40, 1.0, 4.0)
			end,
		})

	-- 13. SHINOBU_HEAL_CHECKPOINT (Shinobu)
	elseif actionKey == "SHINOBU_HEAL_CHECKPOINT" then
		runThreePhaseChoreography(actionKey, "SHINOBU", targetPlayer, { forward = 8.4, side = -4.2, height = 1.6 }, Vector3.new(-4.0, 2.6, 2.8), {
			shakeIntensity = 0.65,
			shakeDuration = 0.3,
			onClimax = function(_rig, hitHrp)
				spawnShockwaveRing(hitHrp.Position, Color3.fromRGB(176, 128, 248), 22, 0.55)
				spawnBurstParticles(hitHrp.Position, Color3.fromRGB(176, 128, 248), Color3.fromRGB(112, 236, 194), 48, 1.25, 3.8)

				local butterflies = Instance.new("ParticleEmitter")
				butterflies.Color = ColorSequence.new(Color3.fromRGB(176, 128, 248), Color3.fromRGB(112, 236, 194))
				butterflies.Rate = 34
				butterflies.Lifetime = NumberRange.new(0.5, 0.95)
				butterflies.Speed = NumberRange.new(3, 8)
				butterflies.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.9), NumberSequenceKeypoint.new(1, 0) })
				butterflies.LightEmission = 0.85
				butterflies.Parent = hitHrp
				Debris:AddItem(butterflies, 2.6)
			end,
		})

	-- 14. NARUTO_CLONE_RESCUE (Naruto acompañante a 60 FPS)
	elseif actionKey == "NARUTO_CLONE_RESCUE" then
		local prev = orbitCompanions[targetPlayer.UserId]
		if prev then
			dismissRigCleanly(prev.rig)
			orbitCompanions[targetPlayer.UserId] = nil
		end

		runThreePhaseChoreography(actionKey, "NARUTO", targetPlayer, { forward = 7.5, side = 4.4, height = 2.0 }, Vector3.new(4.2, 2.6, 2.8), {
			shakeIntensity = 0.75,
			shakeDuration = 0.3,
			onClimax = function(_rig, hitHrp)
				spawnBurstParticles(hitHrp.Position, Color3.fromRGB(246, 248, 252), Color3.fromRGB(248, 148, 52), 36, 1.0, 3.4)
				local orbitCF = computeStageCFrame(hitHrp, -3.2, 4.8, 2.8)
				local companionRig = spawnClientCharacter("NARUTO", orbitCF, {
					targetHeight = 6.0,
					entranceOffset = Vector3.new(0, 1.5, 0),
					initialPose = "CLONE_SEAL",
					lifetime = duration + 0.4,
					bobAmplitude = 0.45,
					bobSpeed = 2.8,
				})
				orbitCompanions[targetPlayer.UserId] = {
					ownerUserId = targetPlayer.UserId,
					rig = companionRig,
					angle = 0,
					expiresAt = os.clock() + duration,
				}
			end,
		})

	-- 15. GYOMEI_STONE_GUARD (Gyomei)
	elseif actionKey == "GYOMEI_STONE_GUARD" then
		runThreePhaseChoreography(actionKey, "GYOMEI", targetPlayer, { forward = 8.8, side = 4.6, height = 1.8 }, Vector3.new(4.4, 3.0, 3.2), {
			shakeIntensity = 1.4,
			shakeDuration = 0.42,
			onClimax = function(_rig, hitHrp)
				local ring = Instance.new("Part")
				ring.Name = "ClientGyomeiRing"
				ring.Shape = Enum.PartType.Cylinder
				ring.Size = Vector3.new(0.55, 7.8, 7.8)
				ring.Color = Color3.fromRGB(148, 196, 134)
				ring.Material = Enum.Material.Neon
				ring.Transparency = 0.34
				ring.CanCollide = false
				ring.Massless = true
				ring.CFrame = hitHrp.CFrame * CFrame.new(0, -2.2, 0) * CFrame.Angles(0, 0, math.rad(90))
				ring.Parent = VFX_ROOT

				local weld = Instance.new("WeldConstraint")
				weld.Part0 = hitHrp
				weld.Part1 = ring
				weld.Parent = ring

				local stoneAura = Instance.new("ParticleEmitter")
				stoneAura.Color = ColorSequence.new(Color3.fromRGB(148, 196, 134), Color3.fromRGB(224, 192, 114))
				stoneAura.Rate = 30
				stoneAura.Lifetime = NumberRange.new(0.4, 0.8)
				stoneAura.Speed = NumberRange.new(2, 7)
				stoneAura.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.95), NumberSequenceKeypoint.new(1, 0) })
				stoneAura.LightEmission = 0.72
				stoneAura.Parent = hitHrp

				attachPersistentEffectToPlayer(targetPlayer.UserId, "GYOMEI_STONE_GUARD", hitHrp, nil, duration, {
					auxParts = { ring, stoneAura },
				})

				spawnShockwaveRing(hitHrp.Position - Vector3.new(0, 2.2, 0), Color3.fromRGB(148, 196, 134), 24, 0.5)
				spawnBurstParticles(hitHrp.Position, Color3.fromRGB(148, 196, 134), Color3.fromRGB(224, 192, 114), 38, 1.0, 3.6)
			end,
		})

	-- 16. NIMBUS_SKIP_CHECKPOINT (Goku / Naruto + Nube Voladora)
	elseif actionKey == "NIMBUS_SKIP_CHECKPOINT" then
		local heroId: CharacterId = if tostring(payload.characterId) == "NARUTO" then "NARUTO" else "GOKU"
		runThreePhaseChoreography(actionKey, heroId, targetPlayer, { forward = 7.4, side = 5.0, height = 2.8 }, Vector3.new(4.5, 4.5, 2.5), {
			flashTintOverride = Color3.fromRGB(255, 232, 146),
			shakeIntensity = 0.9,
			shakeDuration = 0.35,
			onPhase2Start = function(rig)
				local heroCloud, _ = buildClientNimbusCloud(rig.targetCFrame.Position - Vector3.new(0, 3.4, 0))
				Debris:AddItem(heroCloud, 2.1)
			end,
			onClimax = function(_rig, hitHrp)
				spawnShockwaveRing(hitHrp.Position, Color3.fromRGB(252, 212, 82), 22, 0.5)
				spawnBurstParticles(hitHrp.Position, Color3.fromRGB(252, 212, 82), Color3.fromRGB(255, 255, 255), 40, 1.0, 4.0)
			end,
		})
	end
end

remotes.VFXEvent.OnClientEvent:Connect(function(payload: any)
	if type(payload) ~= "table" then
		return
	end
	handleVFXAction(payload)
end)

-- ============================================================================
-- 3. Galería de Héroes del Lobby a 60 FPS (Renderizado Local Limpio)
-- ============================================================================

local function clearLobbyShowcase(): ()
	for _, rig in ipairs(lobbyRigs) do
		rig.destroyed = true
		if rig.model.Parent then
			rig.model:Destroy()
		end
	end
	table.clear(lobbyRigs)
end

local function populateLobbyShowcase(mapFolder: Instance): ()
	clearLobbyShowcase()
	local lobby = mapFolder:WaitForChild("Lobby", 8)
	if not lobby then
		return
	end
	local showcaseFolder = lobby:WaitForChild("AnimeShowcase", 8)
	if not showcaseFolder then
		return
	end

	task.wait(0.15)
	for _, child in ipairs(showcaseFolder:GetChildren()) do
		if child:IsA("BasePart") then
			local charAttr = child:GetAttribute("ShowcaseCharacterId")
			if type(charAttr) == "string" and CHARACTER_SPECS[charAttr :: CharacterId] then
				local phaseAttr = tonumber(child:GetAttribute("ShowcasePhase")) or 0
				local lookX = tonumber(child:GetAttribute("ShowcaseLookX")) or 0
				local lookY = tonumber(child:GetAttribute("ShowcaseLookY")) or (child.Position.Y + 4.4)
				local lookZ = tonumber(child:GetAttribute("ShowcaseLookZ")) or 4

				local figPos = child.Position + Vector3.new(0, 4.4, 0)
				local flatLook = Vector3.new(lookX, figPos.Y, lookZ)
				local figCF = if (flatLook - figPos).Magnitude > 0.2
					then CFrame.lookAt(figPos, flatLook)
					else CFrame.new(figPos)

				spawnClientCharacter(charAttr :: CharacterId, figCF, {
					entranceOffset = Vector3.zero,
					initialPose = "IDLE",
					lifetime = nil,
					bobAmplitude = 0.42,
					bobSpeed = 2.0,
					phase = phaseAttr,
					isLobby = true,
				})
			end
		end
	end
end

Workspace.ChildAdded:Connect(function(child: Instance)
	if child.Name == "ObbyCaoticoMap" then
		task.spawn(populateLobbyShowcase, child)
	end
end)

local existingMap = Workspace:FindFirstChild("ObbyCaoticoMap")
if existingMap then
	task.spawn(populateLobbyShowcase, existingMap)
end
