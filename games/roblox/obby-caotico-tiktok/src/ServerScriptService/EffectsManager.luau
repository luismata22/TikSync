--!strict
--[[
	EffectsManager.luau — Física y Lógica Autoritativa del Servidor (16 Acciones Oficiales)
	=======================================================================================
	Responsabilidad exclusiva del Servidor:
	  - Enviar la orden ligera del evento al Cliente mediante `VFXEvent` (para que la
	    puesta en escena cinematográfica en 3 fases, modelos `.rbxm`, animaciones `Motor6D`,
	    cámara, `ColorCorrectionEffect` y sonidos corran en el Cliente a 60 FPS).
	  - Aplicar únicamente la física y reglas autoritativas sincronizadas con el clímax
	    (`IMPACT_DELAY = 1.3s`):
	      * Empujes y stagger (`AssemblyLinearVelocity`, `PlatformStand`, rollback).
	      * Velocidad / Salto (`WalkSpeed`, `JumpPower`) y curación (`Health`).
	      * Gravedad individual (`VectorForce`), Hielo (`CustomPhysicalProperties`),
	        Escala del avatar (`BodyHeightScale` / `ScaleTo`).
	      * Puente físico sólido de Kamehameha (`CanCollide = true`).
	      * Escudo Infinito de Gojo (`HasShield`), Postura de Roca (`HasStoneGuard`),
	        Rescate Ninja ante caída y vuelo seguro en Nube Voladora.
]]

local Debris = game:GetService("Debris")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")
local Workspace = game:GetService("Workspace")

local GameRemotes = require(
	ReplicatedStorage:WaitForChild("TikSyncShared"):WaitForChild("GameRemotes") :: ModuleScript
)

local DEFAULT_WALK_SPEED = 16
local DEFAULT_JUMP_POWER = 50
local IMPACT_DELAY = 1.3 -- Sincronizado con el inicio de Fase 3 (Clímax) en ClientVFXController

type ShieldState = {
	charges: number,
	expiresAt: number,
	token: number,
}

type StoneGuardState = {
	expiresAt: number,
	token: number,
}

type RescueCloneState = {
	conn: RBXScriptConnection,
	active: boolean,
	getSafeY: () -> number,
	getFallbackCFrame: () -> CFrame,
}

local EffectsManager = {}

local shieldByPlayer: { [Player]: ShieldState } = {}
local stoneGuardByPlayer: { [Player]: StoneGuardState } = {}
local speedTokenByPlayer: { [Player]: number } = {}
local gravityTokenByPlayer: { [Player]: number } = {}
local scaleTokenByPlayer: { [Player]: number } = {}
local rescueByPlayer: { [Player]: RescueCloneState } = {}
local iceFloorTokenByPlayer: { [Player]: number } = {}

-- ============================================================================
-- Utilidades Internas: Comunicación RemoteEvent y Física de Avatar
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

local function emitClientUIEffect(player: Player, payload: { [string]: any }): ()
	local remotes = GameRemotes.get()
	pcall(function()
		remotes.EffectsEvent:FireClient(player, payload)
	end)
end

local function broadcastClientVFX(payload: { [string]: any }): ()
	local remotes = GameRemotes.get()
	pcall(function()
		remotes.VFXEvent:FireAllClients(payload)
	end)
end

local function getFlatForward(hrp: BasePart): Vector3
	local look = Vector3.new(hrp.CFrame.LookVector.X, 0, hrp.CFrame.LookVector.Z)
	if look.Magnitude < 0.05 then
		return Vector3.new(0, 0, -1)
	end
	return look.Unit
end

function EffectsManager.hasStoneGuard(player: Player): boolean
	local guard = stoneGuardByPlayer[player]
	if not guard then
		return false
	end
	if os.clock() >= guard.expiresAt then
		EffectsManager.clearStoneGuard(player)
		return false
	end
	return true
end

--[[
	Aplica retroceso físico y breve stagger al avatar del jugador.
	Si tiene activa la Postura de Roca de Gyomei, anula el empuje y avisa al cliente.
]]
local function applyAvatarKnockbackStagger(
	player: Player,
	velocity: Vector3,
	staggerSeconds: number
): boolean
	local _, humanoid, hrp = getCharacterParts(player)
	if not humanoid or not hrp then
		return false
	end

	if EffectsManager.hasStoneGuard(player) then
		broadcastClientVFX({
			kind = "SHIELD_BLOCK",
			targetUserId = player.UserId,
			color = { 148, 196, 134 },
		})
		emitClientUIEffect(player, {
			type = "SHIELD_BLOCKED",
			message = "Postura de Roca de Gyomei resistió el empuje",
			remainingCharges = 1,
		})
		return false
	end

	hrp.AssemblyLinearVelocity = velocity
	hrp.AssemblyAngularVelocity = Vector3.new(
		math.random(-6, 6),
		math.random(-8, 8),
		math.random(-6, 6)
	)
	humanoid.PlatformStand = true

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
	return true
end

-- ============================================================================
-- Protección: Escudo Infinito de Gojo y Postura de Roca de Gyomei
-- ============================================================================

function EffectsManager.clearShield(player: Player): ()
	if shieldByPlayer[player] then
		shieldByPlayer[player] = nil
	end
	player:SetAttribute("HasShield", false)
	broadcastClientVFX({
		kind = "DISMISS_ATTACHED",
		targetUserId = player.UserId,
		key = "GOJO_SHIELD",
	})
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

	broadcastClientVFX({
		kind = "SHIELD_BLOCK",
		targetUserId = player.UserId,
		color = { 132, 184, 255 },
	})

	emitClientUIEffect(player, {
		type = "SHIELD_BLOCKED",
		message = "Infinito de Gojo bloqueó: " .. blockedActionLabel,
		remainingCharges = state.charges,
	})

	if state.charges <= 0 then
		EffectsManager.clearShield(player)
	else
		local remainingTime = math.max(1, state.expiresAt - os.clock())
		emitClientUIEffect(player, {
			type = "ACTIVE_EFFECT",
			id = "GOJO_SHIELD",
			label = string.format("Infinito Gojo (%d)", state.charges),
			duration = remainingTime,
			color = { 128, 178, 255 },
		})
	end

	return true
end

function EffectsManager.clearStoneGuard(player: Player): ()
	if stoneGuardByPlayer[player] then
		stoneGuardByPlayer[player] = nil
	end
	player:SetAttribute("HasStoneGuard", false)
	broadcastClientVFX({
		kind = "DISMISS_ATTACHED",
		targetUserId = player.UserId,
		key = "GYOMEI_STONE_GUARD",
	})
end

-- ============================================================================
-- 8 SABOTAJES (VILLANOS) — Orden Visual al Cliente + Física Autoritativa
-- ============================================================================

-- 1. SUKUNA_SLASH — Corte Desmantelar
function EffectsManager.spawnSukunaSlash(
	player: Player,
	force: number,
	onHitCallback: (() -> ())?
): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	local initialForward = getFlatForward(hrp)
	broadcastClientVFX({
		kind = "ACTION",
		actionKey = "SUKUNA_SLASH",
		targetUserId = player.UserId,
	})

	task.delay(IMPACT_DELAY, function()
		local _, _, hitHrp = getCharacterParts(player)
		if not hitHrp then
			return
		end
		-- Sukuna aparece al frente del jugador -> empuja hacia atrás (-forward)
		local pushDir = -initialForward
		local safeForce = math.clamp(force, 55, 155)
		local knocked = applyAvatarKnockbackStagger(
			player,
			Vector3.new(pushDir.X * safeForce, math.max(38, safeForce * 0.45), pushDir.Z * safeForce),
			0.42
		)
		if knocked and onHitCallback then
			task.delay(0.32, onHitCallback)
		end
	end)
end

-- 2. FRIEZA_DEATH_BEAM — Rayo Mortal
function EffectsManager.spawnFriezaDeathBeam(
	player: Player,
	force: number,
	onHitCallback: (() -> ())?
): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	local initialForward = getFlatForward(hrp)
	broadcastClientVFX({
		kind = "ACTION",
		actionKey = "FRIEZA_DEATH_BEAM",
		targetUserId = player.UserId,
	})

	task.delay(IMPACT_DELAY, function()
		local _, _, hitHrp = getCharacterParts(player)
		if not hitHrp then
			return
		end
		local pushDir = -initialForward
		local safeForce = math.clamp(force, 65, 165)
		local knocked = applyAvatarKnockbackStagger(
			player,
			Vector3.new(pushDir.X * safeForce, math.max(42, safeForce * 0.48), pushDir.Z * safeForce),
			0.45
		)
		if knocked and onHitCallback then
			task.delay(0.32, onHitCallback)
		end
	end)
end

-- 3. MAJIN_EXPLOSION — Onda Explosiva
function EffectsManager.spawnMajinExplosion(
	player: Player,
	force: number,
	liftForce: number
): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	local initialForward = getFlatForward(hrp)
	broadcastClientVFX({
		kind = "ACTION",
		actionKey = "MAJIN_EXPLOSION",
		targetUserId = player.UserId,
	})

	task.delay(IMPACT_DELAY, function()
		local _, _, hitHrp = getCharacterParts(player)
		if not hitHrp then
			return
		end
		local pushDir = -initialForward
		local safeForce = math.clamp(force, 45, 145)
		local safeLift = math.clamp(liftForce, 42, 115)
		applyAvatarKnockbackStagger(
			player,
			Vector3.new(pushDir.X * safeForce * 0.85, safeLift, pushDir.Z * safeForce * 0.85),
			0.48
		)
	end)
end

-- 4. MADARA_METEOR — Tengai Shinsei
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

	broadcastClientVFX({
		kind = "ACTION",
		actionKey = "MADARA_METEOR",
		targetUserId = player.UserId,
		duration = safeDuration,
		meteorCount = count,
	})

	emitClientUIEffect(player, {
		type = "ACTIVE_EFFECT",
		id = "METEOR_SHOWER",
		label = "Tengai Shinsei — Madara",
		duration = safeDuration + IMPACT_DELAY,
		color = { 214, 114, 72 },
	})

	task.delay(IMPACT_DELAY, function()
		for _ = 1, count do
			local _, _, currentHrp = getCharacterParts(player)
			if not currentHrp then
				break
			end

			local targetPos = currentHrp.Position
				+ Vector3.new(math.random(-13, 13), 0, math.random(-13, 13))
			local startPos = targetPos + Vector3.new(math.random(-8, 8), 52, math.random(-8, 8))
			local fallTime = 0.72

			broadcastClientVFX({
				kind = "METEOR_DROP",
				targetUserId = player.UserId,
				startPos = startPos,
				targetPos = targetPos,
				fallTime = fallTime,
			})

			task.delay(fallTime, function()
				local _, _, hitHrp = getCharacterParts(player)
				if hitHrp then
					local delta = hitHrp.Position - targetPos
					if delta.Magnitude <= 16 then
						local pushDir = if delta.Magnitude > 0.1 then delta.Unit else Vector3.new(0, 1, 1)
						applyAvatarKnockbackStagger(
							player,
							Vector3.new(pushDir.X * 68, 48, pushDir.Z * 68),
							0.38
						)
					end
				end
			end)

			task.wait(interval)
		end
	end)
end

-- 5. DEIDARA_BOMBS — Arcilla Explosiva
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

	broadcastClientVFX({
		kind = "ACTION",
		actionKey = "DEIDARA_BOMBS",
		targetUserId = player.UserId,
		fuseSeconds = fuse,
	})

	task.delay(IMPACT_DELAY, function()
		local _, _, currentHrp = getCharacterParts(player)
		if not currentHrp then
			return
		end

		local forward = getFlatForward(currentHrp)
		local right = forward:Cross(Vector3.new(0, 1, 0)).Unit
		local origin = currentHrp.Position + forward * 14.5 + right * 5.5 + Vector3.new(0, 9.0, 0)

		local positions: { Vector3 } = {}
		for i = 1, count do
			local angle = (math.pi * 2 / count) * i
			table.insert(
				positions,
				currentHrp.Position + Vector3.new(math.cos(angle) * 5.8, 1.2, math.sin(angle) * 5.8)
			)
		end

		broadcastClientVFX({
			kind = "DEIDARA_THROW_BOMBS",
			targetUserId = player.UserId,
			origin = origin,
			positions = positions,
			fuseSeconds = fuse,
		})

		task.delay(fuse, function()
			local _, _, hitHrp = getCharacterParts(player)
			if not hitHrp then
				return
			end
			for _, blastPos in ipairs(positions) do
				local delta = hitHrp.Position - blastPos
				if delta.Magnitude <= 22 then
					local dir = if delta.Magnitude > 0.1 then delta.Unit else Vector3.new(0, 1, 1)
					applyAvatarKnockbackStagger(
						player,
						Vector3.new(dir.X * knockForce, math.max(36, knockForce * 0.62), dir.Z * knockForce),
						0.35
					)
					break
				end
			end
		end)
	end)
end

-- 6. DOUMA_ICE_FLOOR — Hielo Cristalino
function EffectsManager.applySlipperyFloor(player: Player, duration: number): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	if EffectsManager.hasStoneGuard(player) then
		broadcastClientVFX({
			kind = "SHIELD_BLOCK",
			targetUserId = player.UserId,
			color = { 148, 196, 134 },
		})
		emitClientUIEffect(player, {
			type = "SHIELD_BLOCKED",
			message = "Postura de Roca de Gyomei bloqueó el Hielo de Douma",
			remainingCharges = 1,
		})
		return
	end

	local token = (iceFloorTokenByPlayer[player] or 0) + 1
	iceFloorTokenByPlayer[player] = token
	local safeDuration = math.clamp(duration, 3, 35)

	broadcastClientVFX({
		kind = "ACTION",
		actionKey = "DOUMA_ICE_FLOOR",
		targetUserId = player.UserId,
		duration = safeDuration,
	})

	task.delay(IMPACT_DELAY, function()
		if iceFloorTokenByPlayer[player] ~= token then
			return
		end
		local _, _, currentHrp = getCharacterParts(player)
		if not currentHrp then
			return
		end

		emitClientUIEffect(player, {
			type = "ACTIVE_EFFECT",
			id = "SLIPPERY_FLOOR",
			label = "Hielo Cristalino — Douma",
			duration = safeDuration,
			color = { 118, 224, 255 },
		})

		local touchedParts: { [BasePart]: PhysicalProperties? } = {}
		local rayParams = RaycastParams.new()
		rayParams.FilterType = Enum.RaycastFilterType.Exclude

		local startClock = os.clock()
		local conn: RBXScriptConnection
		conn = RunService.Heartbeat:Connect(function()
			if
				iceFloorTokenByPlayer[player] ~= token
				or EffectsManager.hasStoneGuard(player)
				or os.clock() - startClock >= safeDuration
			then
				conn:Disconnect()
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

-- 7. AKAZA_GRAVITY — Aguja de Brújula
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

	broadcastClientVFX({
		kind = "ACTION",
		actionKey = "AKAZA_GRAVITY",
		targetUserId = player.UserId,
		duration = safeDuration,
		isLow = isLow,
	})

	task.delay(IMPACT_DELAY, function()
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

		currentHrp.AssemblyLinearVelocity = Vector3.new(
			currentHrp.AssemblyLinearVelocity.X,
			if isLow then 36 else -30,
			currentHrp.AssemblyLinearVelocity.Z
		)

		emitClientUIEffect(player, {
			type = "ACTIVE_EFFECT",
			id = "INDIVIDUAL_GRAVITY",
			label = if isLow then "Aguja de Brújula: Lunar" else "Aguja de Brújula: Pesada",
			duration = safeDuration,
			color = if isLow then { 88, 178, 252 } else { 236, 86, 148 },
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

-- 8. DEMON_CURSE_SIZE — Maldición Demoníaca (Muzan / Kokushibo)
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

function EffectsManager.applyDemonCurseSize(
	player: Player,
	scaleFactor: number,
	duration: number,
	demonChoice: string?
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

	local chosen = string.lower(demonChoice or "random")
	local demonId = if chosen == "muzan"
		then "MUZAN"
		elseif chosen == "kokushibo" then "KOKUSHIBO"
		else (if math.random(1, 2) == 1 then "MUZAN" else "KOKUSHIBO")

	broadcastClientVFX({
		kind = "ACTION",
		actionKey = "DEMON_CURSE_SIZE",
		targetUserId = player.UserId,
		characterId = demonId,
		duration = safeDuration,
	})

	task.delay(IMPACT_DELAY, function()
		if scaleTokenByPlayer[player] ~= token then
			return
		end
		smoothScaleCharacter(player, 1.0, safeScale, 0.42)

		local demonName = if demonId == "MUZAN" then "Muzan" else "Kokushibo"
		emitClientUIEffect(player, {
			type = "ACTIVE_EFFECT",
			id = "CHARACTER_SCALE",
			label = string.format("%s: %s", demonName, if isGiant then "Gigante" else "Miniatura"),
			duration = safeDuration,
			color = if demonId == "MUZAN" then { 204, 44, 88 } else { 186, 72, 182 },
		})

		task.delay(safeDuration, function()
			if scaleTokenByPlayer[player] ~= token then
				return
			end
			smoothScaleCharacter(player, safeScale, 1.0, 0.38)
		end)
	end)
end

-- ============================================================================
-- 8 AYUDAS (HÉROES) — Orden Visual al Cliente + Física Autoritativa
-- ============================================================================

-- 9. GOKU_KAMEHAMEHA_BRIDGE — Puente Sólido de Energía Azul
function EffectsManager.spawnKamehamehaBridge(
	player: Player,
	length: number,
	duration: number
): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	local safeLength = math.clamp(length, 20, 72)
	local safeDuration = math.clamp(duration, 4, 40)

	broadcastClientVFX({
		kind = "ACTION",
		actionKey = "GOKU_KAMEHAMEHA_BRIDGE",
		targetUserId = player.UserId,
		length = safeLength,
		duration = safeDuration,
	})

	task.delay(IMPACT_DELAY, function()
		local _, _, currentHrp = getCharacterParts(player)
		if not currentHrp then
			return
		end

		local liveForward = getFlatForward(currentHrp)
		local startPos = currentHrp.Position + Vector3.new(0, -3.4, 0) + liveForward * 2.4
		local centerPos = startPos + liveForward * (safeLength * 0.5)
		local bridgeCF = CFrame.lookAt(centerPos, centerPos + liveForward)

		-- Puente físico sólido en servidor (caminable por el jugador)
		local bridge = Instance.new("Part")
		bridge.Name = "KamehamehaBridge_" .. player.Name
		bridge.Size = Vector3.new(9.2, 1.25, 2)
		bridge.CFrame = CFrame.lookAt(startPos, startPos + liveForward)
		bridge.Color = Color3.fromRGB(72, 198, 255)
		bridge.Material = Enum.Material.ForceField
		bridge.Transparency = 0.16
		bridge.Anchored = true
		bridge.CanCollide = true
		bridge.Parent = Workspace

		local coreStrip = Instance.new("Part")
		coreStrip.Name = "KameBridgeCore"
		coreStrip.Size = Vector3.new(2.8, 0.35, 2)
		coreStrip.CFrame = bridge.CFrame * CFrame.new(0, 0.45, 0)
		coreStrip.Color = Color3.fromRGB(232, 248, 255)
		coreStrip.Material = Enum.Material.Neon
		coreStrip.Anchored = true
		coreStrip.CanCollide = false
		coreStrip.Parent = bridge

		TweenService:Create(bridge, TweenInfo.new(0.42, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
			Size = Vector3.new(9.2, 1.25, safeLength),
			CFrame = bridgeCF,
		}):Play()
		TweenService:Create(coreStrip, TweenInfo.new(0.42, Enum.EasingStyle.Quad, Enum.EasingDirection.Out), {
			Size = Vector3.new(2.8, 0.35, safeLength),
			CFrame = bridgeCF * CFrame.new(0, 0.45, 0),
		}):Play()

		emitClientUIEffect(player, {
			type = "ACTIVE_EFFECT",
			id = "KAMEHAMEHA_BRIDGE",
			label = "Puente Kamehameha — Goku",
			duration = safeDuration,
			color = { 72, 198, 255 },
		})

		task.delay(math.max(1, safeDuration - 1.2), function()
			if bridge.Parent then
				TweenService:Create(bridge, TweenInfo.new(1.1), { Transparency = 0.95 }):Play()
			end
			if coreStrip.Parent then
				TweenService:Create(coreStrip, TweenInfo.new(1.1), { Transparency = 1 }):Play()
			end
		end)

		Debris:AddItem(bridge, safeDuration)
	end)
end

-- 10. SUPER_SAIYAN_BOOST — Súper Velocidad y Súper Salto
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

	broadcastClientVFX({
		kind = "ACTION",
		actionKey = "SUPER_SAIYAN_BOOST",
		targetUserId = player.UserId,
		duration = safeDuration,
	})

	task.delay(IMPACT_DELAY, function()
		if speedTokenByPlayer[player] ~= token then
			return
		end
		local _, currentHum, currentHrp = getCharacterParts(player)
		if not currentHum or not currentHrp then
			return
		end

		currentHum.UseJumpPower = true
		currentHum.WalkSpeed = safeSpeed
		currentHum.JumpPower = safeJump
		currentHrp.AssemblyLinearVelocity = Vector3.new(
			currentHrp.AssemblyLinearVelocity.X,
			math.max(currentHrp.AssemblyLinearVelocity.Y, 26),
			currentHrp.AssemblyLinearVelocity.Z
		)

		emitClientUIEffect(player, {
			type = "ACTIVE_EFFECT",
			id = "SUPER_SPEED",
			label = "Modo Super Saiyajin — Goku",
			duration = safeDuration,
			color = { 252, 212, 68 },
		})

		task.delay(safeDuration, function()
			if speedTokenByPlayer[player] ~= token then
				return
			end
			local _, endHum = getCharacterParts(player)
			if endHum then
				endHum.WalkSpeed = DEFAULT_WALK_SPEED
				endHum.JumpPower = DEFAULT_JUMP_POWER
			end
		end)
	end)
end

-- 11. RENGOKU_FLAME_DASH — Impulso Veloz y Resistencia
function EffectsManager.applyRengokuFlameDash(
	player: Player,
	walkSpeed: number,
	dashForce: number,
	duration: number
): ()
	local _, humanoid, hrp = getCharacterParts(player)
	if not humanoid or not hrp then
		return
	end

	local token = (speedTokenByPlayer[player] or 0) + 1
	speedTokenByPlayer[player] = token

	local safeSpeed = math.clamp(walkSpeed, 24, 66)
	local safeDash = math.clamp(dashForce, 40, 125)
	local safeDuration = math.clamp(duration, 3, 35)

	broadcastClientVFX({
		kind = "ACTION",
		actionKey = "RENGOKU_FLAME_DASH",
		targetUserId = player.UserId,
		duration = safeDuration,
	})

	task.delay(IMPACT_DELAY, function()
		if speedTokenByPlayer[player] ~= token then
			return
		end
		local _, currentHum, currentHrp = getCharacterParts(player)
		if not currentHum or not currentHrp then
			return
		end

		local forward = getFlatForward(currentHrp)
		currentHum.UseJumpPower = true
		currentHum.WalkSpeed = safeSpeed
		currentHum.JumpPower = math.max(currentHum.JumpPower, 66)
		currentHum.Health = math.min(currentHum.MaxHealth, currentHum.Health + currentHum.MaxHealth * 0.25)
		currentHrp.AssemblyLinearVelocity = Vector3.new(
			forward.X * safeDash,
			math.max(currentHrp.AssemblyLinearVelocity.Y, 28),
			forward.Z * safeDash
		)

		emitClientUIEffect(player, {
			type = "ACTIVE_EFFECT",
			id = "RENGOKU_FLAME_DASH",
			label = "Respiración de la Llama — Rengoku",
			duration = safeDuration,
			color = { 252, 128, 42 },
		})

		task.delay(safeDuration, function()
			if speedTokenByPlayer[player] ~= token then
				return
			end
			local _, endHum = getCharacterParts(player)
			if endHum then
				endHum.WalkSpeed = DEFAULT_WALK_SPEED
				endHum.JumpPower = DEFAULT_JUMP_POWER
			end
		end)
	end)
end

-- 12. GOJO_INFINITY_SHIELD — Inmunidad a Próximos Sabotajes
function EffectsManager.grantGojoShield(player: Player, duration: number, charges: number): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	local previous = shieldByPlayer[player]
	local token = (previous and previous.token or 0) + 1
	local safeDuration = math.clamp(duration, 3, 60)
	local safeCharges = math.clamp(math.floor(charges), 1, 10)

	broadcastClientVFX({
		kind = "ACTION",
		actionKey = "GOJO_INFINITY_SHIELD",
		targetUserId = player.UserId,
		duration = safeDuration,
	})

	task.delay(IMPACT_DELAY, function()
		local _, _, currentHrp = getCharacterParts(player)
		if not currentHrp then
			return
		end

		currentHrp.AssemblyLinearVelocity = Vector3.new(
			currentHrp.AssemblyLinearVelocity.X,
			math.max(currentHrp.AssemblyLinearVelocity.Y, 22),
			currentHrp.AssemblyLinearVelocity.Z
		)

		shieldByPlayer[player] = {
			charges = safeCharges,
			expiresAt = os.clock() + safeDuration,
			token = token,
		}
		player:SetAttribute("HasShield", true)

		emitClientUIEffect(player, {
			type = "ACTIVE_EFFECT",
			id = "GOJO_SHIELD",
			label = string.format("Infinito Gojo (%d)", safeCharges),
			duration = safeDuration,
			color = { 128, 178, 255 },
		})

		task.delay(safeDuration, function()
			local current = shieldByPlayer[player]
			if current and current.token == token then
				EffectsManager.clearShield(player)
			end
		end)
	end)
end

-- 13. SHINOBU_HEAL_CHECKPOINT — Curación 100% + Checkpoint Personalizado
function EffectsManager.applyShinobuHealCheckpoint(player: Player): CFrame?
	local _, humanoid, hrp = getCharacterParts(player)
	if not humanoid or not hrp then
		return nil
	end

	local savedCF = hrp.CFrame + Vector3.new(0, 2.5, 0)

	broadcastClientVFX({
		kind = "ACTION",
		actionKey = "SHINOBU_HEAL_CHECKPOINT",
		targetUserId = player.UserId,
	})

	task.delay(IMPACT_DELAY, function()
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
	end)

	return savedCF
end

-- 14. NARUTO_CLONE_RESCUE — Rescate Ninja de 1 Uso ante Caídas
function EffectsManager.grantNarutoCloneRescue(
	player: Player,
	duration: number,
	getSafeY: () -> number,
	getFallbackCFrame: () -> CFrame
): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	local prev = rescueByPlayer[player]
	if prev then
		prev.active = false
		prev.conn:Disconnect()
		rescueByPlayer[player] = nil
	end

	local safeDuration = math.clamp(duration, 15, 240)

	broadcastClientVFX({
		kind = "ACTION",
		actionKey = "NARUTO_CLONE_RESCUE",
		targetUserId = player.UserId,
		duration = safeDuration,
	})

	local state: RescueCloneState
	local bornAt = os.clock() + IMPACT_DELAY

	local conn = RunService.Heartbeat:Connect(function()
		if not state or not state.active then
			if state then
				state.conn:Disconnect()
			end
			return
		end
		if os.clock() >= bornAt + safeDuration then
			state.active = false
			state.conn:Disconnect()
			if rescueByPlayer[player] == state then
				rescueByPlayer[player] = nil
			end
			return
		end

		local _, _, loopHrp = getCharacterParts(player)
		if not loopHrp then
			return
		end

		local safeY = state.getSafeY()
		if loopHrp.Position.Y < safeY - 22 then
			state.active = false
			state.conn:Disconnect()
			rescueByPlayer[player] = nil

			local rescueCF = state.getFallbackCFrame()
			loopHrp.CFrame = rescueCF + Vector3.new(0, 6.5, 0)
			loopHrp.AssemblyLinearVelocity = Vector3.new(0, 52, 0)

			broadcastClientVFX({
				kind = "NARUTO_RESCUE_TRIGGER",
				targetUserId = player.UserId,
				position = rescueCF.Position,
			})

			emitClientUIEffect(player, {
				type = "SHIELD_BLOCKED",
				message = "¡Naruto te rescató del vacío!",
				remainingCharges = 0,
			})
		end
	end)

	state = {
		conn = conn,
		active = true,
		getSafeY = getSafeY,
		getFallbackCFrame = getFallbackCFrame,
	}
	rescueByPlayer[player] = state

	emitClientUIEffect(player, {
		type = "ACTIVE_EFFECT",
		id = "NARUTO_RESCUE",
		label = "Rescate Ninja — Naruto (1 uso)",
		duration = safeDuration + IMPACT_DELAY,
		color = { 248, 148, 52 },
	})
end

-- 15. GYOMEI_STONE_GUARD — Inmunidad Temporal a Empujes y al Hielo
function EffectsManager.grantGyomeiStoneGuard(player: Player, duration: number): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	local prev = stoneGuardByPlayer[player]
	local token = (prev and prev.token or 0) + 1
	local safeDuration = math.clamp(duration, 4, 45)

	broadcastClientVFX({
		kind = "ACTION",
		actionKey = "GYOMEI_STONE_GUARD",
		targetUserId = player.UserId,
		duration = safeDuration,
	})

	task.delay(IMPACT_DELAY, function()
		local _, _, currentHrp = getCharacterParts(player)
		if not currentHrp then
			return
		end

		-- Cancelar inmediatamente cualquier efecto activo de suelo resbaladizo
		iceFloorTokenByPlayer[player] = (iceFloorTokenByPlayer[player] or 0) + 1
		broadcastClientVFX({
			kind = "DISMISS_ATTACHED",
			targetUserId = player.UserId,
			key = "DOUMA_ICE_FLOOR",
		})

		stoneGuardByPlayer[player] = {
			expiresAt = os.clock() + safeDuration,
			token = token,
		}
		player:SetAttribute("HasStoneGuard", true)

		emitClientUIEffect(player, {
			type = "ACTIVE_EFFECT",
			id = "GYOMEI_STONE_GUARD",
			label = "Postura de Roca — Gyomei",
			duration = safeDuration,
			color = { 148, 196, 134 },
		})

		task.delay(safeDuration, function()
			local cur = stoneGuardByPlayer[player]
			if cur and cur.token == token then
				EffectsManager.clearStoneGuard(player)
			end
		end)
	end)
end

-- 16. NIMBUS_SKIP_CHECKPOINT — Vuelo en Nube Voladora al Siguiente Checkpoint
function EffectsManager.flyOnNimbusToCFrame(
	player: Player,
	destinationCF: CFrame,
	heroChoice: string?
): ()
	local _, _, hrp = getCharacterParts(player)
	if not hrp then
		return
	end

	local chosen = string.lower(heroChoice or "random")
	local heroId = if chosen == "goku"
		then "GOKU"
		elseif chosen == "naruto" then "NARUTO"
		else (if math.random(1, 2) == 1 then "GOKU" else "NARUTO")

	broadcastClientVFX({
		kind = "ACTION",
		actionKey = "NIMBUS_SKIP_CHECKPOINT",
		targetUserId = player.UserId,
		characterId = heroId,
	})

	task.delay(IMPACT_DELAY, function()
		local _, _, currentHrp = getCharacterParts(player)
		if not currentHrp then
			return
		end

		local startPos = currentHrp.Position
		local destPos = destinationCF.Position + Vector3.new(0, 2.5, 0)
		local flightTime = 1.25

		broadcastClientVFX({
			kind = "NIMBUS_FLIGHT",
			targetUserId = player.UserId,
			destPos = destPos,
			flightTime = flightTime,
		})

		currentHrp.Anchored = true
		local arcHeight = math.min(24, math.max(10, (destPos - startPos).Magnitude * 0.16))
		local t0 = os.clock()

		local conn: RBXScriptConnection
		conn = RunService.Heartbeat:Connect(function()
			local alpha = math.clamp((os.clock() - t0) / flightTime, 0, 1)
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

			if alpha >= 1 then
				conn:Disconnect()
				if currentHrp.Parent then
					currentHrp.Anchored = false
					currentHrp.AssemblyLinearVelocity = Vector3.zero
				end
			end
		end)
	end)
end

-- Limpieza completa al desconectarse el jugador
function EffectsManager.cleanupPlayer(player: Player): ()
	EffectsManager.clearShield(player)
	EffectsManager.clearStoneGuard(player)
	speedTokenByPlayer[player] = nil
	gravityTokenByPlayer[player] = nil
	scaleTokenByPlayer[player] = nil
	iceFloorTokenByPlayer[player] = nil

	local rescue = rescueByPlayer[player]
	if rescue then
		rescue.active = false
		rescue.conn:Disconnect()
		rescueByPlayer[player] = nil
	end
end

return EffectsManager
