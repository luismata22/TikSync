--!strict
--[[
	EffectsManager.luau — Sistema de Combate, Física Individual y Efectos Anime por Código
	=======================================================================================
	100% procedural (Parts, Neon, ParticleEmitter, PointLight, Beam, BillboardGui, VectorForce):
	  - Goku flotando con Kamehameha (rayo azul gigante + knockback + CameraShake)
	  - Naruto con Rasengan y clones de sombra + humo
	  - Meteoritos incandescentes estilo Madara
	  - Cúpula protectora estilo Gojo (bloquea sabotajes y lava)
	  - Auras Super Saiyajin / Chakra (velocidad y salto)
	  - Gravedad individual con VectorForce (no afecta a otros streamers)
	  - Escalado temporal de personaje (Gigante o Miniatura)
	  - Jutsu de Hielo (suelo resbaloso temporal)
	  - Puente de energía Susanoo
	  - Nube Voladora (teletransporte suave al siguiente checkpoint)
	  - Semilla del Ermitaño (curación 100% + guardado de posición)
	  - Esfera de Chakra Kurama (mascota seguidora salvavidas de 1 uso)
]]

local Debris = game:GetService("Debris")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")
local Workspace = game:GetService("Workspace")

local GameRemotes = require(ReplicatedStorage:WaitForChild("TikSyncShared"):WaitForChild("GameRemotes") :: ModuleScript)

local DEFAULT_WALK_SPEED = 16
local DEFAULT_JUMP_POWER = 50

type ShieldState = {
	charges: number,
	expiresAt: number,
	dome: Part?,
	token: number,
}

type PetState = {
	orb: Part,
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

-- Utilidades internas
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

local function createBillboardTag(parent: BasePart, text: string, accentColor: Color3, offsetY: number): ()
	local gui = Instance.new("BillboardGui")
	gui.Size = UDim2.fromOffset(220, 44)
	gui.StudsOffset = Vector3.new(0, offsetY, 0)
	gui.AlwaysOnTop = true
	gui.MaxDistance = 140
	gui.Adornee = parent
	gui.Parent = parent

	local bg = Instance.new("Frame")
	bg.Size = UDim2.fromScale(1, 1)
	bg.BackgroundColor3 = Color3.fromRGB(12, 12, 22)
	bg.BackgroundTransparency = 0.2
	bg.BorderSizePixel = 0
	bg.Parent = gui

	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 8)
	corner.Parent = bg

	local stroke = Instance.new("UIStroke")
	stroke.Color = accentColor
	stroke.Thickness = 2
	stroke.Parent = bg

	local label = Instance.new("TextLabel")
	label.Size = UDim2.new(1, -10, 1, -6)
	label.Position = UDim2.fromOffset(5, 3)
	label.BackgroundTransparency = 1
	label.Text = text
	label.TextColor3 = Color3.fromRGB(255, 255, 255)
	label.Font = Enum.Font.GothamBlack
	label.TextScaled = true
	label.Parent = bg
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
		NumberSequenceKeypoint.new(0, 1.4),
		NumberSequenceKeypoint.new(1, 0),
	})
	emitter.Lifetime = NumberRange.new(0.4, 0.9)
	emitter.Speed = NumberRange.new(14, 34)
	emitter.SpreadAngle = Vector2.new(360, 360)
	emitter.Rate = 0
	emitter.LightEmission = 0.9
	emitter.Parent = anchor

	local light = Instance.new("PointLight")
	light.Color = colorA
	light.Brightness = 4
	light.Range = 28
	light.Parent = anchor

	emitter:Emit(count)
	Debris:AddItem(anchor, lifetime)
end

local function createShockwaveRing(position: Vector3, color: Color3, maxScale: number): ()
	local ring = Instance.new("Part")
	ring.Name = "TikSyncShockwave"
	ring.Shape = Enum.PartType.Cylinder
	ring.Size = Vector3.new(0.6, 2, 2)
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
			Size = Vector3.new(0.4, maxScale, maxScale),
			Transparency = 1,
		}
	):Play()

	Debris:AddItem(ring, 0.65)
end

--[[
	Construye una silueta estilizada anime flotante (100% Parts + Neon + Aura)
	para Goku o Naruto sin depender de modelos externos privados.
]]
local function buildAnimeFigure(
	style: "GOKU" | "NARUTO",
	originCFrame: CFrame,
	tagText: string
): (Model, BasePart)
	local model = Instance.new("Model")
	model.Name = "TikSyncAnime_" .. style

	local accentColor = if style == "GOKU"
		then Color3.fromRGB(250, 204, 21)
		else Color3.fromRGB(251, 146, 60)
	local secondaryColor = if style == "GOKU"
		then Color3.fromRGB(37, 99, 235)
		else Color3.fromRGB(24, 24, 32)

	local torso = Instance.new("Part")
	torso.Name = "Torso"
	torso.Size = Vector3.new(2.4, 3.0, 1.3)
	torso.CFrame = originCFrame
	torso.Color = if style == "GOKU" then Color3.fromRGB(249, 115, 22) else Color3.fromRGB(251, 146, 60)
	torso.Material = Enum.Material.SmoothPlastic
	torso.Anchored = true
	torso.CanCollide = false
	torso.Parent = model

	local sash = Instance.new("Part")
	sash.Name = "Sash"
	sash.Size = Vector3.new(2.5, 0.7, 1.45)
	sash.CFrame = originCFrame * CFrame.new(0, -1.0, 0)
	sash.Color = secondaryColor
	sash.Material = Enum.Material.Neon
	sash.Anchored = true
	sash.CanCollide = false
	sash.Parent = model

	local head = Instance.new("Part")
	head.Name = "Head"
	head.Shape = Enum.PartType.Ball
	head.Size = Vector3.new(1.7, 1.7, 1.7)
	head.CFrame = originCFrame * CFrame.new(0, 2.35, 0)
	head.Color = Color3.fromRGB(255, 220, 185)
	head.Material = Enum.Material.SmoothPlastic
	head.Anchored = true
	head.CanCollide = false
	head.Parent = model

	-- Cabello puntiagudo brillante estilo anime
	for i = -2, 2 do
		local spike = Instance.new("Part")
		spike.Name = "HairSpike_" .. tostring(i)
		spike.Size = Vector3.new(0.75, 1.4, 0.75)
		spike.CFrame = head.CFrame
			* CFrame.new(i * 0.38, 0.95 + (if i == 0 then 0.25 else 0), 0.1)
			* CFrame.Angles(math.rad(-15), 0, math.rad(-i * 18))
		spike.Color = Color3.fromRGB(250, 204, 21)
		spike.Material = Enum.Material.Neon
		spike.Anchored = true
		spike.CanCollide = false
		spike.Parent = model
	end

	-- Brazos apuntando hacia el objetivo (-Z local)
	for _, side in ipairs({ -1.35, 1.35 }) do
		local arm = Instance.new("Part")
		arm.Name = "Arm"
		arm.Size = Vector3.new(0.85, 0.85, 2.3)
		arm.CFrame = originCFrame * CFrame.new(side * 0.75, 0.4, -1.35)
		arm.Color = if style == "GOKU" then Color3.fromRGB(255, 220, 185) else Color3.fromRGB(251, 146, 60)
		arm.Material = Enum.Material.SmoothPlastic
		arm.Anchored = true
		arm.CanCollide = false
		arm.Parent = model
	end

	-- Aura de energía
	local aura = Instance.new("ParticleEmitter")
	aura.Color = ColorSequence.new(accentColor, Color3.fromRGB(255, 255, 255))
	aura.Size = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 1.6),
		NumberSequenceKeypoint.new(1, 0.1),
	})
	aura.Rate = 45
	aura.Lifetime = NumberRange.new(0.4, 0.8)
	aura.Speed = NumberRange.new(4, 10)
	aura.SpreadAngle = Vector2.new(40, 40)
	aura.LightEmission = 1
	aura.Parent = torso

	local light = Instance.new("PointLight")
	light.Color = accentColor
	light.Brightness = 3.5
	light.Range = 26
	light.Parent = torso

	createBillboardTag(head, tagText, accentColor, 2.8)

	model.PrimaryPart = torso
	model.Parent = Workspace
	return model, torso
end

-- ============================================================================
-- 1. Sistema de Escudo Protector (Cúpula de Gojo)
-- ============================================================================

function EffectsManager.grantGojoShield(player: Player, duration: number, charges: number): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	-- Limpiar cúpula anterior si existía
	local previous = shieldByPlayer[player]
	if previous and previous.dome and previous.dome.Parent then
		previous.dome:Destroy()
	end

	local token = (previous and previous.token or 0) + 1
	local safeDuration = math.clamp(duration, 3, 60)
	local safeCharges = math.clamp(math.floor(charges), 1, 10)

	local dome = Instance.new("Part")
	dome.Name = "GojoInfinityDome"
	dome.Shape = Enum.PartType.Ball
	dome.Size = Vector3.new(9.5, 9.5, 9.5)
	dome.Color = Color3.fromRGB(56, 189, 248)
	dome.Material = Enum.Material.ForceField
	dome.Transparency = 0.2
	dome.CanCollide = false
	dome.Massless = true
	dome.CFrame = hrp.CFrame
	dome.Parent = hrp

	local weld = Instance.new("WeldConstraint")
	weld.Part0 = hrp
	weld.Part1 = dome
	weld.Parent = dome

	local light = Instance.new("PointLight")
	light.Color = Color3.fromRGB(56, 189, 248)
	light.Brightness = 2.5
	light.Range = 18
	light.Parent = dome

	local particles = Instance.new("ParticleEmitter")
	particles.Color = ColorSequence.new(Color3.fromRGB(56, 189, 248), Color3.fromRGB(168, 85, 247))
	particles.Rate = 20
	particles.Lifetime = NumberRange.new(0.6, 1.1)
	particles.Speed = NumberRange.new(1, 3)
	particles.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.5), NumberSequenceKeypoint.new(1, 0) })
	particles.LightEmission = 1
	particles.Parent = dome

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
		label = string.format("Escudo Gojo (%d)", safeCharges),
		duration = safeDuration,
		color = { 56, 189, 248 },
	})

	task.delay(safeDuration, function()
		local current = shieldByPlayer[player]
		if current and current.token == token then
			EffectsManager.clearShield(player)
		end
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

--[[
	Comprueba si el jugador objetivo tiene el Escudo de Gojo activo.
	Si es así, consume 1 carga, muestra el bloqueo visual y devuelve `true` (sabotaje bloqueado).
]]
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
		createShockwaveRing(hrp.Position, Color3.fromRGB(56, 189, 248), 18)
		createBurstParticles(
			hrp.Position,
			Color3.fromRGB(56, 189, 248),
			Color3.fromRGB(168, 85, 247),
			28,
			1.2
		)
	end

	emitClientEffect(player, {
		type = "SHIELD_BLOCKED",
		message = "Escudo de Gojo bloqueó: " .. blockedActionLabel,
		remainingCharges = state.charges,
	})

	if state.charges <= 0 then
		EffectsManager.clearShield(player)
	else
		local remainingTime = math.max(1, state.expiresAt - os.clock())
		emitClientEffect(player, {
			type = "ACTIVE_EFFECT",
			id = "GOJO_SHIELD",
			label = string.format("Escudo Gojo (%d)", state.charges),
			duration = remainingTime,
			color = { 56, 189, 248 },
		})
	end

	return true
end

-- ============================================================================
-- 2. Sabotajes Visuales Anime
-- ============================================================================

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

	local count = math.clamp(math.floor(amount), 1, 10)
	local fuse = math.clamp(fuseSeconds, 0.8, 5.0)
	local knockForce = math.clamp(power, 25, 130)

	for i = 1, count do
		local angle = (math.pi * 2 / count) * i
		local spawnPos = hrp.Position + Vector3.new(math.cos(angle) * 5.5, 4.5, math.sin(angle) * 5.5)

		local tnt = Instance.new("Part")
		tnt.Name = "TikSyncExplosiveSeal"
		tnt.Size = Vector3.new(2.2, 2.2, 2.2)
		tnt.CFrame = CFrame.new(spawnPos)
		tnt.Color = Color3.fromRGB(239, 68, 68)
		tnt.Material = Enum.Material.Neon
		tnt.CanCollide = true
		tnt.Anchored = false
		tnt.Parent = Workspace

		createBillboardTag(tnt, "SELLO EXPLOSIVO", Color3.fromRGB(239, 68, 68), 2.2)

		local light = Instance.new("PointLight")
		light.Color = Color3.fromRGB(251, 146, 60)
		light.Brightness = 3
		light.Range = 14
		light.Parent = tnt

		task.delay(fuse, function()
			if not tnt.Parent then
				return
			end
			local blastPos = tnt.Position
			tnt:Destroy()

			createShockwaveRing(blastPos, Color3.fromRGB(251, 146, 60), 22)
			createBurstParticles(
				blastPos,
				Color3.fromRGB(239, 68, 68),
				Color3.fromRGB(250, 204, 21),
				35,
				1.3
			)

			-- Empuje dirigido únicamente al jugador objetivo
			local _, _, targetHrp = getCharacterParts(player)
			if targetHrp then
				local delta = targetHrp.Position - blastPos
				if delta.Magnitude <= 26 then
					local dir = if delta.Magnitude > 0.1 then delta.Unit else Vector3.new(0, 1, 1)
					targetHrp.AssemblyLinearVelocity = Vector3.new(
						dir.X * knockForce,
						math.max(38, knockForce * 0.65),
						dir.Z * knockForce
					)
					emitClientEffect(player, { type = "CAMERA_SHAKE", intensity = 1.1, duration = 0.45 })
				end
			end
		end)
	end
end

function EffectsManager.spawnMadaraMeteorShower(
	player: Player,
	duration: number,
	meteorCount: number
): ()
	local safeDuration = math.clamp(duration, 2, 16)
	local count = math.clamp(math.floor(meteorCount), 2, 18)
	local interval = safeDuration / count

	emitClientEffect(player, {
		type = "ACTIVE_EFFECT",
		id = "METEOR_SHOWER",
		label = "Meteoros de Madara",
		duration = safeDuration,
		color = { 249, 115, 22 },
	})

	task.spawn(function()
		for i = 1, count do
			local _, _, hrp = getCharacterParts(player)
			if not hrp then
				break
			end

			local targetPos = hrp.Position
				+ Vector3.new(math.random(-14, 14), 0, math.random(-14, 14))
			local startPos = targetPos + Vector3.new(math.random(-10, 10), 58, math.random(-10, 10))

			local meteor = Instance.new("Part")
			meteor.Name = "MadaraMeteor_" .. tostring(i)
			meteor.Shape = Enum.PartType.Ball
			meteor.Size = Vector3.new(8.5, 8.5, 8.5)
			meteor.CFrame = CFrame.new(startPos)
			meteor.Color = Color3.fromRGB(68, 32, 28)
			meteor.Material = Enum.Material.CrackedLava
			meteor.Anchored = true
			meteor.CanCollide = false
			meteor.Parent = Workspace

			local fire = Instance.new("ParticleEmitter")
			fire.Color = ColorSequence.new(Color3.fromRGB(251, 146, 60), Color3.fromRGB(220, 38, 38))
			fire.Rate = 60
			fire.Lifetime = NumberRange.new(0.4, 0.8)
			fire.Speed = NumberRange.new(4, 12)
			fire.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 3.2), NumberSequenceKeypoint.new(1, 0) })
			fire.LightEmission = 1
			fire.Parent = meteor

			local light = Instance.new("PointLight")
			light.Color = Color3.fromRGB(251, 146, 60)
			light.Brightness = 5
			light.Range = 36
			light.Parent = meteor

			local fallTime = 0.72
			local fallTween = TweenService:Create(
				meteor,
				TweenInfo.new(fallTime, Enum.EasingStyle.Quad, Enum.EasingDirection.In),
				{ CFrame = CFrame.new(targetPos) * CFrame.Angles(3, 2, 1) }
			)
			fallTween:Play()

			task.delay(fallTime, function()
				if meteor.Parent then
					meteor:Destroy()
				end
				createShockwaveRing(targetPos, Color3.fromRGB(249, 115, 22), 28)
				createBurstParticles(
					targetPos,
					Color3.fromRGB(251, 146, 60),
					Color3.fromRGB(239, 68, 68),
					40,
					1.4
				)
				emitClientEffect(player, { type = "CAMERA_SHAKE", intensity = 1.4, duration = 0.4 })

				local _, _, currentHrp = getCharacterParts(player)
				if currentHrp then
					local delta = currentHrp.Position - targetPos
					if delta.Magnitude <= 16 then
						local pushDir = if delta.Magnitude > 0.1 then delta.Unit else Vector3.new(0, 1, 1)
						currentHrp.AssemblyLinearVelocity = Vector3.new(
							pushDir.X * 72,
							52,
							pushDir.Z * 72
						)
					end
				end
			end)

			task.wait(interval)
		end
	end)
end

function EffectsManager.spawnGokuKamehameha(
	player: Player,
	force: number,
	onHitCallback: (() -> ())?
): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	-- Goku aparece flotando frente al jugador mirándolo directamente
	local spawnPos = hrp.Position + hrp.CFrame.LookVector * 18 + Vector3.new(0, 5, 0)
	local originCF = CFrame.lookAt(spawnPos, hrp.Position)
	local model, torso = buildAnimeFigure("GOKU", originCF, "GOKU • KAMEHAMEHA")

	-- Esfera de carga entre las manos
	local chargeBall = Instance.new("Part")
	chargeBall.Name = "KameCharge"
	chargeBall.Shape = Enum.PartType.Ball
	chargeBall.Size = Vector3.new(1.5, 1.5, 1.5)
	chargeBall.CFrame = torso.CFrame * CFrame.new(0, 0.3, -2.5)
	chargeBall.Color = Color3.fromRGB(34, 211, 238)
	chargeBall.Material = Enum.Material.Neon
	chargeBall.Anchored = true
	chargeBall.CanCollide = false
	chargeBall.Parent = model

	TweenService:Create(
		chargeBall,
		TweenInfo.new(0.65, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
		{ Size = Vector3.new(4.8, 4.8, 4.8) }
	):Play()

	task.delay(0.7, function()
		local _, _, currentHrp = getCharacterParts(player)
		if not currentHrp or not model.Parent then
			if model.Parent then
				model:Destroy()
			end
			return
		end

		local startPt = chargeBall.Position
		local endPt = currentHrp.Position
		local diff = endPt - startPt
		local dist = math.max(diff.Magnitude, 8)
		local midPt = startPt + diff * 0.5

		-- Rayo Kamehameha gigante (Cilindro Neon + Beam)
		local beamPart = Instance.new("Part")
		beamPart.Name = "KamehamehaBeam"
		beamPart.Shape = Enum.PartType.Cylinder
		beamPart.Size = Vector3.new(dist + 8, 5.2, 5.2)
		beamPart.CFrame = CFrame.lookAt(midPt, endPt) * CFrame.Angles(0, math.rad(90), 0)
		beamPart.Color = Color3.fromRGB(56, 189, 248)
		beamPart.Material = Enum.Material.Neon
		beamPart.Anchored = true
		beamPart.CanCollide = false
		beamPart.Parent = model

		local coreBeam = Instance.new("Part")
		coreBeam.Name = "KamehamehaCore"
		coreBeam.Shape = Enum.PartType.Cylinder
		coreBeam.Size = Vector3.new(dist + 8, 2.4, 2.4)
		coreBeam.CFrame = beamPart.CFrame
		coreBeam.Color = Color3.fromRGB(255, 255, 255)
		coreBeam.Material = Enum.Material.Neon
		coreBeam.Anchored = true
		coreBeam.CanCollide = false
		coreBeam.Parent = model

		createShockwaveRing(endPt, Color3.fromRGB(34, 211, 238), 26)
		createBurstParticles(
			endPt,
			Color3.fromRGB(34, 211, 238),
			Color3.fromRGB(255, 255, 255),
			45,
			1.4
		)

		-- Knockback masivo al jugador objetivo
		local pushDir = if diff.Magnitude > 0.1 then diff.Unit else Vector3.new(0, 0, 1)
		local safeForce = math.clamp(force, 55, 160)
		currentHrp.AssemblyLinearVelocity = Vector3.new(
			pushDir.X * safeForce,
			math.max(42, safeForce * 0.5),
			pushDir.Z * safeForce
		)

		emitClientEffect(player, { type = "CAMERA_SHAKE", intensity = 1.8, duration = 0.7 })
		emitClientEffect(player, { type = "SCREEN_FLASH", color = { 34, 211, 238 }, duration = 0.45 })

		if onHitCallback then
			task.delay(0.35, onHitCallback)
		end

		TweenService:Create(
			beamPart,
			TweenInfo.new(0.65, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
			{ Transparency = 1, Size = Vector3.new(dist + 8, 0.4, 0.4) }
		):Play()
		TweenService:Create(
			coreBeam,
			TweenInfo.new(0.55, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
			{ Transparency = 1 }
		):Play()

		Debris:AddItem(model, 1.1)
	end)
end

function EffectsManager.spawnNarutoRasengan(
	player: Player,
	force: number,
	onHitCallback: (() -> ())?
): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	-- Naruto principal + 2 clones de sombra con explosión de humo
	local basePos = hrp.Position + hrp.CFrame.LookVector * 14 + Vector3.new(0, 2, 0)
	local originCF = CFrame.lookAt(basePos, hrp.Position)
	createBurstParticles(basePos, Color3.fromRGB(240, 240, 248), Color3.fromRGB(180, 180, 195), 25, 1.0)

	local naruto, torso = buildAnimeFigure("NARUTO", originCF, "NARUTO • RASENGAN")

	-- Clones de sombra a los lados
	for _, sideOffset in ipairs({ -5.5, 5.5 }) do
		local clonePos = (originCF * CFrame.new(sideOffset, 0, 2)).Position
		createBurstParticles(clonePos, Color3.fromRGB(240, 240, 248), Color3.fromRGB(180, 180, 195), 18, 0.9)
		local cloneModel = buildAnimeFigure(
			"NARUTO",
			CFrame.lookAt(clonePos, hrp.Position),
			"CLON DE SOMBRA"
		)
		Debris:AddItem(cloneModel, 1.35)
	end

	-- Esfera Rasengan azul girando
	local rasengan = Instance.new("Part")
	rasengan.Name = "RasenganOrb"
	rasengan.Shape = Enum.PartType.Ball
	rasengan.Size = Vector3.new(3.2, 3.2, 3.2)
	rasengan.CFrame = torso.CFrame * CFrame.new(0.8, 0.4, -2.2)
	rasengan.Color = Color3.fromRGB(96, 165, 250)
	rasengan.Material = Enum.Material.Neon
	rasengan.Anchored = true
	rasengan.CanCollide = false
	rasengan.Parent = naruto

	task.delay(0.5, function()
		local _, _, currentHrp = getCharacterParts(player)
		if not currentHrp or not naruto.Parent then
			if naruto.Parent then
				naruto:Destroy()
			end
			return
		end

		local impactPos = currentHrp.Position
		TweenService:Create(
			rasengan,
			TweenInfo.new(0.22, Enum.EasingStyle.Quad, Enum.EasingDirection.In),
			{ CFrame = CFrame.new(impactPos), Size = Vector3.new(7, 7, 7) }
		):Play()

		task.delay(0.24, function()
			local _, _, hitHrp = getCharacterParts(player)
			if hitHrp then
				local diff = hitHrp.Position - basePos
				local pushDir = if diff.Magnitude > 0.1 then diff.Unit else Vector3.new(0, 0, 1)
				local safeForce = math.clamp(force, 55, 150)
				hitHrp.AssemblyLinearVelocity = Vector3.new(
					pushDir.X * safeForce,
					math.max(40, safeForce * 0.55),
					pushDir.Z * safeForce
				)
			end
			createShockwaveRing(impactPos, Color3.fromRGB(96, 165, 250), 24)
			createBurstParticles(
				impactPos,
				Color3.fromRGB(96, 165, 250),
				Color3.fromRGB(251, 146, 60),
				40,
				1.3
			)
			emitClientEffect(player, { type = "CAMERA_SHAKE", intensity = 1.6, duration = 0.55 })
			emitClientEffect(player, { type = "SCREEN_BLUR", duration = 2.0 })

			if onHitCallback then
				task.delay(0.3, onHitCallback)
			end

			Debris:AddItem(naruto, 0.7)
		end)
	end)
end

-- ============================================================================
-- 3. Modificadores Individuales (Gravedad, Escala, Velocidad, Hielo)
-- ============================================================================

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

	-- Eliminar fuerza anterior si existe
	local oldForce = hrp:FindFirstChild("TikSyncGravityForce")
	if oldForce then
		oldForce:Destroy()
	end
	local oldAttach = hrp:FindFirstChild("TikSyncGravityAttachment")
	if oldAttach then
		oldAttach:Destroy()
	end

	local safeScale = math.clamp(gravityScale, 0.2, 2.6)
	local safeDuration = math.clamp(duration, 3, 45)

	-- Calcular masa total del personaje para aplicar VectorForce exacto individual
	local totalMass = 0
	for _, desc in ipairs(char:GetDescendants()) do
		if desc:IsA("BasePart") and not desc.Massless then
			totalMass += desc:GetMass()
		end
	end

	local attach = Instance.new("Attachment")
	attach.Name = "TikSyncGravityAttachment"
	attach.Parent = hrp

	local vectorForce = Instance.new("VectorForce")
	vectorForce.Name = "TikSyncGravityForce"
	vectorForce.Attachment0 = attach
	vectorForce.RelativeTo = Enum.ActuatorRelativeTo.World
	vectorForce.ApplyAtCenterOfMass = true
	-- F_extra = m * g * (1 - gravityScale). Si scale < 1 empuja hacia arriba (baja gravedad); si > 1 empuja abajo.
	local forceY = totalMass * Workspace.Gravity * (1 - safeScale)
	vectorForce.Force = Vector3.new(0, forceY, 0)
	vectorForce.Parent = hrp

	local isLow = safeScale < 1
	emitClientEffect(player, {
		type = "ACTIVE_EFFECT",
		id = "INDIVIDUAL_GRAVITY",
		label = if isLow then "Gravedad Lunar" else "Gravedad Pesada",
		duration = safeDuration,
		color = if isLow then { 168, 85, 247 } else { 244, 63, 94 },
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
end

function EffectsManager.applyCharacterScale(
	player: Player,
	scaleFactor: number,
	duration: number
): ()
	local char, humanoid = getCharacterParts(player)
	if not char or not humanoid then
		return
	end

	local token = (scaleTokenByPlayer[player] or 0) + 1
	scaleTokenByPlayer[player] = token

	local safeScale = math.clamp(scaleFactor, 0.45, 2.3)
	local safeDuration = math.clamp(duration, 3, 40)

	local scaleNames = { "BodyHeightScale", "BodyWidthScale", "BodyDepthScale", "HeadScale" }
	local modified = false
	for _, name in ipairs(scaleNames) do
		local val = humanoid:FindFirstChild(name)
		if val and val:IsA("NumberValue") then
			val.Value = safeScale
			modified = true
		end
	end

	-- Respaldo moderno para modelos R15/R6 mediante Model:ScaleTo
	if not modified then
		pcall(function()
			char:ScaleTo(safeScale)
		end)
	end

	local isGiant = safeScale > 1
	emitClientEffect(player, {
		type = "ACTIVE_EFFECT",
		id = "CHARACTER_SCALE",
		label = if isGiant then "Modo Gigante" else "Modo Miniatura",
		duration = safeDuration,
		color = { 236, 72, 153 },
	})

	task.delay(safeDuration, function()
		if scaleTokenByPlayer[player] ~= token then
			return
		end
		local currentChar, currentHum = getCharacterParts(player)
		if not currentChar or not currentHum then
			return
		end
		local restored = false
		for _, name in ipairs(scaleNames) do
			local val = currentHum:FindFirstChild(name)
			if val and val:IsA("NumberValue") then
				val.Value = 1
				restored = true
			end
		end
		if not restored then
			pcall(function()
				currentChar:ScaleTo(1)
			end)
		end
	end)
end

function EffectsManager.applySlipperyFloor(player: Player, duration: number): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	local token = (iceFloorTokenByPlayer[player] or 0) + 1
	iceFloorTokenByPlayer[player] = token
	local safeDuration = math.clamp(duration, 3, 35)

	-- Partículas de escarcha en los pies del jugador objetivo
	local frost = Instance.new("ParticleEmitter")
	frost.Name = "TikSyncIceAura"
	frost.Color = ColorSequence.new(Color3.fromRGB(186, 230, 253), Color3.fromRGB(56, 189, 248))
	frost.Rate = 30
	frost.Lifetime = NumberRange.new(0.4, 0.9)
	frost.Speed = NumberRange.new(2, 6)
	frost.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.8), NumberSequenceKeypoint.new(1, 0) })
	frost.Parent = hrp

	emitClientEffect(player, {
		type = "ACTIVE_EFFECT",
		id = "SLIPPERY_FLOOR",
		label = "Jutsu de Hielo",
		duration = safeDuration,
		color = { 125, 211, 252 },
	})
	emitClientEffect(player, { type = "SCREEN_FLASH", color = { 125, 211, 252 }, duration = 0.5 })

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

		local char, _, currentHrp = getCharacterParts(player)
		if not char or not currentHrp then
			return
		end

		rayParams.FilterDescendantsInstances = { char }
		local hit = Workspace:Raycast(currentHrp.Position, Vector3.new(0, -6, 0), rayParams)
		if hit and hit.Instance and hit.Instance:IsA("BasePart") then
			local ground = hit.Instance
			if touchedParts[ground] == nil and ground:GetAttribute("IsKillBrick") ~= true then
				touchedParts[ground] = ground.CustomPhysicalProperties
				ground.CustomPhysicalProperties = PhysicalProperties.new(0.7, 0.01, 0.1, 100, 1)
			end
			-- Ligero deslizamiento lateral al correr sobre hielo
			local vel = currentHrp.AssemblyLinearVelocity
			local horiz = Vector3.new(vel.X, 0, vel.Z)
			if horiz.Magnitude > 5 then
				currentHrp.AssemblyLinearVelocity = Vector3.new(
					vel.X * 1.035,
					vel.Y,
					vel.Z * 1.035
				)
			end
		end
	end)
end

-- ============================================================================
-- 4. Ayudas Visuales Anime
-- ============================================================================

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

	humanoid.UseJumpPower = true
	humanoid.WalkSpeed = safeSpeed
	humanoid.JumpPower = safeJump

	-- Limpiar aura previa si existe
	local oldAura = hrp:FindFirstChild("TikSyncSSJAura")
	if oldAura then
		oldAura:Destroy()
	end
	local oldLight = hrp:FindFirstChild("TikSyncSSJLight")
	if oldLight then
		oldLight:Destroy()
	end

	local aura = Instance.new("ParticleEmitter")
	aura.Name = "TikSyncSSJAura"
	aura.Color = ColorSequence.new(Color3.fromRGB(250, 204, 21), Color3.fromRGB(254, 240, 138))
	aura.Size = NumberSequence.new({
		NumberSequenceKeypoint.new(0, 1.8),
		NumberSequenceKeypoint.new(1, 0),
	})
	aura.Rate = 55
	aura.Lifetime = NumberRange.new(0.35, 0.7)
	aura.Speed = NumberRange.new(6, 14)
	aura.SpreadAngle = Vector2.new(35, 35)
	aura.LightEmission = 1
	aura.Parent = hrp

	local light = Instance.new("PointLight")
	light.Name = "TikSyncSSJLight"
	light.Color = Color3.fromRGB(250, 204, 21)
	light.Brightness = 3.2
	light.Range = 22
	light.Parent = hrp

	createShockwaveRing(hrp.Position, Color3.fromRGB(250, 204, 21), 18)

	emitClientEffect(player, {
		type = "ACTIVE_EFFECT",
		id = "SUPER_SPEED",
		label = "Aura Super Saiyajin",
		duration = safeDuration,
		color = { 250, 204, 21 },
	})

	task.delay(safeDuration, function()
		if speedTokenByPlayer[player] ~= token then
			return
		end
		local _, currentHum, currentHrp = getCharacterParts(player)
		if currentHum then
			currentHum.WalkSpeed = DEFAULT_WALK_SPEED
			currentHum.JumpPower = DEFAULT_JUMP_POWER
		end
		if currentHrp then
			local a = currentHrp:FindFirstChild("TikSyncSSJAura")
			if a then
				a:Destroy()
			end
			local l = currentHrp:FindFirstChild("TikSyncSSJLight")
			if l then
				l:Destroy()
			end
		end
	end)
end

function EffectsManager.spawnSusanooBridge(
	player: Player,
	length: number,
	duration: number
): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	local safeLength = math.clamp(length, 16, 65)
	local safeDuration = math.clamp(duration, 4, 40)

	local forward = Vector3.new(hrp.CFrame.LookVector.X, 0, hrp.CFrame.LookVector.Z)
	if forward.Magnitude < 0.1 then
		forward = Vector3.new(0, 0, -1)
	else
		forward = forward.Unit
	end

	local startPos = hrp.Position + Vector3.new(0, -3.4, 0) + forward * 3
	local centerPos = startPos + forward * (safeLength * 0.5)
	local bridgeCF = CFrame.lookAt(centerPos, centerPos + forward)

	local bridge = Instance.new("Part")
	bridge.Name = "SusanooBridge_" .. player.Name
	bridge.Size = Vector3.new(8.5, 1.2, 2)
	bridge.CFrame = CFrame.lookAt(startPos, startPos + forward)
	bridge.Color = Color3.fromRGB(168, 85, 247)
	bridge.Material = Enum.Material.Neon
	bridge.Transparency = 0.25
	bridge.Anchored = true
	bridge.CanCollide = true
	bridge.Parent = Workspace

	local light = Instance.new("PointLight")
	light.Color = Color3.fromRGB(168, 85, 247)
	light.Brightness = 3
	light.Range = 28
	light.Parent = bridge

	TweenService:Create(
		bridge,
		TweenInfo.new(0.45, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
		{
			Size = Vector3.new(8.5, 1.2, safeLength),
			CFrame = bridgeCF,
		}
	):Play()

	emitClientEffect(player, {
		type = "ACTIVE_EFFECT",
		id = "SUSANOO_BRIDGE",
		label = "Puente Susanoo",
		duration = safeDuration,
		color = { 168, 85, 247 },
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
end

function EffectsManager.flyOnNimbusToCFrame(player: Player, destinationCF: CFrame): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	local cloud = Instance.new("Part")
	cloud.Name = "KintoUnNimbus"
	cloud.Shape = Enum.PartType.Ball
	cloud.Size = Vector3.new(7.5, 2.6, 7.5)
	cloud.Color = Color3.fromRGB(250, 204, 21)
	cloud.Material = Enum.Material.Neon
	cloud.Anchored = true
	cloud.CanCollide = false
	cloud.CFrame = CFrame.new(hrp.Position + Vector3.new(0, -3.2, 0))
	cloud.Parent = Workspace

	local trail = Instance.new("ParticleEmitter")
	trail.Color = ColorSequence.new(Color3.fromRGB(250, 204, 21), Color3.fromRGB(255, 255, 255))
	trail.Rate = 45
	trail.Lifetime = NumberRange.new(0.4, 0.8)
	trail.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 1.6), NumberSequenceKeypoint.new(1, 0) })
	trail.LightEmission = 1
	trail.Parent = cloud

	hrp.Anchored = true
	local destPos = destinationCF.Position + Vector3.new(0, 2.5, 0)
	local flightTime = 1.15

	TweenService:Create(
		hrp,
		TweenInfo.new(flightTime, Enum.EasingStyle.Sine, Enum.EasingDirection.InOut),
		{ CFrame = CFrame.new(destPos) }
	):Play()

	TweenService:Create(
		cloud,
		TweenInfo.new(flightTime, Enum.EasingStyle.Sine, Enum.EasingDirection.InOut),
		{ CFrame = CFrame.new(destPos + Vector3.new(0, -3.2, 0)) }
	):Play()

	task.delay(flightTime + 0.05, function()
		if hrp.Parent then
			hrp.Anchored = false
			hrp.AssemblyLinearVelocity = Vector3.zero
		end
		createBurstParticles(destPos, Color3.fromRGB(250, 204, 21), Color3.fromRGB(255, 255, 255), 30, 1.0)
		Debris:AddItem(cloud, 0.35)
	end)
end

function EffectsManager.applySenzuHeal(player: Player): CFrame?
	local _, humanoid, hrp = getCharacterParts(player)
	if not humanoid or not hrp then
		return nil
	end

	humanoid.Health = humanoid.MaxHealth
	createShockwaveRing(hrp.Position, Color3.fromRGB(52, 211, 153), 20)
	createBurstParticles(
		hrp.Position,
		Color3.fromRGB(52, 211, 153),
		Color3.fromRGB(167, 243, 208),
		35,
		1.2
	)
	emitClientEffect(player, { type = "SCREEN_FLASH", color = { 52, 211, 153 }, duration = 0.45 })
	return hrp.CFrame + Vector3.new(0, 2.5, 0)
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

	-- Reemplazar esfera anterior si ya tenía una
	local prev = petByPlayer[player]
	if prev then
		prev.active = false
		prev.conn:Disconnect()
		if prev.orb.Parent then
			prev.orb:Destroy()
		end
	end

	local orb = Instance.new("Part")
	orb.Name = "KuramaHelperOrb_" .. player.Name
	orb.Shape = Enum.PartType.Ball
	orb.Size = Vector3.new(2.2, 2.2, 2.2)
	orb.Color = Color3.fromRGB(249, 115, 22)
	orb.Material = Enum.Material.Neon
	orb.Anchored = true
	orb.CanCollide = false
	orb.CFrame = CFrame.new(hrp.Position + Vector3.new(3, 3, 0))
	orb.Parent = Workspace

	local light = Instance.new("PointLight")
	light.Color = Color3.fromRGB(249, 115, 22)
	light.Brightness = 3.2
	light.Range = 18
	light.Parent = orb

	local particles = Instance.new("ParticleEmitter")
	particles.Color = ColorSequence.new(Color3.fromRGB(249, 115, 22), Color3.fromRGB(250, 204, 21))
	particles.Rate = 28
	particles.Lifetime = NumberRange.new(0.35, 0.7)
	particles.Speed = NumberRange.new(1, 4)
	particles.Size = NumberSequence.new({ NumberSequenceKeypoint.new(0, 0.8), NumberSequenceKeypoint.new(1, 0) })
	particles.LightEmission = 1
	particles.Parent = orb

	createBillboardTag(orb, "KURAMA (SALVAVIDAS)", Color3.fromRGB(249, 115, 22), 2.1)

	local angle = 0
	local state: PetState
	local conn = RunService.Heartbeat:Connect(function(dt: number)
		if not state or not state.active or not orb.Parent then
			return
		end
		local _, _, currentHrp = getCharacterParts(player)
		if not currentHrp then
			return
		end

		angle += dt * 2.8
		local orbitOffset = Vector3.new(math.cos(angle) * 3.4, 2.6 + math.sin(angle * 2) * 0.5, math.sin(angle) * 3.4)
		local targetPos = currentHrp.Position + orbitOffset
		orb.CFrame = orb.CFrame:Lerp(CFrame.new(targetPos), math.min(1, dt * 10))

		-- Detectar caída al vacío y rescatar (1 uso)
		local safeY = state.getSafeY()
		if currentHrp.Position.Y < safeY - 22 then
			state.active = false
			state.conn:Disconnect()
			petByPlayer[player] = nil

			local rescueCF = state.getFallbackCFrame()
			createBurstParticles(
				currentHrp.Position,
				Color3.fromRGB(249, 115, 22),
				Color3.fromRGB(250, 204, 21),
				45,
				1.3
			)
			currentHrp.CFrame = rescueCF + Vector3.new(0, 6, 0)
			currentHrp.AssemblyLinearVelocity = Vector3.new(0, 48, 0)
			createShockwaveRing(rescueCF.Position, Color3.fromRGB(249, 115, 22), 22)

			emitClientEffect(player, {
				type = "SHIELD_BLOCKED",
				message = "¡Kurama te salvó de caer al vacío!",
				remainingCharges = 0,
			})

			if orb.Parent then
				orb:Destroy()
			end
		end
	end)

	state = {
		orb = orb,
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
		color = { 249, 115, 22 },
	})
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
		if pet.orb.Parent then
			pet.orb:Destroy()
		end
		petByPlayer[player] = nil
	end
end

return EffectsManager
