--!strict
--[[
	SoundConfig.luau — Catálogo Centralizado de Sonidos del Cliente ("Obby Caótico TikTok")
	=======================================================================================
	Edita fácilmente los `chargeSoundId`, `impactSoundId`, `volume` y `pitch` de cada una
	de las 16 acciones oficiales sin tocar la lógica del juego.

	Todos los sonidos se reproducen localmente en el Cliente (`SoundService:PlayLocalSound`)
	envueltos en `pcall` para sonar nítidos, sin retraso y sin bloquear jamás si un ID falla.

	Nota: Los IDs predeterminados utilizan efectos públicos clásicos y assets internos de
	Roblox para garantizar reproducción inmediata en Studio; puedes sustituir cualquier
	`rbxassetid://...` por tus propios audios aprobados en Creator Hub.
]]

local Debris = game:GetService("Debris")
local SoundService = game:GetService("SoundService")

export type ActionSoundSpec = {
	description: string,
	chargeSoundId: string,
	impactSoundId: string,
	volume: number,
	pitch: number,
	-- Ajustes finos opcionales por fase (si se omiten, heredan `volume` y `pitch`)
	chargeVolume: number?,
	impactVolume: number?,
	chargePitch: number?,
	impactPitch: number?,
	reverb: boolean?,
}

export type ExtraSoundSpec = {
	soundId: string,
	volume: number,
	pitch: number,
}

local SoundConfig = {}

-- ============================================================================
-- 16 Acciones Oficiales (8 Sabotajes + 8 Ayudas)
-- ============================================================================
SoundConfig.ACTIONS = {
	-- 8 SABOTAJES (VILLANOS)
	SUKUNA_SLASH = {
		description = "Corte grave y rápido (Sukuna)",
		chargeSoundId = "rbxassetid://12222253",
		impactSoundId = "rbxassetid://12222208",
		volume = 0.88,
		pitch = 0.78,
		chargeVolume = 0.68,
		impactVolume = 0.95,
		chargePitch = 0.62,
		impactPitch = 0.82,
		reverb = true,
	},
	FRIEZA_DEATH_BEAM = {
		description = "Rayo agudo penetrante (Golden Frieza)",
		chargeSoundId = "rbxassetid://12222124",
		impactSoundId = "rbxassetid://12222076",
		volume = 0.85,
		pitch = 1.48,
		chargeVolume = 0.72,
		impactVolume = 0.92,
		chargePitch = 1.38,
		impactPitch = 1.56,
		reverb = false,
	},
	MAJIN_EXPLOSION = {
		description = "Onda expansiva pesada (Majin Buu)",
		chargeSoundId = "rbxassetid://12222152",
		impactSoundId = "rbxassetid://12222084",
		volume = 0.92,
		pitch = 0.84,
		chargeVolume = 0.75,
		impactVolume = 0.98,
		chargePitch = 1.15,
		impactPitch = 0.78,
		reverb = true,
	},
	MADARA_METEOR = {
		description = "Estruendo sísmico e impacto (Madara)",
		chargeSoundId = "rbxassetid://12222005",
		impactSoundId = "rbxassetid://12222084",
		volume = 0.94,
		pitch = 0.58,
		chargeVolume = 0.82,
		impactVolume = 1.0,
		chargePitch = 0.52,
		impactPitch = 0.56,
		reverb = true,
	},
	DEIDARA_BOMBS = {
		description = "Mecha + explosión (Deidara)",
		chargeSoundId = "rbxassetid://12221976",
		impactSoundId = "rbxassetid://12222084",
		volume = 0.86,
		pitch = 1.18,
		chargeVolume = 0.72,
		impactVolume = 0.92,
		chargePitch = 1.35,
		impactPitch = 1.12,
		reverb = false,
	},
	DOUMA_ICE_FLOOR = {
		description = "Cristalización / hielo (Douma)",
		chargeSoundId = "rbxassetid://12221967",
		impactSoundId = "rbxassetid://12221967",
		volume = 0.82,
		pitch = 1.52,
		chargeVolume = 0.7,
		impactVolume = 0.88,
		chargePitch = 1.38,
		impactPitch = 1.68,
		reverb = true,
	},
	AKAZA_GRAVITY = {
		description = "Golpe de onda profunda (Akaza)",
		chargeSoundId = "rbxassetid://12222253",
		impactSoundId = "rbxassetid://12222030",
		volume = 0.9,
		pitch = 0.72,
		chargeVolume = 0.72,
		impactVolume = 0.95,
		chargePitch = 0.82,
		impactPitch = 0.68,
		reverb = true,
	},
	DEMON_CURSE_SIZE = {
		description = "Distorsión oscura (Muzan / Kokushibo)",
		chargeSoundId = "rbxassetid://12222253",
		impactSoundId = "rbxassetid://12222076",
		volume = 0.84,
		pitch = 0.66,
		chargeVolume = 0.78,
		impactVolume = 0.88,
		chargePitch = 0.6,
		impactPitch = 0.72,
		reverb = true,
	},

	-- 8 AYUDAS (HÉROES)
	GOKU_KAMEHAMEHA_BRIDGE = {
		description = "Carga de ki + rayo de energía (Goku)",
		chargeSoundId = "rbxassetid://12222124",
		impactSoundId = "rbxassetid://12222076",
		volume = 0.88,
		pitch = 1.0,
		chargeVolume = 0.8,
		impactVolume = 0.95,
		chargePitch = 0.88,
		impactPitch = 0.96,
		reverb = true,
	},
	SUPER_SAIYAN_BOOST = {
		description = "Transformación eléctrica (Super Saiyajin)",
		chargeSoundId = "rbxassetid://12222124",
		impactSoundId = "rbxassetid://12222058",
		volume = 0.86,
		pitch = 1.24,
		chargeVolume = 0.78,
		impactVolume = 0.92,
		chargePitch = 1.12,
		impactPitch = 1.35,
		reverb = true,
	},
	RENGOKU_FLAME_DASH = {
		description = "Llamarada intensa (Rengoku)",
		chargeSoundId = "rbxassetid://12222216",
		impactSoundId = "rbxassetid://12222208",
		volume = 0.88,
		pitch = 1.12,
		chargeVolume = 0.76,
		impactVolume = 0.94,
		chargePitch = 0.95,
		impactPitch = 1.18,
		reverb = false,
	},
	GOJO_INFINITY_SHIELD = {
		description = "Barrera cristalina etérica (Gojo)",
		chargeSoundId = "rbxassetid://12222253",
		impactSoundId = "rbxassetid://12221967",
		volume = 0.82,
		pitch = 1.32,
		chargeVolume = 0.72,
		impactVolume = 0.86,
		chargePitch = 1.22,
		impactPitch = 1.42,
		reverb = true,
	},
	SHINOBU_HEAL_CHECKPOINT = {
		description = "Campanillas / curación suave (Shinobu)",
		chargeSoundId = "rbxassetid://12221967",
		impactSoundId = "rbxassetid://12222225",
		volume = 0.8,
		pitch = 1.26,
		chargeVolume = 0.68,
		impactVolume = 0.86,
		chargePitch = 1.3,
		impactPitch = 1.22,
		reverb = true,
	},
	NARUTO_CLONE_RESCUE = {
		description = "Humo ninja / impulso (Naruto)",
		chargeSoundId = "rbxassetid://12222152",
		impactSoundId = "rbxassetid://12222216",
		volume = 0.82,
		pitch = 1.36,
		chargeVolume = 0.78,
		impactVolume = 0.86,
		chargePitch = 1.42,
		impactPitch = 1.28,
		reverb = false,
	},
	GYOMEI_STONE_GUARD = {
		description = "Impacto de roca sólida (Gyomei)",
		chargeSoundId = "rbxassetid://12222005",
		impactSoundId = "rbxassetid://12222030",
		volume = 0.9,
		pitch = 0.68,
		chargeVolume = 0.72,
		impactVolume = 0.96,
		chargePitch = 0.64,
		impactPitch = 0.7,
		reverb = true,
	},
	NIMBUS_SKIP_CHECKPOINT = {
		description = "Viento ascendente mágico (Nube Voladora)",
		chargeSoundId = "rbxassetid://12222216",
		impactSoundId = "rbxassetid://12222225",
		volume = 0.84,
		pitch = 1.22,
		chargeVolume = 0.8,
		impactVolume = 0.88,
		chargePitch = 1.15,
		impactPitch = 1.28,
		reverb = true,
	},
} :: { [string]: ActionSoundSpec }

-- Sonidos auxiliares de feedback UI/mapa en el cliente
SoundConfig.EXTRAS = {
	SHIELD_BLOCK = {
		soundId = "rbxassetid://12221967",
		volume = 0.82,
		pitch = 1.48,
	},
	NARUTO_RESCUE_TRIGGER = {
		soundId = "rbxassetid://12222225",
		volume = 0.86,
		pitch = 1.24,
	},
	DEIDARA_FUSE_TICK = {
		soundId = "rbxassetid://12221976",
		volume = 0.62,
		pitch = 1.45,
	},
	CHECKPOINT_REACHED = {
		soundId = "rbxassetid://12221967",
		volume = 0.68,
		pitch = 1.18,
	},
	WIN_EARNED = {
		soundId = "rbxassetid://12222225",
		volume = 0.85,
		pitch = 1.1,
	},
} :: { [string]: ExtraSoundSpec }

function SoundConfig.getAction(actionKey: string): ActionSoundSpec?
	return SoundConfig.ACTIONS[actionKey]
end

--[[
	Reproduce un sonido localmente en el cliente con `SoundService:PlayLocalSound`,
	protegido con `pcall` para jamás detener la coreografía si un asset falla o tarda.
]]
function SoundConfig.playLocal(
	soundId: string,
	volume: number?,
	pitch: number?,
	attenuation: number?
): ()
	if type(soundId) ~= "string" or #soundId == 0 then
		return
	end

	task.spawn(function()
		pcall(function()
			local sound = Instance.new("Sound")
			sound.Name = "TikSyncLocalSFX"
			sound.SoundId = soundId
			local volScale = if type(attenuation) == "number" then math.clamp(attenuation, 0.15, 1.0) else 1.0
			sound.Volume = math.clamp((volume or 0.8) * volScale, 0, 2.0)
			sound.PlaybackSpeed = math.clamp(pitch or 1.0, 0.25, 3.0)
			sound.Looped = false
			sound.Parent = SoundService

			SoundService:PlayLocalSound(sound)
			Debris:AddItem(sound, 6.0)
		end)
	end)
end

function SoundConfig.playActionPhase(
	actionKey: string,
	phase: "charge" | "impact",
	attenuation: number?
): ()
	local spec = SoundConfig.ACTIONS[actionKey]
	if not spec then
		return
	end

	if phase == "charge" then
		SoundConfig.playLocal(
			spec.chargeSoundId,
			spec.chargeVolume or spec.volume,
			spec.chargePitch or spec.pitch,
			attenuation
		)
	else
		SoundConfig.playLocal(
			spec.impactSoundId,
			spec.impactVolume or spec.volume,
			spec.impactPitch or spec.pitch,
			attenuation
		)
	end
end

function SoundConfig.playExtra(extraKey: string, pitchOverride: number?, attenuation: number?): ()
	local spec = SoundConfig.EXTRAS[extraKey]
	if not spec then
		return
	end
	SoundConfig.playLocal(spec.soundId, spec.volume, pitchOverride or spec.pitch, attenuation)
end

return SoundConfig
