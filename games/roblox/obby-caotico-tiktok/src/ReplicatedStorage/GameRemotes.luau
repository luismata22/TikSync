--!strict
--[[
	GameRemotes.luau — Contratos de RemoteEvents entre Servidor y Cliente de Obby Caótico TikTok
	Crea (en servidor) o espera (en cliente) la carpeta de eventos en ReplicatedStorage.
]]

local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local FOLDER_NAME = "ObbyTikSyncRemotes"

local REMOTE_NAMES = {
	"ConfigSyncEvent",  -- Server -> Client: títulos personalizados y regalos configurados en la web
	"AlertEvent",       -- Server -> Client: banner animado de alerta en vivo y marcador de bandos
	"EffectsEvent",     -- Server -> Client: CameraShake, efecto borroso/invertido, barra de efectos activos
	"HudEvent",         -- Server -> Client: etapa actual, total de etapas, cronómetro, victoria
	"StreamerControl",  -- Client -> Server: cambiar etapas (10/15/25/50), forzar sync web, reiniciar run
}

export type RemotesTable = {
	ConfigSyncEvent: RemoteEvent,
	AlertEvent: RemoteEvent,
	EffectsEvent: RemoteEvent,
	HudEvent: RemoteEvent,
	StreamerControl: RemoteEvent,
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
	else
		folder = ReplicatedStorage:WaitForChild(FOLDER_NAME, 15) :: Instance
		assert(folder, "[GameRemotes] No se encontró la carpeta de RemoteEvents en ReplicatedStorage.")
	end

	local result: RemotesTable = {
		ConfigSyncEvent = folder:WaitForChild("ConfigSyncEvent") :: RemoteEvent,
		AlertEvent = folder:WaitForChild("AlertEvent") :: RemoteEvent,
		EffectsEvent = folder:WaitForChild("EffectsEvent") :: RemoteEvent,
		HudEvent = folder:WaitForChild("HudEvent") :: RemoteEvent,
		StreamerControl = folder:WaitForChild("StreamerControl") :: RemoteEvent,
	}

	cachedRemotes = result
	return result
end

return GameRemotes
