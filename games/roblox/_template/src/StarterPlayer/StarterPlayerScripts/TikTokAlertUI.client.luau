--!strict
--[[
	TikTokAlertUI.client.luau — Interfaz de alertas en pantalla para Roblox (Cliente).
	Escucha el RemoteEvent "TikTokAlertEvent" y muestra tarjetas animadas en la parte
	superior central de la pantalla, junto con un destello visual y señal sonora.
]]

local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local SoundService = game:GetService("SoundService")
local TweenService = game:GetService("TweenService")

local localPlayer = assert(Players.LocalPlayer, "[TikTokAlertUI] Debe ejecutarse en un LocalScript.")
local playerGui = localPlayer:WaitForChild("PlayerGui")

local TikSyncRemotes = require(
	ReplicatedStorage:WaitForChild("TikSyncShared"):WaitForChild("TikSyncRemotes") :: ModuleScript
)
local alertEvent = TikSyncRemotes.getAlertEvent()

type AlertPayload = {
	title: string?,
	subtitle: string?,
	actor: string?,
	actionKey: string?,
	accent: string?,
	duration: number?,
	flashScreen: boolean?,
	isSimulated: boolean?,
}

local ACCENT_COLORS: { [string]: Color3 } = {
	chaos = Color3.fromRGB(244, 63, 94), -- Rosa / Rojo
	physics = Color3.fromRGB(245, 158, 11), -- Ámbar
	effect = Color3.fromRGB(6, 182, 212), -- Cian
	world = Color3.fromRGB(168, 85, 247), -- Violeta
	ui = Color3.fromRGB(217, 70, 239), -- Fucsia
}

local MAX_VISIBLE_ALERTS = 4

-- Crear ScreenGui principal (persistente al reaparecer el personaje)
local screenGui = Instance.new("ScreenGui")
screenGui.Name = "TikSyncAlertsGui"
screenGui.ResetOnSpawn = false
screenGui.IgnoreGuiInset = true
screenGui.ZIndexBehavior = Enum.ZIndexBehavior.Sibling
screenGui.Parent = playerGui

-- Capa de destello sutil para eventos de alto impacto
local flashOverlay = Instance.new("Frame")
flashOverlay.Name = "ImpactFlashOverlay"
flashOverlay.Size = UDim2.fromScale(1, 1)
flashOverlay.BackgroundColor3 = Color3.fromRGB(244, 63, 94)
flashOverlay.BackgroundTransparency = 1
flashOverlay.BorderSizePixel = 0
flashOverlay.ZIndex = 1
flashOverlay.Parent = screenGui

-- Contenedor vertical superior-centro para apilar alertas
local container = Instance.new("Frame")
container.Name = "AlertsContainer"
container.AnchorPoint = Vector2.new(0.5, 0)
container.Position = UDim2.new(0.5, 0, 0, 24)
container.Size = UDim2.new(0, 440, 0, 360)
container.BackgroundTransparency = 1
container.ZIndex = 5
container.Parent = screenGui

local listLayout = Instance.new("UIListLayout")
listLayout.FillDirection = Enum.FillDirection.Vertical
listLayout.HorizontalAlignment = Enum.HorizontalAlignment.Center
listLayout.VerticalAlignment = Enum.VerticalAlignment.Top
listLayout.Padding = UDim.new(0, 10)
listLayout.SortOrder = Enum.SortOrder.LayoutOrder
listLayout.Parent = container

local activeCards: { Frame } = {}
local orderCounter = 0

local function playCueSound(): ()
	pcall(function()
		local sound = Instance.new("Sound")
		sound.SoundId = "rbxassetid://9118823106"
		sound.Volume = 0.4
		sound.Parent = SoundService
		sound:Play()
		sound.Ended:Connect(function()
			sound:Destroy()
		end)
		task.delay(3, function()
			if sound.Parent then
				sound:Destroy()
			end
		end)
	end)
end

local function triggerScreenFlash(color: Color3): ()
	flashOverlay.BackgroundColor3 = color
	flashOverlay.BackgroundTransparency = 0.78
	local fade = TweenService:Create(
		flashOverlay,
		TweenInfo.new(0.55, Enum.EasingStyle.Quad, Enum.EasingDirection.Out),
		{ BackgroundTransparency = 1 }
	)
	fade:Play()
end

local function dismissCard(card: Frame): ()
	if not card.Parent then
		return
	end

	local idx = table.find(activeCards, card)
	if idx then
		table.remove(activeCards, idx)
	end

	local fadeOut = TweenService:Create(
		card,
		TweenInfo.new(0.28, Enum.EasingStyle.Quad, Enum.EasingDirection.In),
		{
			BackgroundTransparency = 1,
			Size = UDim2.new(1, 0, 0, 0),
		}
	)
	fadeOut:Play()
	fadeOut.Completed:Connect(function()
		if card.Parent then
			card:Destroy()
		end
	end)
end

local function showAlert(payload: AlertPayload): ()
	local accentColor = ACCENT_COLORS[payload.accent or "ui"] or ACCENT_COLORS.ui
	local duration = math.clamp(payload.duration or 4, 1.5, 15)

	-- Limitar número máximo de alertas simultáneas en pantalla
	while #activeCards >= MAX_VISIBLE_ALERTS do
		local oldest = activeCards[1]
		if oldest then
			dismissCard(oldest)
		else
			break
		end
	end

	orderCounter -= 1

	local card = Instance.new("Frame")
	card.Name = "TikSyncAlertCard"
	card.LayoutOrder = orderCounter
	card.Size = UDim2.new(1, 0, 0, 0)
	card.ClipsDescendants = true
	card.BackgroundColor3 = Color3.fromRGB(18, 18, 23)
	card.BackgroundTransparency = 0.08
	card.BorderSizePixel = 0
	card.Parent = container

	local corner = Instance.new("UICorner")
	corner.CornerRadius = UDim.new(0, 12)
	corner.Parent = card

	local stroke = Instance.new("UIStroke")
	stroke.Color = accentColor
	stroke.Thickness = 1.5
	stroke.Transparency = 0.25
	stroke.Parent = card

	-- Barra lateral de acento
	local accentBar = Instance.new("Frame")
	accentBar.Size = UDim2.new(0, 6, 1, 0)
	accentBar.BackgroundColor3 = accentColor
	accentBar.BorderSizePixel = 0
	accentBar.Parent = card

	-- Encabezado: quién disparó el evento
	local actorLabel = Instance.new("TextLabel")
	actorLabel.Position = UDim2.new(0, 18, 0, 8)
	actorLabel.Size = UDim2.new(1, -90, 0, 18)
	actorLabel.BackgroundTransparency = 1
	actorLabel.Font = Enum.Font.GothamBold
	actorLabel.TextSize = 13
	actorLabel.TextXAlignment = Enum.TextXAlignment.Left
	actorLabel.TextColor3 = accentColor
	actorLabel.TextTruncate = Enum.TextTruncate.AtEnd
	actorLabel.Text = payload.actor or "Evento de TikTok Live"
	actorLabel.Parent = card

	if payload.isSimulated then
		local simBadge = Instance.new("TextLabel")
		simBadge.AnchorPoint = Vector2.new(1, 0)
		simBadge.Position = UDim2.new(1, -12, 0, 8)
		simBadge.Size = UDim2.new(0, 64, 0, 18)
		simBadge.BackgroundColor3 = Color3.fromRGB(120, 53, 15)
		simBadge.BackgroundTransparency = 0.2
		simBadge.Font = Enum.Font.GothamBold
		simBadge.TextSize = 10
		simBadge.TextColor3 = Color3.fromRGB(253, 224, 71)
		simBadge.Text = "PRUEBA"
		simBadge.Parent = card

		local badgeCorner = Instance.new("UICorner")
		badgeCorner.CornerRadius = UDim.new(0, 6)
		badgeCorner.Parent = simBadge
	end

	-- Título principal de la acción
	local titleLabel = Instance.new("TextLabel")
	titleLabel.Position = UDim2.new(0, 18, 0, 27)
	titleLabel.Size = UDim2.new(1, -28, 0, 22)
	titleLabel.BackgroundTransparency = 1
	titleLabel.Font = Enum.Font.GothamBlack
	titleLabel.TextSize = 17
	titleLabel.TextXAlignment = Enum.TextXAlignment.Left
	titleLabel.TextColor3 = Color3.fromRGB(250, 250, 250)
	titleLabel.TextTruncate = Enum.TextTruncate.AtEnd
	titleLabel.Text = payload.title or "Acción Activada"
	titleLabel.Parent = card

	-- Subtítulo descriptivo
	local subtitleLabel = Instance.new("TextLabel")
	subtitleLabel.Position = UDim2.new(0, 18, 0, 50)
	subtitleLabel.Size = UDim2.new(1, -28, 0, 18)
	subtitleLabel.BackgroundTransparency = 1
	subtitleLabel.Font = Enum.Font.Gotham
	subtitleLabel.TextSize = 12
	subtitleLabel.TextXAlignment = Enum.TextXAlignment.Left
	subtitleLabel.TextColor3 = Color3.fromRGB(161, 161, 170)
	subtitleLabel.TextTruncate = Enum.TextTruncate.AtEnd
	subtitleLabel.Text = payload.subtitle or ""
	subtitleLabel.Parent = card

	table.insert(activeCards, card)

	-- Animación de entrada
	local expandIn = TweenService:Create(
		card,
		TweenInfo.new(0.28, Enum.EasingStyle.Back, Enum.EasingDirection.Out),
		{ Size = UDim2.new(1, 0, 0, 76) }
	)
	expandIn:Play()

	playCueSound()
	if payload.flashScreen then
		triggerScreenFlash(accentColor)
	end

	task.delay(duration, function()
		dismissCard(card)
	end)
end

alertEvent.OnClientEvent:Connect(function(payload: unknown)
	if type(payload) ~= "table" then
		return
	end
	showAlert(payload :: AlertPayload)
end)
