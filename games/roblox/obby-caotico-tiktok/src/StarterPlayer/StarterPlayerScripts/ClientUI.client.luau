--!strict
--[[
	ClientUI.client.luau — Interfaz Moderna y Overlay de Stream para "Obby Caótico TikTok"
	=======================================================================================
	Construye 100% por código (`ScreenGui`, `UICorner`, `UIStroke`, `TweenService`):
	  - HUD Superior: Etapa actual, Cronómetro y Marcador entre ambos bandos.
	  - Dos Columnas Laterales (Overlay para TikTok Live): semi-transparentes y ocultables,
	    sincronizadas con la web mostrando los títulos personalizados (sabotageColumnTitle /
	    helpColumnTitle), el costo en monedas/diamantes y la acción de cada regalo.
	  - Panel de Control del Streamer desplegable: elegir etapas (10/15/25/50), forzar
	    sincronización con la web, editar títulos localmente, ocultar overlay o reiniciar.
	  - Banner animado de Alerta en vivo y Barra de Efectos Activos con temporizador.
	  - Efectos de cámara del cliente (CameraShake, destellos de color y Blur temporal).
]]

local Lighting = game:GetService("Lighting")
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
local TweenService = game:GetService("TweenService")

local localPlayer = Players.LocalPlayer
local playerGui = localPlayer:WaitForChild("PlayerGui")

local GameRemotes = require(
	ReplicatedStorage:WaitForChild("TikSyncShared"):WaitForChild("GameRemotes") :: ModuleScript
)
local remotes = GameRemotes.get()

local SABOTAGE_COLOR = Color3.fromRGB(244, 63, 94)    -- Rojo/Rosa Neon
local SABOTAGE_ALT = Color3.fromRGB(168, 85, 247)     -- Violeta
local HELP_COLOR = Color3.fromRGB(52, 211, 153)       -- Esmeralda
local HELP_ALT = Color3.fromRGB(250, 204, 21)         -- Dorado
local INFO_COLOR = Color3.fromRGB(34, 211, 238)       -- Cian
local DARK_BG = Color3.fromRGB(14, 15, 24)
local CARD_BG = Color3.fromRGB(24, 26, 40)

-- Estado local del overlay
local sabotageTitle = "SABOTAJES"
local helpTitle = "AYUDAS"
local localTitleOverride = false
local overlayVisible = true
local currentStage = 0
local totalStages = 15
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
	s.Transparency = transparency or 0.25
	s.Parent = parent
	return s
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

-- Capa de destello de pantalla (Camera flash VFX)
local flashOverlay = Instance.new("Frame")
flashOverlay.Name = "ScreenFlash"
flashOverlay.Size = UDim2.fromScale(1, 1)
flashOverlay.BackgroundColor3 = INFO_COLOR
flashOverlay.BackgroundTransparency = 1
flashOverlay.BorderSizePixel = 0
flashOverlay.ZIndex = 1
flashOverlay.Parent = screenGui

-- ============================================================================
-- 1. HUD Superior (Etapa, Cronómetro y Marcador de Bandos)
-- ============================================================================

local topHud = Instance.new("Frame")
topHud.Name = "TopHUD"
topHud.AnchorPoint = Vector2.new(0.5, 0)
topHud.Position = UDim2.new(0.5, 0, 0, 14)
topHud.Size = UDim2.fromOffset(490, 56)
topHud.BackgroundColor3 = DARK_BG
topHud.BackgroundTransparency = 0.16
topHud.BorderSizePixel = 0
topHud.ZIndex = 10
topHud.Parent = screenGui
addCorner(topHud, 16)
addStroke(topHud, Color3.fromRGB(90, 82, 140), 1.8, 0.2)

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
	pill.BackgroundColor3 = CARD_BG
	pill.BackgroundTransparency = 0.15
	pill.BorderSizePixel = 0
	pill.Parent = topHud
	addCorner(pill, 10)
	addStroke(pill, accent, 1.3, 0.35)

	local label = Instance.new("TextLabel")
	label.Size = UDim2.new(1, -10, 1, 0)
	label.Position = UDim2.fromOffset(5, 0)
	label.BackgroundTransparency = 1
	label.Text = initialText
	label.TextColor3 = Color3.fromRGB(255, 255, 255)
	label.Font = Enum.Font.GothamBlack
	label.TextSize = 13
	label.TextTruncate = Enum.TextTruncate.AtEnd
	label.Parent = pill
	return label
end

local sabotageScoreLabel = createHudPill("SabotageScore", 128, SABOTAGE_COLOR, "SABOTAJES: 0")
local stageLabel = createHudPill("StageStat", 118, INFO_COLOR, "ETAPA 0 / 15")
local timerLabel = createHudPill("TimerStat", 80, Color3.fromRGB(220, 220, 235), "00:00")
local helpScoreLabel = createHudPill("HelpScore", 122, HELP_COLOR, "AYUDAS: 0")

local function refreshScoreLabels(): ()
	sabotageScoreLabel.Text = string.format("%s: %d", sabotageTitle, sabotageScore)
	helpScoreLabel.Text = string.format("%s: %d", helpTitle, helpScore)
	stageLabel.Text = string.format("ETAPA %d / %d", currentStage, totalStages)
end

-- ============================================================================
-- 2. Banner Animado de Alerta en Vivo (debajo del HUD superior)
-- ============================================================================

local alertBanner = Instance.new("Frame")
alertBanner.Name = "LiveAlertBanner"
alertBanner.AnchorPoint = Vector2.new(0.5, 0)
alertBanner.Position = UDim2.new(0.5, 0, 0, -90)
alertBanner.Size = UDim2.fromOffset(440, 68)
alertBanner.BackgroundColor3 = DARK_BG
alertBanner.BackgroundTransparency = 0.08
alertBanner.BorderSizePixel = 0
alertBanner.Visible = false
alertBanner.ZIndex = 20
alertBanner.Parent = screenGui
addCorner(alertBanner, 14)
local alertStroke = addStroke(alertBanner, INFO_COLOR, 2.2, 0.1)

local alertTitle = Instance.new("TextLabel")
alertTitle.Size = UDim2.new(1, -24, 0, 28)
alertTitle.Position = UDim2.fromOffset(12, 8)
alertTitle.BackgroundTransparency = 1
alertTitle.Text = ""
alertTitle.TextColor3 = Color3.fromRGB(255, 255, 255)
alertTitle.Font = Enum.Font.GothamBlack
alertTitle.TextSize = 18
alertTitle.TextTruncate = Enum.TextTruncate.AtEnd
alertTitle.Parent = alertBanner

local alertSub = Instance.new("TextLabel")
alertSub.Size = UDim2.new(1, -24, 0, 22)
alertSub.Position = UDim2.fromOffset(12, 38)
alertSub.BackgroundTransparency = 1
alertSub.Text = ""
alertSub.TextColor3 = Color3.fromRGB(212, 212, 230)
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
	alertBanner.Position = UDim2.new(0.5, 0, 0, -90)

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
			{ Position = UDim2.new(0.5, 0, 0, -90) }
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
-- 3. Columnas Laterales Sincronizadas con la Web (Overlay para el Stream)
-- ============================================================================

local function buildSideColumn(
	name: string,
	anchorX: number,
	posXScale: number,
	posXOffset: number,
	primaryColor: Color3,
	secondaryColor: Color3,
	defaultHeader: string
): (Frame, TextLabel, ScrollingFrame)
	local container = Instance.new("Frame")
	container.Name = name
	container.AnchorPoint = Vector2.new(anchorX, 0.5)
	container.Position = UDim2.new(posXScale, posXOffset, 0.54, 0)
	container.Size = UDim2.fromOffset(232, 390)
	container.BackgroundColor3 = DARK_BG
	container.BackgroundTransparency = 0.24
	container.BorderSizePixel = 0
	container.ZIndex = 10
	container.Parent = screenGui
	addCorner(container, 16)
	addStroke(container, primaryColor, 2, 0.25)

	local header = Instance.new("Frame")
	header.Name = "Header"
	header.Size = UDim2.new(1, 0, 0, 42)
	header.BackgroundColor3 = primaryColor
	header.BackgroundTransparency = 0.2
	header.BorderSizePixel = 0
	header.Parent = container
	addCorner(header, 14)

	local grad = Instance.new("UIGradient")
	grad.Color = ColorSequence.new(primaryColor, secondaryColor)
	grad.Rotation = 25
	grad.Parent = header

	local headerTitle = Instance.new("TextLabel")
	headerTitle.Name = "Title"
	headerTitle.Size = UDim2.new(1, -16, 1, 0)
	headerTitle.Position = UDim2.fromOffset(8, 0)
	headerTitle.BackgroundTransparency = 1
	headerTitle.Text = defaultHeader
	headerTitle.TextColor3 = Color3.fromRGB(255, 255, 255)
	headerTitle.Font = Enum.Font.GothamBlack
	headerTitle.TextSize = 16
	headerTitle.TextTruncate = Enum.TextTruncate.AtEnd
	headerTitle.Parent = header

	local listFrame = Instance.new("ScrollingFrame")
	listFrame.Name = "GiftList"
	listFrame.Position = UDim2.fromOffset(8, 48)
	listFrame.Size = UDim2.new(1, -16, 1, -56)
	listFrame.BackgroundTransparency = 1
	listFrame.BorderSizePixel = 0
	listFrame.ScrollBarThickness = 4
	listFrame.ScrollBarImageColor3 = primaryColor
	listFrame.AutomaticCanvasSize = Enum.AutomaticSize.Y
	listFrame.CanvasSize = UDim2.fromOffset(0, 0)
	listFrame.Parent = container

	local layout = Instance.new("UIListLayout")
	layout.Padding = UDim.new(0, 6)
	layout.SortOrder = Enum.SortOrder.LayoutOrder
	layout.Parent = listFrame

	return container, headerTitle, listFrame
end

local sabotagePanel, sabotageHeaderLabel, sabotageList = buildSideColumn(
	"SabotageColumn",
	0,
	0,
	14,
	SABOTAGE_COLOR,
	SABOTAGE_ALT,
	sabotageTitle
)

local helpPanel, helpHeaderLabel, helpList = buildSideColumn(
	"HelpColumn",
	1,
	1,
	-14,
	HELP_COLOR,
	HELP_ALT,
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
	label.Size = UDim2.new(1, -8, 0, 52)
	label.BackgroundTransparency = 1
	label.Text = text
	label.TextColor3 = Color3.fromRGB(165, 165, 188)
	label.Font = Enum.Font.GothamMedium
	label.TextSize = 11
	label.TextWrapped = true
	label.Parent = scroll
end

local function addGiftCard(
	scroll: ScrollingFrame,
	order: number,
	triggerLabel: string,
	actionLabel: string,
	coinCost: number?,
	accentColor: Color3
): ()
	local card = Instance.new("Frame")
	card.Name = "RuleCard_" .. tostring(order)
	card.LayoutOrder = order
	card.Size = UDim2.new(1, -4, 0, 50)
	card.BackgroundColor3 = CARD_BG
	card.BackgroundTransparency = 0.16
	card.BorderSizePixel = 0
	card.Parent = scroll
	addCorner(card, 10)
	addStroke(card, accentColor, 1.2, 0.45)

	local topRow = Instance.new("TextLabel")
	topRow.Size = UDim2.new(1, -68, 0, 20)
	topRow.Position = UDim2.fromOffset(10, 6)
	topRow.BackgroundTransparency = 1
	topRow.Text = triggerLabel
	topRow.TextColor3 = Color3.fromRGB(255, 255, 255)
	topRow.Font = Enum.Font.GothamBold
	topRow.TextSize = 13
	topRow.TextXAlignment = Enum.TextXAlignment.Left
	topRow.TextTruncate = Enum.TextTruncate.AtEnd
	topRow.Parent = card

	local costPill = Instance.new("TextLabel")
	costPill.AnchorPoint = Vector2.new(1, 0)
	costPill.Position = UDim2.new(1, -8, 0, 6)
	costPill.Size = UDim2.fromOffset(54, 19)
	costPill.BackgroundColor3 = Color3.fromRGB(45, 36, 18)
	costPill.BackgroundTransparency = 0.1
	costPill.Text = if coinCost and coinCost > 0 then (tostring(coinCost) .. " 🪙") else "EVENTO"
	costPill.TextColor3 = HELP_ALT
	costPill.Font = Enum.Font.GothamBlack
	costPill.TextSize = 11
	costPill.Parent = card
	addCorner(costPill, 6)

	local actionRow = Instance.new("TextLabel")
	actionRow.Size = UDim2.new(1, -18, 0, 18)
	actionRow.Position = UDim2.fromOffset(10, 27)
	actionRow.BackgroundTransparency = 1
	actionRow.Text = "→ " .. actionLabel
	actionRow.TextColor3 = accentColor
	actionRow.Font = Enum.Font.GothamSemibold
	actionRow.TextSize = 11
	actionRow.TextXAlignment = Enum.TextXAlignment.Left
	actionRow.TextTruncate = Enum.TextTruncate.AtEnd
	actionRow.Parent = card
end

-- Estado inicial de las columnas antes de la primera sincronización
addEmptyPlaceholder(sabotageList, "Esperando reglas de la web...\nVincula tu robloxUsername en /dashboard.")
addEmptyPlaceholder(helpList, "Esperando reglas de la web...\nPulsa 'Sincronizar Web' en el panel.")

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
			local cat = string.lower(tostring(item.category or ""))
			local isSabotage = string.find(cat, "sabot", 1, true) ~= nil
			local eventType = tostring(item.eventType or "GIFT")

			local triggerText = if eventType == "GIFT"
				then tostring(item.tiktokGiftName or ("Regalo #" .. tostring(item.tiktokGiftId or "?")))
				elseif eventType == "LIKE_THRESHOLD" then (tostring(item.threshold or 100) .. " Likes")
				elseif eventType == "CHAT_COMMAND" then tostring(item.chatKeyword or "!cmd")
				elseif eventType == "FOLLOW" then "Nuevo Seguidor"
				elseif eventType == "SHARE" then "Compartir Live"
				else eventType

			local actionName = tostring(item.actionDisplayName or item.actionKey or "Acción")
			local coinCost = if eventType == "GIFT" then tonumber(item.giftCoinValue) else nil

			if isSabotage then
				sabCount += 1
				addGiftCard(sabotageList, sabCount, triggerText, actionName, coinCost, SABOTAGE_COLOR)
			else
				helpCount += 1
				addGiftCard(helpList, helpCount, triggerText, actionName, coinCost, HELP_COLOR)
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
-- 4. Panel de Control del Streamer (Desplegable arriba a la derecha)
-- ============================================================================

local togglePanelBtn = Instance.new("TextButton")
togglePanelBtn.Name = "StreamerPanelToggle"
togglePanelBtn.AnchorPoint = Vector2.new(1, 0)
togglePanelBtn.Position = UDim2.new(1, -14, 0, 16)
togglePanelBtn.Size = UDim2.fromOffset(158, 38)
togglePanelBtn.BackgroundColor3 = DARK_BG
togglePanelBtn.BackgroundTransparency = 0.14
togglePanelBtn.Text = "PANEL STREAMER"
togglePanelBtn.TextColor3 = Color3.fromRGB(255, 255, 255)
togglePanelBtn.Font = Enum.Font.GothamBlack
togglePanelBtn.TextSize = 12
togglePanelBtn.ZIndex = 30
togglePanelBtn.Parent = screenGui
addCorner(togglePanelBtn, 12)
addStroke(togglePanelBtn, SABOTAGE_ALT, 1.8, 0.15)

local drawer = Instance.new("Frame")
drawer.Name = "StreamerControlDrawer"
drawer.AnchorPoint = Vector2.new(1, 0)
drawer.Position = UDim2.new(1, -14, 0, 62)
drawer.Size = UDim2.fromOffset(270, 316)
drawer.BackgroundColor3 = DARK_BG
drawer.BackgroundTransparency = 0.08
drawer.BorderSizePixel = 0
drawer.Visible = false
drawer.ZIndex = 30
drawer.Parent = screenGui
addCorner(drawer, 14)
addStroke(drawer, SABOTAGE_ALT, 1.8, 0.2)

local drawerPad = Instance.new("UIPadding")
drawerPad.PaddingTop = UDim.new(0, 12)
drawerPad.PaddingBottom = UDim.new(0, 12)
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
	lbl.TextColor3 = Color3.fromRGB(185, 185, 210)
	lbl.Font = Enum.Font.GothamBold
	lbl.TextSize = 11
	lbl.TextXAlignment = Enum.TextXAlignment.Left
	lbl.Parent = drawer
end

-- Sección A: Etapas de la torre (10, 15, 25, 50)
makeSectionHeader(1, "ETAPAS DE LA TORRE (REGENERAR)")

local stagesRow = Instance.new("Frame")
stagesRow.LayoutOrder = 2
stagesRow.Size = UDim2.new(1, 0, 0, 32)
stagesRow.BackgroundTransparency = 1
stagesRow.Parent = drawer

local stagesGrid = Instance.new("UIListLayout")
stagesGrid.FillDirection = Enum.FillDirection.Horizontal
stagesGrid.Padding = UDim.new(0, 6)
stagesGrid.Parent = stagesRow

for _, count in ipairs({ 10, 15, 25, 50 }) do
	local btn = Instance.new("TextButton")
	btn.Size = UDim2.new(0.25, -5, 1, 0)
	btn.BackgroundColor3 = CARD_BG
	btn.Text = tostring(count)
	btn.TextColor3 = Color3.fromRGB(255, 255, 255)
	btn.Font = Enum.Font.GothamBlack
	btn.TextSize = 13
	btn.Parent = stagesRow
	addCorner(btn, 8)
	addStroke(btn, INFO_COLOR, 1.2, 0.35)

	btn.MouseButton1Click:Connect(function()
		remotes.StreamerControl:FireServer({ action = "SET_STAGES", stages = count })
		drawer.Visible = false
	end)
end

-- Sección B: Editar títulos localmente en vivo
makeSectionHeader(3, "TÍTULOS DE COLUMNAS (LOCAL)")

local sabInput = Instance.new("TextBox")
sabInput.LayoutOrder = 4
sabInput.Size = UDim2.new(1, 0, 0, 30)
sabInput.BackgroundColor3 = CARD_BG
sabInput.PlaceholderText = "Título Sabotajes (ej: VILLANOS)"
sabInput.Text = sabotageTitle
sabInput.TextColor3 = SABOTAGE_COLOR
sabInput.Font = Enum.Font.GothamBold
sabInput.TextSize = 12
sabInput.ClearTextOnFocus = false
sabInput.Parent = drawer
addCorner(sabInput, 8)
addStroke(sabInput, SABOTAGE_COLOR, 1.2, 0.4)

local helpInput = Instance.new("TextBox")
helpInput.LayoutOrder = 5
helpInput.Size = UDim2.new(1, 0, 0, 30)
helpInput.BackgroundColor3 = CARD_BG
helpInput.PlaceholderText = "Título Ayudas (ej: HÉROES)"
helpInput.Text = helpTitle
helpInput.TextColor3 = HELP_COLOR
helpInput.Font = Enum.Font.GothamBold
helpInput.TextSize = 12
helpInput.ClearTextOnFocus = false
helpInput.Parent = drawer
addCorner(helpInput, 8)
addStroke(helpInput, HELP_COLOR, 1.2, 0.4)

local function makeDrawerButton(order: number, label: string, bg: Color3, onClick: () -> ()): TextButton
	local btn = Instance.new("TextButton")
	btn.LayoutOrder = order
	btn.Size = UDim2.new(1, 0, 0, 32)
	btn.BackgroundColor3 = bg
	btn.Text = label
	btn.TextColor3 = Color3.fromRGB(255, 255, 255)
	btn.Font = Enum.Font.GothamBold
	btn.TextSize = 12
	btn.Parent = drawer
	addCorner(btn, 9)
	btn.MouseButton1Click:Connect(onClick)
	return btn
end

makeDrawerButton(6, "Aplicar Títulos Locales", Color3.fromRGB(126, 34, 206), function()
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
	showAlertBanner("Títulos actualizados", sabotageTitle .. " vs " .. helpTitle, INFO_COLOR, 2.2)
end)

makeDrawerButton(7, "Forzar Sincronización Web", Color3.fromRGB(14, 116, 144), function()
	localTitleOverride = false
	remotes.StreamerControl:FireServer({ action = "FORCE_SYNC" })
end)

local toggleOverlayBtn: TextButton
toggleOverlayBtn = makeDrawerButton(8, "Ocultar Columnas Overlay", Color3.fromRGB(51, 65, 85), function()
	overlayVisible = not overlayVisible
	sabotagePanel.Visible = overlayVisible
	helpPanel.Visible = overlayVisible
	toggleOverlayBtn.Text = if overlayVisible
		then "Ocultar Columnas Overlay"
		else "Mostrar Columnas Overlay"
end)

makeDrawerButton(9, "Reiniciar Mi Partida", Color3.fromRGB(159, 18, 57), function()
	remotes.StreamerControl:FireServer({ action = "RESTART_RUN" })
	drawer.Visible = false
end)

togglePanelBtn.MouseButton1Click:Connect(function()
	drawer.Visible = not drawer.Visible
	if drawer.Visible then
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
	pill.Size = UDim2.fromOffset(156, 36)
	pill.BackgroundColor3 = DARK_BG
	pill.BackgroundTransparency = 0.14
	pill.ClipsDescendants = true
	pill.Parent = effectsBar
	addCorner(pill, 10)
	addStroke(pill, color, 1.5, 0.2)

	local progress = Instance.new("Frame")
	progress.Size = UDim2.fromScale(1, 0.16)
	progress.Position = UDim2.fromScale(0, 0.84)
	progress.BackgroundColor3 = color
	progress.BorderSizePixel = 0
	progress.Parent = pill

	local txt = Instance.new("TextLabel")
	txt.Size = UDim2.new(1, -12, 0.8, 0)
	txt.Position = UDim2.fromOffset(6, 2)
	txt.BackgroundTransparency = 1
	txt.Text = label
	txt.TextColor3 = Color3.fromRGB(255, 255, 255)
	txt.Font = Enum.Font.GothamBold
	txt.TextSize = 11
	txt.TextTruncate = Enum.TextTruncate.AtEnd
	txt.Parent = pill

	activeEffectPills[id] = { frame = pill, token = token }

	local safeDuration = math.max(1, duration)
	TweenService:Create(
		progress,
		TweenInfo.new(safeDuration, Enum.EasingStyle.Linear),
		{ Size = UDim2.fromScale(0, 0.16) }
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
-- 6. Efectos de Cámara y Pantalla del Cliente (CameraShake, Flash, Blur)
-- ============================================================================

local shakeEndClock = 0
local shakeIntensity = 0

RunService.RenderStepped:Connect(function()
	local char = localPlayer.Character
	local hum = if char then char:FindFirstChildOfClass("Humanoid") else nil
	if not hum then
		return
	end

	local now = os.clock()
	if now < shakeEndClock and shakeIntensity > 0 then
		local remain = math.clamp((shakeEndClock - now), 0, 1)
		local amp = shakeIntensity * remain
		hum.CameraOffset = Vector3.new(
			(math.random() - 0.5) * amp,
			(math.random() - 0.5) * amp,
			(math.random() - 0.5) * amp * 0.4
		)
	elseif hum.CameraOffset.Magnitude > 0.001 then
		hum.CameraOffset = Vector3.zero
	end
end)

local function triggerScreenFlash(color: Color3, duration: number): ()
	flashOverlay.BackgroundColor3 = color
	flashOverlay.BackgroundTransparency = 0.62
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
	blurEffect.Size = 18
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
	if type(payload.stage) == "number" then
		currentStage = payload.stage
	end
	if type(payload.totalStages) == "number" then
		totalStages = payload.totalStages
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

	if type(payload.checkpointReached) == "number" then
		showAlertBanner(
			"¡CHECKPOINT ETAPA " .. tostring(payload.checkpointReached) .. "!",
			"Progreso guardado automáticamente",
			INFO_COLOR,
			2.0
		)
	end
end)

remotes.AlertEvent.OnClientEvent:Connect(function(payload: any)
	if type(payload) ~= "table" then
		return
	end
	local cat = tostring(payload.category or "INFO")
	local accent = if cat == "SABOTAGE"
		then SABOTAGE_COLOR
		elseif cat == "HELP" then HELP_COLOR
		else INFO_COLOR

	if type(payload.sabotageCount) == "number" then
		sabotageScore = payload.sabotageCount
	end
	if type(payload.helpCount) == "number" then
		helpScore = payload.helpCount
	end
	refreshScoreLabels()

	showAlertBanner(
		tostring(payload.title or "Evento TikSync"),
		tostring(payload.subtitle or ""),
		accent,
		if payload.type == "VICTORY_BANNER" then 4.8 else 3.4
	)
end)

remotes.EffectsEvent.OnClientEvent:Connect(function(payload: any)
	if type(payload) ~= "table" then
		return
	end
	local effectType = payload.type
	if effectType == "CAMERA_SHAKE" then
		shakeIntensity = tonumber(payload.intensity) or 1.2
		shakeEndClock = os.clock() + (tonumber(payload.duration) or 0.45)
	elseif effectType == "SCREEN_FLASH" then
		local rgb = payload.color
		local color = if type(rgb) == "table" and #rgb >= 3
			then Color3.fromRGB(rgb[1], rgb[2], rgb[3])
			else INFO_COLOR
		triggerScreenFlash(color, tonumber(payload.duration) or 0.45)
	elseif effectType == "SCREEN_BLUR" then
		triggerBlur(tonumber(payload.duration) or 2.0)
	elseif effectType == "ACTIVE_EFFECT" then
		local rgb = payload.color
		local color = if type(rgb) == "table" and #rgb >= 3
			then Color3.fromRGB(rgb[1], rgb[2], rgb[3])
			else INFO_COLOR
		showActiveEffectPill(
			tostring(payload.id or "EFFECT"),
			tostring(payload.label or "Efecto Activo"),
			tonumber(payload.duration) or 8,
			color
		)
	elseif effectType == "SHIELD_BLOCKED" then
		triggerScreenFlash(INFO_COLOR, 0.4)
		showAlertBanner(
			"¡ESCUDO / RESCATE ACTIVADO!",
			tostring(payload.message or "Bloqueaste el ataque"),
			INFO_COLOR,
			2.8
		)
	end
end)

-- Pedir sincronización inicial al servidor en cuanto carga el cliente
task.delay(1.0, function()
	remotes.StreamerControl:FireServer({ action = "FORCE_SYNC" })
end)
