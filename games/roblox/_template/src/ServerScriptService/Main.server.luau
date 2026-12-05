--!strict
--[[
	Main.server.luau — Punto de entrada del servidor del juego plantilla de TikSync.
	Inicializa los RemoteEvents compartidos, carga Config.luau, conecta TikTokBridge
	y registra todos los handlers de ActionHandlers.luau.
]]

local ReplicatedStorage = game:GetService("ReplicatedStorage")
local ServerScriptService = game:GetService("ServerScriptService")

local TikSyncRemotes = require(
	ReplicatedStorage:WaitForChild("TikSyncShared"):WaitForChild("TikSyncRemotes") :: ModuleScript
)
local TikTokBridge = require(
	ServerScriptService:WaitForChild("TikSyncSDK"):WaitForChild("TikTokBridge") :: ModuleScript
)

local gameFolder = assert(script.Parent, "[TikSync] Main debe ejecutarse dentro de un contenedor padre.")
local Config = require(gameFolder:WaitForChild("Config") :: ModuleScript)
local ActionHandlers = require(gameFolder:WaitForChild("ActionHandlers") :: ModuleScript)

-- Garantiza que el RemoteEvent exista antes de que se conecten los clientes
TikSyncRemotes.ensureServerRemotes()

if Config.API_KEY == "REEMPLAZAR_CON_API_KEY_DEL_PANEL_WEB" or Config.API_KEY == "" then
	warn(
		"[TikSync] Aún no has configurado Config.luau. Abre el panel web (Juegos y Acciones -> Copiar Config.luau) y pega tus credenciales."
	)
	return
end

local bridge = TikTokBridge.new(Config)
bridge:registerHandlers(ActionHandlers)

bridge:start()

-- Detener ordenadamente al cerrar el servidor de Roblox
game:BindToClose(function()
	bridge:stop()
end)
