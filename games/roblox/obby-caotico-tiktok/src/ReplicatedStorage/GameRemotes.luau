--!strict
--[[
	GameRemotes.luau — Contratos de RemoteEvents entre Servidor y Cliente de Obby Caótico TikTok
	Crea (en servidor) o espera (en cliente) la carpeta de eventos en ReplicatedStorage.
]]

local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local FOLDER_NAME = "ObbyTikSyncRemotes"

local REMOTE_NAMES = {
	"ConfigSyncEvent", -- Server -> Client: estado de suscripción, títulos personalizados y regalos configurados en la web
	"AlertEvent",      -- Server -> Client: banner animado de alerta en vivo, meta de wins y marcador
	"EffectsEvent",    -- Server -> Client: barra de efectos activos y avisos de escudo/rescate
	"VFXEvent",        -- Server -> Client: coreografías 3D a 60 FPS, modelos .rbxm, cámara, ColorCorrection y audio local
	"HudEvent",        -- Server -> Client: wins, targetWins, checkpoint actual, totalCheckpoints, cronómetro
	"StreamerControl", -- Client -> Server: configurar checkpointCount/targetWins, forzar sync web, reiniciar
}

local REMOTE_FUNCTION_NAMES = {
	"VerifySubscription", -- Client -> Server -> Client: verificación en tiempo real de suscripción activa (con cooldown)
}

export type RemotesTable = {
	ConfigSyncEvent: RemoteEvent,
	AlertEvent: RemoteEvent,
	EffectsEvent: RemoteEvent,
	VFXEvent: RemoteEvent,
	HudEvent: RemoteEvent,
	StreamerControl: RemoteEvent,
	VerifySubscription: RemoteFunction,
}

local cachedRemotes: RemotesTable? = nil

local GameRemotes = {}

function GameRemotes.get(): RemotesTable
	if cachedRemotes then
		return cachedRemotes
	end

	local folder: Instance
	if RunService:IsServer() then
		local existing = ReplicatedStorage:FindFirstChild(FOLDER_NAME)
		if existing then
			folder = existing
		else
			local newFolder = Instance.new("Folder")
			newFolder.Name = FOLDER_NAME
			newFolder.Parent = ReplicatedStorage
			folder = newFolder
		end

		for _, remoteName in ipairs(REMOTE_NAMES) do
			if not folder:FindFirstChild(remoteName) then
				local re = Instance.new("RemoteEvent")
				re.Name = remoteName
				re.Parent = folder
			end
		end

		for _, fnName in ipairs(REMOTE_FUNCTION_NAMES) do
			if not folder:FindFirstChild(fnName) then
				local rf = Instance.new("RemoteFunction")
				rf.Name = fnName
				rf.Parent = folder
			end
		end
	else
		folder = ReplicatedStorage:WaitForChild(FOLDER_NAME, 15) :: Instance
		assert(folder, "[GameRemotes] No se encontró la carpeta de RemoteEvents en ReplicatedStorage.")
	end

	local result: RemotesTable = {
		ConfigSyncEvent = folder:WaitForChild("ConfigSyncEvent") :: RemoteEvent,
		AlertEvent = folder:WaitForChild("AlertEvent") :: RemoteEvent,
		EffectsEvent = folder:WaitForChild("EffectsEvent") :: RemoteEvent,
		VFXEvent = folder:WaitForChild("VFXEvent") :: RemoteEvent,
		HudEvent = folder:WaitForChild("HudEvent") :: RemoteEvent,
		StreamerControl = folder:WaitForChild("StreamerControl") :: RemoteEvent,
		VerifySubscription = folder:WaitForChild("VerifySubscription") :: RemoteFunction,
	}

	cachedRemotes = result
	return result
end

return GameRemotes
