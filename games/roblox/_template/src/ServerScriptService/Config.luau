--!strict
--[[
	Config.luau — Configuración desacoplada del juego plantilla.
	Reemplaza GAME_ID y API_KEY pegando el snippet generado por el panel web de TikSync
	(sección "Juegos y Acciones" -> "Copiar Config.luau").
]]

return {
	BASE_URL = "http://localhost:3001",
	GAME_ID = "e2c086d4-7428-41a5-b525-5c6b21234e67",
	API_KEY = "tk_dev_94352458de7767fe3fbc222c64b251667bcab382ddfee263",
	DELIVERY_MODE = "POLLING",
	POLL_INTERVAL_SECONDS = 1.2,
	POLL_BATCH_LIMIT = 20,
}
