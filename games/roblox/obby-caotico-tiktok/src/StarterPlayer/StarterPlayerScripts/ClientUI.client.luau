--!strict
--[[
	ClientUI.client.luau — Interfaz Neutra, Overlay con Imágenes de Regalos, Panel Streamer y HUD Wins
	===================================================================================================
	- Paleta de colores neutra y agradable a la vista (#0F172A, #1E293B, #334155, #94A3B8, #F1F5F9)
	  con acentos moderados (terracota sabotajes, verde salvia ayudas/checkpoints, dorado wins).
	- HUD Superior: Marcador Sabotajes, Contador de WINS (WINS: X / Y), Cronómetro y Marcador Ayudas.
	- Columnas Overlay con Imágenes de Regalos (`ImageLabel`):
	    * Si el regalo sincronizado trae `rbxassetid://`, `rbxthumb://` o `rbxasset://`, se carga directo.
	    * Si trae una URL web `https://...` (bloqueada por Roblox) o está vacía, asigna un asset visual
	      de Roblox representativo + respaldo estilizado según el regalo/acción (nunca cuadros vacíos).
	- Panel de Streamer unificado: configurar Cantidad de Checkpoints (`checkpointCount`) y Meta de Wins
	  (`targetWins`), editar títulos locales, forzar sincronización web, ocultar overlay y reiniciar.
	- Banner animado con `TweenService` al pisar un Checkpoint ("CHECKPOINT X / Y") + cambio de color
	  a verde suave del pad del checkpoint (restaurado a neutro al iniciar una nueva vuelta).
]]

local Lighting = game:GetService("Lighting")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local TweenService = game:GetService("TweenService")
local Workspace = game:GetService("Workspace")

local localPlayer = Players.LocalPlayer
local playerGui = localPlayer:WaitForChild("PlayerGui")

local sharedFolder = ReplicatedStorage:WaitForChild("TikSyncShared")
local GameRemotes = require(sharedFolder:WaitForChild("GameRemotes") :: ModuleScript)
local SoundConfig = require(sharedFolder:WaitForChild("SoundConfig") :: ModuleScript)
local remotes = GameRemotes.get()

-- Paleta de colores neutra y armónica
local BG_DEEP = Color3.fromRGB(15, 23, 42)          -- #0F172A
local BG_PANEL = Color3.fromRGB(30, 41, 59)         -- #1E293B
local BG_CARD = Color3.fromRGB(51, 65, 85)          -- #334155
local BORDER_NEUTRAL = Color3.fromRGB(100, 116, 139)-- #64748B
local TEXT_PRIMARY = Color3.fromRGB(241, 245, 249)  -- #F1F5F9
local TEXT_MUTED = Color3.fromRGB(148, 163, 184)    -- #94A3B8

local SABOTAGE_ACCENT = Color3.fromRGB(209, 107, 107) -- Terracota moderado
local SABOTAGE_HEADER = Color3.fromRGB(127, 58, 64)
local HELP_ACCENT = Color3.fromRGB(94, 158, 126)      -- Verde salvia suave
local HELP_HEADER = Color3.fromRGB(48, 96, 74)
local GOAL_GOLD = Color3.fromRGB(212, 163, 89)        -- Dorado champán moderado
local INFO_STEEL = Color3.fromRGB(107, 140, 174)      -- Azul acero neutro
local CP_NEUTRAL_PAD = Color3.fromRGB(241, 245, 249)  -- Blanco humo
local CP_ACTIVE_PAD = Color3.fromRGB(94, 158, 126)    -- Verde suave

-- Catálogo de íconos representativos de Roblox (assets clásicos públicos + respaldo visual)
type IconSpec = {
	image: string,
	glyph: string,
	tint: Color3,
}

local GIFT_KEYWORD_ICONS: { { keyword: string, spec: IconSpec } } = {
	{
		keyword = "rosa",
		spec = { image = "rbxassetid://6034509993", glyph = "🌹", tint = Color3.fromRGB(224, 102, 114) },
	},
	{
		keyword = "rose",
		spec = { image = "rbxassetid://6034509993", glyph = "🌹", tint = Color3.fromRGB(224, 102, 114) },
	},
	{
		keyword = "coraz",
		spec = { image = "rbxassetid://6035067836", glyph = "🫰", tint = Color3.fromRGB(232, 108, 128) },
	},
	{
		keyword = "heart",
		spec = { image = "rbxassetid://6035067836", glyph = "❤", tint = Color3.fromRGB(232, 108, 128) },
	},
	{
		keyword = "gg",
		spec = { image = "rbxassetid://6034287594", glyph = "GG", tint = Color3.fromRGB(96, 182, 228) },
	},
	{
		keyword = "dona",
		spec = { image = "rbxassetid://6031280882", glyph = "🍩", tint = Color3.fromRGB(224, 152, 92) },
	},
	{
		keyword = "doughnut",
		spec = { image = "rbxassetid://6031280882", glyph = "🍩", tint = Color3.fromRGB(224, 152, 92) },
	},
	{
		keyword = "sombrero",
		spec = { image = "rbxassetid://6034973115", glyph = "🤠", tint = Color3.fromRGB(204, 154, 96) },
	},
	{
		keyword = "cowboy",
		spec = { image = "rbxassetid://6034973115", glyph = "🤠", tint = Color3.fromRGB(204, 154, 96) },
	},
	{
		keyword = "gorra",
		spec = { image = "rbxassetid://6034973115", glyph = "🧢", tint = Color3.fromRGB(107, 158, 212) },
	},
	{
		keyword = "corgi",
		spec = { image = "rbxassetid://6031763426", glyph = "🐶", tint = Color3.fromRGB(226, 168, 92) },
	},
	{
		keyword = "cisne",
		spec = { image = "rbxassetid://6034687957", glyph = "🦢", tint = Color3.fromRGB(226, 236, 248) },
	},
	{
		keyword = "swan",
		spec = { image = "rbxassetid://6034687957", glyph = "🦢", tint = Color3.fromRGB(226, 236, 248) },
	},
	{
		keyword = "leon",
		spec = { image = "rbxassetid://6031265976", glyph = "🦁", tint = Color3.fromRGB(224, 172, 78) },
	},
	{
		keyword = "león",
		spec = { image = "rbxassetid://6031265976", glyph = "🦁", tint = Color3.fromRGB(224, 172, 78) },
	},
	{
		keyword = "lion",
		spec = { image = "rbxassetid://6031265976", glyph = "🦁", tint = Color3.fromRGB(224, 172, 78) },
	},
	{
		keyword = "univers",
		spec = { image = "rbxassetid://6031302931", glyph = "🌌", tint = Color3.fromRGB(154, 122, 224) },
	},
	{
		keyword = "galax",
		spec = { image = "rbxassetid://6031302931", glyph = "✦", tint = Color3.fromRGB(142, 118, 198) },
	},
	{
		keyword = "helado",
		spec = { image = "rbxassetid://6034754445", glyph = "🍦", tint = Color3.fromRGB(132, 192, 224) },
	},
	{
		keyword = "sand",
		spec = { image = "rbxassetid://6034754445", glyph = "🍉", tint = Color3.fromRGB(218, 102, 102) },
	},
	{
		keyword = "confet",
		spec = { image = "rbxassetid://6034996695", glyph = "🎉", tint = Color3.fromRGB(226, 178, 86) },
	},
	{
		keyword = "pistola",
		spec = { image = "rbxassetid://6034973076", glyph = "💸", tint = Color3.fromRGB(94, 186, 134) },
	},
	{
		keyword = "corona",
		spec = { image = "rbxassetid://6031265976", glyph = "👑", tint = Color3.fromRGB(212, 163, 89) },
	},
	{
		keyword = "crown",
		spec = { image = "rbxassetid://6031265976", glyph = "👑", tint = Color3.fromRGB(212, 163, 89) },
	},
	{
		keyword = "bomba",
		spec = { image = "rbxassetid://6034684930", glyph = "💣", tint = Color3.fromRGB(209, 107, 107) },
	},
	{
		keyword = "hielo",
		spec = { image = "rbxassetid://6034754445", glyph = "❄", tint = Color3.fromRGB(132, 192, 224) },
	},
	{
		keyword = "fuego",
		spec = { image = "rbxassetid://6034996695", glyph = "🔥", tint = Color3.fromRGB(224, 134, 72) },
	},
}

local DEFAULT_FALLBACK_GIFT_IMAGE = "rbxassetid://6031265976"

local ACTION_ICON_MAP: { [string]: IconSpec } = {
	-- 8 Sabotajes (Villanos)
	SUKUNA_SLASH = {
		image = "rbxthumb://type=Asset&id=47433&w=150&h=150",
		glyph = "⚔",
		tint = Color3.fromRGB(214, 58, 76),
	},
	FRIEZA_DEATH_BEAM = {
		image = "rbxthumb://type=Asset&id=16895215&w=150&h=150",
		glyph = "⚡",
		tint = Color3.fromRGB(244, 198, 66),
	},
	MAJIN_EXPLOSION = {
		image = "rbxthumb://type=Asset&id=11563251&w=150&h=150",
		glyph = "💥",
		tint = Color3.fromRGB(242, 118, 184),
	},
	MADARA_METEOR = {
		image = "rbxthumb://type=Asset&id=11999247&w=150&h=150",
		glyph = "☄",
		tint = Color3.fromRGB(218, 122, 74),
	},
	DEIDARA_BOMBS = {
		image = "rbxthumb://type=Asset&id=11563251&w=150&h=150",
		glyph = "💣",
		tint = Color3.fromRGB(209, 107, 107),
	},
	DOUMA_ICE_FLOOR = {
		image = "rbxthumb://type=Asset&id=83704165&w=150&h=150",
		glyph = "❄",
		tint = Color3.fromRGB(132, 212, 244),
	},
	AKAZA_GRAVITY = {
		image = "rbxthumb://type=Asset&id=16688968&w=150&h=150",
		glyph = "🌀",
		tint = Color3.fromRGB(92, 174, 244),
	},
	DEMON_CURSE_SIZE = {
		image = "rbxthumb://type=Asset&id=16895215&w=150&h=150",
		glyph = "👹",
		tint = Color3.fromRGB(196, 46, 86),
	},

	-- 8 Ayudas (Héroes)
	GOKU_KAMEHAMEHA_BRIDGE = {
		image = "rbxthumb://type=Asset&id=225921000&w=150&h=150",
		glyph = "🌊",
		tint = Color3.fromRGB(72, 194, 248),
	},
	SUPER_SAIYAN_BOOST = {
		image = "rbxthumb://type=Asset&id=99119158&w=150&h=150",
		glyph = "⚡",
		tint = Color3.fromRGB(246, 204, 68),
	},
	RENGOKU_FLAME_DASH = {
		image = "rbxthumb://type=Asset&id=99119158&w=150&h=150",
		glyph = "🔥",
		tint = Color3.fromRGB(246, 122, 42),
	},
	GOJO_INFINITY_SHIELD = {
		image = "rbxasset://textures/ui/PlayerList/AdminIcon.png",
		glyph = "🛡",
		tint = Color3.fromRGB(96, 194, 244),
	},
	SHINOBU_HEAL_CHECKPOINT = {
		image = "rbxthumb://type=Asset&id=11419319&w=150&h=150",
		glyph = "🦋",
		tint = Color3.fromRGB(168, 122, 238),
	},
	NARUTO_CLONE_RESCUE = {
		image = "rbxasset://textures/ui/PlayerList/StarIcon.png",
		glyph = "🦊",
		tint = Color3.fromRGB(242, 142, 54),
	},
	GYOMEI_STONE_GUARD = {
		image = "rbxasset://textures/ui/PlayerList/AdminIcon.png",
		glyph = "🪨",
		tint = Color3.fromRGB(148, 176, 128),
	},
	NIMBUS_SKIP_CHECKPOINT = {
		image = "rbxthumb://type=Asset&id=225921000&w=150&h=150",
		glyph = "☁",
		tint = Color3.fromRGB(212, 163, 89),
	},

	-- Alias retrocompatibles
	SPAWN_TNT = {
		image = "rbxthumb://type=Asset&id=11563251&w=150&h=150",
		glyph = "💥",
		tint = Color3.fromRGB(209, 107, 107),
	},
	METEOR_SHOWER = {
		image = "rbxthumb://type=Asset&id=11999247&w=150&h=150",
		glyph = "☄",
		tint = Color3.fromRGB(218, 122, 74),
	},
	LOW_GRAVITY = {
		image = "rbxthumb://type=Asset&id=16688968&w=150&h=150",
		glyph = "🌀",
		tint = Color3.fromRGB(107, 158, 212),
	},
	HIGH_GRAVITY = {
		image = "rbxthumb://type=Asset&id=16688968&w=150&h=150",
		glyph = "⬇",
		tint = Color3.fromRGB(200, 92, 98),
	},
	GIANT_OR_TINY = {
		image = "rbxthumb://type=Asset&id=16895215&w=150&h=150",
		glyph = "⚡",
		tint = Color3.fromRGB(196, 122, 164),
	},
	SLIPPERY_FLOOR = {
		image = "rbxthumb://type=Asset&id=83704165&w=150&h=150",
		glyph = "❄",
		tint = Color3.fromRGB(132, 192, 224),
	},
	PUSH_BACK = {
		image = "rbxthumb://type=Asset&id=47433&w=150&h=150",
		glyph = "💨",
		tint = Color3.fromRGB(107, 166, 218),
	},
	SPAWN_BRIDGE = {
		image = "rbxthumb://type=Asset&id=225921000&w=150&h=150",
		glyph = "🌉",
		tint = Color3.fromRGB(142, 114, 196),
	},
	SUPER_SPEED = {
		image = "rbxthumb://type=Asset&id=99119158&w=150&h=150",
		glyph = "⚡",
		tint = Color3.fromRGB(212, 163, 89),
	},
	GIVE_SHIELD = {
		image = "rbxasset://textures/ui/PlayerList/AdminIcon.png",
		glyph = "🛡",
		tint = Color3.fromRGB(107, 168, 212),
	},
	SKIP_STAGE = {
		image = "rbxthumb://type=Asset&id=225921000&w=150&h=150",
		glyph = "☁",
		tint = Color3.fromRGB(212, 163, 89),
	},
	HEAL_AND_CHECKPOINT = {
		image = "rbxthumb://type=Asset&id=11419319&w=150&h=150",
		glyph = "💚",
		tint = Color3.fromRGB(94, 158, 126),
	},
	SPAWN_PET_HELPER = {
		image = "rbxasset://textures/ui/PlayerList/StarIcon.png",
		glyph = "🦊",
		tint = Color3.fromRGB(224, 134, 72),
	},
}

local function isValidRobloxImageAsset(url: any): boolean
	if type(url) ~= "string" or #url == 0 then
		return false
	end
	return string.sub(url, 1, 13) == "rbxassetid://"
		or string.sub(url, 1, 11) == "rbxthumb://"
		or string.sub(url, 1, 11) == "rbxasset://"
end

local function resolveGiftIcon(item: { [string]: any }, isSabotage: boolean): IconSpec
	local rawRobloxAsset = item.robloxAssetId
	local rawUrl = item.giftImageUrl
	local actionKey = tostring(item.actionKey or "")
	local actionSpec = ACTION_ICON_MAP[actionKey]
	local giftNameLower = string.lower(tostring(item.giftName or item.tiktokGiftName or ""))

	local matchedKeywordSpec: IconSpec? = nil
	if #giftNameLower > 0 then
		for _, entry in ipairs(GIFT_KEYWORD_ICONS) do
			if string.find(giftNameLower, entry.keyword, 1, true) ~= nil then
				matchedKeywordSpec = entry.spec
				break
			end
		end
	end

	local fallbackGlyph = if matchedKeywordSpec
		then matchedKeywordSpec.glyph
		elseif actionSpec then actionSpec.glyph
		elseif isSabotage then "⚡"
		else "★"
	local fallbackTint = if matchedKeywordSpec
		then matchedKeywordSpec.tint
		elseif actionSpec then actionSpec.tint
		elseif isSabotage then SABOTAGE_ACCENT
		else HELP_ACCENT

	-- 1. Prioridad máxima: robloxAssetId asignado automáticamente por el backend de TikSync
	if isValidRobloxImageAsset(rawRobloxAsset) then
		return {
			image = rawRobloxAsset :: string,
			glyph = fallbackGlyph,
			tint = fallbackTint,
		}
	end

	-- 2. Si trae un asset válido de Roblox en giftImageUrl, cargarlo directo
	if isValidRobloxImageAsset(rawUrl) then
		return {
			image = rawUrl :: string,
			glyph = fallbackGlyph,
			tint = fallbackTint,
		}
	end

	-- 3. Respaldo automático por diccionario de nombre del regalo
	if matchedKeywordSpec then
		return matchedKeywordSpec
	end

	-- 4. Respaldo automático por acción o ícono genérico de regalo
	if actionSpec then
		return actionSpec
	end

	return {
		image = DEFAULT_FALLBACK_GIFT_IMAGE,
		glyph = fallbackGlyph,
		tint = fallbackTint,
	}
end

-- Estado local sincronizado
local sabotageTitle = "SABOTAJES"
local helpTitle = "AYUDAS"
local localTitleOverride = false
local overlayVisible = true

local currentWins = 0
local targetWins = 3
local currentCheckpoint = 0
local totalCheckpoints = 5
local sabotageScore = 0
local helpScore = 0

-- Utilidades UI
local function addCorner(parent: GuiObject, radius: number): ()
	local c = Instance.new("UICorner")
	c.CornerRadius = UDim.new(0, radius)
	c.Parent = parent
end

local function addStroke(parent: GuiObject, color: Color3, thickness: number, transparency: number?): UIStroke
	local s = Instance.new("UIStroke")
	s.Color = color
	s.Thickness = thickness
	s.Transparency = transparency or 0.3
	s.Parent = parent
	return s
end

local function addSoftGradient(parent: GuiObject, topColor: Color3, bottomColor: Color3): ()
	local g = Instance.new("UIGradient")
	g.Rotation = 90
	g.Color = ColorSequence.new(topColor, bottomColor)
	g.Parent = parent
end

local function formatTime(seconds: number): string
	local s = math.max(0, math.floor(seconds))
	local mins = math.floor(s / 60)
	local secs = s % 60
	return string.format("%02d:%02d", mins, secs)
end

-- ============================================================================
-- Construcción del ScreenGui principal
-- ============================================================================

local existingGui = playerGui:FindFirstChild("ObbyCaoticoUI")
if existingGui then
	existingGui:Destroy()
end

local screenGui = Instance.new("ScreenGui")
screenGui.Name = "ObbyCaoticoUI"
screenGui.ResetOnSpawn = false
screenGui.IgnoreGuiInset = true
screenGui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
screenGui.Parent = playerGui

-- Capa de destello suave de pantalla
local flashOverlay = Instance.new("Frame")
flashOverlay.Name = "ScreenFlash"
flashOverlay.Size = UDim2.fromScale(1, 1)
flashOverlay.BackgroundColor3 = INFO_STEEL
flashOverlay.BackgroundTransparency = 1
flashOverlay.BorderSizePixel = 0
flashOverlay.ZIndex = 1
flashOverlay.Parent = screenGui

-- ============================================================================
-- 1. HUD Superior (Marcadores, WINS: X / Y y Cronómetro — Sin Etapas)
-- ============================================================================

local topHud = Instance.new("Frame")
topHud.Name = "TopHUD"
topHud.AnchorPoint = Vector2.new(0.5, 0)
topHud.Position = UDim2.new(0.5, 0, 0, 14)
topHud.Size = UDim2.fromOffset(500, 56)
topHud.BackgroundColor3 = BG_DEEP
topHud.BackgroundTransparency = 0.14
topHud.BorderSizePixel = 0
topHud.ZIndex = 10
topHud.Parent = screenGui
addCorner(topHud, 14)
addStroke(topHud, BORDER_NEUTRAL, 1.5, 0.35)
addSoftGradient(topHud, Color3.fromRGB(24, 34, 54), Color3.fromRGB(13, 19, 34))

local hudLayout = Instance.new("UIListLayout")
hudLayout.FillDirection = Enum.FillDirection.Horizontal
hudLayout.HorizontalAlignment = Enum.HorizontalAlignment.Center
hudLayout.VerticalAlignment = Enum.VerticalAlignment.Center
hudLayout.Padding = UDim.new(0, 10)
hudLayout.Parent = topHud

local function createHudPill(name: string, width: number, accent: Color3, initialText: string): TextLabel
	local pill = Instance.new("Frame")
	pill.Name = name
	pill.Size = UDim2.fromOffset(width, 38)
	pill.BackgroundColor3 = BG_PANEL
	pill.BackgroundTransparency = 0.12
	pill.BorderSizePixel = 0
	pill.Parent = topHud
	addCorner(pill, 10)
	addStroke(pill, accent, 1.3, 0.35)

	local label = Instance.new("TextLabel")
	label.Size = UDim2.new(1, -10, 1, 0)
	label.Position = UDim2.fromOffset(5, 0)
	label.BackgroundTransparency = 1
	label.Text = initialText
	label.TextColor3 = TEXT_PRIMARY
	label.Font = Enum.Font.GothamBlack
	label.TextSize = 13
	label.TextTruncate = Enum.TextTruncate.AtEnd
	label.Parent = pill
	return label
end

local sabotageScoreLabel = createHudPill("SabotageScore", 126, SABOTAGE_ACCENT, "SABOTAJES: 0")
local winsLabel = createHudPill("WinsStat", 122, GOAL_GOLD, "WINS: 0 / 3")
local timerLabel = createHudPill("TimerStat", 82, BORDER_NEUTRAL, "00:00")
local helpScoreLabel = createHudPill("HelpScore", 122, HELP_ACCENT, "AYUDAS: 0")

local function refreshScoreLabels(): ()
	sabotageScoreLabel.Text = string.format("%s: %d", sabotageTitle, sabotageScore)
	helpScoreLabel.Text = string.format("%s: %d", helpTitle, helpScore)
	winsLabel.Text = string.format("WINS: %d / %d", currentWins, targetWins)
end

-- ============================================================================
-- 2. Banner Animado de Alerta en Vivo (Eventos TikTok / Wins / Meta de Wins)
-- ============================================================================

local alertBanner = Instance.new("Frame")
alertBanner.Name = "LiveAlertBanner"
alertBanner.AnchorPoint = Vector2.new(0.5, 0)
alertBanner.Position = UDim2.new(0.5, 0, 0, -96)
alertBanner.Size = UDim2.fromOffset(456, 70)
alertBanner.BackgroundColor3 = BG_DEEP
alertBanner.BackgroundTransparency = 0.08
alertBanner.BorderSizePixel = 0
alertBanner.Visible = false
alertBanner.ZIndex = 20
alertBanner.Parent = screenGui
addCorner(alertBanner, 14)
local alertStroke = addStroke(alertBanner, INFO_STEEL, 2.0, 0.15)
addSoftGradient(alertBanner, Color3.fromRGB(26, 36, 56), Color3.fromRGB(12, 18, 32))

local alertTitle = Instance.new("TextLabel")
alertTitle.Size = UDim2.new(1, -24, 0, 28)
alertTitle.Position = UDim2.fromOffset(12, 9)
alertTitle.BackgroundTransparency = 1
alertTitle.Text = ""
alertTitle.TextColor3 = TEXT_PRIMARY
alertTitle.Font = Enum.Font.GothamBlack
alertTitle.TextSize = 18
alertTitle.TextTruncate = Enum.TextTruncate.AtEnd
alertTitle.Parent = alertBanner

local alertSub = Instance.new("TextLabel")
alertSub.Size = UDim2.new(1, -24, 0, 22)
alertSub.Position = UDim2.fromOffset(12, 40)
alertSub.BackgroundTransparency = 1
alertSub.Text = ""
alertSub.TextColor3 = TEXT_MUTED
alertSub.Font = Enum.Font.GothamSemibold
alertSub.TextSize = 13
alertSub.TextTruncate = Enum.TextTruncate.AtEnd
alertSub.Parent = alertBanner

local alertToken = 0
local function showAlertBanner(title: string, subtitle: string, accent: Color3, duration: number?): ()
	alertToken += 1
	local myToken = alertToken

	alertTitle.Text = title
	alertSub.Text = subtitle
	alertStroke.Color = accent
	alertTitle.TextColor3 = accent
	alertBanner.Visible = true
	alertBanner.Position = UDim2.new(0.5, 0, 0, -96)

	TweenService:Create(
		alertBanner,
		TweenInfo.new(0.35, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
		{ Position = UDim2.new(0.5, 0, 0, 80) }
	):Play()

	task.delay(duration or 3.4, function()
		if alertToken ~= myToken then
			return
		end
		local hideTween = TweenService:Create(
			alertBanner,
			TweenInfo.new(0.28, Enum.EasingStyle.Quad, Enum.EasingDirection.In),
			{ Position = UDim2.new(0.5, 0, 0, -96) }
		)
		hideTween:Play()
		hideTween.Completed:Connect(function()
			if alertToken == myToken then
				alertBanner.Visible = false
			end
		end)
	end)
end

-- ============================================================================
-- 2B. Banner Dedicado Animado al Tocar un Checkpoint (TweenService suave)
-- ============================================================================

local cpBanner = Instance.new("Frame")
cpBanner.Name = "CheckpointBanner"
cpBanner.AnchorPoint = Vector2.new(0.5, 0.5)
cpBanner.Position = UDim2.new(0.5, 0, 0.24, 0)
cpBanner.Size = UDim2.fromOffset(310, 74)
cpBanner.BackgroundColor3 = BG_DEEP
cpBanner.BackgroundTransparency = 1
cpBanner.BorderSizePixel = 0
cpBanner.Visible = false
cpBanner.ZIndex = 24
cpBanner.Parent = screenGui
addCorner(cpBanner, 14)
local cpStroke = addStroke(cpBanner, CP_ACTIVE_PAD, 2.0, 1)

local cpTitle = Instance.new("TextLabel")
cpTitle.Size = UDim2.new(1, -20, 0, 32)
cpTitle.Position = UDim2.fromOffset(10, 8)
cpTitle.BackgroundTransparency = 1
cpTitle.Text = "CHECKPOINT"
cpTitle.TextColor3 = CP_ACTIVE_PAD
cpTitle.TextTransparency = 1
cpTitle.Font = Enum.Font.GothamBlack
cpTitle.TextSize = 22
cpTitle.Parent = cpBanner

local cpProgress = Instance.new("TextLabel")
cpProgress.Size = UDim2.new(1, -20, 0, 20)
cpProgress.Position = UDim2.fromOffset(10, 41)
cpProgress.BackgroundTransparency = 1
cpProgress.Text = "CHECKPOINT 1 / 5"
cpProgress.TextColor3 = TEXT_PRIMARY
cpProgress.TextTransparency = 1
cpProgress.Font = Enum.Font.GothamBold
cpProgress.TextSize = 13
cpProgress.Parent = cpBanner

local cpBarBg = Instance.new("Frame")
cpBarBg.Size = UDim2.new(1, -28, 0, 4)
cpBarBg.Position = UDim2.new(0, 14, 1, -8)
cpBarBg.BackgroundColor3 = BG_CARD
cpBarBg.BackgroundTransparency = 1
cpBarBg.BorderSizePixel = 0
cpBarBg.Parent = cpBanner
addCorner(cpBarBg, 3)

local cpBarFill = Instance.new("Frame")
cpBarFill.Size = UDim2.fromScale(0, 1)
cpBarFill.BackgroundColor3 = CP_ACTIVE_PAD
cpBarFill.BackgroundTransparency = 1
cpBarFill.BorderSizePixel = 0
cpBarFill.Parent = cpBarBg
addCorner(cpBarFill, 3)

local cpBannerToken = 0
local function playCheckpointBannerAnimation(cpIndex: number, cpTotal: number): ()
	cpBannerToken += 1
	local myToken = cpBannerToken

	cpProgress.Text = string.format("CHECKPOINT %d / %d", cpIndex, cpTotal)
	cpBanner.Visible = true
	cpBanner.Position = UDim2.new(0.5, 0, 0.28, 0)
	cpBanner.Size = UDim2.fromOffset(265, 62)
	cpBanner.BackgroundTransparency = 1
	cpStroke.Transparency = 1
	cpTitle.TextTransparency = 1
	cpProgress.TextTransparency = 1
	cpBarBg.BackgroundTransparency = 1
	cpBarFill.BackgroundTransparency = 1
	cpBarFill.Size = UDim2.fromScale(0, 1)

	local enterInfo = TweenInfo.new(0.36, Enum.EasingStyle.Back, Enum.EasingDirection.Out)
	TweenService:Create(cpBanner, enterInfo, {
		Position = UDim2.new(0.5, 0, 0.22, 0),
		Size = UDim2.fromOffset(316, 76),
		BackgroundTransparency = 0.1,
	}):Play()
	TweenService:Create(cpStroke, enterInfo, { Transparency = 0.15 }):Play()
	TweenService:Create(cpTitle, enterInfo, { TextTransparency = 0 }):Play()
	TweenService:Create(cpProgress, enterInfo, { TextTransparency = 0 }):Play()
	TweenService:Create(cpBarBg, enterInfo, { BackgroundTransparency = 0.25 }):Play()
	TweenService:Create(cpBarFill, enterInfo, { BackgroundTransparency = 0 }):Play()

	local targetRatio = math.clamp(cpIndex / math.max(cpTotal, 1), 0.08, 1)
	TweenService:Create(
		cpBarFill,
		TweenInfo.new(0.55, Enum.EasingStyle.Quart, Enum.EasingDirection.Out),
		{ Size = UDim2.fromScale(targetRatio, 1) }
	):Play()

	task.delay(1.85, function()
		if cpBannerToken ~= myToken then
			return
		end
		local exitInfo = TweenInfo.new(0.32, Enum.EasingStyle.Quad, Enum.EasingDirection.In)
		local exitTween = TweenService:Create(cpBanner, exitInfo, {
			Position = UDim2.new(0.5, 0, 0.18, 0),
			BackgroundTransparency = 1,
		})
		exitTween:Play()
		TweenService:Create(cpStroke, exitInfo, { Transparency = 1 }):Play()
		TweenService:Create(cpTitle, exitInfo, { TextTransparency = 1 }):Play()
		TweenService:Create(cpProgress, exitInfo, { TextTransparency = 1 }):Play()
		TweenService:Create(cpBarBg, exitInfo, { BackgroundTransparency = 1 }):Play()
		TweenService:Create(cpBarFill, exitInfo, { BackgroundTransparency = 1 }):Play()
		exitTween.Completed:Connect(function()
			if cpBannerToken == myToken then
				cpBanner.Visible = false
			end
		end)
	end)
end

-- Cambio visual suave del pad del checkpoint tocado por este jugador
local function tintCheckpointPadLocal(cpIndex: number): ()
	local mapFolder = Workspace:FindFirstChild("ObbyCaoticoMap")
	local cpFolder = if mapFolder then mapFolder:FindFirstChild("Checkpoints") else nil
	local cpModel = if cpFolder then cpFolder:FindFirstChild("Checkpoint_" .. tostring(cpIndex)) else nil
	local innerPad = if cpModel then cpModel:FindFirstChild("InnerPad") else nil
	if innerPad and innerPad:IsA("BasePart") then
		TweenService:Create(
			innerPad,
			TweenInfo.new(0.4, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
			{ Color = CP_ACTIVE_PAD }
		):Play()
		local light = innerPad:FindFirstChild("CheckpointLight")
		if light and light:IsA("PointLight") then
			light.Color = CP_ACTIVE_PAD
			light.Brightness = 1.6
		end
	end
end

local function resetAllCheckpointPadsLocal(): ()
	local mapFolder = Workspace:FindFirstChild("ObbyCaoticoMap")
	local cpFolder = if mapFolder then mapFolder:FindFirstChild("Checkpoints") else nil
	if not cpFolder then
		return
	end
	for _, cpModel in ipairs(cpFolder:GetChildren()) do
		local innerPad = cpModel:FindFirstChild("InnerPad")
		if innerPad and innerPad:IsA("BasePart") then
			innerPad.Color = CP_NEUTRAL_PAD
			local light = innerPad:FindFirstChild("CheckpointLight")
			if light and light:IsA("PointLight") then
				light.Color = CP_NEUTRAL_PAD
				light.Brightness = 0.8
			end
		end
	end
end

-- ============================================================================
-- 3. Columnas Laterales Overlay con Imágenes de Regalos (Paleta Neutra)
-- ============================================================================

local function buildSideColumn(
	name: string,
	anchorX: number,
	posXScale: number,
	posXOffset: number,
	accentColor: Color3,
	headerColor: Color3,
	defaultHeader: string
): (Frame, TextLabel, ScrollingFrame)
	-- Contenedor limpio y flotante (fondo totalmente transparente para no tapar el stream)
	local container = Instance.new("Frame")
	container.Name = name
	container.AnchorPoint = Vector2.new(anchorX, 0.5)
	container.Position = UDim2.new(posXScale, posXOffset, 0.54, 0)
	container.Size = UDim2.fromOffset(224, 424)
	container.BackgroundTransparency = 1
	container.BorderSizePixel = 0
	container.ZIndex = 10
	container.Parent = screenGui

	-- Encabezado flotante tipo cápsula
	local header = Instance.new("Frame")
	header.Name = "Header"
	header.Size = UDim2.new(1, 0, 0, 34)
	header.BackgroundColor3 = headerColor
	header.BackgroundTransparency = 0.14
	header.BorderSizePixel = 0
	header.Parent = container
	addCorner(header, 12)
	addStroke(header, accentColor, 1.5, 0.25)
	addSoftGradient(header, Color3.fromRGB(255, 255, 255), Color3.fromRGB(210, 218, 232))

	local headerTitle = Instance.new("TextLabel")
	headerTitle.Name = "Title"
	headerTitle.Size = UDim2.new(1, -16, 1, 0)
	headerTitle.Position = UDim2.fromOffset(8, 0)
	headerTitle.BackgroundTransparency = 1
	headerTitle.Text = defaultHeader
	headerTitle.TextColor3 = TEXT_PRIMARY
	headerTitle.Font = Enum.Font.GothamBlack
	headerTitle.TextSize = 14
	headerTitle.TextTruncate = Enum.TextTruncate.AtEnd
	headerTitle.Parent = header

	local listFrame = Instance.new("ScrollingFrame")
	listFrame.Name = "GiftList"
	listFrame.Position = UDim2.fromOffset(0, 42)
	listFrame.Size = UDim2.new(1, 0, 1, -42)
	listFrame.BackgroundTransparency = 1
	listFrame.BorderSizePixel = 0
	listFrame.ScrollBarThickness = 3
	listFrame.ScrollBarImageColor3 = BORDER_NEUTRAL
	listFrame.AutomaticCanvasSize = Enum.AutomaticSize.Y
	listFrame.CanvasSize = UDim2.fromOffset(0, 0)
	listFrame.Parent = container

	local listPad = Instance.new("UIPadding")
	listPad.PaddingTop = UDim.new(0, 2)
	listPad.PaddingBottom = UDim.new(0, 4)
	listPad.PaddingLeft = UDim.new(0, 2)
	listPad.PaddingRight = UDim.new(0, 2)
	listPad.Parent = listFrame

	local gridLayout = Instance.new("UIGridLayout")
	gridLayout.CellSize = UDim2.fromOffset(104, 108)
	gridLayout.CellPadding = UDim2.fromOffset(8, 8)
	gridLayout.HorizontalAlignment = Enum.HorizontalAlignment.Center
	gridLayout.SortOrder = Enum.SortOrder.LayoutOrder
	gridLayout.Parent = listFrame

	return container, headerTitle, listFrame
end

local sabotagePanel, sabotageHeaderLabel, sabotageList = buildSideColumn(
	"SabotageColumn",
	0,
	0,
	14,
	SABOTAGE_ACCENT,
	SABOTAGE_HEADER,
	sabotageTitle
)

local helpPanel, helpHeaderLabel, helpList = buildSideColumn(
	"HelpColumn",
	1,
	1,
	-14,
	HELP_ACCENT,
	HELP_HEADER,
	helpTitle
)

local function clearListChildren(scroll: ScrollingFrame): ()
	for _, child in ipairs(scroll:GetChildren()) do
		if child:IsA("GuiObject") then
			child:Destroy()
		end
	end
end

local function addEmptyPlaceholder(scroll: ScrollingFrame, text: string): ()
	local label = Instance.new("TextLabel")
	label.Size = UDim2.fromOffset(204, 68)
	label.BackgroundColor3 = BG_DEEP
	label.BackgroundTransparency = 0.35
	label.Text = text
	label.TextColor3 = TEXT_MUTED
	label.Font = Enum.Font.GothamMedium
	label.TextSize = 11
	label.TextWrapped = true
	label.Parent = scroll
	addCorner(label, 10)
end

--[[
	Tarjeta flotante limpia en la columna overlay:
	- ARRIBA: Imagen real/automática del regalo (`ImageLabel`) centrada + costo/disparador compacto
	  (con ícono de respaldo automático si aún no está en catálogo o tarda en cargar).
	- ABAJO: Etiqueta llamativa tipo badge con el efecto/valor corto de la acción.
]]
local function addGiftCard(
	scroll: ScrollingFrame,
	order: number,
	iconSpec: IconSpec,
	actionDetail: string,
	badgeText: string,
	accentColor: Color3
): ()
	local card = Instance.new("Frame")
	card.Name = "RuleCard_" .. tostring(order)
	card.LayoutOrder = order
	card.Size = UDim2.fromOffset(104, 108)
	card.BackgroundColor3 = BG_DEEP
	card.BackgroundTransparency = 0.3
	card.BorderSizePixel = 0
	card.Parent = scroll
	addCorner(card, 12)
	addStroke(card, accentColor, 1.35, 0.35)

	-- Badge compacto superior derecho con monedas o disparador
	local costPill = Instance.new("TextLabel")
	costPill.Name = "CostBadge"
	costPill.AnchorPoint = Vector2.new(1, 0)
	costPill.Position = UDim2.new(1, -5, 0, 5)
	costPill.Size = UDim2.fromOffset(48, 16)
	costPill.BackgroundColor3 = BG_PANEL
	costPill.BackgroundTransparency = 0.12
	costPill.Text = badgeText
	costPill.TextColor3 = GOAL_GOLD
	costPill.Font = Enum.Font.GothamBlack
	costPill.TextSize = 9
	costPill.TextTruncate = Enum.TextTruncate.AtEnd
	costPill.ZIndex = 4
	costPill.Parent = card
	addCorner(costPill, 6)
	addStroke(costPill, GOAL_GOLD, 0.9, 0.55)

	-- Contenedor flotante superior de la IMAGEN del regalo (54x54 centrado arriba)
	local iconBox = Instance.new("Frame")
	iconBox.Name = "GiftIconBox"
	iconBox.AnchorPoint = Vector2.new(0.5, 0)
	iconBox.Position = UDim2.new(0.5, 0, 0, 14)
	iconBox.Size = UDim2.fromOffset(54, 54)
	iconBox.BackgroundColor3 = BG_PANEL
	iconBox.BackgroundTransparency = 0.25
	iconBox.BorderSizePixel = 0
	iconBox.ClipsDescendants = true
	iconBox.ZIndex = 2
	iconBox.Parent = card
	addCorner(iconBox, 14)
	addStroke(iconBox, iconSpec.tint, 1.3, 0.35)

	-- Emblema visual de respaldo automático (se oculta en cuanto carga el ImageLabel)
	local fallbackGlyph = Instance.new("TextLabel")
	fallbackGlyph.Name = "FallbackGlyph"
	fallbackGlyph.Size = UDim2.fromScale(1, 1)
	fallbackGlyph.BackgroundTransparency = 1
	fallbackGlyph.Text = iconSpec.glyph
	fallbackGlyph.TextColor3 = iconSpec.tint
	fallbackGlyph.Font = Enum.Font.GothamBlack
	fallbackGlyph.TextSize = 26
	fallbackGlyph.ZIndex = 2
	fallbackGlyph.Parent = iconBox

	local giftImage = Instance.new("ImageLabel")
	giftImage.Name = "GiftImage"
	giftImage.Size = UDim2.new(1, -8, 1, -8)
	giftImage.Position = UDim2.fromOffset(4, 4)
	giftImage.BackgroundTransparency = 1
	giftImage.Image = iconSpec.image
	giftImage.ImageColor3 = Color3.fromRGB(255, 255, 255)
	giftImage.ScaleType = Enum.ScaleType.Fit
	giftImage.ZIndex = 3
	giftImage.Parent = iconBox

	local function syncIconVisibility()
		if giftImage.IsLoaded then
			fallbackGlyph.Visible = false
		else
			fallbackGlyph.Visible = true
		end
	end
	syncIconVisibility()
	giftImage:GetPropertyChangedSignal("IsLoaded"):Connect(syncIconVisibility)

	-- Etiqueta llamativa INFERIOR con el efecto / valor de la acción
	local effectPill = Instance.new("Frame")
	effectPill.Name = "EffectBadge"
	effectPill.AnchorPoint = Vector2.new(0.5, 1)
	effectPill.Position = UDim2.new(0.5, 0, 1, -6)
	effectPill.Size = UDim2.new(1, -10, 0, 26)
	effectPill.BackgroundColor3 = accentColor
	effectPill.BackgroundTransparency = 0.22
	effectPill.BorderSizePixel = 0
	effectPill.ZIndex = 3
	effectPill.Parent = card
	addCorner(effectPill, 8)
	addStroke(effectPill, accentColor, 1.0, 0.2)

	local effectLabel = Instance.new("TextLabel")
	effectLabel.Name = "EffectLabel"
	effectLabel.Size = UDim2.new(1, -8, 1, 0)
	effectLabel.Position = UDim2.fromOffset(4, 0)
	effectLabel.BackgroundTransparency = 1
	effectLabel.Text = actionDetail
	effectLabel.TextColor3 = TEXT_PRIMARY
	effectLabel.Font = Enum.Font.GothamBlack
	effectLabel.TextSize = 11
	effectLabel.TextWrapped = true
	effectLabel.TextTruncate = Enum.TextTruncate.AtEnd
	effectLabel.ZIndex = 4
	effectLabel.Parent = effectPill
end

addEmptyPlaceholder(sabotageList, "Esperando reglas de la web...\nVincula tu robloxUsername en /dashboard.")
addEmptyPlaceholder(helpList, "Esperando reglas de la web...\nPulsa 'Sincronizar Web' en el Panel.")

local function renderSyncedConfig(config: { [string]: any }): ()
	if not localTitleOverride then
		if type(config.sabotageColumnTitle) == "string" and #config.sabotageColumnTitle > 0 then
			sabotageTitle = config.sabotageColumnTitle
		end
		if type(config.helpColumnTitle) == "string" and #config.helpColumnTitle > 0 then
			helpTitle = config.helpColumnTitle
		end
	end

	sabotageHeaderLabel.Text = sabotageTitle
	helpHeaderLabel.Text = helpTitle
	refreshScoreLabels()

	clearListChildren(sabotageList)
	clearListChildren(helpList)

	local mappings = config.mappings
	if type(mappings) ~= "table" then
		addEmptyPlaceholder(sabotageList, "Sin sabotajes activos.")
		addEmptyPlaceholder(helpList, "Sin ayudas activas.")
		return
	end

	local sabCount = 0
	local helpCount = 0

	for _, item in ipairs(mappings) do
		if type(item) == "table" then
			local explicitType = string.upper(tostring(item.actionType or ""))
			local cat = string.lower(tostring(item.category or ""))
			local isSabotage = if explicitType == "SABOTAGE"
				then true
				elseif explicitType == "HELP" then false
				else string.find(cat, "sabot", 1, true) ~= nil
			local eventType = tostring(item.eventType or "GIFT")

			local actionDetail = if type(item.actionShortDetail) == "string" and #item.actionShortDetail > 0
				then item.actionShortDetail
				else tostring(item.actionDisplayName or item.actionKey or "Acción")
			local coinCost = if eventType == "GIFT" then tonumber(item.giftCoinValue) else nil

			local badgeText = if eventType == "GIFT" then
				(if coinCost and coinCost > 0 then (tostring(coinCost) .. " 🪙") else "REGALO")
			elseif eventType == "LIKE_THRESHOLD" then (tostring(item.threshold or 100) .. " Likes")
			elseif eventType == "CHAT_COMMAND" then tostring(item.chatKeyword or "!cmd")
			elseif eventType == "FOLLOW" then "Seguidor"
			elseif eventType == "SHARE" then "Compartir"
			else eventType

			local iconSpec = resolveGiftIcon(item, isSabotage)

			if isSabotage then
				sabCount += 1
				addGiftCard(sabotageList, sabCount, iconSpec, actionDetail, badgeText, SABOTAGE_ACCENT)
			else
				helpCount += 1
				addGiftCard(helpList, helpCount, iconSpec, actionDetail, badgeText, HELP_ACCENT)
			end
		end
	end

	if sabCount == 0 then
		addEmptyPlaceholder(sabotageList, "Configura regalos de sabotaje en tu panel web.")
	end
	if helpCount == 0 then
		addEmptyPlaceholder(helpList, "Configura regalos de ayuda en tu panel web.")
	end
end

-- ============================================================================
-- 4. Panel de Streamer Unificado (Checkpoints, Meta de Wins, Títulos y Sync)
-- ============================================================================

local togglePanelBtn = Instance.new("TextButton")
togglePanelBtn.Name = "StreamerPanelToggle"
togglePanelBtn.AnchorPoint = Vector2.new(1, 0)
togglePanelBtn.Position = UDim2.new(1, -14, 0, 16)
togglePanelBtn.Size = UDim2.fromOffset(162, 38)
togglePanelBtn.BackgroundColor3 = BG_DEEP
togglePanelBtn.BackgroundTransparency = 0.1
togglePanelBtn.Text = "PANEL STREAMER"
togglePanelBtn.TextColor3 = TEXT_PRIMARY
togglePanelBtn.Font = Enum.Font.GothamBlack
togglePanelBtn.TextSize = 12
togglePanelBtn.ZIndex = 30
togglePanelBtn.Parent = screenGui
addCorner(togglePanelBtn, 10)
addStroke(togglePanelBtn, BORDER_NEUTRAL, 1.5, 0.25)

local drawer = Instance.new("ScrollingFrame")
drawer.Name = "StreamerControlDrawer"
drawer.AnchorPoint = Vector2.new(1, 0)
drawer.Position = UDim2.new(1, -14, 0, 62)
drawer.Size = UDim2.fromOffset(286, 412)
drawer.BackgroundColor3 = BG_DEEP
drawer.BackgroundTransparency = 0.06
drawer.BorderSizePixel = 0
drawer.ScrollBarThickness = 4
drawer.ScrollBarImageColor3 = BORDER_NEUTRAL
drawer.AutomaticCanvasSize = Enum.AutomaticSize.Y
drawer.CanvasSize = UDim2.fromOffset(0, 0)
drawer.Visible = false
drawer.ZIndex = 30
drawer.Parent = screenGui
addCorner(drawer, 14)
addStroke(drawer, BORDER_NEUTRAL, 1.6, 0.25)

local drawerPad = Instance.new("UIPadding")
drawerPad.PaddingTop = UDim.new(0, 12)
drawerPad.PaddingBottom = UDim.new(0, 14)
drawerPad.PaddingLeft = UDim.new(0, 12)
drawerPad.PaddingRight = UDim.new(0, 12)
drawerPad.Parent = drawer

local drawerLayout = Instance.new("UIListLayout")
drawerLayout.Padding = UDim.new(0, 8)
drawerLayout.SortOrder = Enum.SortOrder.LayoutOrder
drawerLayout.Parent = drawer

local function makeSectionHeader(order: number, text: string): ()
	local lbl = Instance.new("TextLabel")
	lbl.LayoutOrder = order
	lbl.Size = UDim2.new(1, 0, 0, 16)
	lbl.BackgroundTransparency = 1
	lbl.Text = text
	lbl.TextColor3 = TEXT_MUTED
	lbl.Font = Enum.Font.GothamBold
	lbl.TextSize = 11
	lbl.TextXAlignment = Enum.TextXAlignment.Left
	lbl.Parent = drawer
end

local function createNumericStepper(
	order: number,
	labelText: string,
	minVal: number,
	maxVal: number,
	initialVal: number,
	accent: Color3
): (() -> number, (number) -> ())
	local value = math.clamp(initialVal, minVal, maxVal)

	local row = Instance.new("Frame")
	row.LayoutOrder = order
	row.Size = UDim2.new(1, 0, 0, 36)
	row.BackgroundColor3 = BG_PANEL
	row.BorderSizePixel = 0
	row.Parent = drawer
	addCorner(row, 9)
	addStroke(row, accent, 1.2, 0.45)

	local title = Instance.new("TextLabel")
	title.Size = UDim2.new(1, -118, 1, 0)
	title.Position = UDim2.fromOffset(10, 0)
	title.BackgroundTransparency = 1
	title.Text = labelText
	title.TextColor3 = TEXT_PRIMARY
	title.Font = Enum.Font.GothamBold
	title.TextSize = 12
	title.TextXAlignment = Enum.TextXAlignment.Left
	title.Parent = row

	local minusBtn = Instance.new("TextButton")
	minusBtn.AnchorPoint = Vector2.new(1, 0.5)
	minusBtn.Position = UDim2.new(1, -78, 0.5, 0)
	minusBtn.Size = UDim2.fromOffset(26, 26)
	minusBtn.BackgroundColor3 = BG_CARD
	minusBtn.Text = "-"
	minusBtn.TextColor3 = TEXT_PRIMARY
	minusBtn.Font = Enum.Font.GothamBlack
	minusBtn.TextSize = 15
	minusBtn.Parent = row
	addCorner(minusBtn, 6)

	local inputBox = Instance.new("TextBox")
	inputBox.AnchorPoint = Vector2.new(1, 0.5)
	inputBox.Position = UDim2.new(1, -38, 0.5, 0)
	inputBox.Size = UDim2.fromOffset(36, 26)
	inputBox.BackgroundColor3 = BG_DEEP
	inputBox.Text = tostring(value)
	inputBox.TextColor3 = accent
	inputBox.Font = Enum.Font.GothamBlack
	inputBox.TextSize = 13
	inputBox.ClearTextOnFocus = false
	inputBox.Parent = row
	addCorner(inputBox, 6)

	local plusBtn = Instance.new("TextButton")
	plusBtn.AnchorPoint = Vector2.new(1, 0.5)
	plusBtn.Position = UDim2.new(1, -8, 0.5, 0)
	plusBtn.Size = UDim2.fromOffset(26, 26)
	plusBtn.BackgroundColor3 = BG_CARD
	plusBtn.Text = "+"
	plusBtn.TextColor3 = TEXT_PRIMARY
	plusBtn.Font = Enum.Font.GothamBlack
	plusBtn.TextSize = 15
	plusBtn.Parent = row
	addCorner(plusBtn, 6)

	local function setVal(nextVal: number)
		value = math.clamp(math.floor(nextVal), minVal, maxVal)
		inputBox.Text = tostring(value)
	end

	minusBtn.MouseButton1Click:Connect(function()
		setVal(value - 1)
	end)
	plusBtn.MouseButton1Click:Connect(function()
		setVal(value + 1)
	end)
	inputBox.FocusLost:Connect(function()
		local parsed = tonumber(inputBox.Text)
		if parsed then
			setVal(parsed)
		else
			inputBox.Text = tostring(value)
		end
	end)

	local function getVal(): number
		local parsed = tonumber(inputBox.Text)
		if parsed then
			setVal(parsed)
		end
		return value
	end

	return getVal, setVal
end

local function makeDrawerButton(order: number, label: string, bg: Color3, onClick: () -> ()): TextButton
	local btn = Instance.new("TextButton")
	btn.LayoutOrder = order
	btn.Size = UDim2.new(1, 0, 0, 32)
	btn.BackgroundColor3 = bg
	btn.Text = label
	btn.TextColor3 = TEXT_PRIMARY
	btn.Font = Enum.Font.GothamBold
	btn.TextSize = 12
	btn.Parent = drawer
	addCorner(btn, 9)
	btn.MouseButton1Click:Connect(onClick)
	return btn
end

-- Sección A: Configuración del Recorrido (Checkpoints y Meta de Wins)
makeSectionHeader(1, "CONFIGURACIÓN DE PARTIDA")

local getCheckpointInput, setCheckpointInput = createNumericStepper(
	2,
	"Checkpoints (1-15)",
	1,
	15,
	totalCheckpoints,
	HELP_ACCENT
)

local getTargetWinsInput, setTargetWinsInput = createNumericStepper(
	3,
	"Meta de Wins (1-50)",
	1,
	50,
	targetWins,
	GOAL_GOLD
)

makeDrawerButton(4, "Aplicar Checkpoints y Meta", HELP_HEADER, function()
	local desiredCheckpoints = getCheckpointInput()
	local desiredWins = getTargetWinsInput()
	remotes.StreamerControl:FireServer({
		action = "SET_COURSE_CONFIG",
		checkpointCount = desiredCheckpoints,
		targetWins = desiredWins,
	})
	drawer.Visible = false
end)

-- Sección B: Títulos locales de columnas
makeSectionHeader(5, "TÍTULOS DE COLUMNAS (LOCAL)")

local sabInput = Instance.new("TextBox")
sabInput.LayoutOrder = 6
sabInput.Size = UDim2.new(1, 0, 0, 30)
sabInput.BackgroundColor3 = BG_PANEL
sabInput.PlaceholderText = "Título Sabotajes (ej: VILLANOS)"
sabInput.Text = sabotageTitle
sabInput.TextColor3 = SABOTAGE_ACCENT
sabInput.Font = Enum.Font.GothamBold
sabInput.TextSize = 12
sabInput.ClearTextOnFocus = false
sabInput.Parent = drawer
addCorner(sabInput, 8)
addStroke(sabInput, SABOTAGE_ACCENT, 1.1, 0.45)

local helpInput = Instance.new("TextBox")
helpInput.LayoutOrder = 7
helpInput.Size = UDim2.new(1, 0, 0, 30)
helpInput.BackgroundColor3 = BG_PANEL
helpInput.PlaceholderText = "Título Ayudas (ej: HÉROES)"
helpInput.Text = helpTitle
helpInput.TextColor3 = HELP_ACCENT
helpInput.Font = Enum.Font.GothamBold
helpInput.TextSize = 12
helpInput.ClearTextOnFocus = false
helpInput.Parent = drawer
addCorner(helpInput, 8)
addStroke(helpInput, HELP_ACCENT, 1.1, 0.45)

makeDrawerButton(8, "Aplicar Títulos Locales", BG_CARD, function()
	local sText = string.gsub(sabInput.Text, "^%s*(.-)%s*$", "%1")
	local hText = string.gsub(helpInput.Text, "^%s*(.-)%s*$", "%1")
	if #sText > 0 then
		sabotageTitle = sText
	end
	if #hText > 0 then
		helpTitle = hText
	end
	localTitleOverride = true
	sabotageHeaderLabel.Text = sabotageTitle
	helpHeaderLabel.Text = helpTitle
	refreshScoreLabels()
	showAlertBanner("Títulos actualizados", sabotageTitle .. " vs " .. helpTitle, INFO_STEEL, 2.2)
end)

-- Sección C: Sincronización y Controles
makeSectionHeader(9, "SINCRONIZACIÓN Y CONTROL")

makeDrawerButton(10, "Sincronizar Web", Color3.fromRGB(58, 92, 124), function()
	localTitleOverride = false
	remotes.StreamerControl:FireServer({ action = "FORCE_SYNC" })
end)

local toggleOverlayBtn: TextButton
toggleOverlayBtn = makeDrawerButton(11, "Ocultar Columnas Overlay", BG_CARD, function()
	overlayVisible = not overlayVisible
	sabotagePanel.Visible = overlayVisible
	helpPanel.Visible = overlayVisible
	toggleOverlayBtn.Text = if overlayVisible
		then "Ocultar Columnas Overlay"
		else "Mostrar Columnas Overlay"
end)

-- Fila compacta: Reiniciar Vuelta | Reiniciar Wins
local resetRow = Instance.new("Frame")
resetRow.LayoutOrder = 12
resetRow.Size = UDim2.new(1, 0, 0, 32)
resetRow.BackgroundTransparency = 1
resetRow.Parent = drawer

local resetLayout = Instance.new("UIListLayout")
resetLayout.FillDirection = Enum.FillDirection.Horizontal
resetLayout.Padding = UDim.new(0, 6)
resetLayout.Parent = resetRow

local restartRunBtn = Instance.new("TextButton")
restartRunBtn.Size = UDim2.new(0.5, -3, 1, 0)
restartRunBtn.BackgroundColor3 = BG_CARD
restartRunBtn.Text = "Reiniciar Vuelta"
restartRunBtn.TextColor3 = TEXT_PRIMARY
restartRunBtn.Font = Enum.Font.GothamBold
restartRunBtn.TextSize = 11
restartRunBtn.Parent = resetRow
addCorner(restartRunBtn, 8)
restartRunBtn.MouseButton1Click:Connect(function()
	remotes.StreamerControl:FireServer({ action = "RESTART_RUN", resetWins = false })
	drawer.Visible = false
end)

local restartWinsBtn = Instance.new("TextButton")
restartWinsBtn.Size = UDim2.new(0.5, -3, 1, 0)
restartWinsBtn.BackgroundColor3 = SABOTAGE_HEADER
restartWinsBtn.Text = "Reiniciar Wins"
restartWinsBtn.TextColor3 = TEXT_PRIMARY
restartWinsBtn.Font = Enum.Font.GothamBold
restartWinsBtn.TextSize = 11
restartWinsBtn.Parent = resetRow
addCorner(restartWinsBtn, 8)
restartWinsBtn.MouseButton1Click:Connect(function()
	remotes.StreamerControl:FireServer({ action = "RESTART_RUN", resetWins = true })
	drawer.Visible = false
end)

togglePanelBtn.MouseButton1Click:Connect(function()
	drawer.Visible = not drawer.Visible
	if drawer.Visible then
		setCheckpointInput(totalCheckpoints)
		setTargetWinsInput(targetWins)
		sabInput.Text = sabotageTitle
		helpInput.Text = helpTitle
	end
end)

-- ============================================================================
-- 5. Barra de Efectos Activos (Abajo al centro)
-- ============================================================================

local effectsBar = Instance.new("Frame")
effectsBar.Name = "ActiveEffectsBar"
effectsBar.AnchorPoint = Vector2.new(0.5, 1)
effectsBar.Position = UDim2.new(0.5, 0, 1, -18)
effectsBar.Size = UDim2.new(0, 620, 0, 44)
effectsBar.BackgroundTransparency = 1
effectsBar.ZIndex = 15
effectsBar.Parent = screenGui

local effectsLayout = Instance.new("UIListLayout")
effectsLayout.FillDirection = Enum.FillDirection.Horizontal
effectsLayout.HorizontalAlignment = Enum.HorizontalAlignment.Center
effectsLayout.VerticalAlignment = Enum.VerticalAlignment.Center
effectsLayout.Padding = UDim.new(0, 8)
effectsLayout.Parent = effectsBar

local activeEffectPills: { [string]: { frame: Frame, token: number } } = {}

local function showActiveEffectPill(id: string, label: string, duration: number, color: Color3): ()
	local existing = activeEffectPills[id]
	local token = (if existing then existing.token else 0) + 1
	if existing and existing.frame.Parent then
		existing.frame:Destroy()
	end

	local pill = Instance.new("Frame")
	pill.Name = "Effect_" .. id
	pill.Size = UDim2.fromOffset(162, 36)
	pill.BackgroundColor3 = BG_DEEP
	pill.BackgroundTransparency = 0.12
	pill.ClipsDescendants = true
	pill.Parent = effectsBar
	addCorner(pill, 10)
	addStroke(pill, color, 1.4, 0.25)

	local progress = Instance.new("Frame")
	progress.Size = UDim2.fromScale(1, 0.15)
	progress.Position = UDim2.fromScale(0, 0.85)
	progress.BackgroundColor3 = color
	progress.BorderSizePixel = 0
	progress.Parent = pill

	local txt = Instance.new("TextLabel")
	txt.Size = UDim2.new(1, -12, 0.8, 0)
	txt.Position = UDim2.fromOffset(6, 2)
	txt.BackgroundTransparency = 1
	txt.Text = label
	txt.TextColor3 = TEXT_PRIMARY
	txt.Font = Enum.Font.GothamBold
	txt.TextSize = 11
	txt.TextTruncate = Enum.TextTruncate.AtEnd
	txt.Parent = pill

	activeEffectPills[id] = { frame = pill, token = token }

	local safeDuration = math.max(1, duration)
	TweenService:Create(
		progress,
		TweenInfo.new(safeDuration, Enum.EasingStyle.Linear),
		{ Size = UDim2.fromScale(0, 0.15) }
	):Play()

	task.delay(safeDuration, function()
		local current = activeEffectPills[id]
		if current and current.token == token then
			if current.frame.Parent then
				current.frame:Destroy()
			end
			activeEffectPills[id] = nil
		end
	end)
end

-- ============================================================================
-- 6. Efectos Visuales de Pantalla en UI (Flash sutil y Blur)
--    Nota: CameraShake y ColorCorrectionEffect de combate viven en ClientVFXController (60 FPS)
-- ============================================================================

local function triggerScreenFlash(color: Color3, duration: number): ()
	flashOverlay.BackgroundColor3 = color
	flashOverlay.BackgroundTransparency = 0.78
	TweenService:Create(
		flashOverlay,
		TweenInfo.new(math.max(0.2, duration), Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
		{ BackgroundTransparency = 1 }
	):Play()
end

local function triggerBlur(duration: number): ()
	local blur = Lighting:FindFirstChild("TikSyncClientBlur")
	if not blur or not blur:IsA("BlurEffect") then
		blur = Instance.new("BlurEffect")
		blur.Name = "TikSyncClientBlur"
		blur.Size = 0
		blur.Parent = Lighting
	end
	local blurEffect = blur :: BlurEffect
	blurEffect.Size = 14
	TweenService:Create(
		blurEffect,
		TweenInfo.new(math.max(0.5, duration), Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
		{ Size = 0 }
	):Play()
end

-- ============================================================================
-- 7. Conexiones con los RemoteEvents del Servidor
-- ============================================================================

remotes.ConfigSyncEvent.OnClientEvent:Connect(function(payload: any)
	if type(payload) ~= "table" or type(payload.config) ~= "table" then
		return
	end
	renderSyncedConfig(payload.config)
end)

remotes.HudEvent.OnClientEvent:Connect(function(payload: any)
	if type(payload) ~= "table" then
		return
	end
	if type(payload.checkpoint) == "number" then
		currentCheckpoint = payload.checkpoint
	end
	if type(payload.totalCheckpoints) == "number" then
		totalCheckpoints = payload.totalCheckpoints
	end
	if type(payload.wins) == "number" then
		currentWins = payload.wins
	end
	if type(payload.targetWins) == "number" then
		targetWins = payload.targetWins
	end
	if type(payload.sabotageCount) == "number" then
		sabotageScore = payload.sabotageCount
	end
	if type(payload.helpCount) == "number" then
		helpScore = payload.helpCount
	end
	if type(payload.elapsedSeconds) == "number" then
		timerLabel.Text = formatTime(payload.elapsedSeconds)
	end
	refreshScoreLabels()

	if payload.runReset == true then
		resetAllCheckpointPadsLocal()
	end

	if type(payload.checkpointReached) == "number" and payload.checkpointReached > 0 then
		tintCheckpointPadLocal(payload.checkpointReached)
		playCheckpointBannerAnimation(payload.checkpointReached, totalCheckpoints)
		SoundConfig.playExtra("CHECKPOINT_REACHED")
	end

	if payload.goalCompleted == true then
		triggerScreenFlash(GOAL_GOLD, 0.75)
		SoundConfig.playExtra("WIN_EARNED", 1.18)
	elseif payload.winEarned == true then
		triggerScreenFlash(HELP_ACCENT, 0.45)
		SoundConfig.playExtra("WIN_EARNED")
	end
end)

remotes.AlertEvent.OnClientEvent:Connect(function(payload: any)
	if type(payload) ~= "table" then
		return
	end
	local cat = tostring(payload.category or "INFO")
	local accent = if cat == "SABOTAGE"
		then SABOTAGE_ACCENT
		elseif cat == "HELP" then HELP_ACCENT
		elseif cat == "GOAL" then GOAL_GOLD
		else INFO_STEEL

	if type(payload.sabotageCount) == "number" then
		sabotageScore = payload.sabotageCount
	end
	if type(payload.helpCount) == "number" then
		helpScore = payload.helpCount
	end
	refreshScoreLabels()

	local bannerDuration = if payload.type == "GOAL_COMPLETED_BANNER"
		then 4.6
		elseif payload.type == "WIN_BANNER" then 3.6
		else 3.2

	showAlertBanner(
		tostring(payload.title or "Evento TikSync"),
		tostring(payload.subtitle or ""),
		accent,
		bannerDuration
	)
end)

remotes.EffectsEvent.OnClientEvent:Connect(function(payload: any)
	if type(payload) ~= "table" then
		return
	end
	local effectType = payload.type
	if effectType == "SCREEN_FLASH" then
		local rgb = payload.color
		local color = if type(rgb) == "table" and #rgb >= 3
			then Color3.fromRGB(rgb[1], rgb[2], rgb[3])
			else INFO_STEEL
		triggerScreenFlash(color, tonumber(payload.duration) or 0.45)
	elseif effectType == "SCREEN_BLUR" then
		triggerBlur(tonumber(payload.duration) or 1.8)
	elseif effectType == "ACTIVE_EFFECT" then
		local rgb = payload.color
		local color = if type(rgb) == "table" and #rgb >= 3
			then Color3.fromRGB(rgb[1], rgb[2], rgb[3])
			else INFO_STEEL
		showActiveEffectPill(
			tostring(payload.id or "EFFECT"),
			tostring(payload.label or "Efecto Activo"),
			tonumber(payload.duration) or 8,
			color
		)
	elseif effectType == "SHIELD_BLOCKED" then
		triggerScreenFlash(INFO_STEEL, 0.35)
		showAlertBanner(
			"¡ESCUDO / RESCATE ACTIVADO!",
			tostring(payload.message or "Bloqueaste el ataque"),
			INFO_STEEL,
			2.8
		)
	end
end)

-- Pedir sincronización inicial al servidor en cuanto carga el cliente
task.delay(1.0, function()
	remotes.StreamerControl:FireServer({ action = "FORCE_SYNC" })
end)
