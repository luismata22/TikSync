--!strict
--[[
	Config.example.luau — Configuración de conexión para Obby Caótico TikTok
	Copia estos valores desde el Panel Admin de TikSync (/admin -> Juegos y Acciones -> Config.luau)
	y pégalos en Config.luau. Nunca subas claves reales a repositorios públicos.
]]

return {
	BASE_URL = "http://localhost:3001",
	GAME_ID = "REEMPLAZAR_CON_GAME_ID_DE_TIKSYNC",
	API_KEY = "REEMPLAZAR_CON_API_KEY_DEL_PANEL_ADMIN",
	DELIVERY_MODE = "POLLING", -- "POLLING" | "OPEN_CLOUD"
	POLL_INTERVAL_SECONDS = 1.5,
	CONFIG_SYNC_INTERVAL_SECONDS = 10,
	POLL_BATCH_LIMIT = 30,
	SEND_ACK = true,
	DEBUG = true,
	DEFAULT_CHECKPOINTS = 5,
	DEFAULT_TARGET_WINS = 3,
}
