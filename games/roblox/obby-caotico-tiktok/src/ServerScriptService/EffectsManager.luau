--!strict
--[[
	EffectsManager.luau — Coreografías Anime en 2 Fases, Rigs Articulados y Física Individual
	=========================================================================================
	Cada acción ejecuta una coreografía sincronizada en 2 fases con limpieza vía `Debris`:
	  - Fase 1 (Animación del Personaje Invocado): el rig articulado (Motor6D o modelo en
	    `ReplicatedStorage.CustomModels`) aparece con entrada, partículas, luz y sonido, y
	    realiza su postura/movimiento característico (Kamehameha, Rasengan + Clones, Infinito
	    de Gojo, Meteoros de Madara, Pájaro y Bombas de Deidara, Susanoo de Sasuke, Espejos
	    de Haku, Semilla de Krillin, Rayo de Majin Buu).
	  - Fase 2 (Impacto / Bendición sobre el Avatar de Roblox): exactamente al clímax de la
	    animación se dispara la reacción física y visual en el jugador (knockback con stagger/
	    ragdoll breve, aura envolvente con rayos/chakra, cúpula adherida al torso, cambio de
	    escala suavizado, impulso o vuelo en Nube Voladora).
]]

local Debris = game:GetService("Debris")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")
local Workspace = game:GetService("Workspace")

local GameRemotes = require(
	ReplicatedStorage:WaitForChild("TikSyncShared"):WaitForChild("GameRemotes") :: ModuleScript
)
local AnimeRigs = require(script.Parent:WaitForChild("AnimeRigs") :: ModuleScript)

local DEFAULT_WALK_SPEED = 16
local DEFAULT_JUMP_POWER = 50

-- Diccionario de efectos de sonido (Sound) 3D únicos y representativos por personaje/acción
-- Todos los IDs pertenecen a la biblioteca oficial/pública de Roblox (sin restricciones de permisos)
export type CharacterSoundSpec = {
	soundId: string,
	volume: number,
	playbackSpeed: number,
	pitch: number?,
	looped: boolean?,
	duration: number?,
	targetSpeed: number?,
	reverb: boolean?,
}

local CHARACTER_SFX: { [string]: CharacterSoundSpec } = {
	-- Entrada general de rig
	RIG_APPEAR = {
		soundId = "rbxassetid://12222216",
		volume = 0.52,
		playbackSpeed = 1.18,
		pitch = 1.05,
		duration = 1.4,
	},

	-- GOKU (Kamehameha / Super Saiyajin)
	GOKU_KAME_CHARGE = {
		soundId = "rbxassetid://12222124",
		volume = 0.78,
		playbackSpeed = 0.65,
		targetSpeed = 1.65,
		pitch = 1.08,
		duration = 0.9,
	},
	GOKU_KAME_BEAM = {
		soundId = "rbxassetid://12222076",
		volume = 0.88,
		playbackSpeed = 0.92,
		pitch = 0.95,
		duration = 1.8,
	},
	GOKU_KAME_BLAST = {
		soundId = "rbxassetid://12222084",
		volume = 0.9,
		playbackSpeed = 1.05,
		pitch = 0.92,
		duration = 2.0,
	},
	GOKU_SSJ_CHARGE = {
		soundId = "rbxassetid://12222124",
		volume = 0.75,
		playbackSpeed = 0.85,
		targetSpeed = 1.45,
		pitch = 1.12,
		duration = 0.85,
	},
	GOKU_SSJ_ELECTRIC_AURA = {
		soundId = "rbxassetid://12222058",
		volume = 0.62,
		playbackSpeed = 1.38,
		pitch = 1.25,
		looped = true,
		duration = 2.1,
	},

	-- NARUTO (Rasengan / Clones de Sombra / Kurama)
	NARUTO_SUMMON_POOF = {
		soundId = "rbxassetid://12222216",
		volume = 0.76,
		playbackSpeed = 1.42,
		pitch = 1.15,
		duration = 1.1,
	},
	NARUTO_RASENGAN_SPIN = {
		soundId = "rbxassetid://12222046",
		volume = 0.68,
		playbackSpeed = 1.55,
		targetSpeed = 2.05,
		pitch = 1.22,
		looped = true,
		duration = 0.95,
	},
	NARUTO_RASENGAN_IMPACT = {
		soundId = "rbxassetid://12222030",
		volume = 0.92,
		playbackSpeed = 0.82,
		pitch = 0.88,
		duration = 1.8,
	},

	-- MADARA (Lluvia de Meteoritos Tengai Shinsei)
	MADARA_SUMMON_SEAL = {
		soundId = "rbxassetid://12222253",
		volume = 0.76,
		playbackSpeed = 0.66,
		pitch = 0.78,
		reverb = true,
		duration = 2.2,
	},
	MADARA_METEOR_RUMBLE = {
		soundId = "rbxassetid://12222005",
		volume = 0.72,
		playbackSpeed = 0.44,
		pitch = 0.72,
		looped = true,
		reverb = true,
		duration = 0.95,
	},
	MADARA_METEOR_IMPACT = {
		soundId = "rbxassetid://12222084",
		volume = 0.95,
		playbackSpeed = 0.56,
		pitch = 0.74,
		reverb = true,
		duration = 2.4,
	},

	-- GOJO (Infinito / Expansión de Dominio / Escudo / Gravedad)
	GOJO_DOMAIN_EXPAND = {
		soundId = "rbxassetid://12222253",
		volume = 0.74,
		playbackSpeed = 1.12,
		pitch = 1.24,
		reverb = true,
		duration = 2.2,
	},
	GOJO_SHIELD_CRYSTAL = {
		soundId = "rbxassetid://12221967",
		volume = 0.72,
		playbackSpeed = 1.32,
		pitch = 1.28,
		reverb = true,
		duration = 1.8,
	},
	GOJO_SHIELD_BLOCK = {
		soundId = "rbxassetid://12221967",
		volume = 0.78,
		playbackSpeed = 1.48,
		pitch = 1.18,
		reverb = true,
		duration = 1.5,
	},
	GOJO_GRAVITY_LOW = {
		soundId = "rbxassetid://12222253",
		volume = 0.68,
		playbackSpeed = 1.32,
		pitch = 1.2,
		reverb = true,
		duration = 1.8,
	},
	GOJO_GRAVITY_HIGH = {
		soundId = "rbxassetid://12222005",
		volume = 0.74,
		playbackSpeed = 0.58,
		pitch = 0.76,
		reverb = true,
		duration = 1.8,
	},

	-- DEIDARA (Bombas de Arcilla / Explosivos TNT)
	DEIDARA_THROW = {
		soundId = "rbxassetid://12222216",
		volume = 0.68,
		playbackSpeed = 1.05,
		duration = 1.2,
	},
	DEIDARA_FUSE_TICK = {
		soundId = "rbxassetid://12221976",
		volume = 0.66,
		playbackSpeed = 1.35,
		pitch = 1.18,
		duration = 0.45,
	},
	DEIDARA_DETONATE = {
		soundId = "rbxassetid://12222084",
		volume = 0.88,
		playbackSpeed = 1.12,
		pitch = 1.0,
		duration = 2.0,
	},

	-- CURACIÓN / IMPULSO (Semilla del Ermitaño, Nube Voladora, Puente Susanoo, Haku, Majin Buu)
	HEAL_HARMONIC = {
		soundId = "rbxassetid://12221967",
		volume = 0.78,
		playbackSpeed = 1.22,
		pitch = 1.15,
		reverb = true,
		duration = 2.0,
	},
	HEAL_SPARKLE = {
		soundId = "rbxassetid://12222225",
		volume = 0.72,
		playbackSpeed = 1.15,
		pitch = 1.1,
		duration = 2.0,
	},
	BOOST_ASCEND_WIND = {
		soundId = "rbxassetid://12222216",
		volume = 0.76,
		playbackSpeed = 0.82,
		targetSpeed = 1.68,
		pitch = 1.16,
		duration = 1.45,
	},
	SUSANOO_SUMMON = {
		soundId = "rbxassetid://12222253",
		volume = 0.72,
		playbackSpeed = 0.9,
		pitch = 0.95,
		reverb = true,
		duration = 1.8,
	},
	HAKU_ICE_CRYSTAL = {
		soundId = "rbxassetid://12221967",
		volume = 0.72,
		playbackSpeed = 1.58,
		pitch = 1.3,
		reverb = true,
		duration = 1.6,
	},
	BUU_APPEAR = {
		soundId = "rbxassetid://12222152",
		volume = 0.72,
		playbackSpeed = 1.22,
		pitch = 1.12,
		duration = 1.4,
	},
	BUU_BEAM = {
		soundId = "rbxassetid://12222076",
		volume = 0.74,
		playbackSpeed = 1.3,
		pitch = 1.18,
		duration = 1.4,
	},
}

type ShieldState = {
	charges: number,
	expiresAt: number,
	dome: Part?,
	token: number,
}

type PetState = {
	model: Model,
	core: BasePart,
	conn: RBXScriptConnection,
	active: boolean,
	getSafeY: () -> number,
	getFallbackCFrame: () -> CFrame,
}

local EffectsManager = {}

local shieldByPlayer: { [Player]: ShieldState } = {}
local speedTokenByPlayer: { [Player]: number } = {}
local gravityTokenByPlayer: { [Player]: number } = {}
local scaleTokenByPlayer: { [Player]: number } = {}
local petByPlayer: { [Player]: PetState } = {}
local iceFloorTokenByPlayer: { [Player]: number } = {}

-- ============================================================================
-- Utilidad Segura de Clonación de Modelos 3D Reales (`ReplicatedStorage.CustomModels`)
-- ============================================================================

local function normalizeCustomModelKey(raw: string): string
	return (string.gsub(string.lower(raw), "[%s_%-%./]+", ""))
end

--[[
	Busca un modelo por nombre (o lista de alias) dentro de `ReplicatedStorage.CustomModels`,
	lo clona de forma segura:
	  - Elimina cualquier `Script` o `LocalScript` interno proveniente del Toolbox.
	  - Aplica `CanCollide = false` y `Massless = true` en todas sus piezas (`BasePart`).
	  - Ancla únicamente su `PrimaryPart` / `HumanoidRootPart`, dejando las extremidades
	    libres para animar con `Motor6D`.
]]
function EffectsManager.cloneCustomModel(
	modelNameOrAliases: string | { string },
	originCFrame: CFrame,
	parent: Instance?,
	scaleMultiplier: number?
): (Model?, BasePart?)
	local customFolder = ReplicatedStorage:FindFirstChild("CustomModels")
	if not customFolder then
		return nil, nil
	end

	local lookup: { [string]: boolean } = {}
	if type(modelNameOrAliases) == "string" then
		lookup[normalizeCustomModelKey(modelNameOrAliases)] = true
	else
		for _, alias in ipairs(modelNameOrAliases) do
			lookup[normalizeCustomModelKey(alias)] = true
		end
	end

	local template: Instance? = nil
	for _, child in ipairs(customFolder:GetChildren()) do
		if (child:IsA("Model") or child:IsA("BasePart")) and lookup[normalizeCustomModelKey(child.Name)] then
			template = child
			break
		end
	end

	if not template then
		return nil, nil
	end

	return AnimeRigs.prepareSafeCustomClone(
		template,
		originCFrame,
		parent or Workspace,
		scaleMultiplier,
		"Custom_" .. template.Name
	)
end

-- ============================================================================
-- Utilidades Internas de Audio 3D Sincronizado (`pcall`), VFX y Reacciones Avatar
-- ============================================================================

local function getCharacterParts(player: Player): (Model?, Humanoid?, BasePart?)
	local char = player.Character
	if not char then
		return nil, nil, nil
	end
	local humanoid = char:FindFirstChildOfClass("Humanoid")
	local hrp = char:FindFirstChild("HumanoidRootPart")
	if not humanoid or not hrp or not hrp:IsA("BasePart") then
		return nil, nil, nil
	end
	return char, humanoid, hrp
end

local function emitClientEffect(player: Player, payload: { [string]: any }): ()
	local remotes = GameRemotes.get()
	pcall(function()
		remotes.EffectsEvent:FireClient(player, payload)
	end)
end

--[[
	Reproduce un efecto de sonido 3D directamente desde el `BasePart` del personaje invocado
	(o un punto en el mundo), aplicando `Volume`, `PlaybackSpeed`, `PitchShiftSoundEffect`
	y barrido suave opcional (`targetSpeed`), totalmente protegido con `pcall` para nunca
	interrumpir la ejecución si un audio tarda en cargar.
]]
local function playCharacter3DSound(
	source: BasePart | Vector3,
	spec: CharacterSoundSpec,
	overrides: { volume: number?, playbackSpeed: number?, duration: number?, targetSpeed: number? }?
): Sound?
	local ok, result = pcall(function(): Sound?
		local hostPart: BasePart
		local tempAnchor: Part? = nil

		if typeof(source) == "Vector3" then
			local anchor = Instance.new("Part")
			anchor.Name = "TikSyncSFX3D"
			anchor.Size = Vector3.new(0.4, 0.4, 0.4)
			anchor.CFrame = CFrame.new(source)
			anchor.Anchored = true
			anchor.CanCollide = false
			anchor.Massless = true
			anchor.Transparency = 1
			anchor.Parent = Workspace
			hostPart = anchor
			tempAnchor = anchor
		elseif source:IsA("BasePart") and source.Parent then
			hostPart = source
		else
			return nil
		end

		local sound = Instance.new("Sound")
		sound.Name = "TikSyncCharSFX"
		sound.SoundId = spec.soundId
		sound.Volume = if overrides and overrides.volume then overrides.volume else spec.volume
		sound.PlaybackSpeed = if overrides and overrides.playbackSpeed
			then overrides.playbackSpeed
			else spec.playbackSpeed
		sound.Looped = spec.looped == true
		sound.RollOffMode = Enum.RollOffMode.InverseTapered
		sound.RollOffMinDistance = 12
		sound.RollOffMaxDistance = 150
		sound.Parent = hostPart

		if spec.pitch and math.abs(spec.pitch - 1.0) > 0.01 then
			pcall(function()
				local pitchEffect = Instance.new("PitchShiftSoundEffect")
				pitchEffect.Octave = math.clamp(spec.pitch :: number, 0.5, 2.0)
				pitchEffect.Parent = sound
			end)
		end

		if spec.reverb then
			pcall(function()
				local reverb = Instance.new("ReverbSoundEffect")
				reverb.DecayTime = 1.4
				reverb.WetLevel = -8
				reverb.Parent = sound
			end)
		end

		local life = if overrides and overrides.duration
			then overrides.duration
			elseif spec.duration then spec.duration
			else 2.2
		local targetSpeed = if overrides and overrides.targetSpeed
			then overrides.targetSpeed
			else spec.targetSpeed

		sound:Play()

		if targetSpeed and math.abs(targetSpeed - sound.PlaybackSpeed) > 0.02 then
			TweenService:Create(
				sound,
				TweenInfo.new(math.max(0.18, life * 0.85), Enum.EasingStyle.Sine, Enum.EasingDirection.InOut),
				{ PlaybackSpeed = targetSpeed }
			):Play()
		end

		if sound.Looped then
			task.delay(math.max(0.15, life - 0.25), function()
				if sound.Parent then
					pcall(function()
						TweenService:Create(sound, TweenInfo.new(0.22), { Volume = 0 }):Play()
					end)
				end
			end)
		end

		if tempAnchor then
			Debris:AddItem(tempAnchor, life + 0.35)
		else
			Debris:AddItem(sound, life + 0.35)
		end

		return sound
	end)

	if ok then
		return result
	end
	return nil
end

local function createBurstParticles(
	position: Vector3,
	colorA: Color3,
	colorB: Color3,
	count: number,
	lifetime: number
): ()
	local anchor = Instance.new("Part")
	anchor.Name = "TikSyncVFXBurst"
	anchor.Size = Vector3.new(1, 1, 1)
	anchor.CFrame = CFrame.new(position)
	anchor.Anchored = true
	anchor.CanCollide = false
	anchor.Transparency = 1
	anchor.Parent = Workspace

	local emitter = Instance.new("ParticleEmitter")
	emitter.Color = ColorSequence.new(colorA, colorB)
	emitter.Size = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 1.25),
		NumberSequenceKeypoint.new(1, 0),
	})
	emitter.Lifetime = NumberRange.new(0.4, 0.85)
	emitter.Speed = NumberRange.new(12, 30)
	emitter.SpreadAngle = Vector2.new(360, 360)
	emitter.Rate = 0
	emitter.LightEmission = 0.8
	emitter.Parent = anchor

	local light = Instance.new("PointLight")
	light.Color = colorA
	light.Brightness = 3.0
	light.Range = 24
	light.Parent = anchor

	emitter:Emit(count)
	Debris:AddItem(anchor, lifetime)
end

local function createShockwaveRing(position: Vector3, color: Color3, maxScale: number): ()
	local ring = Instance.new("Part")
	ring.Name = "TikSyncShockwave"
	ring.Shape = Enum.PartType.Cylinder
	ring.Size = Vector3.new(0.5, 2, 2)
	ring.CFrame = CFrame.new(position) * CFrame.Angles(0, 0, math.rad(90))
	ring.Color = color
	ring.Material = Enum.Material.Neon
	ring.Transparency = 0.25
	ring.Anchored = true
	ring.CanCollide = false
	ring.Parent = Workspace

	TweenService:Create(
		ring,
		TweenInfo.new(0.55, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
		{
			Size = Vector3.new(0.35, maxScale, maxScale),
			Transparency = 1,
		}
	):Play()

	Debris:AddItem(ring, 0.65)
end

--[[
	Efecto de entrada + actualización de props en órbita mientras dura el rig temporal.
]]
local function animateRigEntrance(rig: AnimeRigs.RigHandle, targetCF: CFrame, lifetimeSeconds: number): ()
	rig.root.CFrame = targetCF * CFrame.new(0, 4.5, 0)
	TweenService:Create(
		rig.root,
		TweenInfo.new(0.32, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
		{ CFrame = targetCF }
	):Play()

	createShockwaveRing(targetCF.Position - Vector3.new(0, 1.5, 0), rig.accentColor, 14)
	createBurstParticles(targetCF.Position, rig.accentColor, Color3.fromRGB(241, 245, 249), 20, 0.9)
	playCharacter3DSound(rig.root, CHARACTER_SFX.RIG_APPEAR)

	-- Mantener los props en órbita (Esferas del Dragón, Orbes de Gojo, Espejos de Hielo) animados
	if #rig.orbitProps > 0 then
		local t0 = os.clock()
		local conn: RBXScriptConnection
		conn = RunService.Heartbeat:Connect(function()
			if not rig.model.Parent or not rig.root.Parent or os.clock() - t0 > lifetimeSeconds then
				conn:Disconnect()
				return
			end
			local elapsed = os.clock() - t0
			local rootPos = rig.root.Position
			for _, prop in ipairs(rig.orbitProps) do
				if prop.part.Parent then
					local a = elapsed * prop.speed * 1.4 + prop.phase
					local offset = Vector3.new(
						math.cos(a) * prop.radius,
						prop.height + math.sin(a * 2) * 0.3,
						math.sin(a) * prop.radius
					)
					prop.part.CFrame = CFrame.new(rootPos + offset) * CFrame.Angles(0, -a, 0)
				end
			end
		end)
	end

	Debris:AddItem(rig.model, lifetimeSeconds)
end

--[[
	Reacción física y visual Fase 2 sobre el avatar del jugador:
	retroceso + breve stagger/ragdoll (PlatformStand) con recuperación automática.
]]
local function applyAvatarKnockbackStagger(
	player: Player,
	velocity: Vector3,
	staggerSeconds: number,
	accentColor: Color3
): ()
	local _, humanoid, hrp = getCharacterParts(player)
	if not humanoid or not hrp then
		return
	end

	hrp.AssemblyLinearVelocity = velocity
	hrp.AssemblyAngularVelocity = Vector3.new(
		math.random(-6, 6),
		math.random(-8, 8),
		math.random(-6, 6)
	)
	humanoid.PlatformStand = true

	-- Partículas breves de impacto adheridas al torso del jugador
	local hitSparks = Instance.new("ParticleEmitter")
	hitSparks.Name = "ImpactReactionSparks"
	hitSparks.Color = ColorSequence.new(accentColor, Color3.fromRGB(255, 255, 255))
	hitSparks.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.8), NumberSequenceKeypoint.new(1, 0) })
	hitSparks.Lifetime = NumberRange.new(0.25, 0.5)
	hitSparks.Speed = NumberRange.new(6, 14)
	hitSparks.Rate = 40
	hitSparks.LightEmission = 0.8
	hitSparks.Parent = hrp
	Debris:AddItem(hitSparks, staggerSeconds + 0.35)

	task.delay(staggerSeconds, function()
		local _, currentHum, currentHrp = getCharacterParts(player)
		if currentHum and currentHum.Health > 0 then
			currentHum.PlatformStand = false
			currentHum:ChangeState(Enum.HumanoidStateType.GettingUp)
		end
		if currentHrp then
			currentHrp.AssemblyAngularVelocity = Vector3.zero
		end
	end)
end

--[[
	Adjunta un aura temporal de partículas + rayos suaves al cuerpo del jugador.
]]
local function attachTemporaryBodyAura(
	hrp: BasePart,
	name: string,
	colorA: Color3,
	colorB: Color3,
	duration: number
): ()
	local existing = hrp:FindFirstChild(name)
	if existing then
		existing:Destroy()
	end

	local aura = Instance.new("ParticleEmitter")
	aura.Name = name
	aura.Color = ColorSequence.new(colorA, colorB)
	aura.Size = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 1.4),
		NumberSequenceKeypoint.new(1, 0),
	})
	aura.Rate = 42
	aura.Lifetime = NumberRange.new(0.35, 0.7)
	aura.Speed = NumberRange.new(4, 10)
	aura.SpreadAngle = Vector2.new(38, 38)
	aura.LightEmission = 0.85
	aura.Parent = hrp

	Debris:AddItem(aura, duration)
end

local function computeSideCFrame(hrp: BasePart, forwardDist: number, sideDist: number, heightOffset: number): CFrame
	local lookFlat = Vector3.new(hrp.CFrame.LookVector.X, 0, hrp.CFrame.LookVector.Z)
	if lookFlat.Magnitude < 0.05 then
		lookFlat = Vector3.new(0, 0, -1)
	else
		lookFlat = lookFlat.Unit
	end
	local rightFlat = lookFlat:Cross(Vector3.new(0, 1, 0)).Unit
	local pos = hrp.Position + lookFlat * forwardDist + rightFlat * sideDist + Vector3.new(0, heightOffset, 0)
	return CFrame.lookAt(pos, hrp.Position + Vector3.new(0, 1.2, 0))
end

-- ============================================================================
-- 1. Escudo Protector — GOJO (Infinito) [Coreografía 2 Fases]
-- ============================================================================

function EffectsManager.grantGojoShield(player: Player, duration: number, charges: number): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	local previous = shieldByPlayer[player]
	if previous and previous.dome and previous.dome.Parent then
		previous.dome:Destroy()
	end

	local token = (previous and previous.token or 0) + 1
	local safeDuration = math.clamp(duration, 3, 60)
	local safeCharges = math.clamp(math.floor(charges), 1, 10)

	-- FASE 1: Gojo aparece y levanta la mano para expandir el Infinito
	local gojoCF = computeSideCFrame(hrp, 9.5, 4.5, 2.2)
	local gojo = AnimeRigs.spawn("GOJO", gojoCF, Workspace, 1.0)
	animateRigEntrance(gojo, gojoCF, 2.1)

	AnimeRigs.tweenPose(gojo, {
		RightShoulder = CFrame.Angles(math.rad(145), 0, math.rad(16)),
		RightElbow = CFrame.Angles(math.rad(18), 0, 0),
		LeftShoulder = CFrame.Angles(math.rad(-10), 0, math.rad(-14)),
		Neck = CFrame.Angles(math.rad(-8), math.rad(12), 0),
	}, 0.45, Enum.EasingStyle.Back, Enum.EasingDirection.Out)

	playCharacter3DSound(gojo.root, CHARACTER_SFX.GOJO_DOMAIN_EXPAND)
	createShockwaveRing(gojoCF.Position + Vector3.new(0, 2.0, 0), Color3.fromRGB(96, 182, 228), 16)

	-- FASE 2: Al clímax de su gesto, la cúpula del Infinito se expande adherida al torso del jugador
	task.delay(0.45, function()
		local _, _, currentHrp = getCharacterParts(player)
		if not currentHrp then
			return
		end

		local dome = Instance.new("Part")
		dome.Name = "GojoInfinityDome"
		dome.Shape = Enum.PartType.Ball
		dome.Size = Vector3.new(1.8, 1.8, 1.8)
		dome.Color = Color3.fromRGB(96, 182, 228)
		dome.Material = Enum.Material.ForceField
		dome.Transparency = 0.22
		dome.CanCollide = false
		dome.Massless = true
		dome.CFrame = currentHrp.CFrame
		dome.Parent = currentHrp

		local weld = Instance.new("WeldConstraint")
		weld.Part0 = currentHrp
		weld.Part1 = dome
		weld.Parent = dome

		TweenService:Create(
			dome,
			TweenInfo.new(0.45, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
			{ Size = Vector3.new(9.4, 9.4, 9.4) }
		):Play()

		local light = Instance.new("PointLight")
		light.Color = Color3.fromRGB(96, 182, 228)
		light.Brightness = 2.0
		light.Range = 18
		light.Parent = dome

		local particles = Instance.new("ParticleEmitter")
		particles.Color = ColorSequence.new(Color3.fromRGB(96, 182, 228), Color3.fromRGB(134, 116, 206))
		particles.Rate = 22
		particles.Lifetime = NumberRange.new(0.55, 1.0)
		particles.Speed = NumberRange.new(1, 3)
		particles.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.45), NumberSequenceKeypoint.new(1, 0) })
		particles.LightEmission = 0.85
		particles.Parent = dome

		-- Pequeño impulso ascendente de activación sobre el avatar
		currentHrp.AssemblyLinearVelocity = Vector3.new(
			currentHrp.AssemblyLinearVelocity.X,
			math.max(currentHrp.AssemblyLinearVelocity.Y, 22),
			currentHrp.AssemblyLinearVelocity.Z
		)
		createShockwaveRing(currentHrp.Position, Color3.fromRGB(96, 182, 228), 18)
		playCharacter3DSound(dome, CHARACTER_SFX.GOJO_SHIELD_CRYSTAL)
		emitClientEffect(player, { type = "SCREEN_FLASH", color = { 96, 182, 228 }, duration = 0.35 })

		shieldByPlayer[player] = {
			charges = safeCharges,
			expiresAt = os.clock() + safeDuration,
			dome = dome,
			token = token,
		}
		player:SetAttribute("HasShield", true)

		emitClientEffect(player, {
			type = "ACTIVE_EFFECT",
			id = "GOJO_SHIELD",
			label = string.format("Infinito Gojo (%d)", safeCharges),
			duration = safeDuration,
			color = { 96, 182, 228 },
		})

		task.delay(safeDuration, function()
			local current = shieldByPlayer[player]
			if current and current.token == token then
				EffectsManager.clearShield(player)
			end
		end)
	end)
end

function EffectsManager.clearShield(player: Player): ()
	local current = shieldByPlayer[player]
	if current then
		if current.dome and current.dome.Parent then
			current.dome:Destroy()
		end
		shieldByPlayer[player] = nil
	end
	player:SetAttribute("HasShield", false)
end

function EffectsManager.tryConsumeShield(player: Player, blockedActionLabel: string): boolean
	local state = shieldByPlayer[player]
	if not state then
		return false
	end
	if os.clock() > state.expiresAt or state.charges <= 0 then
		EffectsManager.clearShield(player)
		return false
	end

	state.charges -= 1
	local _, _, hrp = getCharacterParts(player)
	if hrp then
		createShockwaveRing(hrp.Position, Color3.fromRGB(96, 182, 228), 18)
		createBurstParticles(
			hrp.Position,
			Color3.fromRGB(96, 182, 228),
			Color3.fromRGB(134, 116, 206),
			28,
			1.1
		)
		playCharacter3DSound(hrp, CHARACTER_SFX.GOJO_SHIELD_BLOCK)
	end

	emitClientEffect(player, {
		type = "SHIELD_BLOCKED",
		message = "Infinito de Gojo bloqueó: " .. blockedActionLabel,
		remainingCharges = state.charges,
	})

	if state.charges <= 0 then
		EffectsManager.clearShield(player)
	else
		local remainingTime = math.max(1, state.expiresAt - os.clock())
		emitClientEffect(player, {
			type = "ACTIVE_EFFECT",
			id = "GOJO_SHIELD",
			label = string.format("Infinito Gojo (%d)", state.charges),
			duration = remainingTime,
			color = { 96, 182, 228 },
		})
	end

	return true
end

-- ============================================================================
-- 2. Sabotajes con Coreografías Sincronizadas en 2 Fases
-- ============================================================================

-- 2A. DEIDARA — Bombas de Arcilla / Sellos Explosivos (SPAWN_TNT)
function EffectsManager.spawnExplosiveSeals(
	player: Player,
	amount: number,
	power: number,
	fuseSeconds: number
): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	local count = math.clamp(math.floor(amount), 1, 8)
	local fuse = math.clamp(fuseSeconds, 0.9, 4.5)
	local knockForce = math.clamp(power, 30, 125)

	-- FASE 1: Deidara desciende sobre su Pájaro de Arcilla y lanza las bombas
	local birdCF = computeSideCFrame(hrp, 15, 6, 9.5)
	local birdModel, birdBody = AnimeRigs.buildClayBird(birdCF, Workspace)
	local deidaraCF = birdCF * CFrame.new(0, 3.0, 0)
	local deidara = AnimeRigs.spawn("DEIDARA", deidaraCF, Workspace, 1.0)
	animateRigEntrance(deidara, deidaraCF, fuse + 1.8)
	Debris:AddItem(birdModel, fuse + 1.8)

	-- Animación de lanzamiento con ambos brazos
	AnimeRigs.tweenPose(deidara, {
		RightShoulder = CFrame.Angles(math.rad(140), 0, math.rad(15)),
		LeftShoulder = CFrame.Angles(math.rad(125), 0, math.rad(-15)),
		Root = CFrame.Angles(math.rad(-12), 0, 0),
	}, 0.35, Enum.EasingStyle.Quad, Enum.EasingDirection.Out)

	task.delay(0.38, function()
		if deidara.model.Parent then
			AnimeRigs.tweenPose(deidara, {
				RightShoulder = CFrame.Angles(math.rad(45), 0, math.rad(8)),
				LeftShoulder = CFrame.Angles(math.rad(45), 0, math.rad(-8)),
				Root = CFrame.Angles(math.rad(14), 0, 0),
			}, 0.25, Enum.EasingStyle.Back, Enum.EasingDirection.Out)
		end

		local _, _, targetNow = getCharacterParts(player)
		if not targetNow then
			return
		end

		local launchOrigin = if birdBody.Parent then birdBody.Position + Vector3.new(0, 2, 0) else deidaraCF.Position
		playCharacter3DSound(deidara.root, CHARACTER_SFX.DEIDARA_THROW)

		for i = 1, count do
			local angle = (math.pi * 2 / count) * i
			local landPos = targetNow.Position + Vector3.new(math.cos(angle) * 5.8, 1.2, math.sin(angle) * 5.8)

			local bomb = Instance.new("Part")
			bomb.Name = "DeidaraClayBomb"
			bomb.Shape = Enum.PartType.Ball
			bomb.Size = Vector3.new(2.1, 2.1, 2.1)
			bomb.CFrame = CFrame.new(launchOrigin)
			bomb.Color = Color3.fromRGB(238, 236, 230)
			bomb.Material = Enum.Material.SmoothPlastic
			bomb.Anchored = true
			bomb.CanCollide = false
			bomb.Parent = Workspace

			local glowCore = Instance.new("PointLight")
			glowCore.Color = Color3.fromRGB(214, 92, 76)
			glowCore.Brightness = 2.4
			glowCore.Range = 12
			glowCore.Parent = bomb

			-- Trayectoria desde las manos de Deidara hasta rodear al jugador
			TweenService:Create(
				bomb,
				TweenInfo.new(0.45, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
				{ CFrame = CFrame.new(landPos) }
			):Play()

			-- Pulso de advertencia rojo + tic-tac acelerado de mecha encendida antes de detonar
			task.delay(0.45, function()
				if bomb.Parent then
					bomb.Color = Color3.fromRGB(205, 82, 78)
					bomb.Material = Enum.Material.Neon
					TweenService:Create(
						bomb,
						TweenInfo.new(math.max(0.25, fuse - 0.5), Enum.EasingStyle.Sine, Enum.EasingDirection.InOut),
						{ Size = Vector3.new(2.9, 2.9, 2.9) }
					):Play()

					-- Tic-tac de mecha encendida (acelera conforme se acerca la detonación)
					if i == 1 then
						task.spawn(function()
							local remaining = math.max(0.2, fuse - 0.45)
							local elapsedTick = 0
							local tickStep = 0
							while bomb.Parent and elapsedTick < remaining - 0.08 do
								tickStep += 1
								playCharacter3DSound(bomb, CHARACTER_SFX.DEIDARA_FUSE_TICK, {
									playbackSpeed = 1.2 + tickStep * 0.14,
								})
								local intervalTick = math.max(0.14, 0.34 - tickStep * 0.04)
								task.wait(intervalTick)
								elapsedTick += intervalTick
							end
						end)
					end
				end
			end)

			-- FASE 2: Detonación sincronizada con knockback y stagger en el avatar del jugador
			task.delay(fuse, function()
				if not bomb.Parent then
					return
				end
				local blastPos = bomb.Position
				bomb:Destroy()

				createShockwaveRing(blastPos, Color3.fromRGB(224, 128, 72), 20)
				createBurstParticles(
					blastPos,
					Color3.fromRGB(208, 86, 76),
					Color3.fromRGB(242, 196, 92),
					34,
					1.2
				)
				playCharacter3DSound(blastPos, CHARACTER_SFX.DEIDARA_DETONATE)

				local _, _, hitHrp = getCharacterParts(player)
				if hitHrp then
					local delta = hitHrp.Position - blastPos
					if delta.Magnitude <= 24 then
						local dir = if delta.Magnitude > 0.1 then delta.Unit else Vector3.new(0, 1, 1)
						applyAvatarKnockbackStagger(
							player,
							Vector3.new(dir.X * knockForce, math.max(36, knockForce * 0.62), dir.Z * knockForce),
							0.35,
							Color3.fromRGB(224, 128, 72)
						)
						emitClientEffect(player, { type = "CAMERA_SHAKE", intensity = 1.15, duration = 0.45 })
					end
				end
			end)
		end
	end)
end

-- 2B. MADARA — Lluvia de Meteoros Tengai Shinsei (METEOR_SHOWER)
function EffectsManager.spawnMadaraMeteorShower(
	player: Player,
	duration: number,
	meteorCount: number
): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	local safeDuration = math.clamp(duration, 2.5, 16)
	local count = math.clamp(math.floor(meteorCount), 2, 16)
	local interval = safeDuration / count

	-- FASE 1: Madara aparece en lo alto realizando el sello de invocación
	local madaraCF = computeSideCFrame(hrp, 20, 0, 14)
	local madara = AnimeRigs.spawn("MADARA", madaraCF, Workspace, 1.2)
	animateRigEntrance(madara, madaraCF, safeDuration + 1.8)

	-- Pose de sellos -> brazos abiertos hacia el cielo
	AnimeRigs.tweenPose(madara, {
		LeftShoulder = CFrame.Angles(math.rad(68), math.rad(35), math.rad(18)),
		RightShoulder = CFrame.Angles(math.rad(68), math.rad(-35), math.rad(-18)),
		LeftElbow = CFrame.Angles(math.rad(45), 0, 0),
		RightElbow = CFrame.Angles(math.rad(45), 0, 0),
	}, 0.35)

	-- Portal circular de invocación en el cielo
	local portal = Instance.new("Part")
	portal.Name = "MadaraSummonPortal"
	portal.Shape = Enum.PartType.Cylinder
	portal.Size = Vector3.new(0.6, 2, 2)
	portal.CFrame = CFrame.new(hrp.Position + Vector3.new(0, 48, 0)) * CFrame.Angles(0, 0, math.rad(90))
	portal.Color = Color3.fromRGB(148, 102, 196)
	portal.Material = Enum.Material.Neon
	portal.Transparency = 0.35
	portal.Anchored = true
	portal.CanCollide = false
	portal.Parent = Workspace

	TweenService:Create(
		portal,
		TweenInfo.new(0.55, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
		{ Size = Vector3.new(0.6, 36, 36) }
	):Play()
	Debris:AddItem(portal, safeDuration + 1.5)
	playCharacter3DSound(madara.root, CHARACTER_SFX.MADARA_SUMMON_SEAL)

	emitClientEffect(player, {
		type = "ACTIVE_EFFECT",
		id = "METEOR_SHOWER",
		label = "Meteoros de Madara",
		duration = safeDuration,
		color = { 214, 114, 72 },
	})

	task.delay(0.45, function()
		if madara.model.Parent then
			AnimeRigs.tweenPose(madara, {
				LeftShoulder = CFrame.Angles(math.rad(150), 0, math.rad(-25)),
				RightShoulder = CFrame.Angles(math.rad(150), 0, math.rad(25)),
				Neck = CFrame.Angles(math.rad(-16), 0, 0),
			}, 0.35)
		end

		-- FASE 2: Lluvia de meteoros desde el portal hacia el jugador
		for i = 1, count do
			local _, _, currentHrp = getCharacterParts(player)
			if not currentHrp then
				break
			end

			local targetPos = currentHrp.Position
				+ Vector3.new(math.random(-13, 13), 0, math.random(-13, 13))
			local startPos = targetPos + Vector3.new(math.random(-8, 8), 52, math.random(-8, 8))

			if portal.Parent then
				portal.CFrame = CFrame.new(currentHrp.Position + Vector3.new(0, 48, 0)) * CFrame.Angles(0, 0, math.rad(90))
			end

			local meteorInstance: Instance
			local meteorRoot: BasePart
			local customMeteor, customMeteorRoot = EffectsManager.cloneCustomModel(
				{ "Meteorito", "Meteor", "MadaraMeteor" },
				CFrame.new(startPos),
				Workspace,
				1.0
			)
			if customMeteor and customMeteorRoot then
				customMeteor.Name = "MadaraMeteor_" .. tostring(i)
				meteorInstance = customMeteor
				meteorRoot = customMeteorRoot
			else
				local meteor = Instance.new("Part")
				meteor.Name = "MadaraMeteor_" .. tostring(i)
				meteor.Shape = Enum.PartType.Ball
				meteor.Size = Vector3.new(8.2, 8.2, 8.2)
				meteor.CFrame = CFrame.new(startPos)
				meteor.Color = Color3.fromRGB(78, 46, 44)
				meteor.Material = Enum.Material.CrackedLava
				meteor.Anchored = true
				meteor.CanCollide = false
				meteor.Massless = true
				meteor.Parent = Workspace
				meteorInstance = meteor
				meteorRoot = meteor
			end

			local fire = Instance.new("ParticleEmitter")
			fire.Color = ColorSequence.new(Color3.fromRGB(224, 134, 68), Color3.fromRGB(198, 72, 68))
			fire.Rate = 50
			fire.Lifetime = NumberRange.new(0.35, 0.75)
			fire.Speed = NumberRange.new(4, 12)
			fire.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 2.8), NumberSequenceKeypoint.new(1, 0) })
			fire.LightEmission = 0.85
			fire.Parent = meteorRoot

			-- Rugido sísmico profundo 3D mientras desciende el meteorito
			local fallTime = 0.72
			playCharacter3DSound(meteorRoot, CHARACTER_SFX.MADARA_METEOR_RUMBLE, {
				duration = fallTime,
			})
			TweenService:Create(
				meteorRoot,
				TweenInfo.new(fallTime, Enum.EasingStyle.Quad, Enum.EasingDirection.In),
				{ CFrame = CFrame.new(targetPos) * CFrame.Angles(3, 2, 1) }
			):Play()

			task.delay(fallTime, function()
				if meteorInstance.Parent then
					meteorInstance:Destroy()
				end
				createShockwaveRing(targetPos, Color3.fromRGB(218, 118, 68), 26)
				createBurstParticles(
					targetPos,
					Color3.fromRGB(224, 134, 68),
					Color3.fromRGB(198, 72, 68),
					38,
					1.3
				)
				playCharacter3DSound(targetPos, CHARACTER_SFX.MADARA_METEOR_IMPACT)
				emitClientEffect(player, { type = "CAMERA_SHAKE", intensity = 1.35, duration = 0.4 })

				local _, _, hitHrp = getCharacterParts(player)
				if hitHrp then
					local delta = hitHrp.Position - targetPos
					if delta.Magnitude <= 16 then
						local pushDir = if delta.Magnitude > 0.1 then delta.Unit else Vector3.new(0, 1, 1)
						applyAvatarKnockbackStagger(
							player,
							Vector3.new(pushDir.X * 68, 48, pushDir.Z * 68),
							0.38,
							Color3.fromRGB(224, 134, 68)
						)
					end
				end
			end)

			task.wait(interval)
		end
	end)
end

-- 2C. GOKU — Kamehameha (PUSH_BACK)
function EffectsManager.spawnGokuKamehameha(
	player: Player,
	force: number,
	onHitCallback: (() -> ())?
): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	-- FASE 1: Goku aparece flotando frente al jugador y adopta la postura clásica de carga
	local gokuCF = computeSideCFrame(hrp, 17, 0, 3.8)
	local goku = AnimeRigs.spawn("GOKU", gokuCF, Workspace, 1.1)
	animateRigEntrance(goku, gokuCF, 2.2)

	-- Postura de carga al costado derecho ("Ka-me-ha-me...")
	AnimeRigs.tweenPose(goku, {
		Root = CFrame.Angles(0, math.rad(-32), 0),
		RightShoulder = CFrame.Angles(math.rad(42), math.rad(25), math.rad(-25)),
		LeftShoulder = CFrame.Angles(math.rad(55), math.rad(-42), math.rad(28)),
		RightElbow = CFrame.Angles(math.rad(40), 0, 0),
		LeftElbow = CFrame.Angles(math.rad(45), 0, 0),
		Neck = CFrame.Angles(0, math.rad(28), 0),
	}, 0.35)

	local chargeBall = Instance.new("Part")
	chargeBall.Name = "KameCharge"
	chargeBall.Shape = Enum.PartType.Ball
	chargeBall.Size = Vector3.new(1.2, 1.2, 1.2)
	chargeBall.CFrame = gokuCF * CFrame.new(1.1, -0.2, -1.6)
	chargeBall.Color = Color3.fromRGB(92, 196, 238)
	chargeBall.Material = Enum.Material.Neon
	chargeBall.Anchored = true
	chargeBall.CanCollide = false
	chargeBall.Parent = goku.model

	TweenService:Create(
		chargeBall,
		TweenInfo.new(0.62, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
		{ Size = Vector3.new(4.4, 4.4, 4.4), CFrame = gokuCF * CFrame.new(0, 0.2, -2.5) }
	):Play()
	-- FASE 1 Audio 3D: carga de energía creciente desde Goku
	playCharacter3DSound(goku.root, CHARACTER_SFX.GOKU_KAME_CHARGE, { duration = 0.7 })

	-- FASE 2: Goku empuja ambos brazos hacia adelante y dispara el rayo al jugador
	task.delay(0.68, function()
		local _, _, currentHrp = getCharacterParts(player)
		if not currentHrp or not goku.model.Parent then
			return
		end

		AnimeRigs.tweenPose(goku, {
			Root = CFrame.Angles(math.rad(10), 0, 0),
			RightShoulder = CFrame.Angles(math.rad(92), 0, math.rad(-14)),
			LeftShoulder = CFrame.Angles(math.rad(92), 0, math.rad(14)),
			RightElbow = CFrame.Angles(0, 0, 0),
			LeftElbow = CFrame.Angles(0, 0, 0),
			Neck = CFrame.Angles(0, 0, 0),
		}, 0.16, Enum.EasingStyle.Back, Enum.EasingDirection.Out)

		local startPt = chargeBall.Position
		local endPt = currentHrp.Position
		local diff = endPt - startPt
		local dist = math.max(diff.Magnitude, 8)
		local midPt = startPt + diff * 0.5

		local beamPart = Instance.new("Part")
		beamPart.Name = "KamehamehaBeam"
		beamPart.Shape = Enum.PartType.Cylinder
		beamPart.Size = Vector3.new(dist + 8, 5.0, 5.0)
		beamPart.CFrame = CFrame.lookAt(midPt, endPt) * CFrame.Angles(0, math.rad(90), 0)
		beamPart.Color = Color3.fromRGB(92, 196, 238)
		beamPart.Material = Enum.Material.Neon
		beamPart.Anchored = true
		beamPart.CanCollide = false
		beamPart.Parent = goku.model

		local coreBeam = Instance.new("Part")
		coreBeam.Name = "KamehamehaCore"
		coreBeam.Shape = Enum.PartType.Cylinder
		coreBeam.Size = Vector3.new(dist + 8, 2.2, 2.2)
		coreBeam.CFrame = beamPart.CFrame
		coreBeam.Color = Color3.fromRGB(248, 250, 252)
		coreBeam.Material = Enum.Material.Neon
		coreBeam.Anchored = true
		coreBeam.CanCollide = false
		coreBeam.Parent = goku.model

		createShockwaveRing(endPt, Color3.fromRGB(92, 196, 238), 26)
		createBurstParticles(endPt, Color3.fromRGB(92, 196, 238), Color3.fromRGB(248, 250, 252), 45, 1.3)
		-- FASE 2 Audio 3D: disparo del rayo desde Goku + explosión de ki al impactar
		playCharacter3DSound(goku.root, CHARACTER_SFX.GOKU_KAME_BEAM)
		playCharacter3DSound(endPt, CHARACTER_SFX.GOKU_KAME_BLAST)

		local pushDir = if diff.Magnitude > 0.1 then diff.Unit else Vector3.new(0, 0, 1)
		local safeForce = math.clamp(force, 55, 155)
		applyAvatarKnockbackStagger(
			player,
			Vector3.new(pushDir.X * safeForce, math.max(40, safeForce * 0.48), pushDir.Z * safeForce),
			0.45,
			Color3.fromRGB(92, 196, 238)
		)

		emitClientEffect(player, { type = "CAMERA_SHAKE", intensity = 1.75, duration = 0.65 })
		emitClientEffect(player, { type = "SCREEN_FLASH", color = { 92, 196, 238 }, duration = 0.42 })

		if onHitCallback then
			task.delay(0.35, onHitCallback)
		end

		TweenService:Create(
			beamPart,
			TweenInfo.new(0.62, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
			{ Transparency = 1, Size = Vector3.new(dist + 8, 0.4, 0.4) }
		):Play()
		TweenService:Create(
			coreBeam,
			TweenInfo.new(0.52, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
			{ Transparency = 1 }
		):Play()
	end)
end

-- 2D. NARUTO — Rasengan + Clones de Sombra (PUSH_BACK)
function EffectsManager.spawnNarutoRasengan(
	player: Player,
	force: number,
	onHitCallback: (() -> ())?
): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	-- FASE 1: Explosión de humo (*poof*) -> Naruto + 2 Clones de Sombra forman el Rasengan
	local baseCF = computeSideCFrame(hrp, 15, 0, 2.2)
	createBurstParticles(baseCF.Position, Color3.fromRGB(238, 242, 246), Color3.fromRGB(168, 178, 192), 26, 0.9)

	local naruto = AnimeRigs.spawn("NARUTO", baseCF, Workspace, 1.05)
	animateRigEntrance(naruto, baseCF, 1.85)
	playCharacter3DSound(naruto.root, CHARACTER_SFX.NARUTO_SUMMON_POOF)

	-- Clones de sombra a los lados ayudando a formar la esfera (con su propio *poof* 3D)
	for _, sideOffset in ipairs({ -4.2, 4.2 }) do
		local cloneCF = baseCF * CFrame.new(sideOffset, 0, 1.2)
		createBurstParticles(cloneCF.Position, Color3.fromRGB(238, 242, 246), Color3.fromRGB(168, 178, 192), 18, 0.8)
		local clone = AnimeRigs.spawn("NARUTO", cloneCF, Workspace, 1.0)
		playCharacter3DSound(clone.root, CHARACTER_SFX.NARUTO_SUMMON_POOF, { volume = 0.55, playbackSpeed = 1.55 })
		AnimeRigs.tweenPose(clone, {
			RightShoulder = CFrame.Angles(math.rad(82), 0, math.rad(-20)),
			LeftShoulder = CFrame.Angles(math.rad(82), 0, math.rad(20)),
		}, 0.3)
		Debris:AddItem(clone.model, 1.1)
	end

	AnimeRigs.tweenPose(naruto, {
		RightShoulder = CFrame.Angles(math.rad(88), 0, math.rad(12)),
		LeftShoulder = CFrame.Angles(math.rad(68), math.rad(-25), math.rad(22)),
		RightElbow = CFrame.Angles(math.rad(25), 0, 0),
	}, 0.35)

	local rasengan = Instance.new("Part")
	rasengan.Name = "RasenganOrb"
	rasengan.Shape = Enum.PartType.Ball
	rasengan.Size = Vector3.new(1.2, 1.2, 1.2)
	rasengan.CFrame = baseCF * CFrame.new(0.9, 0.4, -2.1)
	rasengan.Color = Color3.fromRGB(98, 172, 238)
	rasengan.Material = Enum.Material.Neon
	rasengan.Anchored = true
	rasengan.CanCollide = false
	rasengan.Parent = naruto.model

	TweenService:Create(
		rasengan,
		TweenInfo.new(0.45, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
		{ Size = Vector3.new(3.3, 3.3, 3.3) }
	):Play()
	-- Zumbido giratorio 3D de chakra en la esfera del Rasengan
	playCharacter3DSound(rasengan, CHARACTER_SFX.NARUTO_RASENGAN_SPIN, { duration = 0.78 })

	-- FASE 2: Naruto embiste hacia el jugador estampando el Rasengan con stagger y blur
	task.delay(0.52, function()
		local _, _, currentHrp = getCharacterParts(player)
		if not currentHrp or not naruto.model.Parent then
			return
		end

		local impactPos = currentHrp.Position
		local approach = impactPos - baseCF.Position
		local approachDir = if approach.Magnitude > 0.1 then approach.Unit else Vector3.new(0, 0, 1)
		local lungeCF = CFrame.lookAt(impactPos - approachDir * 3.8, impactPos)

		AnimeRigs.tweenPose(naruto, {
			Root = CFrame.Angles(math.rad(18), 0, 0),
			RightShoulder = CFrame.Angles(math.rad(105), 0, 0),
			LeftShoulder = CFrame.Angles(math.rad(-35), 0, math.rad(-25)),
		}, 0.2)
		TweenService:Create(
			naruto.root,
			TweenInfo.new(0.22, Enum.EasingStyle.Quad, Enum.EasingDirection.In),
			{ CFrame = lungeCF }
		):Play()
		TweenService:Create(
			rasengan,
			TweenInfo.new(0.22, Enum.EasingStyle.Quad, Enum.EasingDirection.In),
			{ CFrame = CFrame.new(impactPos), Size = Vector3.new(6.8, 6.8, 6.8) }
		):Play()

		task.delay(0.24, function()
			local _, _, hitHrp = getCharacterParts(player)
			if hitHrp then
				local diff = hitHrp.Position - baseCF.Position
				local pushDir = if diff.Magnitude > 0.1 then diff.Unit else Vector3.new(0, 0, 1)
				local safeForce = math.clamp(force, 55, 148)
				applyAvatarKnockbackStagger(
					player,
					Vector3.new(pushDir.X * safeForce, math.max(38, safeForce * 0.52), pushDir.Z * safeForce),
					0.42,
					Color3.fromRGB(98, 172, 238)
				)
			end
			createShockwaveRing(impactPos, Color3.fromRGB(98, 172, 238), 24)
			createBurstParticles(
				impactPos,
				Color3.fromRGB(98, 172, 238),
				Color3.fromRGB(238, 142, 62),
				40,
				1.25
			)
			playCharacter3DSound(impactPos, CHARACTER_SFX.NARUTO_RASENGAN_IMPACT)
			emitClientEffect(player, { type = "CAMERA_SHAKE", intensity = 1.55, duration = 0.52 })
			emitClientEffect(player, { type = "SCREEN_BLUR", duration = 1.8 })

			if onHitCallback then
				task.delay(0.3, onHitCallback)
			end
		end)
	end)
end

-- ============================================================================
-- 3. Modificadores Individuales con Personajes Articulados (Gojo, Majin Buu, Haku)
-- ============================================================================

-- 3A. GOJO — Infinito Azul / Rojo (LOW_GRAVITY / HIGH_GRAVITY)
function EffectsManager.applyIndividualGravity(
	player: Player,
	gravityScale: number,
	duration: number
): ()
	local char, _, hrp = getCharacterParts(player)
	if not char or not hrp then
		return
	end

	local token = (gravityTokenByPlayer[player] or 0) + 1
	gravityTokenByPlayer[player] = token

	local safeScale = math.clamp(gravityScale, 0.22, 2.5)
	local safeDuration = math.clamp(duration, 3, 45)
	local isLow = safeScale < 1
	local effectColor = if isLow then Color3.fromRGB(96, 174, 228) else Color3.fromRGB(206, 88, 96)

	-- FASE 1: Gojo aparece cargando el orbe Azul o Rojo
	local gojoCF = computeSideCFrame(hrp, 11, -5.0, 4.2)
	local gojo = AnimeRigs.spawn("GOJO", gojoCF, Workspace, 1.0)
	animateRigEntrance(gojo, gojoCF, 1.9)

	AnimeRigs.tweenPose(gojo, {
		RightShoulder = CFrame.Angles(math.rad(120), 0, math.rad(12)),
		LeftShoulder = CFrame.Angles(math.rad(-15), 0, math.rad(-12)),
	}, 0.38)

	local techniqueOrb = Instance.new("Part")
	techniqueOrb.Name = "LimitlessGravityOrb"
	techniqueOrb.Shape = Enum.PartType.Ball
	techniqueOrb.Size = Vector3.new(1.0, 1.0, 1.0)
	techniqueOrb.CFrame = gojoCF * CFrame.new(1.2, 1.5, -2.0)
	techniqueOrb.Color = effectColor
	techniqueOrb.Material = Enum.Material.Neon
	techniqueOrb.Anchored = true
	techniqueOrb.CanCollide = false
	techniqueOrb.Parent = gojo.model

	TweenService:Create(
		techniqueOrb,
		TweenInfo.new(0.4, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
		{ Size = Vector3.new(2.8, 2.8, 2.8) }
	):Play()
	playCharacter3DSound(
		gojo.root,
		if isLow then CHARACTER_SFX.GOJO_GRAVITY_LOW else CHARACTER_SFX.GOJO_GRAVITY_HIGH
	)

	-- FASE 2: El pulso alcanza al jugador activando VectorForce y aura de gravedad
	task.delay(0.42, function()
		if gravityTokenByPlayer[player] ~= token then
			return
		end
		local currentChar, _, currentHrp = getCharacterParts(player)
		if not currentChar or not currentHrp then
			return
		end

		local oldForce = currentHrp:FindFirstChild("TikSyncGravityForce")
		if oldForce then
			oldForce:Destroy()
		end
		local oldAttach = currentHrp:FindFirstChild("TikSyncGravityAttachment")
		if oldAttach then
			oldAttach:Destroy()
		end

		local totalMass = 0
		for _, desc in ipairs(currentChar:GetDescendants()) do
			if desc:IsA("BasePart") and not desc.Massless then
				totalMass += desc:GetMass()
			end
		end

		local attach = Instance.new("Attachment")
		attach.Name = "TikSyncGravityAttachment"
		attach.Parent = currentHrp

		local vectorForce = Instance.new("VectorForce")
		vectorForce.Name = "TikSyncGravityForce"
		vectorForce.Attachment0 = attach
		vectorForce.RelativeTo = Enum.ActuatorRelativeTo.World
		vectorForce.ApplyAtCenterOfMass = true
		vectorForce.Force = Vector3.new(0, totalMass * Workspace.Gravity * (1 - safeScale), 0)
		vectorForce.Parent = currentHrp

		-- Reacción física inmediata sobre el avatar
		if isLow then
			currentHrp.AssemblyLinearVelocity = Vector3.new(
				currentHrp.AssemblyLinearVelocity.X,
				36,
				currentHrp.AssemblyLinearVelocity.Z
			)
		else
			currentHrp.AssemblyLinearVelocity = Vector3.new(
				currentHrp.AssemblyLinearVelocity.X,
				-30,
				currentHrp.AssemblyLinearVelocity.Z
			)
		end

		createShockwaveRing(currentHrp.Position, effectColor, 20)
		attachTemporaryBodyAura(currentHrp, "TikSyncGravityAura", effectColor, Color3.fromRGB(241, 245, 249), safeDuration)
		emitClientEffect(player, {
			type = "SCREEN_FLASH",
			color = if isLow then { 96, 174, 228 } else { 206, 88, 96 },
			duration = 0.35,
		})
		emitClientEffect(player, {
			type = "ACTIVE_EFFECT",
			id = "INDIVIDUAL_GRAVITY",
			label = if isLow then "Infinito Azul (Lunar)" else "Infinito Rojo (Pesada)",
			duration = safeDuration,
			color = if isLow then { 96, 174, 228 } else { 206, 88, 96 },
		})

		task.delay(safeDuration, function()
			if gravityTokenByPlayer[player] ~= token then
				return
			end
			if vectorForce.Parent then
				vectorForce:Destroy()
			end
			if attach.Parent then
				attach:Destroy()
			end
		end)
	end)
end

-- 3B. MAJIN BUU — Rayo de Transformación (GIANT_OR_TINY con transición animada)
local function smoothScaleCharacter(player: Player, fromScale: number, toScale: number, duration: number): ()
	local steps = 12
	local stepWait = duration / steps
	local scaleNames = { "BodyHeightScale", "BodyWidthScale", "BodyDepthScale", "HeadScale" }

	task.spawn(function()
		for i = 1, steps do
			local currentChar, currentHum = getCharacterParts(player)
			if not currentChar or not currentHum then
				return
			end
			local alpha = i / steps
			local val = fromScale + (toScale - fromScale) * alpha
			local modified = false
			for _, propName in ipairs(scaleNames) do
				local nv = currentHum:FindFirstChild(propName)
				if nv and nv:IsA("NumberValue") then
					nv.Value = val
					modified = true
				end
			end
			if not modified then
				pcall(function()
					currentChar:ScaleTo(val)
				end)
			end
			task.wait(stepWait)
		end
	end)
end

function EffectsManager.applyCharacterScale(
	player: Player,
	scaleFactor: number,
	duration: number
): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	local token = (scaleTokenByPlayer[player] or 0) + 1
	scaleTokenByPlayer[player] = token

	local safeScale = math.clamp(scaleFactor, 0.48, 2.2)
	local safeDuration = math.clamp(duration, 3, 40)
	local isGiant = safeScale > 1

	-- FASE 1: Majin Buu aparece y dispara su rayo mágico desde la antena
	local buuCF = computeSideCFrame(hrp, 12, 3.8, 2.2)
	local buu = AnimeRigs.spawn("MAJIN_BUU", buuCF, Workspace, 1.0)
	animateRigEntrance(buu, buuCF, 1.9)

	AnimeRigs.tweenPose(buu, {
		LeftShoulder = CFrame.Angles(math.rad(135), 0, math.rad(-28)),
		RightShoulder = CFrame.Angles(math.rad(135), 0, math.rad(28)),
		Neck = CFrame.Angles(math.rad(22), 0, 0),
	}, 0.35)
	playCharacter3DSound(buu.root, CHARACTER_SFX.BUU_APPEAR)

	-- FASE 2: Rayo impacta en el jugador y anima suavemente el cambio de escala
	task.delay(0.4, function()
		if scaleTokenByPlayer[player] ~= token then
			return
		end
		local _, _, currentHrp = getCharacterParts(player)
		if not currentHrp then
			return
		end

		local startPt = buuCF.Position + Vector3.new(0, 3.2, 0)
		local endPt = currentHrp.Position
		local diff = endPt - startPt
		local dist = math.max(diff.Magnitude, 5)

		local rayPart = Instance.new("Part")
		rayPart.Name = "MajinBeam"
		rayPart.Shape = Enum.PartType.Cylinder
		rayPart.Size = Vector3.new(dist, 1.6, 1.6)
		rayPart.CFrame = CFrame.lookAt(startPt + diff * 0.5, endPt) * CFrame.Angles(0, math.rad(90), 0)
		rayPart.Color = Color3.fromRGB(212, 122, 168)
		rayPart.Material = Enum.Material.Neon
		rayPart.Anchored = true
		rayPart.CanCollide = false
		rayPart.Parent = Workspace
		TweenService:Create(rayPart, TweenInfo.new(0.42), { Transparency = 1 }):Play()
		Debris:AddItem(rayPart, 0.45)

		createBurstParticles(endPt, Color3.fromRGB(212, 122, 168), Color3.fromRGB(154, 114, 198), 32, 1.0)
		createShockwaveRing(endPt, Color3.fromRGB(212, 122, 168), 18)
		playCharacter3DSound(endPt, CHARACTER_SFX.BUU_BEAM, {
			playbackSpeed = if isGiant then 0.82 else 1.48,
		})

		smoothScaleCharacter(player, 1.0, safeScale, 0.42)

		emitClientEffect(player, {
			type = "ACTIVE_EFFECT",
			id = "CHARACTER_SCALE",
			label = if isGiant then "Rayo Majin: Gigante" else "Rayo Majin: Mini",
			duration = safeDuration,
			color = { 212, 122, 168 },
		})

		task.delay(safeDuration, function()
			if scaleTokenByPlayer[player] ~= token then
				return
			end
			smoothScaleCharacter(player, safeScale, 1.0, 0.38)
		end)
	end)
end

-- 3C. HAKU — Jutsu de Hielo y Espejos Cristalinos (SLIPPERY_FLOOR)
function EffectsManager.applySlipperyFloor(player: Player, duration: number): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	local token = (iceFloorTokenByPlayer[player] or 0) + 1
	iceFloorTokenByPlayer[player] = token
	local safeDuration = math.clamp(duration, 3, 35)

	-- FASE 1: Haku aparece con sus espejos de hielo y barre los brazos congelando el suelo
	local hakuCF = computeSideCFrame(hrp, 11, -4.5, 2.0)
	local haku = AnimeRigs.spawn("HAKU", hakuCF, Workspace, 1.0)
	animateRigEntrance(haku, hakuCF, 2.0)

	AnimeRigs.tweenPose(haku, {
		LeftShoulder = CFrame.Angles(math.rad(72), math.rad(25), math.rad(-25)),
		RightShoulder = CFrame.Angles(math.rad(72), math.rad(-25), math.rad(25)),
	}, 0.35)
	playCharacter3DSound(haku.root, CHARACTER_SFX.HAKU_ICE_CRYSTAL)

	-- FASE 2: Onda de escarcha envuelve los pies del jugador y vuelve resbaloso el suelo
	task.delay(0.4, function()
		if iceFloorTokenByPlayer[player] ~= token then
			return
		end
		local _, _, currentHrp = getCharacterParts(player)
		if not currentHrp then
			return
		end

		createShockwaveRing(currentHrp.Position - Vector3.new(0, 2.4, 0), Color3.fromRGB(162, 214, 236), 24)

		local frost = Instance.new("ParticleEmitter")
		frost.Name = "TikSyncIceAura"
		frost.Color = ColorSequence.new(Color3.fromRGB(196, 230, 246), Color3.fromRGB(122, 186, 224))
		frost.Rate = 30
		frost.Lifetime = NumberRange.new(0.4, 0.85)
		frost.Speed = NumberRange.new(2, 6)
		frost.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.75), NumberSequenceKeypoint.new(1, 0) })
		frost.Parent = currentHrp

		emitClientEffect(player, {
			type = "ACTIVE_EFFECT",
			id = "SLIPPERY_FLOOR",
			label = "Jutsu de Hielo (Haku)",
			duration = safeDuration,
			color = { 142, 202, 228 },
		})
		emitClientEffect(player, { type = "SCREEN_FLASH", color = { 162, 214, 236 }, duration = 0.4 })

		local touchedParts: { [BasePart]: PhysicalProperties? } = {}
		local rayParams = RaycastParams.new()
		rayParams.FilterType = Enum.RaycastFilterType.Exclude

		local startClock = os.clock()
		local conn: RBXScriptConnection
		conn = RunService.Heartbeat:Connect(function()
			if iceFloorTokenByPlayer[player] ~= token or os.clock() - startClock >= safeDuration then
				conn:Disconnect()
				if frost.Parent then
					frost:Destroy()
				end
				for part, originalProps in pairs(touchedParts) do
					if part.Parent then
						part.CustomPhysicalProperties = originalProps
					end
				end
				return
			end

			local char, _, loopHrp = getCharacterParts(player)
			if not char or not loopHrp then
				return
			end

			rayParams.FilterDescendantsInstances = { char }
			local hit = Workspace:Raycast(loopHrp.Position, Vector3.new(0, -6, 0), rayParams)
			if hit and hit.Instance and hit.Instance:IsA("BasePart") then
				local ground = hit.Instance
				if touchedParts[ground] == nil and ground:GetAttribute("IsKillBrick") ~= true then
					touchedParts[ground] = ground.CustomPhysicalProperties
					ground.CustomPhysicalProperties = PhysicalProperties.new(0.7, 0.01, 0.1, 100, 1)
				end
				local vel = loopHrp.AssemblyLinearVelocity
				local horiz = Vector3.new(vel.X, 0, vel.Z)
				if horiz.Magnitude > 5 then
					loopHrp.AssemblyLinearVelocity = Vector3.new(vel.X * 1.032, vel.Y, vel.Z * 1.032)
				end
			end
		end)
	end)
end

-- ============================================================================
-- 4. Ayudas con Coreografías Sincronizadas en 2 Fases
-- ============================================================================

-- 4A. GOKU — Bendición Aura Super Saiyajin (SUPER_SPEED)
function EffectsManager.applySuperSpeed(
	player: Player,
	walkSpeed: number,
	jumpPower: number,
	duration: number
): ()
	local _, humanoid, hrp = getCharacterParts(player)
	if not humanoid or not hrp then
		return
	end

	local token = (speedTokenByPlayer[player] or 0) + 1
	speedTokenByPlayer[player] = token

	local safeSpeed = math.clamp(walkSpeed, 20, 64)
	local safeJump = math.clamp(jumpPower, 55, 130)
	local safeDuration = math.clamp(duration, 3, 45)

	-- FASE 1: Goku aparece junto al jugador cargando su aura dorada con las Esferas del Dragón
	local gokuCF = computeSideCFrame(hrp, 7.5, -5.0, 2.0)
	local goku = AnimeRigs.spawn("GOKU", gokuCF, Workspace, 1.0)
	animateRigEntrance(goku, gokuCF, 2.0)

	AnimeRigs.tweenPose(goku, {
		LeftShoulder = CFrame.Angles(math.rad(-25), 0, math.rad(-35)),
		RightShoulder = CFrame.Angles(math.rad(-25), 0, math.rad(35)),
		LeftElbow = CFrame.Angles(math.rad(55), 0, 0),
		RightElbow = CFrame.Angles(math.rad(55), 0, 0),
		Neck = CFrame.Angles(math.rad(-18), 0, 0),
	}, 0.35)
	playCharacter3DSound(goku.root, CHARACTER_SFX.GOKU_SSJ_CHARGE)

	-- FASE 2: Goku transfiere el ki -> aura dorada + chispas eléctricas + impulso en el jugador
	task.delay(0.4, function()
		if speedTokenByPlayer[player] ~= token then
			return
		end
		local _, currentHum, currentHrp = getCharacterParts(player)
		if not currentHum or not currentHrp then
			return
		end

		if goku.model.Parent then
			AnimeRigs.tweenPose(goku, {
				LeftShoulder = CFrame.Angles(math.rad(90), 0, math.rad(10)),
				RightShoulder = CFrame.Angles(math.rad(90), 0, math.rad(-10)),
				Neck = CFrame.Angles(0, 0, 0),
			}, 0.2)
		end

		currentHum.UseJumpPower = true
		currentHum.WalkSpeed = safeSpeed
		currentHum.JumpPower = safeJump
		currentHrp.AssemblyLinearVelocity = Vector3.new(
			currentHrp.AssemblyLinearVelocity.X,
			math.max(currentHrp.AssemblyLinearVelocity.Y, 26),
			currentHrp.AssemblyLinearVelocity.Z
		)

		local oldLight = currentHrp:FindFirstChild("TikSyncSSJLight")
		if oldLight then
			oldLight:Destroy()
		end
		local light = Instance.new("PointLight")
		light.Name = "TikSyncSSJLight"
		light.Color = Color3.fromRGB(238, 194, 72)
		light.Brightness = 2.6
		light.Range = 22
		light.Parent = currentHrp

		attachTemporaryBodyAura(
			currentHrp,
			"TikSyncSSJAura",
			Color3.fromRGB(238, 194, 72),
			Color3.fromRGB(252, 240, 178),
			safeDuration
		)
		createShockwaveRing(currentHrp.Position, Color3.fromRGB(238, 194, 72), 20)
		-- Sonido eléctrico de aura Super Saiyajin en 3D sobre el jugador
		playCharacter3DSound(currentHrp, CHARACTER_SFX.GOKU_SSJ_ELECTRIC_AURA)
		playCharacter3DSound(currentHrp, CHARACTER_SFX.BOOST_ASCEND_WIND, { volume = 0.58 })
		emitClientEffect(player, { type = "SCREEN_FLASH", color = { 238, 194, 72 }, duration = 0.32 })

		emitClientEffect(player, {
			type = "ACTIVE_EFFECT",
			id = "SUPER_SPEED",
			label = "Aura Super Saiyajin",
			duration = safeDuration,
			color = { 218, 174, 72 },
		})

		task.delay(safeDuration, function()
			if speedTokenByPlayer[player] ~= token then
				return
			end
			local _, endHum, endHrp = getCharacterParts(player)
			if endHum then
				endHum.WalkSpeed = DEFAULT_WALK_SPEED
				endHum.JumpPower = DEFAULT_JUMP_POWER
			end
			if endHrp then
				local l = endHrp:FindFirstChild("TikSyncSSJLight")
				if l then
					l:Destroy()
				end
			end
		end)
	end)
end

-- 4B. SASUKE — Puente de Energía Susanoo (SPAWN_BRIDGE)
function EffectsManager.spawnSusanooBridge(
	player: Player,
	length: number,
	duration: number
): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	local safeLength = math.clamp(length, 18, 68)
	local safeDuration = math.clamp(duration, 4, 40)

	-- FASE 1: Sasuke aparece al costado invocando el Susanoo con el brazo extendido
	local sasukeCF = computeSideCFrame(hrp, 7.0, 5.5, 2.0)
	local sasuke = AnimeRigs.spawn("SASUKE", sasukeCF, Workspace, 1.05)
	animateRigEntrance(sasuke, sasukeCF, 2.0)

	AnimeRigs.tweenPose(sasuke, {
		RightShoulder = CFrame.Angles(math.rad(95), 0, math.rad(-12)),
		LeftShoulder = CFrame.Angles(math.rad(-15), 0, math.rad(-18)),
		Root = CFrame.Angles(0, math.rad(-15), 0),
	}, 0.35)
	playCharacter3DSound(sasuke.root, CHARACTER_SFX.SUSANOO_SUMMON)

	-- FASE 2: El puente Susanoo se despliega bajo los pies del jugador con chispas violeta
	task.delay(0.38, function()
		local _, _, currentHrp = getCharacterParts(player)
		if not currentHrp then
			return
		end

		local forward = Vector3.new(currentHrp.CFrame.LookVector.X, 0, currentHrp.CFrame.LookVector.Z)
		if forward.Magnitude < 0.1 then
			forward = Vector3.new(0, 0, -1)
		else
			forward = forward.Unit
		end

		local startPos = currentHrp.Position + Vector3.new(0, -3.4, 0) + forward * 2.5
		local centerPos = startPos + forward * (safeLength * 0.5)
		local bridgeCF = CFrame.lookAt(centerPos, centerPos + forward)

		local bridge = Instance.new("Part")
		bridge.Name = "SusanooBridge_" .. player.Name
		bridge.Size = Vector3.new(8.8, 1.2, 2)
		bridge.CFrame = CFrame.lookAt(startPos, startPos + forward)
		bridge.Color = Color3.fromRGB(138, 106, 204)
		bridge.Material = Enum.Material.ForceField
		bridge.Transparency = 0.2
		bridge.Anchored = true
		bridge.CanCollide = true
		bridge.Parent = Workspace

		local light = Instance.new("PointLight")
		light.Color = Color3.fromRGB(138, 106, 204)
		light.Brightness = 2.2
		light.Range = 24
		light.Parent = bridge

		TweenService:Create(
			bridge,
			TweenInfo.new(0.48, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
			{
				Size = Vector3.new(8.8, 1.2, safeLength),
				CFrame = bridgeCF,
			}
		):Play()

		attachTemporaryBodyAura(
			currentHrp,
			"SusanooStepAura",
			Color3.fromRGB(138, 106, 204),
			Color3.fromRGB(224, 228, 236),
			1.5
		)
		createShockwaveRing(startPos, Color3.fromRGB(138, 106, 204), 16)

		emitClientEffect(player, {
			type = "ACTIVE_EFFECT",
			id = "SUSANOO_BRIDGE",
			label = "Puente Susanoo",
			duration = safeDuration,
			color = { 138, 106, 204 },
		})

		task.delay(math.max(1, safeDuration - 1.2), function()
			if bridge.Parent then
				TweenService:Create(
					bridge,
					TweenInfo.new(1.1, Enum.EasingStyle.Quad, Enum.EasingDirection.In),
					{ Transparency = 0.95 }
				):Play()
			end
		end)

		Debris:AddItem(bridge, safeDuration)
	end)
end

-- 4C. GOKU + NUBE VOLADORA (SKIP_STAGE -> Siguiente Checkpoint)
function EffectsManager.flyOnNimbusToCFrame(player: Player, destinationCF: CFrame): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	-- FASE 1: Goku aparece junto al jugador sobre la Nube Voladora llamando a otra nube
	local gokuCF = computeSideCFrame(hrp, 6.5, 5.2, 3.0)
	local goku = AnimeRigs.spawn("GOKU", gokuCF, Workspace, 0.95)
	local gokuCloud = AnimeRigs.buildNimbusCloud(gokuCF.Position - Vector3.new(0, 3.0, 0), Workspace)
	animateRigEntrance(goku, gokuCF, 1.9)
	Debris:AddItem(gokuCloud, 1.9)

	AnimeRigs.tweenPose(goku, {
		RightShoulder = CFrame.Angles(math.rad(152), 0, math.rad(18)),
		RightElbow = CFrame.Angles(math.rad(15), 0, 0),
	}, 0.32)
	playCharacter3DSound(goku.root, CHARACTER_SFX.BOOST_ASCEND_WIND, { duration = 1.6 })

	-- FASE 2: La Nube Voladora aparece bajo el jugador y lo transporta en arco suave
	task.delay(0.36, function()
		local _, _, currentHrp = getCharacterParts(player)
		if not currentHrp then
			return
		end

		local startPos = currentHrp.Position
		local destPos = destinationCF.Position + Vector3.new(0, 2.5, 0)
		local playerCloud, cloudCore = AnimeRigs.buildNimbusCloud(startPos - Vector3.new(0, 3.2, 0), Workspace)

		currentHrp.Anchored = true
		local flightTime = 1.25
		local arcHeight = math.min(24, math.max(10, (destPos - startPos).Magnitude * 0.16))
		local t0 = os.clock()

		local conn: RBXScriptConnection
		conn = RunService.Heartbeat:Connect(function()
			local alpha = math.clamp((os.clock() - t0) / flightTime, 0, 1)
			-- Curva suave easeInOutSine + arco parabólico ascendente
			local smooth = -(math.cos(math.pi * alpha) - 1) * 0.5
			local arcY = math.sin(math.pi * alpha) * arcHeight
			local pos = startPos:Lerp(destPos, smooth) + Vector3.new(0, arcY, 0)

			if currentHrp.Parent then
				local flatTarget = Vector3.new(destPos.X, pos.Y, destPos.Z)
				if (flatTarget - pos).Magnitude > 0.25 then
					currentHrp.CFrame = CFrame.lookAt(pos, flatTarget)
				else
					currentHrp.CFrame = CFrame.new(pos)
				end
			end
			if cloudCore.Parent then
				cloudCore.CFrame = CFrame.new(pos - Vector3.new(0, 3.2, 0))
			end

			if alpha >= 1 then
				conn:Disconnect()
				if currentHrp.Parent then
					currentHrp.Anchored = false
					currentHrp.AssemblyLinearVelocity = Vector3.zero
				end
				createBurstParticles(destPos, Color3.fromRGB(242, 202, 82), Color3.fromRGB(248, 250, 252), 30, 1.0)
				playCharacter3DSound(destPos, CHARACTER_SFX.HEAL_SPARKLE)
				Debris:AddItem(playerCloud, 0.4)
			end
		end)
	end)
end

-- 4D. KRILLIN — Semilla del Ermitaño (HEAL_AND_CHECKPOINT)
function EffectsManager.applySenzuHeal(player: Player): CFrame?
	local _, humanoid, hrp = getCharacterParts(player)
	if not humanoid or not hrp then
		return nil
	end

	local savedCF = hrp.CFrame + Vector3.new(0, 2.5, 0)

	-- FASE 1: Krillin aparece y lanza una Semilla del Ermitaño brillante al jugador
	local krillinCF = computeSideCFrame(hrp, 8.5, -4.5, 1.6)
	local krillin = AnimeRigs.spawn("KRILLIN", krillinCF, Workspace, 0.92)
	animateRigEntrance(krillin, krillinCF, 1.8)

	AnimeRigs.tweenPose(krillin, {
		RightShoulder = CFrame.Angles(math.rad(135), 0, math.rad(12)),
		LeftShoulder = CFrame.Angles(math.rad(-12), 0, math.rad(-14)),
	}, 0.28)

	local bean = Instance.new("Part")
	bean.Name = "SenzuBean"
	bean.Shape = Enum.PartType.Ball
	bean.Size = Vector3.new(1.1, 0.85, 1.1)
	bean.CFrame = krillinCF * CFrame.new(0.9, 1.2, -1.2)
	bean.Color = Color3.fromRGB(94, 172, 128)
	bean.Material = Enum.Material.Neon
	bean.Anchored = true
	bean.CanCollide = false
	bean.Parent = Workspace
	Debris:AddItem(bean, 0.6)

	playCharacter3DSound(krillin.root, CHARACTER_SFX.BOOST_ASCEND_WIND, {
		volume = 0.55,
		playbackSpeed = 1.25,
		duration = 0.6,
	})

	TweenService:Create(
		bean,
		TweenInfo.new(0.38, Enum.EasingStyle.Quad, Enum.EasingDirection.In),
		{ CFrame = CFrame.new(hrp.Position + Vector3.new(0, 1.0, 0)) }
	):Play()

	-- FASE 2: Al recibir la semilla, curación 100%, aura esmeralda y salto celebratorio
	task.delay(0.38, function()
		if bean.Parent then
			bean:Destroy()
		end
		local _, currentHum, currentHrp = getCharacterParts(player)
		if not currentHum or not currentHrp then
			return
		end
		currentHum.Health = currentHum.MaxHealth
		currentHrp.AssemblyLinearVelocity = Vector3.new(
			currentHrp.AssemblyLinearVelocity.X,
			math.max(currentHrp.AssemblyLinearVelocity.Y, 24),
			currentHrp.AssemblyLinearVelocity.Z
		)
		createShockwaveRing(currentHrp.Position, Color3.fromRGB(94, 172, 128), 20)
		createBurstParticles(
			currentHrp.Position,
			Color3.fromRGB(94, 172, 128),
			Color3.fromRGB(204, 240, 218),
			34,
			1.1
		)
		attachTemporaryBodyAura(
			currentHrp,
			"SenzuHealAura",
			Color3.fromRGB(94, 172, 128),
			Color3.fromRGB(241, 245, 249),
			2.0
		)
		playCharacter3DSound(currentHrp, CHARACTER_SFX.HEAL_HARMONIC)
		playCharacter3DSound(currentHrp, CHARACTER_SFX.HEAL_SPARKLE)
		emitClientEffect(player, { type = "SCREEN_FLASH", color = { 94, 172, 128 }, duration = 0.4 })
	end)

	return savedCF
end

-- 4E. NARUTO + ESFERA KURAMA SALVAVIDAS (SPAWN_PET_HELPER)
local function buildKuramaFoxOrb(position: Vector3): (Model, BasePart)
	local model = Instance.new("Model")
	model.Name = "KuramaFoxOrb"

	local core = Instance.new("Part")
	core.Name = "OrbCore"
	core.Shape = Enum.PartType.Ball
	core.Size = Vector3.new(2.1, 2.1, 2.1)
	core.Color = Color3.fromRGB(232, 126, 48)
	core.Material = Enum.Material.Neon
	core.Anchored = true
	core.CanCollide = false
	core.CFrame = CFrame.new(position)
	core.Parent = model

	-- Orejitas estilizadas de zorro Kurama soldadas al orbe
	for _, xSide in ipairs({ -0.65, 0.65 }) do
		local ear = Instance.new("Part")
		ear.Name = "FoxEar"
		ear.Size = Vector3.new(0.45, 0.95, 0.45)
		ear.Color = Color3.fromRGB(238, 152, 62)
		ear.Material = Enum.Material.Neon
		ear.Anchored = false
		ear.CanCollide = false
		ear.Massless = true
		ear.CFrame = core.CFrame * CFrame.new(xSide, 1.05, 0) * CFrame.Angles(0, 0, math.rad(-xSide * 24))
		ear.Parent = model

		local w = Instance.new("WeldConstraint")
		w.Part0 = core
		w.Part1 = ear
		w.Parent = ear
	end

	local light = Instance.new("PointLight")
	light.Color = Color3.fromRGB(232, 126, 48)
	light.Brightness = 2.6
	light.Range = 16
	light.Parent = core

	local particles = Instance.new("ParticleEmitter")
	particles.Color = ColorSequence.new(Color3.fromRGB(232, 126, 48), Color3.fromRGB(242, 202, 82))
	particles.Rate = 26
	particles.Lifetime = NumberRange.new(0.35, 0.7)
	particles.Speed = NumberRange.new(1, 4)
	particles.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.75), NumberSequenceKeypoint.new(1, 0) })
	particles.LightEmission = 0.85
	particles.Parent = core

	model.PrimaryPart = core
	model.Parent = Workspace
	return model, core
end

function EffectsManager.grantKuramaHelper(
	player: Player,
	getSafeY: () -> number,
	getFallbackCFrame: () -> CFrame
): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	local prev = petByPlayer[player]
	if prev then
		prev.active = false
		prev.conn:Disconnect()
		if prev.model.Parent then
			prev.model:Destroy()
		end
	end

	-- FASE 1: Naruto realiza sello de manos invocando el orbe salvavidas de Kurama
	local narutoCF = computeSideCFrame(hrp, 7.8, 4.8, 1.8)
	local naruto = AnimeRigs.spawn("NARUTO", narutoCF, Workspace, 1.0)
	animateRigEntrance(naruto, narutoCF, 1.9)

	AnimeRigs.tweenPose(naruto, {
		LeftShoulder = CFrame.Angles(math.rad(68), math.rad(34), math.rad(20)),
		RightShoulder = CFrame.Angles(math.rad(68), math.rad(-34), math.rad(-20)),
		LeftElbow = CFrame.Angles(math.rad(48), 0, 0),
		RightElbow = CFrame.Angles(math.rad(48), 0, 0),
	}, 0.35)
	playCharacter3DSound(naruto.root, CHARACTER_SFX.NARUTO_SUMMON_POOF)

	-- FASE 2: El orbe Kurama pasa a orbitar al jugador y lo rescata si cae al vacío
	task.delay(0.4, function()
		local _, _, currentHrp = getCharacterParts(player)
		if not currentHrp then
			return
		end

		local petModel, petCore = buildKuramaFoxOrb(narutoCF.Position + Vector3.new(0, 1.5, -1.8))
		attachTemporaryBodyAura(
			currentHrp,
			"KuramaBindAura",
			Color3.fromRGB(232, 126, 48),
			Color3.fromRGB(242, 202, 82),
			1.4
		)

		local angle = 0
		local state: PetState
		local conn = RunService.Heartbeat:Connect(function(dt: number)
			if not state or not state.active or not petCore.Parent then
				return
			end
			local _, _, loopHrp = getCharacterParts(player)
			if not loopHrp then
				return
			end

			angle += dt * 2.6
			local orbitOffset = Vector3.new(
				math.cos(angle) * 3.4,
				2.6 + math.sin(angle * 2) * 0.45,
				math.sin(angle) * 3.4
			)
			local targetPos = loopHrp.Position + orbitOffset
			petCore.CFrame = petCore.CFrame:Lerp(CFrame.new(targetPos) * CFrame.Angles(0, -angle, 0), math.min(1, dt * 10))

			local safeY = state.getSafeY()
			if loopHrp.Position.Y < safeY - 22 then
				state.active = false
				state.conn:Disconnect()
				petByPlayer[player] = nil

				local rescueCF = state.getFallbackCFrame()
				createBurstParticles(
					loopHrp.Position,
					Color3.fromRGB(232, 126, 48),
					Color3.fromRGB(242, 202, 82),
					45,
					1.3
				)
				loopHrp.CFrame = rescueCF + Vector3.new(0, 6, 0)
				loopHrp.AssemblyLinearVelocity = Vector3.new(0, 48, 0)
				createShockwaveRing(rescueCF.Position, Color3.fromRGB(232, 126, 48), 22)
				playCharacter3DSound(rescueCF.Position, CHARACTER_SFX.BOOST_ASCEND_WIND)
				playCharacter3DSound(rescueCF.Position, CHARACTER_SFX.HEAL_SPARKLE)

				emitClientEffect(player, {
					type = "SHIELD_BLOCKED",
					message = "¡Kurama te rescató del vacío!",
					remainingCharges = 0,
				})

				if petModel.Parent then
					petModel:Destroy()
				end
			end
		end)

		state = {
			model = petModel,
			core = petCore,
			conn = conn,
			active = true,
			getSafeY = getSafeY,
			getFallbackCFrame = getFallbackCFrame,
		}
		petByPlayer[player] = state

		emitClientEffect(player, {
			type = "ACTIVE_EFFECT",
			id = "KURAMA_HELPER",
			label = "Kurama Salvavidas (1 uso)",
			duration = 120,
			color = { 232, 126, 48 },
		})
	end)
end

function EffectsManager.cleanupPlayer(player: Player): ()
	EffectsManager.clearShield(player)
	speedTokenByPlayer[player] = nil
	gravityTokenByPlayer[player] = nil
	scaleTokenByPlayer[player] = nil
	iceFloorTokenByPlayer[player] = nil

	local pet = petByPlayer[player]
	if pet then
		pet.active = false
		pet.conn:Disconnect()
		if pet.model.Parent then
			pet.model:Destroy()
		end
		petByPlayer[player] = nil
	end
end

return EffectsManager
