--!strict
--[[
	Config.example.luau — Plantilla de configuración para un juego en TikSync.
	Copia los valores desde el panel web (Juegos y Acciones -> Copiar Config.luau)
	y pégalos en Config.luau. Nunca subas API Keys reales a repositorios públicos.
]]

return {
	BASE_URL = "http://localhost:3001",
	GAME_ID = "REEMPLAZAR_CON_GAME_ID_DE_TIKSYNC",
	API_KEY = "REEMPLAZAR_CON_API_KEY_DEL_PANEL_WEB",
	DELIVERY_MODE = "POLLING", -- "POLLING" | "OPEN_CLOUD"
	POLL_INTERVAL_SECONDS = 1.2,
	POLL_BATCH_LIMIT = 20,
	SEND_ACK = true,
	DEBUG = true,
}
