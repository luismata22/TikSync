--!strict
--[[
	TikSyncRemotes.luau — Gestión compartida de RemoteEvents en ReplicatedStorage.
	Garantiza la creación en servidor y espera segura en cliente.
]]

local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")

local FOLDER_NAME = "TikSyncRemotesFolder"
local ALERT_EVENT_NAME = "TikTokAlertEvent"

local TikSyncRemotes = {}

function TikSyncRemotes.ensureServerRemotes(): RemoteEvent
	assert(RunService:IsServer(), "[TikSyncRemotes] ensureServerRemotes() solo debe llamarse en el servidor.")

	local folder = ReplicatedStorage:FindFirstChild(FOLDER_NAME)
	if not folder then
		local newFolder = Instance.new("Folder")
		newFolder.Name = FOLDER_NAME
		newFolder.Parent = ReplicatedStorage
		folder = newFolder
	end

	local existing = (folder :: Folder):FindFirstChild(ALERT_EVENT_NAME)
	if existing and existing:IsA("RemoteEvent") then
		return existing
	end

	local remote = Instance.new("RemoteEvent")
	remote.Name = ALERT_EVENT_NAME
	remote.Parent = folder
	return remote
end

function TikSyncRemotes.getAlertEvent(): RemoteEvent
	if RunService:IsServer() then
		return TikSyncRemotes.ensureServerRemotes()
	end

	local folder = ReplicatedStorage:WaitForChild(FOLDER_NAME)
	local remote = folder:WaitForChild(ALERT_EVENT_NAME)
	return remote :: RemoteEvent
end

return TikSyncRemotes
