import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { EventLogStatus, InteractionState, TikTokConnectionStatus } from '@tiksync/shared';
import {
  Activity,
  AlertTriangle,
  ExternalLink,
  Eye,
  Flame,
  Gamepad2,
  Globe,
  Heart,
  Layers,
  Loader2,
  Pause,
  Play,
  Plug,
  PlugZap,
  Shield,
  Sparkles,
  Square,
  Trash2,
  UserCheck,
  Zap,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { api, buildWebGameLaunchUrl } from '../lib/api';
import { useTikSyncStore } from '../store/useTikSyncStore';
import { GiftAvatar } from './GiftAvatar';
import { TutorialButton } from './TutorialButton';

const CONNECTION_BADGE: Record<TikTokConnectionStatus, { label: string; className: string }> = {
  DISCONNECTED: {
    label: 'Desconectado',
    className: 'border-zinc-700 bg-zinc-800/80 text-zinc-300',
  },
  CONNECTING: {
    label: 'Conectando...',
    className: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  },
  CONNECTED: {
    label: 'En Vivo Conectado',
    className: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300',
  },
  RECONNECTING: {
    label: 'Reconectando...',
    className: 'border-amber-500/40 bg-amber-500/15 text-amber-300',
  },
  ERROR: {
    label: 'Error de conexión',
    className: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
  },
};

const FEED_STATUS_STYLE: Record<EventLogStatus, string> = {
  QUEUED: 'border-sky-500/30 bg-sky-500/10 text-sky-300',
  SENT: 'border-violet-500/30 bg-violet-500/10 text-violet-300',
  EXECUTED: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300',
  FAILED: 'border-rose-500/30 bg-rose-500/10 text-rose-300',
  IGNORED: 'border-zinc-700 bg-zinc-800/70 text-zinc-400',
};

interface LiveDashboardProps {
  onOpenProfile: () => void;
}

export function LiveDashboard({ onOpenProfile }: LiveDashboardProps) {
  const { t, tr, locale } = useTranslation();
  const user = useTikSyncStore((s) => s.user);
  const token = useTikSyncStore((s) => s.token);
  const games = useTikSyncStore((s) => s.games);
  const selectedGameId = useTikSyncStore((s) => s.selectedGameId);
  const selectedGameDetail = useTikSyncStore((s) => s.selectedGameDetail);
  const sessionState = useTikSyncStore((s) => s.sessionState);
  const feed = useTikSyncStore((s) => s.feed);
  const selectGame = useTikSyncStore((s) => s.selectGame);
  const clearFeed = useTikSyncStore((s) => s.clearFeed);
  const pushToast = useTikSyncStore((s) => s.pushToast);

  const [tiktokInput, setTiktokInput] = useState(
    sessionState.tiktokUsername ?? user?.tiktokUsername ?? '',
  );
  const [simUser, setSimUser] = useState('viewer_demo');
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    if (sessionState.tiktokUsername) {
      setTiktokInput(sessionState.tiktokUsername);
    } else if (user?.tiktokUsername && !tiktokInput) {
      setTiktokInput(user.tiktokUsername);
    }
  }, [sessionState.tiktokUsername, user?.tiktokUsername, tiktokInput]);

  const selectedGameSummary = useMemo(
    () => games.find((g) => g.id === selectedGameId) ?? null,
    [games, selectedGameId],
  );

  const isWebGameSelected = useMemo(() => {
    const platform = selectedGameDetail?.platform ?? selectedGameSummary?.platform;
    if (platform === 'WEB' || platform === 'ROBLOX') {
      return platform === 'WEB';
    }
    return Boolean(
      selectedGameDetail?.playUrl ||
        selectedGameSummary?.isWebGame ||
        selectedGameSummary?.playUrl,
    );
  }, [selectedGameDetail, selectedGameSummary]);

  const gamePlatformById = useMemo(() => {
    const map = new Map<string, 'WEB' | 'ROBLOX'>();
    for (const g of games) {
      map.set(g.id, g.platform ?? (g.isWebGame || g.playUrl ? 'WEB' : 'ROBLOX'));
    }
    return map;
  }, [games]);

  const isConnectedOrConnecting =
    sessionState.connectionStatus === 'CONNECTED' ||
    sessionState.connectionStatus === 'CONNECTING' ||
    sessionState.connectionStatus === 'RECONNECTING';

  const quickGiftMappings = useMemo(() => {
    return (selectedGameDetail?.mappings ?? [])
      .filter((m) => m.isEnabled && m.eventType === 'GIFT')
      .slice(0, 6);
  }, [selectedGameDetail?.mappings]);

  const sabotageTitle = selectedGameDetail?.config.sabotageColumnTitle ?? 'SABOTAJES';
  const helpTitle = selectedGameDetail?.config.helpColumnTitle ?? 'AYUDAS';

  const connectionBadgeLabel = (status: TikTokConnectionStatus): string => {
    switch (status) {
      case 'DISCONNECTED':
        return tr('Desconectado', 'Disconnected');
      case 'CONNECTING':
        return tr('Conectando...', 'Connecting...');
      case 'CONNECTED':
        return tr('En Vivo Conectado', 'Live Connected');
      case 'RECONNECTING':
        return tr('Reconectando...', 'Reconnecting...');
      case 'ERROR':
        return tr('Error de conexión', 'Connection Error');
    }
  };

  const handleConnect = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    const cleanUser = tiktokInput.trim().replace(/^@+/, '');
    if (!cleanUser) {
      pushToast('warning', tr('Ingresa tu @usuario de TikTok antes de conectar.', 'Enter your TikTok @username before connecting.'));
      return;
    }
    if (!selectedGameId) {
      pushToast('warning', tr('Selecciona primero un juego disponible.', 'Select an available game first.'));
      return;
    }

    setBusyAction('connect');
    try {
      await api.connectTikTok(cleanUser, selectedGameId);
      pushToast('success', t('store.tiktokConnected', { username: cleanUser }));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('store.tiktokConnectError');
      pushToast('error', msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handleDisconnect = async (): Promise<void> => {
    setBusyAction('disconnect');
    try {
      await api.disconnectTikTok();
      pushToast('info', t('store.tiktokDisconnected'));
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('store.tiktokDisconnectError');
      pushToast('error', msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handleInteractionChange = async (next: InteractionState): Promise<void> => {
    setBusyAction(`state-${next}`);
    try {
      await api.setInteractionState(next);
      const label =
        next === 'RUNNING'
          ? isWebGameSelected
            ? tr(
                'Interacciones iniciadas (enviando al juego web en tiempo real).',
                'Interactions started (sending to the web game in real time).',
              )
            : tr('Interacciones iniciadas (enviando al juego).', 'Interactions started (sending to the game).')
          : next === 'PAUSED'
            ? tr('Interacciones en pausa (solo feed visual).', 'Interactions paused (visual feed only).')
            : tr('Interacciones detenidas.', 'Interactions stopped.');
      pushToast('info', label);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('store.sessionStatusError');
      pushToast('error', msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handleClearQueue = async (): Promise<void> => {
    setBusyAction('clear-queue');
    try {
      const res = await api.clearQueue(selectedGameId ?? undefined);
      pushToast(
        'warning',
        tr(
          `Cola limpiada: ${res.clearedCount} evento(s) pendiente(s) cancelado(s).`,
          `Queue cleared: ${res.clearedCount} pending event(s) cancelled.`,
        ),
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('store.queueClearError');
      pushToast('error', msg);
    } finally {
      setBusyAction(null);
    }
  };

  const handleSimulate = async (params: {
    label: string;
    eventType: 'GIFT' | 'LIKE_THRESHOLD' | 'FOLLOW' | 'SHARE' | 'CHAT_COMMAND';
    tiktokGiftId?: number;
    tiktokGiftName?: string;
    likeCount?: number;
    directActionKey?: string;
  }): Promise<void> => {
    if (!selectedGameId) {
      pushToast('warning', t('live.selectGameWarning'));
      return;
    }

    setBusyAction(`sim-${params.label}`);
    try {
      const res = await api.simulateEvent({
        gameId: selectedGameId,
        eventType: params.eventType,
        tiktokUser: simUser.trim() || 'viewer_demo',
        tiktokGiftId: params.tiktokGiftId,
        tiktokGiftName: params.tiktokGiftName,
        repeatCount: 1,
        likeCount: params.likeCount,
        directActionKey: params.directActionKey,
        ...(isWebGameSelected ? {} : { targetRobloxUsername: user?.robloxUsername ?? undefined }),
      });

      if (res.dispatched.length > 0) {
        const target = isWebGameSelected ? null : res.dispatched[0]?.targetRobloxUsername;
        pushToast(
          'success',
          tr(
            `Prueba enviada: ${params.label}${target ? ` → ${target}` : ''}.`,
            `Test sent: ${params.label}${target ? ` → ${target}` : ''}.`,
          ),
        );
      } else {
        pushToast(
          'warning',
          res.ignoredReason ??
            tr(
              'Ninguna regla habilitada coincidió con la prueba.',
              'No enabled rule matched this test.',
            ),
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t('store.simulateError');
      pushToast('error', msg);
    } finally {
      setBusyAction(null);
    }
  };

  const connBadge = CONNECTION_BADGE[sessionState.connectionStatus];

  return (
    <div className="space-y-6">
      {/* Encabezado y selector de juego */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">{t('nav.streamer.dashboard')}</h2>
          <p className="mt-0.5 text-sm text-zinc-400">
            {t('live.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <TutorialButton section="live" />
          {isWebGameSelected && selectedGameDetail?.playUrl && (
            <button
              type="button"
              onClick={() => {
                const url = buildWebGameLaunchUrl(
                  selectedGameDetail.playUrl!,
                  selectedGameDetail.id,
                  token,
                  user?.tiktokUsername ?? user?.username ?? null,
                );
                window.open(url, '_blank', 'noopener');
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-3 py-2 text-xs font-bold text-zinc-950 transition hover:brightness-110"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              {t('games.playWebGame')}
            </button>
          )}
          {isWebGameSelected ? (
            <Globe className="h-4 w-4 text-emerald-400" />
          ) : (
            <Gamepad2 className="h-4 w-4 text-fuchsia-400" />
          )}
          <select
            value={selectedGameId ?? ''}
            onChange={(e) => void selectGame(e.target.value || null, true)}
            className="rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-sm font-medium text-zinc-100 focus:border-fuchsia-500 focus:outline-none"
          >
            {games.filter((g) => g.hasAccess).length === 0 ? (
              <option value="">
                {tr('Sin juegos desbloqueados (revisa Suscripción)', 'No unlocked games (check Subscription)')}
              </option>
            ) : (
              games.map((g) => (
                <option key={g.id} value={g.id} disabled={!g.hasAccess}>
                  {g.hasAccess ? g.name : `${g.name} (${t('games.locked')})`}
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {/* Aviso si falta vincular Roblox (solo en juegos de Roblox) o TikTok */}
      {(() => {
        const needsRoblox = Boolean(selectedGameId) && !isWebGameSelected && !user?.robloxUsername;
        const needsTikTok = !user?.tiktokUsername;
        if (!needsRoblox && !needsTikTok) return null;

        return (
          <div className="flex flex-col items-start justify-between gap-3 rounded-2xl border border-amber-500/40 bg-amber-950/30 p-4 sm:flex-row sm:items-center">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-400" />
              <div className="text-sm">
                <p className="font-semibold text-amber-200">
                  {tr('Completa tu perfil de conexión', 'Complete your connection profile')}
                </p>
                <p className="text-xs text-amber-200/80">
                  {needsRoblox
                    ? tr(
                        'Para juegos de Roblox, vincula tu usuario de Roblox en Mi Perfil (opcional si solo usas Juegos Web).',
                        'For Roblox games, link your Roblox username in My Profile (optional if you only use Web Games).',
                      )
                    : tr(
                        'Configura tu @usuario de TikTok en tu perfil para sincronizar regalos y conectar más rápido.',
                        'Set your TikTok @username in your profile to sync gifts and connect faster.',
                      )}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenProfile}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-amber-600 tiksync-on-solid"
            >
              <UserCheck className="h-4 w-4" />
              {tr('Ir a Mi Perfil', 'Go to My Profile')}
            </button>
          </div>
        );
      })()}

      {/* Métricas rápidas */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>{tr('Estado TikTok', 'TikTok Status')}</span>
            <Activity className="h-4 w-4 text-fuchsia-400" />
          </div>
          <div className="mt-2">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${connBadge.className}`}
            >
              {connectionBadgeLabel(sessionState.connectionStatus)}
            </span>
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>{t('live.viewers')}</span>
            <Eye className="h-4 w-4 text-cyan-400" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-white">
            {sessionState.viewerCount.toLocaleString()}
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>{tr('Likes acumulados', 'Total Likes')}</span>
            <Heart className="h-4 w-4 text-rose-400" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-white">
            {sessionState.totalLikes.toLocaleString()}
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-4">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span>{tr('Mi cola pendiente', 'Pending Queue')}</span>
            <Layers className="h-4 w-4 text-amber-400" />
          </div>
          <p className="mt-1.5 text-2xl font-bold text-white">{sessionState.queueSize}</p>
        </div>
      </div>

      {/* Conexión TikTok + Control Maestro */}
      <div className="grid gap-6 lg:grid-cols-2">
        <form
          onSubmit={(e) => void handleConnect(e)}
          className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-white">
              {tr('Conexión a TikTok Live', 'TikTok Live Connection')}
            </h3>
            {isWebGameSelected ? (
              sessionState.webGameConnected ? (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                  <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                  <Globe className="h-3 w-3" />
                  {t('live.webGameConnected')}
                  {(sessionState.webGameConnectedCount ?? 0) > 1
                    ? ` (${sessionState.webGameConnectedCount})`
                    : ''}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-200">
                  <Globe className="h-3 w-3 text-amber-300" />
                  {t('live.webGameWaiting')}
                </span>
              )
            ) : (
              user?.robloxUsername && (
                <span className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-1 font-mono text-[11px] text-cyan-300">
                  {t('live.robloxTarget')}: {user.robloxUsername}
                </span>
              )
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <span className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-bold text-zinc-500">
                @
              </span>
              <input
                type="text"
                value={tiktokInput}
                onChange={(e) => setTiktokInput(e.target.value)}
                placeholder={tr('usuario_tiktok', 'tiktok_username')}
                disabled={isConnectedOrConnecting}
                className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pr-3 pl-8 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-fuchsia-500 focus:outline-none disabled:opacity-60"
              />
            </div>

            {isConnectedOrConnecting ? (
              <button
                type="button"
                disabled={busyAction === 'disconnect'}
                onClick={() => void handleDisconnect()}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-500 disabled:opacity-50"
              >
                {busyAction === 'disconnect' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <PlugZap className="h-4 w-4" />
                )}
                {t('live.disconnect')}
              </button>
            ) : (
              <button
                type="submit"
                disabled={busyAction === 'connect' || !selectedGameId}
                className="inline-flex items-center justify-center gap-2 rounded-xl bg-fuchsia-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-fuchsia-500 disabled:opacity-50"
              >
                {busyAction === 'connect' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Plug className="h-4 w-4" />
                )}
                {t('live.connect')}
              </button>
            )}
          </div>

          {sessionState.lastError && (
            <p className="rounded-xl border border-rose-500/30 bg-rose-950/40 px-3 py-2 text-xs text-rose-300">
              {sessionState.lastError}
            </p>
          )}
        </form>

        {/* Control Maestro + Botón de Pánico */}
        <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">
              {tr('Control Maestro de Interacciones', 'Master Interaction Control')}
            </h3>
            <span className="font-mono text-xs text-zinc-400">
              {t('common.status')}:{' '}
              <strong className="text-white">{sessionState.interactionState}</strong>
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleInteractionChange('RUNNING')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                sessionState.interactionState === 'RUNNING'
                  ? 'border-emerald-500 bg-emerald-500/20 text-emerald-200 shadow-sm'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-emerald-500/40'
              }`}
            >
              <Play className="h-4 w-4" />
              {tr('Iniciar', 'Start')}
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleInteractionChange('PAUSED')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                sessionState.interactionState === 'PAUSED'
                  ? 'border-amber-500 bg-amber-500/20 text-amber-200 shadow-sm'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-amber-500/40'
              }`}
            >
              <Pause className="h-4 w-4" />
              {t('live.pause')}
            </button>

            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => void handleInteractionChange('STOPPED')}
              className={`inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition ${
                sessionState.interactionState === 'STOPPED'
                  ? 'border-rose-500 bg-rose-500/20 text-rose-200 shadow-sm'
                  : 'border-zinc-800 bg-zinc-950 text-zinc-300 hover:border-rose-500/40'
              }`}
            >
              <Square className="h-4 w-4" />
              {t('live.stop')}
            </button>
          </div>

          <button
            type="button"
            disabled={busyAction === 'clear-queue'}
            onClick={() => void handleClearQueue()}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs font-bold text-rose-300 transition hover:bg-rose-500/20 disabled:opacity-50"
          >
            {busyAction === 'clear-queue' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="h-4 w-4" />
            )}
            {tr(
              `Botón de Pánico — Limpiar Mi Cola (${sessionState.queueSize})`,
              `Panic Button — Clear My Queue (${sessionState.queueSize})`,
            )}
          </button>
        </div>
      </div>

      {/* Simulador Rápido + Feed en Tiempo Real */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* Simulador */}
        <div className="space-y-4 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 lg:col-span-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-fuchsia-400" />
              <h3 className="text-sm font-semibold text-white">
                {tr('Simulador y Pruebas Rápidas', 'Simulator & Quick Tests')}
              </h3>
            </div>
            <input
              type="text"
              value={simUser}
              onChange={(e) => setSimUser(e.target.value)}
              placeholder={tr('espectador', 'viewer')}
              className="w-32 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-200 focus:border-fuchsia-500 focus:outline-none"
              title={t('live.simulatorUser')}
            />
          </div>

          {quickGiftMappings.length > 0 && (
            <div className="space-y-2">
              <p className="text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
                {tr('Tus regalos configurados', 'Your configured gifts')}
              </p>
              <div className="grid grid-cols-2 gap-2">
                {quickGiftMappings.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() =>
                      void handleSimulate({
                        label: `${m.tiktokGiftName ?? tr('Regalo', 'Gift')} → ${m.gameAction.displayName}`,
                        eventType: 'GIFT',
                        tiktokGiftId: m.tiktokGiftId ?? undefined,
                        tiktokGiftName: m.tiktokGiftName ?? undefined,
                      })
                    }
                    className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950/80 p-2 text-left transition hover:border-fuchsia-500/50 hover:bg-zinc-900"
                  >
                    <GiftAvatar
                      name={m.tiktokGiftName ?? tr('Regalo', 'Gift')}
                      imageUrl={m.giftImageUrl}
                      diamondCount={m.giftCoinValue}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-zinc-100">
                        {m.tiktokGiftName ?? `${tr('Regalo', 'Gift')} #${m.tiktokGiftId}`}
                      </p>
                      <p className="truncate text-[10px] text-zinc-400">
                        {m.gameAction.displayName}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Disparo directo por acciones del juego (separado en Sabotajes y Ayudas) */}
          <div className="space-y-2.5">
            <p className="text-[11px] font-semibold tracking-wide text-zinc-400 uppercase">
              {tr('Disparo directo', 'Direct trigger')} ({sabotageTitle} / {helpTitle})
            </p>
            <div className="max-h-72 space-y-3 overflow-y-auto pr-1">
              {(
                [
                  {
                    key: 'sabotage',
                    label: sabotageTitle,
                    isSabotage: true,
                    items: (selectedGameDetail?.actions ?? []).filter((a) =>
                      a.category.toLowerCase().includes('sabot'),
                    ),
                  },
                  {
                    key: 'help',
                    label: helpTitle,
                    isSabotage: false,
                    items: (selectedGameDetail?.actions ?? []).filter(
                      (a) => !a.category.toLowerCase().includes('sabot'),
                    ),
                  },
                ] as const
              )
                .filter((group) => group.items.length > 0)
                .map((group) => (
                  <div key={group.key} className="space-y-1.5">
                    <p
                      className={`flex items-center gap-1 text-[10px] font-bold tracking-wider uppercase ${
                        group.isSabotage ? 'text-rose-300' : 'text-emerald-300'
                      }`}
                    >
                      {group.isSabotage ? (
                        <Flame className="h-3 w-3" />
                      ) : (
                        <Shield className="h-3 w-3" />
                      )}
                      {group.label} ({group.items.length})
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      {group.items.map((action) => (
                        <button
                          key={action.id}
                          type="button"
                          disabled={busyAction !== null}
                          onClick={() =>
                            void handleSimulate({
                              label: action.displayName,
                              eventType: 'GIFT',
                              directActionKey: action.actionKey,
                            })
                          }
                          title={action.description ?? action.displayName}
                          className={`flex items-center gap-2 rounded-xl border p-2 text-left text-xs transition ${
                            group.isSabotage
                              ? 'border-rose-500/25 bg-rose-950/20 text-rose-100 hover:border-rose-500/60'
                              : 'border-emerald-500/25 bg-emerald-950/20 text-emerald-100 hover:border-emerald-500/60'
                          }`}
                        >
                          {group.isSabotage ? (
                            <Flame className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                          ) : (
                            <Shield className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          )}
                          <span className="truncate font-medium">{action.displayName}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
            </div>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                void handleSimulate({
                  label: '100 Likes',
                  eventType: 'LIKE_THRESHOLD',
                  likeCount: 100,
                })
              }
              className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-rose-500/40"
            >
              {tr('Simular 100 Likes', 'Simulate 100 Likes')}
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() =>
                void handleSimulate({
                  label: tr('Nuevo Seguidor', 'New Follower'),
                  eventType: 'FOLLOW',
                })
              }
              className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs font-medium text-zinc-200 transition hover:border-sky-500/40"
            >
              {tr('Simular Follow', 'Simulate Follow')}
            </button>
          </div>
        </div>

        {/* Feed en tiempo real */}
        <div className="flex flex-col rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 lg:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-cyan-400" />
              <h3 className="text-sm font-semibold text-white">{t('live.feedTitle')}</h3>
              <span className="rounded-full bg-zinc-800 px-2 py-0.5 text-[11px] font-medium text-zinc-300">
                {feed.length}
              </span>
            </div>
            {feed.length > 0 && (
              <button
                type="button"
                onClick={clearFeed}
                className="text-xs text-zinc-400 transition hover:text-zinc-200"
              >
                {tr('Limpiar pantalla', 'Clear feed')}
              </button>
            )}
          </div>

          {feed.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-950/50 py-14 text-center">
              <Activity className="h-8 w-8 text-zinc-700" />
              <p className="mt-2 text-sm font-medium text-zinc-400">
                {tr('Esperando eventos...', 'Waiting for events...')}
              </p>
              <p className="mt-1 max-w-sm text-xs text-zinc-500">
                {t('live.feedEmpty')}
              </p>
            </div>
          ) : (
            <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
              {feed.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center gap-3 rounded-xl border border-zinc-800/80 bg-zinc-950/80 p-3"
                >
                  {item.giftName ? (
                    <GiftAvatar
                      name={item.giftName}
                      imageUrl={item.giftImageUrl}
                      size="sm"
                    />
                  ) : (
                    <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-zinc-900 text-fuchsia-400">
                      <Zap className="h-3.5 w-3.5" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-zinc-100">{item.summary}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[10px] text-zinc-500">
                      <span>{new Date(item.createdAt).toLocaleTimeString(locale)}</span>
                      {item.targetRobloxUsername &&
                        !isWebGameSelected &&
                        gamePlatformById.get(item.gameId) !== 'WEB' && (
                          <span className="font-mono text-cyan-400">
                            Roblox: {item.targetRobloxUsername}
                          </span>
                        )}
                      {item.actionKey && (
                        <span className="font-mono text-zinc-400">{item.actionKey}</span>
                      )}
                    </div>
                  </div>

                  <span
                    className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${FEED_STATUS_STYLE[item.status]}`}
                  >
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
